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
  it.each(TABLE)("[%s] %s %# as %s -> %i", async (_req, method, path, body, actor, expected) => {
    let r = request(ctx.app)[method](path()).set(actorHeaders(actor));
    if (body) r = r.send(body());
    const res = await r;
    expect(res.status).toBe(expected);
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

  it("/orders/all never returns another user's orders [SR4]", async () => {
    await seedOrder(ctx.bob);
    const res = await request(ctx.app).get("/orders/all").set(authFor(ctx.alice));
    expect(res.body.length).toBe(1);
    expect(res.body.every((o) => o.user === ctx.alice.id)).toBe(true);
  });
});
