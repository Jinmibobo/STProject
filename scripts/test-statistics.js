// scripts/test-statistics.js
// Statistical summary of the testing process for LO4. Reads the evidence
// files and prints interval estimates rather than bare point values.
//
//   node scripts/test-statistics.js [repeat-runs=N passed]
const fs = require("fs");
const path = require("path");
const { wilson, ruleOfThree, chapman } = require("./lib/stats");

const ev = (f) => path.join(__dirname, "..", "docs", "evidence", f);
const pct = (x) => (100 * x).toFixed(1) + "%";

// 1. Mutation score as an estimate of fault-detection probability.
const rep = JSON.parse(fs.readFileSync(ev("mutation/after.json"), "utf8"));
let total = 0; let detected = 0;
Object.values(rep.files).forEach((f) => f.mutants.forEach((m) => {
  if (m.status === "RuntimeError" || m.status === "CompileError") return;
  total++; if (m.status === "Killed" || m.status === "Timeout") detected++;
}));
const cls = fs.readFileSync(ev("mutation/classification.txt"), "utf8");
const eqUr = ["EQ", "UR"].map((k) => Number((cls.match(new RegExp(`${k}=(\\d+)`)) || [0, 0])[1])).reduce((a, b) => a + b, 0);
const raw = wilson(detected, total); const adj = wilson(detected, total - eqUr);
console.log("1. Mutation score (Wilson 95% CI)");
console.log(`   raw      ${detected}/${total} = ${pct(raw.p)}  [${pct(raw.lo)}, ${pct(raw.hi)}]`);
console.log(`   adjusted ${detected}/${total - eqUr} = ${pct(adj.p)}  [${pct(adj.lo)}, ${pct(adj.hi)}]  (equivalent + unreachable removed)`);

// 2. Fuzzing: zero property violations (outside known defects) in N cases.
const fuzzCases = 9 * 150;
console.log("\n2. Fuzzing (rule of three, 95% upper bound on per-request violation rate under the generator's distribution)");
console.log(`   0 violations in ${fuzzCases} requests (login P1 excluded: known D5)  -> < ${pct(ruleOfThree(fuzzCases))} overall; 0 in 150 per endpoint -> < ${pct(ruleOfThree(150))} per endpoint`);

// 3. Flakiness: repeated full runs with zero failures.
const reps = Number(process.argv[2] || 0);
if (reps) {
  console.log("\n3. Flakiness (rule of three)");
  console.log(`   ${reps} consecutive green runs of the unit+component suite -> P(flaky failure per run) < ${pct(ruleOfThree(reps))}`);
}

// 4. Capture-recapture estimate of the total number of functional defects.
const dm = JSON.parse(fs.readFileSync(ev("detection-matrix.json"), "utf8")).defects;
const ds = Object.values(dm);
const n1 = ds.filter((d) => d.A).length; const n2 = ds.filter((d) => d.B).length;
const m = ds.filter((d) => d.A && d.B).length;
const c = chapman(n1, n2, m);
console.log("\n4. Capture-recapture (Chapman estimator), A = specification-based tests, B = generic oracles");
console.log(`   A found ${n1}, B found ${n2}, both ${m}; distinct observed ${c.observed}`);
console.log(`   estimated total ${c.N.toFixed(1)} (sd ${c.sd.toFixed(1)}), 95% interval [${c.lo.toFixed(0)}, ${c.hi.toFixed(0)}]`);
console.log(`   -> estimated undetected functional defects: ${Math.max(0, c.N - c.observed).toFixed(0)} (interval 0 to ${Math.max(0, c.hi - c.observed).toFixed(0)})`);
console.log("   Assumes the two families detect independently. They do not (A finds semantic faults, B finds crash/contract faults),");
console.log("   which shrinks the overlap and biases the estimate UPWARDS; read it as a pessimistic bound, not a forecast.");
