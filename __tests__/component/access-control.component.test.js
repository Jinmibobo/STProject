// Access-control decision table (SR1, SR4, FR6, FR7, FR8).
//
// Technique: decision table / combinatorial testing. Conditions are
// (endpoint, actor); for order endpoints the actor is also classified by
// ownership of the target order. Each row is one rule of the table, so the
// table *is* the access-control specification in executable form.
//
// Actors: anon (no token), owner (alice, owns the target order),
// other (bob, a different simple user), admin.
const request = require("supertest");
const { fake, setup, seedOrder, authFor } = require("../helpers/component-app");

let ctx;
let target; // alice's order

beforeAll(() => fake.install());
beforeEach(async () => {
  ctx = await setup();
  target = await seedOrder(ctx.alice, { type: "Box2" });
});

const actorHeaders = (actor) => {
  switch (actor) {
    case "anon": return {};
    case "owner": return authFor(ctx.alice);
    case "other": return authFor(ctx.bob);
    case "admin": return authFor(ctx.admin);
    default: throw new Error(actor);
  }
};

// [requirement, method, path-builder, body-builder, actor, expected status]
const TABLE = [
  ["FR7/SR4", "get", () => "/users", null, "anon", 401],
  ["FR7/SR4", "get", () => "/users", null, "owner", 403],
  ["FR7", "get", () => "/users", null, "admin", 200],

  ["FR7/SR4", "get", () => `/user/${ctx.alice.id}`, null, "other", 403],
  ["FR7", "get", () => `/user/${ctx.alice.id}`, null, "admin", 200],

  ["FR8/SR4", "delete", () => `/user/${ctx.bob.id}`, null, "anon", 401],
  ["FR8/SR4", "delete", () => `/user/${ctx.bob.id}`, null, "owner", 403],
  ["FR8", "delete", () => `/user/${ctx.bob.id}`, null, "admin", 200],
  ["FR8", "delete", () => `/user/${ctx.admin2.id}`, null, "admin", 403],

  ["FR6", "get", () => "/orders/all", null, "anon", 401],
  ["FR6", "get", () => "/orders/all", null, "owner", 200],
  ["FR6", "get", () => "/orders/all", null, "admin", 200],

  ["FR7/SR4", "get", () => `/orders/user/${ctx.alice.id}`, null, "anon", 401],
  ["FR7/SR4", "get", () => `/orders/user/${ctx.alice.id}`, null, "owner", 403],
  ["FR7/SR4", "get", () => `/orders/user/${ctx.alice.id}`, null, "other", 403],
  ["FR7", "get", () => `/orders/user/${ctx.alice.id}`, null, "admin", 200],

  ["FR6/SR4", "get", () => `/order/${target.id}`, null, "anon", 401],
  ["FR6", "get", () => `/order/${target.id}`, null, "owner", 200],
  ["FR6/SR4", "get", () => `/order/${target.id}`, null, "other", 403],
  ["FR7", "get", () => `/order/${target.id}`, null, "admin", 200],

  ["FR5/SR1", "post", () => "/order", () => ({ type: "Box1" }), "anon", 401],
  ["FR5", "post", () => "/order", () => ({ type: "Box1" }), "owner", 201],
  ["FR5", "post", () => "/order", () => ({ type: "Box1" }), "admin", 201],

  ["FR6/SR4", "put", () => "/order", () => ({ _id: target.id, description: "x" }), "anon", 401],
  ["FR6", "put", () => "/order", () => ({ _id: target.id, description: "x" }), "owner", 201],
  ["FR6/SR4", "put", () => "/order", () => ({ _id: target.id, description: "x" }), "other", 403],
  ["FR7", "put", () => "/order", () => ({ _id: target.id, description: "x" }), "admin", 201],

  ["FR6/SR4", "delete", () => `/order/${target.id}`, null, "anon", 401],
  ["FR6/SR4", "delete", () => `/order/${target.id}`, null, "other", 403],
  ["FR6", "delete", () => `/order/${target.id}`, null, "owner", 200],
  ["FR7", "delete", () => `/order/${target.id}`, null, "admin", 200],

  ["FR4/SR1", "get", () => "/me", null, "anon", 401],
  ["FR4", "get", () => "/me", null, "owner", 200],
  ["FR4/SR1", "put", () => "/me", () => ({ name: "New" }), "anon", 401],
  ["FR4", "put", () => "/me", () => ({ name: "New" }), "owner", 201]
];

describe("Access-control decision table", () => {
  // Readable names in reports, e.g. "[FR7/SR4] GET /users as owner -> 403".
  const NAMED = TABLE.map((r) => [
    `[${r[0]}] ${r[1].toUpperCase()} ${r[2].toString().replace(/^\(\) => /, "").replace(/[`"]/g, "")} as ${r[4]} -> ${r[5]}`, ...r
  ]);
  it.each(NAMED)("%s", async (_name, _req, method, path, body, actor, expected) => {
    let r = request(ctx.app)[method](path()).set(actorHeaders(actor));
    if (body) r = r.send(body());
    const res = await r;
    expect(res.status).toBe(expected);
    // Error-contract oracle (QR1), added after mutation testing showed that
    // emptying any error body survived: refusals must carry a message.
    // 401 is excluded because of known defect D14 (plain-text body).
    if (expected >= 400 && expected !== 401) {
      expect(typeof res.body.message).toBe("string");
      expect(res.body.message.length).toBeGreaterThan(0);
    }
  });

  it("a denied update leaves the order unchanged [SR4]", async () => {
    await request(ctx.app).put("/order").set(authFor(ctx.bob))
      .send({ _id: target.id, description: "hijacked" });
    const after = fake.all(fake.Order).find((o) => o.id === target.id);
    expect(after.description).toBe("{Test Order}");
  });

  it("a denied delete leaves the order in place [SR4]", async () => {
    await request(ctx.app).delete(`/order/${target.id}`).set(authFor(ctx.bob));
    expect(fake.all(fake.Order).map((o) => o.id)).toContain(target.id);
  });

  // Multi-order fixtures, added after mutation testing: with only ONE order
  // in the store, replacing a lookup such as findOne({_id: id}) with
  // findOne({}) still found the right order, so those mutants survived.
  describe("with several orders owned by different users", () => {
    let bobsOrder;
    beforeEach(async () => {
      fake.reset();
      ctx = await setup();
      bobsOrder = await seedOrder(ctx.bob, { description: "{Test Order} bob" });   // stored FIRST
      target = await seedOrder(ctx.alice, { description: "{Test Order} alice" });
    });

    it("another user cannot update the target even when they own an older order [SR4]", async () => {
      const res = await request(ctx.app).put("/order").set(authFor(ctx.bob))
        .send({ _id: target.id, description: "hijacked" });
      expect(res.status).toBe(403);
      expect(fake.all(fake.Order).find((o) => o.id === target.id).description).toBe("{Test Order} alice");
    });

    it("another user cannot delete the target even when they own an older order [SR4]", async () => {
      const res = await request(ctx.app).delete(`/order/${target.id}`).set(authFor(ctx.bob));
      expect(res.status).toBe(403);
      expect(fake.all(fake.Order).map((o) => o.id)).toContain(target.id);
    });

    it("GET /order/:id returns exactly the requested order [FR6]", async () => {
      const res = await request(ctx.app).get(`/order/${target.id}`).set(authFor(ctx.alice));
      expect(res.body._id).toBe(target.id);
    });

    it("admin's /orders/user/:id returns only that user's orders [FR7]", async () => {
      const res = await request(ctx.app).get(`/orders/user/${ctx.alice.id}`).set(authFor(ctx.admin));
      expect(res.body.map((o) => o._id)).toEqual([target.id]);
    });

    it("an owner's update changes the requested order and no other [FR6]", async () => {
      const res = await request(ctx.app).put("/order").set(authFor(ctx.alice))
        .send({ _id: target.id, description: "{Test Order} edited" });
      expect(res.body._id).toBe(target.id);
      expect(res.body.description).toBe("{Test Order} edited"); // response is the UPDATED order
      expect(fake.all(fake.Order).find((o) => o.id === bobsOrder.id).description).toBe("{Test Order} bob");
    });
  });

  it("/orders/all never returns another user's orders [SR4]", async () => {
    await seedOrder(ctx.bob);
    const res = await request(ctx.app).get("/orders/all").set(authFor(ctx.alice));
    expect(res.body.length).toBe(1);
    expect(res.body.every((o) => o.user === ctx.alice.id)).toBe(true);
  });
});
