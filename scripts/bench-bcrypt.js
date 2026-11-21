// scripts/bench-bcrypt.js
// Measures the synchronous bcrypt cost behind defect D22 and turns it into a
// capacity prediction with a confidence interval (LO4).
//
// Each new user in the load profiles costs one hashSync (register, cost 8)
// plus one compareSync (login). Both block Node's only thread, so the
// server cannot complete more than   1000 / (t_hash + t_compare)   new users
// per second, however fast everything else is.
//
//   node scripts/bench-bcrypt.js [samples=200]
const bcrypt = require("bcrypt");
const { meanCI, bootstrap, mean } = require("./lib/stats");

const N = Number(process.argv[2] || 200);
const time = (fn) => { const t = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t) / 1e6; };

for (let i = 0; i < 10; i++) bcrypt.compareSync("12345", bcrypt.hashSync("12345", 8)); // warm-up

const hashMs = []; const compareMs = [];
const stored = bcrypt.hashSync("12345", 8);
for (let i = 0; i < N; i++) {
  hashMs.push(time(() => bcrypt.hashSync("12345", 8)));
  compareMs.push(time(() => bcrypt.compareSync("12345", stored)));
}

const h = meanCI(hashMs); const c = meanCI(compareMs);
const pairs = hashMs.map((x, i) => x + compareMs[i]);
const capacity = (a) => 1000 / mean(a);
const capCI = bootstrap(pairs, capacity);

const f = (x) => x.toFixed(2);
console.log(`bcrypt cost 8, ${N} samples each (${process.platform}/${process.arch}, node ${process.version})`);
console.log(`hashSync    mean ${f(h.mean)} ms  95% CI [${f(h.lo)}, ${f(h.hi)}]`);
console.log(`compareSync mean ${f(c.mean)} ms  95% CI [${f(c.lo)}, ${f(c.hi)}]`);
console.log(`Predicted ceiling (event loop fully busy with bcrypt): ${capacity(pairs).toFixed(1)} new users/s  95% bootstrap CI [${capCI.lo.toFixed(1)}, ${capCI.hi.toFixed(1)}]`);
console.log("Compare with the knee observed in the stress ramp (docs/evidence/stress-knee.txt).");
