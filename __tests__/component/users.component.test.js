// Component tests for registration, login and profile endpoints
// (FR1-FR4, FR7, FR8, SR5-SR7, RR1, RR3, DR1).
// Tests marked `.failing` record KNOWN DEFECTS (see docs/defects.md): they
// assert the required behaviour, currently fail, and Jest reports them as
// passing. When a defect is fixed Jest flags the test, prompting removal of
// the marker, so the defect log cannot silently go stale.
const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { fake, setup, authFor, PASSWORD } = require("../helpers/component-app");

let ctx;
beforeAll(() => fake.install());
beforeEach(async () => { ctx = await setup(); });

const newUser = (over = {}) => ({
  name: "Carol", email: "carol@test.com", password: "pw-123", address: "Somewhere 1", ...over
});

describe("POST /register [FR1, FR2]", () => {
  it("creates a user (201) and stores a bcrypt hash, not the password [FR1, SR5]", async () => {
    const res = await request(ctx.app).post("/register").send(newUser());
    expect(res.status).toBe(201);
    const stored = fake.all(fake.User).find((u) => u.email === "carol@test.com");
    expect(stored.password).not.toBe("pw-123");
    expect(bcrypt.compareSync("pw-123", stored.password)).toBe(true);
  });

  it("defaults role to User when none is given [FR1]", async () => {
    const res = await request(ctx.app).post("/register").send(newUser());
    expect(res.body.role).toBe("User");
  });

  it.each([
    ["malformed email", { email: "carol-at-test" }],
    ["missing email", { email: undefined }],
    ["missing name", { name: undefined }],
    ["missing address", { address: undefined }],
    ["missing password", { password: undefined }],
    ["invalid role", { role: "SuperAdmin" }]
  ])("rejects %s with 400 [FR2]", async (_c, over) => {
    const res = await request(ctx.app).post("/register").send(newUser(over));
    expect(res.status).toBe(400);
    expect(res.body.message.length).toBeGreaterThan(0);
    expect(fake.all(fake.User)).toHaveLength(4); // nothing was stored
  });

  it("rejects a duplicate email with 409 [FR2]", async () => {
    const res = await request(ctx.app).post("/register").send(newUser({ email: "alice@test.com" }));
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("User Exists.");
  });

  // D3: the existence check uses the raw email but the schema lower-cases it,
  // so a case variant slips past the check and hits the unique index -> 400.
  it.failing("rejects a duplicate email differing only in case with 409 [FR2, DR1, D3]", async () => {
    const res = await request(ctx.app).post("/register").send(newUser({ email: "ALICE@test.com" }));
    expect(res.status).toBe(409);
  });

  // D1: the response is the raw user document, including the password hash.
  it.failing("never returns the password hash [SR6, D1]", async () => {
    const res = await request(ctx.app).post("/register").send(newUser());
    expect(res.body).not.toHaveProperty("password");
  });

  // Requirement ambiguity A1 (docs/requirements.md): the README does not say
  // who may create Admins. We assume self-registration must not. The current
  // system test setup relies on the opposite, so this is an open question.
  it.failing("does not let an anonymous caller self-register as Admin [SR7, A1]", async () => {
    const res = await request(ctx.app).post("/register").send(newUser({ role: "Admin" }));
    expect(res.status === 403 || res.body.role === "User").toBe(true);
  });
});

describe("POST /login [FR3]", () => {
  it("returns a JWT for the user that expires in 24h, plus the profile [FR3]", async () => {
    const res = await request(ctx.app).post("/login").send({ email: "alice@test.com", password: PASSWORD });
    expect(res.status).toBe(200);
    const claims = jwt.verify(res.body.accessToken, process.env.API_SECRET);
    expect(claims.id).toBe(ctx.alice.id);
    expect(claims.exp - claims.iat).toBe(86400);
    expect(res.body.user).toEqual({ id: ctx.alice.id, email: "alice@test.com", role: "User", name: "Alice" });
    expect(res.body.message).toMatch(/success/i);
  });

  it("401 with accessToken null on a wrong password [FR3]", async () => {
    const res = await request(ctx.app).post("/login").send({ email: "alice@test.com", password: "nope" });
    expect(res.status).toBe(401);
    expect(res.body.accessToken).toBeNull();
    expect(res.body.message).toMatch(/password/i);
  });

  it("404 for an unknown email [FR3]", async () => {
    const res = await request(ctx.app).post("/login").send({ email: "nobody@test.com", password: PASSWORD });
    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/not found/i);
  });

  // D5: bcrypt.compareSync(undefined, hash) throws inside the exec() callback,
  // outside the try/catch. No response is ever sent, and per the Mongoose 6
  // source the error is re-emitted at process level (crash risk).
  it.failing("answers a login with no password with 4xx [RR3, D5]", async () => {
    const res = await request(ctx.app).post("/login").send({ email: "alice@test.com" })
      .timeout(1000).catch((e) => ({ status: "timeout", e }));
    expect(fake.escapedErrors).toHaveLength(0);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

describe("/me [FR4]", () => {
  it("returns the caller's own profile", async () => {
    const res = await request(ctx.app).get("/me").set(authFor(ctx.alice));
    expect(res.status).toBe(200);
    expect(res.body.email).toBe("alice@test.com");
  });

  it("updates permitted fields", async () => {
    const res = await request(ctx.app).put("/me").set(authFor(ctx.alice)).send({ name: "Alice B" });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Alice B");
  });

  it("refuses a role change with 403 and leaves the role intact [FR4, SR7]", async () => {
    const res = await request(ctx.app).put("/me").set(authFor(ctx.alice)).send({ role: "Admin" });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/role/i);
    expect(fake.all(fake.User).find((u) => u.id === ctx.alice.id).role).toBe("User");
  });

  // D4: PUT /me passes the body straight to findByIdAndUpdate, so a new
  // password is stored in plain text, and the user can then no longer log in.
  it.failing("stores a changed password as a hash so the user can log in with it [SR5, D4]", async () => {
    await request(ctx.app).put("/me").set(authFor(ctx.alice)).send({ password: "new-pw" });
    const stored = fake.all(fake.User).find((u) => u.id === ctx.alice.id);
    expect(stored.password).not.toBe("new-pw");
    const login = await request(ctx.app).post("/login").send({ email: "alice@test.com", password: "new-pw" });
    expect(login.status).toBe(200);
  });

  // D8: validators do not run on update, so a malformed email is accepted.
  it.failing("rejects an update to a malformed email [FR2, D8]", async () => {
    const res = await request(ctx.app).put("/me").set(authFor(ctx.alice)).send({ email: "broken" });
    expect(res.status).toBe(400);
  });
});

describe("Admin user management [FR7, FR8]", () => {
  // D2: GET /user/:userID queries {user: id}. `user` is not a User field, so
  // under strictQuery the filter is dropped and the FIRST user is returned,
  // whichever id was asked for. (The baseline system test "should hit admin
  // user error" passes vacuously because of this.)
  it.failing("returns the requested user [FR7, D2]", async () => {
    const res = await request(ctx.app).get(`/user/${ctx.bob.id}`).set(authFor(ctx.admin));
    expect(res.status).toBe(200);
    expect(res.body._id).toBe(ctx.bob.id);
  });

  it.failing("returns 404 for a user that does not exist [RR1, D2]", async () => {
    const res = await request(ctx.app).get("/user/64b0000000000000000000ff").set(authFor(ctx.admin));
    expect(res.status).toBe(404);
  });

  // D18 (test-suite defect): the supplied system test "should hit admin user
  // error" puts its only expect() inside axios's .catch(), which runs only for
  // status >= 400. Because of D2 the endpoint answers 200, so the test makes
  // NO assertion and passes vacuously. This replays that test's logic and
  // checks explicitly whether its assertion would ever have been reached.
  it.failing("baseline test 'should hit admin user error' actually asserts something [D18]", async () => {
    const res = await request(ctx.app).get("/user/nouser").set(authFor(ctx.admin));
    const baselineAssertionReached = res.status >= 400; // axios .catch path
    expect(baselineAssertionReached).toBe(true);
  });

  it("deletes a simple user and that user's token stops working [FR8, SR2]", async () => {
    const del = await request(ctx.app).delete(`/user/${ctx.bob.id}`).set(authFor(ctx.admin));
    expect(del.status).toBe(200);
    const after = await request(ctx.app).get("/orders/all").set(authFor(ctx.bob));
    expect(after.status).toBe(403);
  });

  it("refuses to delete an admin [FR8]", async () => {
    const res = await request(ctx.app).delete(`/user/${ctx.admin2.id}`).set(authFor(ctx.admin));
    expect(res.status).toBe(403);
    expect(fake.all(fake.User).map((u) => u.id)).toContain(ctx.admin2.id);
  });

  // D9: userFound is null, so userFound.role throws -> caught -> 400.
  it.failing("returns 404 when deleting a user that does not exist [RR1, D9]", async () => {
    const res = await request(ctx.app).delete("/user/64b0000000000000000000ff").set(authFor(ctx.admin));
    expect(res.status).toBe(404);
  });
});
