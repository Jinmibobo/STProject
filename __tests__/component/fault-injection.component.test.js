// Fault injection on EVERY handler (RR4, QR1).
//
// Added in LO3 after mutation testing reported most handlers' catch blocks
// as "NoCoverage": the earlier robustness tests only failed the database for
// three endpoints. Here the storage call each handler depends on fails
// *after* authentication has succeeded, and the API must still answer with
// an error status and a JSON message, without hanging or throwing.
const request = require("supertest");
const { fake, setup, seedOrder, authFor } = require("../helpers/component-app");

let ctx; let order;
beforeAll(() => fake.install());
beforeEach(async () => {
  jest.restoreAllMocks(); fake.install();
  ctx = await setup();
  order = await seedOrder(ctx.alice);
});

const networkError = () => { const e = new Error("connection lost"); e.name = "MongoNetworkError"; return e; };
const failing = () => ({
  then: (ok, err) => Promise.reject(networkError()).then(ok, err),
  exec: (cb) => setImmediate(() => { try { cb(networkError()); } catch (e) { fake.escapedErrors.push(e); } })
});

/** Make Model.method fail, optionally letting the first N calls (the auth lookup) through. */
const breakMethod = (Model, method, passFirst = 0) => {
  if (method === "save") {
    Model.prototype.save.mockImplementation(async () => { throw networkError(); });
    return;
  }
  const real = Model[method].getMockImplementation();
  let calls = 0;
  Model[method].mockImplementation((...args) => (calls++ < passFirst ? real(...args) : failing()));
};

// [method, path, body, who, Model, method-to-break, calls-to-let-through]
const CASES = [
  ["get", () => "/users", null, "admin", "User", "find", 0],
  ["get", () => `/user/${ctx.bob.id}`, null, "admin", "User", "findOne", 1],
  ["delete", () => `/user/${ctx.bob.id}`, null, "admin", "User", "findOne", 1],
  ["get", () => "/me", null, "alice", "User", "findOne", 1],
  ["put", () => "/me", () => ({ name: "X" }), "alice", "User", "findOne", 1],
  ["get", () => "/orders/all", null, "alice", "Order", "find", 0],
  ["get", () => `/orders/user/${ctx.alice.id}`, null, "admin", "Order", "find", 0],
  ["get", () => `/order/${order.id}`, null, "alice", "Order", "findOne", 0],
  ["post", () => "/order", () => ({ type: "Box1" }), "alice", "Order", "save", 0],
  ["put", () => "/order", () => ({ _id: order.id, type: "Box2" }), "alice", "Order", "findOne", 0],
  ["delete", () => `/order/${order.id}`, null, "alice", "Order", "findOne", 0],
  ["post", () => "/register", () => ({ name: "C", email: "c@test.com", password: "p", address: "a" }), null, "User", "exists", 0]
];

describe("Storage failure inside each handler [RR4]", () => {
  it.each(CASES)("%s %p answers 4xx/5xx with a JSON message", async (method, path, body, who, model, m, pass) => {
    const p = path();
    breakMethod(fake[model], m, pass);
    let r = request(ctx.app)[method](p).timeout(1500);
    if (who) r = r.set(authFor(ctx[who]));
    if (body) r = r.send(body());
    const res = await r;
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(typeof res.body.message).toBe("string");
    expect(res.body.message.length).toBeGreaterThan(0);
    expect(fake.escapedErrors).toEqual([]);
    expect(fake.unhandledRejections).toEqual([]);
  });

  // D20 (found here): the login handler's DB-error branch does
  // `res.status(500).send({message: err})`, but the variable is `error`, so
  // it throws a ReferenceError inside the exec callback. The client gets
  // no response, and the error escapes to process level.
  // D20 fixed (demo 2): the marker is removed, so this is now a normal regression test.
  it("POST /login answers 5xx when the user lookup fails [RR4, D20 - fixed]", async () => {
    breakMethod(fake.User, "findOne", 0);
    const res = await request(ctx.app).post("/login").send({ email: "alice@test.com", password: "12345" })
      .timeout(1000).catch(() => ({ status: "timeout" }));
    expect(fake.escapedErrors).toEqual([]);
    expect(res.status).toBe(500);
  });
});
