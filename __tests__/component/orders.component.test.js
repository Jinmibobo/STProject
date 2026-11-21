// Component tests for the order endpoints (FR5, FR6, FR11, SR9, RR1, RR2, RR5, DR2).
// Technique: state-based testing of the order lifecycle
//   (none) --POST--> created --PUT--> updated --DELETE--> deleted (404)
// plus negative tests on each transition.
const request = require("supertest");
const { fake, setup, seedOrder, authFor } = require("../helpers/component-app");

let ctx;
beforeAll(() => fake.install());
beforeEach(async () => { ctx = await setup(); });

const MISSING_ID = "64b0000000000000000000ff";

describe("Order lifecycle [FR5, FR6]", () => {
  it("create -> read -> update -> delete -> 404", async () => {
    const auth = authFor(ctx.alice);

    const created = await request(ctx.app).post("/order").set(auth).send({ type: "Box2", description: "{Test Order}" });
    expect(created.status).toBe(201);
    const id = created.body._id;

    const read = await request(ctx.app).get(`/order/${id}`).set(auth);
    expect(read.body).toMatchObject({ _id: id, type: "Box2", user: ctx.alice.id });

    const updated = await request(ctx.app).put("/order").set(auth).send({ _id: id, type: "Box1" });
    expect(updated.status).toBe(201);
    expect(updated.body.type).toBe("Box1");

    const deleted = await request(ctx.app).delete(`/order/${id}`).set(auth);
    expect(deleted.status).toBe(200);

    const gone = await request(ctx.app).get(`/order/${id}`).set(auth);
    expect(gone.status).toBe(404);
    expect(gone.body.message).toBe("No order found.");
  });

  it("defaults type to Box1 [FR5]", async () => {
    const res = await request(ctx.app).post("/order").set(authFor(ctx.alice)).send({});
    expect(res.body.type).toBe("Box1");
  });

  it("rejects an unknown box type on create with 400 [RR5]", async () => {
    const res = await request(ctx.app).post("/order").set(authFor(ctx.alice)).send({ type: "Box3" });
    expect(res.status).toBe(400);
    expect(fake.all(fake.Order)).toHaveLength(0);
  });

  it("binds a new order to the caller even if the body names another user [FR5, DR2]", async () => {
    const res = await request(ctx.app).post("/order").set(authFor(ctx.alice)).send({ type: "Box1", user: ctx.bob.id });
    expect(res.body.user).toBe(ctx.alice.id);
  });

  it("lists only the caller's orders, newest included [FR6]", async () => {
    await seedOrder(ctx.alice); await seedOrder(ctx.alice); await seedOrder(ctx.bob);
    const res = await request(ctx.app).get("/orders/all").set(authFor(ctx.alice));
    expect(res.body).toHaveLength(2);
  });
});

describe("Order robustness [RR1, RR2, RR5]", () => {
  it("404 when reading an order that does not exist [RR1]", async () => {
    const res = await request(ctx.app).get(`/order/${MISSING_ID}`).set(authFor(ctx.alice));
    expect(res.status).toBe(404);
  });

  it("400 (not 500, not a crash) for a malformed order id [RR2]", async () => {
    const res = await request(ctx.app).get("/order/not-an-id").set(authFor(ctx.alice));
    expect(res.status).toBe(400);
  });

  // D10: orderFound is null, so orderFound.user throws before the 404 branch.
  it.failing("404 when updating an order that does not exist [RR1, D10]", async () => {
    const res = await request(ctx.app).put("/order").set(authFor(ctx.alice)).send({ _id: MISSING_ID, type: "Box1" });
    expect(res.status).toBe(404);
  });

  it.failing("404 when deleting an order that does not exist [RR1, D10]", async () => {
    const res = await request(ctx.app).delete(`/order/${MISSING_ID}`).set(authFor(ctx.alice));
    expect(res.status).toBe(404);
  });

  // D11: findByIdAndUpdate runs without validators, so the enum is bypassed.
  it.failing("rejects an unknown box type on update [RR5, D11]", async () => {
    const order = await seedOrder(ctx.alice);
    const res = await request(ctx.app).put("/order").set(authFor(ctx.alice)).send({ _id: order.id, type: "Box3" });
    expect(res.status).toBe(400);
  });
});

describe("Order ownership integrity [SR9]", () => {
  // D12: mass assignment. The whole body goes to findByIdAndUpdate, so the
  // owner can hand an order to someone else (or orphan it with user: null).
  it.failing("an owner cannot reassign their order to another user [SR9, D12]", async () => {
    const order = await seedOrder(ctx.alice);
    await request(ctx.app).put("/order").set(authFor(ctx.alice)).send({ _id: order.id, user: ctx.bob.id });
    const after = fake.all(fake.Order).find((o) => o.id === order.id);
    expect(String(after.user)).toBe(ctx.alice.id);
  });
});

describe("Order timestamps [FR11] (added test-first, see docs/test-plan.md iteration 5)", () => {
  it("records createdAt and updatedAt when an order is placed", async () => {
    const before = Date.now();
    const res = await request(ctx.app).post("/order").set(authFor(ctx.alice)).send({ type: "Box1" });
    expect(res.status).toBe(201);
    expect(new Date(res.body.createdAt).getTime()).toBeGreaterThanOrEqual(before);
    expect(res.body.updatedAt).toBeDefined();
  });

  it("advances updatedAt but keeps createdAt on update", async () => {
    const created = await request(ctx.app).post("/order").set(authFor(ctx.alice)).send({ type: "Box1" });
    const updated = await request(ctx.app).put("/order").set(authFor(ctx.alice))
      .send({ _id: created.body._id, description: "changed" });
    expect(updated.body.createdAt).toBe(created.body.createdAt);
    expect(new Date(updated.body.updatedAt).getTime())
      .toBeGreaterThan(new Date(created.body.updatedAt).getTime());
  });
});
