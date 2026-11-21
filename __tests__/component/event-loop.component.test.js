// Regression test for D22 (found by load/stress testing in LO3).
//
// The handlers hash and compare passwords with SYNCHRONOUS bcrypt, which
// blocks Node's single event loop for about 13-14 ms per call. Any request
// that arrives meanwhile waits: that is the ~16 ms p99 on every endpoint in
// the load tests and the capacity knee at ~31-39 new users/s.
//
// This reproduces the mechanism in-process in well under a second, so a fix
// (async bcrypt.hash / bcrypt.compare) can be verified in CI without
// running Artillery against a full stack.
const request = require("supertest");
const { fake, setup } = require("../helpers/component-app");

let ctx;
beforeAll(() => fake.install());
beforeEach(async () => { ctx = await setup(); });

const N_REGISTRATIONS = 8;

const healthLatencyDuringRegistrations = async () => {
  for (let i = 0; i < 3; i++) await request(ctx.app).get("/"); // same warm-up as the baseline
  const regs = Array.from({ length: N_REGISTRATIONS }, (_, i) =>
    request(ctx.app).post("/register").send({ name: "L", email: `load${i}@test.com`, password: "p", address: "a" }));
  // Start the registrations, then ask for the health check on the next tick.
  const pending = Promise.all(regs.map((r) => r.then((x) => x)));
  await new Promise((r) => setImmediate(r));
  const t0 = Date.now();
  const res = await request(ctx.app).get("/");
  const ms = Date.now() - t0;
  await pending;
  return { status: res.status, ms };
};

describe("Event-loop blocking [D22, PR1-PR3 capacity]", () => {
  it("baseline: the health check alone answers in a few ms (after warm-up)", async () => {
    for (let i = 0; i < 3; i++) await request(ctx.app).get("/"); // JIT + supertest warm-up
    const t0 = Date.now();
    await request(ctx.app).get("/");
    expect(Date.now() - t0).toBeLessThan(20);
  });

  it.failing(`the health check is not held up by ${N_REGISTRATIONS} concurrent registrations [D22]`, async () => {
    const { status, ms } = await healthLatencyDuringRegistrations();
    expect(status).toBe(200);
    // With async bcrypt the hashing runs on the libuv thread pool and the
    // health check is answered almost immediately. With sync bcrypt it waits
    // for roughly N x 14 ms.
    expect(ms).toBeLessThan(20);
  });
});
