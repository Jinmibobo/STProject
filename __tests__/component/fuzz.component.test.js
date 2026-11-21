// Grammar-free fuzzing of every endpoint with fast-check (RR2, RR3, SR8, QR1).
//
// Generates arbitrary JSON bodies: missing fields, wrong types (numbers,
// arrays, nested objects, null), NoSQL-operator-shaped objects, very long
// strings and unicode, plus arbitrary path ids. Properties checked for
// EVERY generated request:
//   P1  the server answers (no hang, no escaped exception)
//   P2  the status is never 5xx
//   P3  an error answer carries a non-empty JSON message (401 excluded: D14)
//   P4  no response exposes a password hash (INV-1; excluded while D1 open)
//
// The run is seeded so failures are reproducible; set FUZZ_RUNS to go wider.
// Failing properties are reported with fast-check's *shrunk* counterexample,
// i.e. the smallest input that still breaks the property.
const fc = require("fast-check");
const request = require("supertest");
const { fake, setup, seedOrder, authFor } = require("../helpers/component-app");

const SEED = 20261121;
jest.setTimeout(120000);
const RUNS = Number(process.env.FUZZ_RUNS || 150);

let ctx; let order;
beforeAll(() => fake.install());
beforeEach(async () => { ctx = await setup(); order = await seedOrder(ctx.alice); });

// ---- generators -----------------------------------------------------------
const nastyString = fc.oneof(
  fc.string(), fc.string({ unit: "grapheme", maxLength: 40 }),
  fc.constantFrom("", " ", "null", "undefined", "Box1", "Box3", "Admin", "a@b.c", "{\"$ne\":null}", "x".repeat(5000))
);
const operatorObject = fc.dictionary(fc.constantFrom("$ne", "$gt", "$regex", "$where", "$exists"), fc.oneof(fc.constant(null), fc.string(), fc.boolean()), { minKeys: 1, maxKeys: 2 });
const anyValue = fc.oneof(
  { weight: 3, arbitrary: nastyString },
  fc.integer(), fc.double(), fc.boolean(), fc.constant(null),
  fc.array(fc.string(), { maxLength: 3 }), operatorObject
);
const fieldNames = ["name", "email", "password", "address", "role", "type", "description", "user", "_id"];
const body = fc.dictionary(fc.constantFrom(...fieldNames), anyValue, { maxKeys: 6 });
const pathId = fc.oneof(fc.constant("ORDER"), fc.string({ unit: fc.constantFrom(..."0123456789abcdef"), minLength: 24, maxLength: 24 }), fc.string({ minLength: 1, maxLength: 30 }).map(encodeURIComponent)); // "" would hit no route at all (D13 territory)

const ENDPOINTS = [
  { m: "post", p: () => "/register", auth: null },
  { m: "post", p: () => "/login", auth: null },
  { m: "put", p: () => "/me", auth: "alice" },
  { m: "post", p: () => "/order", auth: "alice" },
  { m: "put", p: () => "/order", auth: "alice" },
  { m: "get", p: (id) => `/order/${id}`, auth: "alice" },
  { m: "delete", p: (id) => `/order/${id}`, auth: "alice" },
  { m: "get", p: (id) => `/orders/user/${id}`, auth: "admin" },
  { m: "delete", p: (id) => `/user/${id}`, auth: "admin" }
];

// Send one generated request and evaluate the properties.
const fire = async (ep, b, id) => {
  fake.escapedErrors.length = 0;
  const realId = id === "ORDER" ? order.id : id;
  let r = request(ctx.app)[ep.m](ep.p(realId)).timeout(400);
  if (ep.auth) r = r.set(authFor(ctx[ep.auth]));
  if (ep.m !== "get" && ep.m !== "delete") r = r.send(b);
  const res = await r.catch((e) => ({ status: "NO_RESPONSE", error: e.message }));
  return res;
};

const answered = (res) => typeof res.status === "number" && fake.escapedErrors.length === 0;

// Endpoints whose fuzzing is known to hit an open defect are excluded from the
// property that defect breaks (tests below pin the defect instead).
// Set FUZZ_STRICT=true to switch the exclusion off and see the counterexample.
const KNOWN_CRASHERS = process.env.FUZZ_STRICT === "true" ? [] : ["post /login"]; // D5

describe("Fuzzing: arbitrary bodies and ids against every endpoint", () => {
  ENDPOINTS.forEach((ep) => {
    const key = `${ep.m} ${ep.p(":id")}`;
    const skipP1 = KNOWN_CRASHERS.includes(key);

    it(`${key}: P1 answers, P2 never 5xx, P3 errors carry a message`, async () => {
      await fc.assert(
        fc.asyncProperty(body, pathId, async (b, id) => {
          const res = await fire(ep, b, id);
          if (skipP1 && !answered(res)) return true; // tracked by D5 test below
          if (!answered(res)) return false;                               // P1
          if (res.status >= 500) return false;                            // P2
          if (res.status >= 400 && res.status !== 401) {                  // P3
            if (!(res.body && typeof res.body.message === "string" && res.body.message.length)) return false;
          }
          return true;
        }),
        { seed: SEED, numRuns: RUNS }
      );
    });
  });

  // Targeted property: a REAL email with a fuzzed password. Marked failing
  // because of D5; the shrunk counterexample fast-check reports is kept in
  // docs/evidence/fuzz-login-counterexample.txt.
  it.failing("POST /login answers 4xx for ANY non-matching password value [RR3, D5]", async () => {
    await fc.assert(
      fc.asyncProperty(anyValue, async (pw) => {
        fc.pre(pw !== "12345");
        const res = await fire(ENDPOINTS[1], { email: "alice@test.com", password: pw }, null);
        return answered(res) && res.status >= 400 && res.status < 500;
      }),
      { seed: SEED, numRuns: RUNS }
    );
  });

  // Regression pins for the two minimal counterexamples the fuzzer produced.
  // Was a "finding" against the old fake. The integration suite showed real
  // Mongoose answers 404 (the array is cast to $in), so the FAKE was wrong,
  // not the API. Kept as a regression test for the corrected fake.
  it("POST /login {email: []} answers 404 (fake now matches real Mongoose)", async () => {
    const res = await fire(ENDPOINTS[1], { email: [], password: "12345" }, null);
    expect(answered(res)).toBe(true);
    expect(res.status).toBe(404);
  });

  it.failing("POST /login with a numeric password answers 4xx [RR3, D5 widened]", async () => {
    const res = await fire(ENDPOINTS[1], { email: "alice@test.com", password: 0 }, null);
    expect(answered(res)).toBe(true);
  });
});
