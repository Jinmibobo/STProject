// Unit tests for the JWT middleware in isolation (SR1, SR2, SR3, RR4).
// The User model is stubbed; jsonwebtoken is real, so token handling is
// exercised exactly as in production.
const jwt = require("jsonwebtoken");
const { User } = require("../../models/user");
const { authenticateToken } = require("../../endpoints/auth");

const SECRET = process.env.API_SECRET;
const USER_ID = "64b000000000000000000001";

// Build a fake req/res pair and resolve when the middleware either calls
// next() or sends a response.
const run = (authorization) => new Promise((resolve) => {
  const req = { headers: authorization === undefined ? {} : { authorization } };
  const res = {
    statusCode: null,
    status(code) { this.statusCode = code; return this; },
    send(body) { resolve({ outcome: "response", status: this.statusCode, body, req }); return this; },
    sendStatus(code) { resolve({ outcome: "response", status: code, req }); return this; }
  };
  authenticateToken(req, res, () => resolve({ outcome: "next", req }));
  // If nothing happens within 200ms the middleware has hung.
  setTimeout(() => resolve({ outcome: "hung", req }), 200);
});

// A thenable that records whether the caller supplied a rejection handler.
const rejectingQuery = (error) => ({
  unhandled: false,
  then(onOk, onErr) {
    if (onErr) onErr(error); else this.unhandled = true;
    return { catch: () => {} };
  }
});

afterEach(() => jest.restoreAllMocks());

describe("authenticateToken - token presence and format [SR1]", () => {
  it.each([
    ["no Authorization header", undefined],
    ["scheme only", "Bearer"]
  ])("401 when %s", async (_c, header) => {
    const r = await run(header);
    expect(r).toMatchObject({ outcome: "response", status: 401 });
  });

  // Known defect D7: an empty token string is not == null, so it is passed
  // to jwt.verify and rejected as *invalid* (403) instead of *missing* (401).
  it.failing.each([
    ["empty header", ""],
    ["scheme and space only", "Bearer "]
  ])("401 when %s [D7]", async (_c, header) => {
    const r = await run(header);
    expect(r).toMatchObject({ outcome: "response", status: 401 });
  });

  it.each([
    ["garbage token", "Bearer not.a.jwt"],
    ["signed with the wrong secret", `Bearer ${jwt.sign({ id: USER_ID }, "wrong-secret")}`],
    ["expired", `Bearer ${jwt.sign({ id: USER_ID, exp: Math.floor(Date.now() / 1000) - 10 }, SECRET)}`],
    ["unsigned (alg=none)", `Bearer ${jwt.sign({ id: USER_ID }, null, { algorithm: "none" })}`],
    ["payload tampered after signing", (() => {
      const [h, , s] = jwt.sign({ id: USER_ID }, SECRET).split(".");
      const forged = Buffer.from(JSON.stringify({ id: USER_ID, role: "Admin" })).toString("base64url");
      return `Bearer ${h}.${forged}.${s}`;
    })()]
  ])("403 when token is %s", async (_c, header) => {
    const spy = jest.spyOn(User, "findOne");
    const r = await run(header);
    expect(r).toMatchObject({ outcome: "response", status: 403 });
    expect(r.body.message).toMatch(/unauthori[sz]ed/i);
    expect(spy).not.toHaveBeenCalled(); // rejected before touching the DB
  });
});

describe("authenticateToken - token bound to a live user [SR2, SR3]", () => {
  it("403 when the token is valid but the user no longer exists [SR2]", async () => {
    jest.spyOn(User, "findOne").mockReturnValue(Promise.resolve(null));
    const r = await run(`Bearer ${jwt.sign({ id: USER_ID }, SECRET)}`);
    expect(r).toMatchObject({ outcome: "response", status: 403 });
    expect(r.body.message).toMatch(/unauthori[sz]ed/i);
  });

  it("calls next() and takes the role from the database, not the token [SR3]", async () => {
    jest.spyOn(User, "findOne").mockReturnValue(Promise.resolve({ _id: USER_ID, role: "User" }));
    // The token *claims* Admin; the DB says User. The DB must win.
    const r = await run(`Bearer ${jwt.sign({ id: USER_ID, role: "Admin" }, SECRET)}`);
    expect(r.outcome).toBe("next");
    expect(r.req.user).toMatchObject({ id: USER_ID, role: "User" });
    expect(User.findOne).toHaveBeenCalledWith({ _id: USER_ID });
  });
});

describe("authenticateToken - persistence failure [RR4]", () => {
  // Known defect D6: the middleware uses User.findOne(...).then(ok) with no
  // rejection handler, so a DB error leaves the request hanging forever
  // (and raises an unhandled promise rejection).
  it.failing("responds (does not hang) when the user lookup fails [D6]", async () => {
    const q = rejectingQuery(new Error("db down"));
    jest.spyOn(User, "findOne").mockReturnValue(q);
    const r = await run(`Bearer ${jwt.sign({ id: USER_ID }, SECRET)}`);
    expect(q.unhandled).toBe(false);
    expect(r.outcome).toBe("response");
  });
});
