// scripts/classify-mutants.js
// Classifies every mutant Stryker did NOT kill, using hand-written rules
// that were each justified by inspecting the mutant (see docs/test-results.md),
// and reports raw and adjusted mutation scores.
//
// Usage: node scripts/classify-mutants.js [reports/mutation/mutation.json]
const fs = require("fs");

const file = process.argv[2] || "reports/mutation/mutation.json";
const report = JSON.parse(fs.readFileSync(file, "utf8"));

// Categories
//  EQ  equivalent: no observable behaviour can differ
//  UR  unreachable: the code path cannot execute (dead or guarded upstream)
//  DS  defect-shadowed: only distinguishable once a known defect is fixed
//  IO  integration-only: depends on real MongoDB (indexes, collection names);
//      Stryker ran the unit+component suites only
//  GAP genuine test gap: killable by a reasonable unit/component test
const RULES = [
  { cat: "EQ", why: "console.log removed (output is not part of the contract)", test: (m, line) => /console\.log/.test(line) && m.mutatorName === "CallExpression" },
  { cat: "EQ", why: "dotenv re-load removed (env already loaded by app/test setup)", test: (m, line) => /require\('dotenv'\)\.config/.test(line) },
  { cat: "EQ", why: "first `required` on email is overridden by a duplicate key on line 16 (code smell)", test: (m, line, f, l) => f === "models/user.js" && l === 12 },
  { cat: "EQ", why: "`required` on a field that has a default value", test: (m, line, f, l) => (f === "models/user.js" && l === 36) || (f === "models/order.js" && l === 9) },
  { cat: "EQ", why: "description `{}` becomes Mixed, which still stores strings", test: (m, line, f, l) => f === "models/order.js" && l === 11 },
  { cat: "EQ", why: "`ref` is unused (the code never calls populate())", test: (m, line, f, l) => f === "models/order.js" && l === 19 },
  { cat: "EQ", why: "redundant re-check: auth middleware already proved the user exists", test: (m, line, f, l) => (f === "endpoints/orders.js" && [81, 83].includes(l)) || (f === "endpoints/users.js" && [196, 197].includes(l)) },
  { cat: "EQ", why: "redundant email pre-check: the schema validator rejects the same inputs with 400 (answers the TODO in users.js)", test: (m, line, f, l) => f === "endpoints/users.js" && l === 25 },
  { cat: "UR", why: "dead duplicate GET /user/:userID route (D17)", test: (m, line, f, l) => f === "endpoints/users.js" && l >= 219 && l <= 236 },
  { cat: "UR", why: "else-branch after an existence check that cannot fail post-auth", test: (m, line, f, l) => (f === "endpoints/orders.js" && l >= 87 && l <= 89) || (f === "endpoints/users.js" && l >= 205 && l <= 207) },
  { cat: "UR", why: "catch around code that cannot throw synchronously", test: (m, line, f, l) => (f === "app.js" && l >= 27 && l <= 30) || (f === "endpoints/users.js" && l >= 103 && l <= 106) },
  { cat: "DS", why: "404 branch unreachable because of D10 (crash before null check)", test: (m, line, f, l) => f === "endpoints/orders.js" && (l === 113 || (l >= 117 && l <= 119)) },
  { cat: "DS", why: "query is already wrong (D2): the filter is dropped either way", test: (m, line, f, l) => f === "endpoints/users.js" && l === 141 },
  { cat: "DS", why: "login error branch only reachable via D20 (which throws)", test: (m, line, f, l) => f === "endpoints/users.js" && l === 56 },
  { cat: "IO", why: "unique index / collection name: only observable with real MongoDB", test: (m, line, f, l) => (f === "models/user.js" && [13, 40].includes(l)) || (f === "models/order.js" && l === 26) }
];

const counts = { killed: 0, timeout: 0, error: 0, EQ: 0, UR: 0, DS: 0, IO: 0, GAP: 0 };
const rows = [];
let total = 0;

for (const [f, fd] of Object.entries(report.files)) {
  const src = fd.source.split("\n");
  for (const m of fd.mutants) {
    total++;
    if (m.status === "Killed") { counts.killed++; continue; }
    if (m.status === "Timeout") { counts.timeout++; continue; }
    // Stryker leaves runtime/compile errors out of the score; do the same.
    if (m.status === "RuntimeError" || m.status === "CompileError") { counts.error++; total--; continue; }
    const l = m.location.start.line;
    const rule = RULES.find((r) => r.test(m, src[l - 1] || "", f, l));
    const cat = rule ? rule.cat : "GAP";
    counts[cat]++;
    rows.push({ cat, file: `${f}:${l}`, mutator: m.mutatorName, status: m.status, why: rule ? rule.why : "UNCLASSIFIED: inspect and add a test" });
  }
}

const detected = counts.killed + counts.timeout;
const pct = (n, d) => (100 * n / d).toFixed(1) + "%";
const excluded = counts.EQ + counts.UR;

console.log(`Mutants scored: ${total} (+${counts.error} invalid)  detected (killed+timeout): ${detected}`);
console.log(`Not detected: EQ=${counts.EQ} UR=${counts.UR} DS=${counts.DS} IO=${counts.IO} GAP=${counts.GAP}`);
console.log(`Raw mutation score:                    ${pct(detected, total)}`);
console.log(`Adjusted (excl. equivalent+unreachable): ${pct(detected, total - excluded)}`);
console.log(`Adjusted, counting DS+IO as covered elsewhere: ${pct(detected + counts.DS + counts.IO, total - excluded)}`);
console.log("");
const byCat = {};
rows.forEach((r) => { (byCat[r.cat + " | " + r.why] = byCat[r.cat + " | " + r.why] || []).push(r.file); });
Object.entries(byCat).sort().forEach(([k, files]) => console.log(`${String(files.length).padStart(3)}  ${k}`));
