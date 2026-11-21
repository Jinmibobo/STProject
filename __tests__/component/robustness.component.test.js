// Robustness / fault-injection component tests (RR3, RR4, QR1, FR9, FR10).
// The fake store can be switched into a "database down" mode to check the
// API degrades gracefully instead of hanging or crashing.
const request = require("supertest");
const { fake, setup, authFor } = require("../helpers/component-app");

let ctx;
beforeAll(() => fake.install());
beforeEach(async () => { ctx = await setup(); });
afterEach(() => { jest.restoreAllMocks(); fake.install(); });

describe("Health and routing [FR9, FR10]", () => {
  it("GET / returns 200 {message: OK} without auth [FR9]", async () => {
    const res = await request(ctx.app).get("/");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "OK" });
  });

  it("unknown routes return 404 [FR10]", async () => {
    const res = await request(ctx.app).get("/randomurl/something");
    expect(res.status).toBe(404);
  });
});

describe("Database failure during a request [RR4]", () => {
  // Endpoints whose handler catches errors itself: these should answer 4xx/5xx JSON.
  // The auth lookup (User.findOne) keeps working; the model the handler
  // depends on is cut, so the failure happens inside the handler.
  it.each([
    ["post", "/register", { name: "C", email: "c@test.com", password: "p", address: "a" }, "User"],
    ["get", "/orders/all", null, "Order"],
    ["post", "/order", { type: "Box1" }, "Order"]
  ])("%s %s answers with an error status and JSON message when %s storage fails",
    async (method, path, body, modelName) => {
      fake.failAll([fake[modelName]]);
      let r = request(ctx.app)[method](path).set(authFor(ctx.alice)).timeout(1500);
      if (body) r = r.send(body);
      const res = await r;
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(typeof res.body.message).toBe("string");
    });

  // D6 (seen at component level): when the auth lookup itself fails the
  // request is never answered.
  it.failing("an authenticated request is answered even if the auth lookup fails [RR4, D6]", async () => {
    fake.failAll();
    const res = await request(ctx.app).get("/orders/all").set(authFor(ctx.alice))
      .timeout(1000).catch(() => ({ status: "timeout" }));
    expect(fake.unhandledRejections).toHaveLength(0);
    expect(typeof res.status).toBe("number");
  });
});

describe("Malformed input [RR3, QR1]", () => {
  it("rejects a malformed JSON body with 400", async () => {
    const res = await request(ctx.app).post("/register")
      .set("Content-Type", "application/json").send("{\"name\": ");
    expect(res.status).toBe(400);
  });

  // D13: Express's default error handler answers malformed JSON (and 404s)
  // with an HTML page, not the API's JSON {message} format.
  it.failing("answers malformed JSON in the API's JSON error format [QR1, D13]", async () => {
    const res = await request(ctx.app).post("/register")
      .set("Content-Type", "application/json").send("{\"name\": ");
    expect(res.headers["content-type"]).toMatch(/json/);
    expect(typeof res.body.message).toBe("string");
  });

  it("survives a very large but valid body (no crash, 4xx or 2xx)", async () => {
    const res = await request(ctx.app).post("/order").set(authFor(ctx.alice))
      .send({ type: "Box1", description: "x".repeat(90 * 1024) });
    expect(res.status).toBeLessThan(500);
  });
});
