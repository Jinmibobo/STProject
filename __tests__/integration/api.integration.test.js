// Integration tests: real Express app + real Mongoose + real MongoDB
// (mongodb-memory-server, or TEST_DB_URI if set).
//
// These target behaviour the component-level fake CANNOT reproduce
// faithfully: unique indexes, query-operator casting, concurrency and
// cross-collection effects (DR1, DR3, SR8, FR11, D2).
//
// Run with: npm run test:integration
// NOTE: tests marked .failing record defects first PREDICTED from code
// review and the Mongoose 6 source. All four were confirmed against a real
// MongoDB (docs/evidence/integration-run.txt). A "should have failed" report
// from Jest means a defect has been fixed: remove the marker.
const mongoose = require("mongoose");
const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const { User } = require("../../models/user");
const { Order } = require("../../models/order");
const { createApp } = require("../../app");

let mongod = null;
let app;

beforeAll(async () => {
  mongoose.set("strictQuery", true);
  let uri = process.env.TEST_DB_URI;
  if (!uri) {
    const { MongoMemoryServer } = require("mongodb-memory-server");
    mongod = await MongoMemoryServer.create();
    uri = mongod.getUri("st-integration");
  }
  await mongoose.connect(uri);
  await User.init(); // make sure the unique email index exists
  app = createApp();
});

afterEach(async () => {
  await User.deleteMany({});
  await Order.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

const seed = async (email, role = "User") =>
  User.create({ name: email, email, role, address: "A", password: bcrypt.hashSync("12345", 4) });
const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ id: u.id }, process.env.API_SECRET, { expiresIn: 86400 })}` });

describe("Persistence round trip [FR5, FR6, FR11]", () => {
  it("an order placed through the API is stored with its owner and timestamps", async () => {
    const alice = await seed("alice@test.com");
    const res = await request(app).post("/order").set(auth(alice)).send({ type: "Box2" });
    expect(res.status).toBe(201);
    const stored = await Order.findById(res.body._id).lean();
    expect(String(stored.user)).toBe(alice.id);
    expect(stored.createdAt).toBeInstanceOf(Date);
  });

  it("updatedAt advances on update in the real database [FR11]", async () => {
    const alice = await seed("alice@test.com");
    const created = await request(app).post("/order").set(auth(alice)).send({ type: "Box1" });
    await new Promise((r) => setTimeout(r, 10));
    const updated = await request(app).put("/order").set(auth(alice)).send({ _id: created.body._id, type: "Box2" });
    expect(new Date(updated.body.updatedAt) > new Date(created.body.updatedAt)).toBe(true);
    expect(updated.body.createdAt).toBe(created.body.createdAt);
  });
});

describe("Unique email under concurrency [DR1]", () => {
  it("two simultaneous registrations with one email store exactly one user", async () => {
    const body = { name: "C", email: "carol@test.com", password: "p", address: "a" };
    const results = await Promise.all([
      request(app).post("/register").send(body),
      request(app).post("/register").send(body)
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(201);
    expect(statuses[1]).toBeGreaterThanOrEqual(400);
    expect(await User.countDocuments({ email: "carol@test.com" })).toBe(1);
  });
});

describe("Query-operator injection [SR8]", () => {
  // Defect D15 (predicted, confirmed against MongoDB): the login handler passes req.body.email straight
  // into findOne, so {"$ne": null} matches the first user in the collection.
  // An attacker who knows (or guesses) any user's password can log in
  // without knowing that user's email.
  it.failing("login rejects a non-string email instead of evaluating it as a query [SR8, D15]", async () => {
    await seed("victim@test.com");
    const res = await request(app).post("/login").send({ email: { $ne: null }, password: "12345" });
    expect(res.status).toBe(400);
  });

  // Added in LO3: fuzzing found that {email: []} kills the login request at
  // component level (fake store -> lookup error -> D20). This checks what REAL
  // Mongoose does with an array: if it casts the array to a query, login gets
  // an answer (404) and the fake was too strict; if it errors, D20 fires.
  // RESULT (run on local MongoDB): passes, so real Mongoose casts the array and
  // answers 404. The fuzz finding was a fake-store false positive; the fake now
  // casts arrays to $in too.
  it("login with an array email gets an answer [RR3, fuzz finding]", async () => {
    await seed("alice@test.com");
    const res = await request(app).post("/login").send({ email: [], password: "12345" })
      .timeout(2000).catch(() => ({ status: "NO_RESPONSE" }));
    expect(res.status).not.toBe("NO_RESPONSE");
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  it("register rejects an operator object as email", async () => {
    const res = await request(app).post("/register").send({ name: "x", email: { $gt: "" }, password: "p", address: "a" });
    expect(res.status).toBe(400);
  });
});

describe("Real-database confirmations of component-level findings", () => {
  // D2 confirmed against real Mongoose strictQuery behaviour.
  it.failing("GET /user/:id returns the requested user [FR7, D2]", async () => {
    const admin = await seed("admin@test.com", "Admin");
    const bob = await seed("bob@test.com");
    const res = await request(app).get(`/user/${bob.id}`).set(auth(admin));
    expect(res.body._id).toBe(bob.id);
  });

  // D11 confirmed: findByIdAndUpdate without runValidators stores an invalid enum.
  it.failing("an invalid box type cannot be persisted via update [RR5, D11]", async () => {
    const alice = await seed("alice@test.com");
    const o = await Order.create({ type: "Box1", user: alice._id });
    await request(app).put("/order").set(auth(alice)).send({ _id: o.id, type: "Box3" });
    expect((await Order.findById(o.id).lean()).type).toBe("Box1");
  });

  // Requirement ambiguity A2 / D16 (predicted, confirmed against MongoDB): deleting a user leaves their
  // orders behind with a dangling owner reference.
  it.failing("deleting a user leaves no orphaned orders [DR3, A2, D16]", async () => {
    const admin = await seed("admin@test.com", "Admin");
    const bob = await seed("bob@test.com");
    await Order.create({ type: "Box1", user: bob._id });
    await request(app).delete(`/user/${bob.id}`).set(auth(admin));
    expect(await Order.countDocuments({ user: bob._id })).toBe(0);
  });
});
