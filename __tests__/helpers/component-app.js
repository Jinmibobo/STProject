// __tests__/helpers/component-app.js
// Builds the real Express app on top of the fake store and seeds a fixed
// cast of users, returning ready-made auth headers for each.
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const fake = require("./fake-store");
const { createApp } = require("../../app");
const metrics = require("../../instrumentation/metrics");
const audit = require("../../instrumentation/audit");
const invariants = require("../../instrumentation/invariants");

const PASSWORD = "12345";
const HASH = bcrypt.hashSync(PASSWORD, 4); // low cost: test speed only

const tokenFor = (user) => jwt.sign({ id: user.id }, process.env.API_SECRET, { expiresIn: 86400 });
const authFor = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

const seedUser = async (fields) => {
  const u = new fake.User({ password: HASH, address: "Somewhere 10", ...fields });
  await u.save();
  return u;
};

const seedOrder = async (owner, fields = {}) => {
  const o = new fake.Order({ type: "Box1", description: "{Test Order}", ...fields, user: owner ? owner._id : undefined });
  await o.save();
  return o;
};

/** Fresh app + store + cast for each test. */
const setup = async () => {
  fake.reset();
  metrics.reset();
  audit.reset();
  invariants.reset();
  const admin = await seedUser({ name: "Admin", email: "admin@test.com", role: "Admin" });
  const admin2 = await seedUser({ name: "Admin2", email: "admin2@test.com", role: "Admin" });
  const alice = await seedUser({ name: "Alice", email: "alice@test.com", role: "User" });
  const bob = await seedUser({ name: "Bob", email: "bob@test.com", role: "User" });
  return { app: createApp(), admin, admin2, alice, bob };
};

module.exports = { fake, setup, seedUser, seedOrder, tokenFor, authFor, PASSWORD, HASH };
