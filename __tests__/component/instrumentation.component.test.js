// Tests that USE the instrumentation as an oracle (QR3, SR6, DR2, PR1).
// The instrumented code exposes internal behaviour (request ids, audit
// trail, invariant checks, latency samples) that plain HTTP assertions
// cannot see.
const request = require("supertest");
const { fake, setup, seedOrder, authFor, PASSWORD } = require("../helpers/component-app");
const audit = require("../../instrumentation/audit");
const metrics = require("../../instrumentation/metrics");
const invariants = require("../../instrumentation/invariants");
const logger = require("../../instrumentation/logger");

let ctx;
beforeAll(() => fake.install());
beforeEach(async () => { ctx = await setup(); logger.resetCapture(); });

describe("Request tracing [QR3]", () => {
  it("generates an X-Request-Id and logs one structured line per request", async () => {
    const sink = logger.capture();
    const res = await request(ctx.app).get("/");
    expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    const lines = sink.filter((r) => r.event === "http.request");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ method: "GET", route: "/", status: 200, requestId: res.headers["x-request-id"] });
    expect(lines[0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it("propagates a caller-supplied request id (end-to-end correlation)", async () => {
    const res = await request(ctx.app).get("/").set("X-Request-Id", "trace-123");
    expect(res.headers["x-request-id"]).toBe("trace-123");
  });

  it("groups metrics by route pattern, not by concrete id", async () => {
    const a = await seedOrder(ctx.alice); const b = await seedOrder(ctx.alice);
    await request(ctx.app).get(`/order/${a.id}`).set(authFor(ctx.alice));
    await request(ctx.app).get(`/order/${b.id}`).set(authFor(ctx.alice));
    expect(metrics.get("route.GET /order/:orderID")).toBe(2);
  });
});

describe("Audit trail [QR3, SR4]", () => {
  it("records failed and successful logins with a timestamp", async () => {
    await request(ctx.app).post("/login").send({ email: "alice@test.com", password: "bad" });
    await request(ctx.app).post("/login").send({ email: "alice@test.com", password: PASSWORD });
    expect(audit.ofType("login.failed")).toEqual([expect.objectContaining({ reason: "bad_password", userId: ctx.alice.id })]);
    expect(audit.ofType("login.succeeded")).toHaveLength(1);
  });

  it("records every authorisation refusal, whichever handler produced it", async () => {
    await request(ctx.app).get("/users").set(authFor(ctx.alice));      // 403 in handler
    await request(ctx.app).get("/users");                               // 401 in middleware
    const denied = audit.ofType("access.denied").map((e) => e.status).sort();
    expect(denied).toEqual([401, 403]);
  });
});

// Added after mutation testing: removing or blanking most audit.record()
// calls survived, because only login and access-denied events were checked.
describe("Audit trail: every event type carries its key fields [QR3]", () => {
  const jwt = require("jsonwebtoken");

  it("user.registered", async () => {
    const res = await request(ctx.app).post("/register").send({ name: "C", email: "carol@test.com", password: "p", address: "a" });
    expect(audit.ofType("user.registered")).toEqual([expect.objectContaining({ userId: res.body._id, role: "User" })]);
  });

  it("login.failed (unknown email)", async () => {
    await request(ctx.app).post("/login").send({ email: "nobody@test.com", password: "x" });
    expect(audit.ofType("login.failed")).toEqual([expect.objectContaining({ reason: "unknown_email" })]);
  });

  it("login.succeeded", async () => {
    await request(ctx.app).post("/login").send({ email: "alice@test.com", password: PASSWORD });
    expect(audit.ofType("login.succeeded")).toEqual([expect.objectContaining({ userId: ctx.alice.id, role: "User" })]);
  });

  it("order.created / order.updated / order.deleted", async () => {
    const c = await request(ctx.app).post("/order").set(authFor(ctx.alice)).send({ type: "Box2" });
    await request(ctx.app).put("/order").set(authFor(ctx.alice)).send({ _id: c.body._id, description: "d" });
    await request(ctx.app).delete(`/order/${c.body._id}`).set(authFor(ctx.alice));
    expect(audit.ofType("order.created")).toEqual([expect.objectContaining({ orderId: c.body._id, userId: ctx.alice.id, boxType: "Box2" })]);
    expect(audit.ofType("order.updated")).toEqual([expect.objectContaining({ orderId: c.body._id, by: ctx.alice.id, fields: ["_id", "description"] })]);
    expect(audit.ofType("order.deleted")).toEqual([expect.objectContaining({ orderId: c.body._id, by: ctx.alice.id })]);
  });

  it("user.deleted", async () => {
    await request(ctx.app).delete(`/user/${ctx.bob.id}`).set(authFor(ctx.admin));
    expect(audit.ofType("user.deleted")).toEqual([expect.objectContaining({ userId: ctx.bob.id, by: ctx.admin.id })]);
  });

  it("auth.token_rejected records the reason", async () => {
    await request(ctx.app).get("/me").set({ Authorization: `Bearer ${jwt.sign({ id: ctx.alice.id }, "wrong")}` });
    expect(audit.ofType("auth.token_rejected")).toEqual([expect.objectContaining({ reason: "JsonWebTokenError" })]);
  });

  it("auth.unknown_user for a valid token of a deleted user", async () => {
    const token = authFor(ctx.bob);
    await request(ctx.app).delete(`/user/${ctx.bob.id}`).set(authFor(ctx.admin));
    await request(ctx.app).get("/me").set(token);
    expect(audit.ofType("auth.unknown_user")).toEqual([expect.objectContaining({ userId: ctx.bob.id })]);
  });
});

describe("Order conservation property [DR2] (randomised, seeded)", () => {
  // Property: after ANY sequence of creates and deletes,
  //   #order.created - #order.deleted == #orders stored,
  // and every stored order has an order.created audit event.
  // A small seeded PRNG keeps runs reproducible.
  const prng = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };

  it.each([1, 2, 3, 42, 2027])("holds for random op sequence with seed %i", async (seed) => {
    const rand = prng(seed);
    const users = [ctx.alice, ctx.bob];
    const live = [];
    for (let i = 0; i < 25; i++) {
      const u = users[Math.floor(rand() * users.length)];
      if (live.length === 0 || rand() < 0.6) {
        const res = await request(ctx.app).post("/order").set(authFor(u)).send({ type: rand() < 0.5 ? "Box1" : "Box2" });
        live.push({ id: res.body._id, owner: u });
      } else {
        const victim = live.splice(Math.floor(rand() * live.length), 1)[0];
        await request(ctx.app).delete(`/order/${victim.id}`).set(authFor(victim.owner));
      }
    }
    const stored = fake.all(fake.Order).map((o) => o.id).sort();
    const created = audit.ofType("order.created").map((e) => e.orderId);
    const deleted = audit.ofType("order.deleted").map((e) => e.orderId);
    expect(created.length - deleted.length).toBe(stored.length);
    expect(stored).toEqual(created.filter((id) => !deleted.includes(id)).sort());
    expect(stored).toEqual(live.map((l) => l.id).sort());
  });
});

describe("Runtime invariants across a realistic session", () => {
  const session = async () => {
    await request(ctx.app).post("/register").send({ name: "C", email: "carol@test.com", password: "p", address: "a" });
    await request(ctx.app).post("/login").send({ email: "alice@test.com", password: PASSWORD });
    await request(ctx.app).get("/me").set(authFor(ctx.alice));
    await request(ctx.app).get("/users").set(authFor(ctx.admin));
    const o = await request(ctx.app).post("/order").set(authFor(ctx.alice)).send({ type: "Box2" });
    await request(ctx.app).get(`/order/${o.body._id}`).set(authFor(ctx.alice));
    await request(ctx.app).get("/orders/all");
  };

  it("INV-2: every order returned has an owner", async () => {
    await session();
    expect(invariants.violations().filter((v) => v.id === "INV-2")).toEqual([]);
  });

  // D1: register, /me and /users all return password hashes. INV-1 catches
  // this on every endpoint at once, instead of one assertion per endpoint.
  it.failing("INV-1: no response exposes a password hash [SR6, D1]", async () => {
    await session();
    expect(invariants.violations().filter((v) => v.id === "INV-1")).toEqual([]);
  });

  // D14: the middleware answers a missing token with sendStatus(401): plain
  // text "Unauthorized", not the JSON {message} used everywhere else.
  it.failing("INV-3: every error response carries a JSON message [QR1, D14]", async () => {
    await session();
    expect(invariants.violations().filter((v) => v.id === "INV-3")).toEqual([]);
  });

  it("records which endpoints INV-1 fired on (evidence for D1)", async () => {
    await session();
    const paths = [...new Set(invariants.violations().filter((v) => v.id === "INV-1").map((v) => `${v.method} ${v.path}`))];
    expect(paths.sort()).toEqual(["GET /me", "GET /users", "POST /register"]);
  });
});

describe("Latency sampling [PR1] (indicative only: in-process, no network)", () => {
  it("health endpoint p95 < 50ms over 200 in-process requests", async () => {
    for (let i = 0; i < 200; i++) await request(ctx.app).get("/");
    const s = metrics.summary("GET /");
    expect(s.count).toBe(200);
    expect(s.p95).toBeLessThan(50);
  });
});

describe("Diagnostics endpoint (only when enabled)", () => {
  const { createApp } = require("../../app");
  afterEach(() => { delete process.env.METRICS_ENABLED; });

  it("is absent by default (404)", async () => {
    const res = await request(createApp()).get("/__diagnostics/metrics");
    expect(res.status).toBe(404);
  });

  it("exposes counters and latency summaries when METRICS_ENABLED=true", async () => {
    process.env.METRICS_ENABLED = "true";
    const app = createApp();
    await request(app).get("/");
    const res = await request(app).get("/__diagnostics/metrics");
    expect(res.status).toBe(200);
    expect(res.body.counters["route.GET /"]).toBe(1);
    expect(res.body.latency["GET /"].count).toBe(1);
  });
});
