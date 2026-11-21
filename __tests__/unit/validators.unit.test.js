// Unit tests for the email rule (requirements FR2, DR1).
// Technique: equivalence partitioning + boundary values. Each row names the
// partition it represents so the table doubles as test documentation.
const { isValidEmail } = require("../../utils/validators");

describe("isValidEmail [FR2] - equivalence partitions", () => {
  it.each([
    // [partition, input]
    ["V1 typical address", "alice@test.com"],
    ["V2 sub-domain", "a.b@mail.ed.ac.uk"],
    ["V3 plus tag", "alice+orders@test.com"],
    ["V4 minimal length (a@b.c)", "a@b.c"],
    ["V5 upper case", "ALICE@TEST.COM"],
    ["V6 digits / hyphen in domain", "u1@my-shop2.io"]
  ])("accepts %s: %s", (_p, input) => {
    expect(isValidEmail(input)).toBe(true);
  });

  it.each([
    ["I1 empty string", ""],
    ["I2 no @", "alicetest.com"],
    ["I3 no dot in domain", "alice@test"],
    ["I4 nothing before @", "@test.com"],
    ["I5 nothing after final dot", "alice@test."],
    ["I6 whitespace inside", "ali ce@test.com"],
    ["I7 leading whitespace", " alice@test.com"],
    ["I8 two @", "a@b@test.com"],
    ["I9 below minimal length (a@.c)", "a@.c"],
    // I10/I11 added after mutation testing: removing the regex's `$` anchor
    // survived because no partition had trailing content after the TLD.
    ["I10 trailing whitespace", "alice@test.com "],
    ["I11 trailing text after a space", "alice@test.com extra"]
  ])("rejects %s: %j", (_p, input) => {
    expect(isValidEmail(input)).toBe(false);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["number", 12345],
    ["NoSQL operator object", { $ne: null }],
    ["array", ["a@b.c"]]
  ])("rejects non-string input (%s)", (_p, input) => {
    expect(isValidEmail(input)).toBe(false);
  });
});

describe("isValidEmail - accepted-but-questionable inputs (documents rule limits)", () => {
  // These are accepted by the *current* rule. They are recorded so that any
  // future tightening of the rule is a deliberate, visible change.
  it.each([
    ["consecutive dots", "a..b@test.com"],
    ["dot at local start", ".a@test.com"],
    ["very long local part (300 chars)", "a".repeat(300) + "@test.com"]
  ])("currently accepts %s", (_p, input) => {
    expect(isValidEmail(input)).toBe(true);
  });
});
