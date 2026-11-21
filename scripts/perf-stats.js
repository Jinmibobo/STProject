// scripts/perf-stats.js
// Statistical evaluation of repeated Artillery runs against PR1-PR3 (LO4).
//
//   node scripts/perf-stats.js performance-run1.json performance-run2.json performance-run3.json
//
// For each endpoint it reports:
//  * between-run variation of the overall p95 (mean, sd, coefficient of variation)
//  * a 95% confidence interval for the steady-state p95, using every 10-second
//    reporting period (warm-up periods dropped) as one observation
//  * the number of requests whose latency could have exceeded the target:
//    if no period's MAX latency reached the target, then 0 of N requests
//    exceeded it, and the rule of three gives a 95% upper bound of 3/N on
//    the per-request probability of missing the target
//  * headroom = target / worst observed p95
const fs = require("fs");
const { mean, sd, meanCI, ruleOfThree } = require("./lib/stats");

const TARGETS = { "GET /": 100, "POST /order": 500, "GET /orders/all": 500, "GET /order/:id": 500,
  "PUT /order": 500, "DELETE /order/:id": 500, "POST /login": 1000 };
const REQ = { "GET /": "PR1", "POST /login": "PR3" };
const MIN_COUNT = 20; // ignore thin periods (warm-up, tail)

const files = process.argv.slice(2);
if (!files.length) { console.error("usage: node scripts/perf-stats.js run1.json [run2.json ...]"); process.exit(2); }
const runs = files.map((f) => JSON.parse(fs.readFileSync(f, "utf8")));

const fmt = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? "-" : Number(x).toFixed(d));
console.log(`Runs: ${files.length}  (steady-state periods: 10-s windows with >= ${MIN_COUNT} samples, first window of each run dropped as warm-up)\n`);
console.log("Req  Endpoint             runs p95 (ms)          CV     periods  period-p95 mean [95% CI]   max seen  N req  P(miss target) 95% UB  headroom");
console.log("---  -------------------  ---------------------  -----  -------  -------------------------  --------  -----  --------------------  --------");

Object.entries(TARGETS).forEach(([ep, target]) => {
  const key = `plugins.metrics-by-endpoint.response_time.${ep}`;
  const runP95 = runs.map((r) => (r.aggregate.summaries[key] || {}).p95).filter((x) => x !== undefined);
  const periodP95 = []; let maxSeen = 0; let nReq = 0;
  runs.forEach((r) => {
    (r.intermediate || []).slice(1).forEach((p) => {
      const s = (p.summaries || {})[key];
      if (!s || s.count < MIN_COUNT) return;
      periodP95.push(s.p95);
    });
    const agg = r.aggregate.summaries[key];
    if (agg) { maxSeen = Math.max(maxSeen, agg.max); nReq += agg.count; }
  });
  if (!runP95.length) { console.log(`${(REQ[ep] || "PR2").padEnd(3)}  ${ep.padEnd(19)}  no data`); return; }
  const cv = runP95.length > 1 && mean(runP95) > 0 ? sd(runP95) / mean(runP95) : 0;
  const ci = periodP95.length > 1 ? meanCI(periodP95) : { mean: periodP95[0], lo: NaN, hi: NaN, n: periodP95.length };
  const missUB = maxSeen < target ? `< ${(100 * ruleOfThree(nReq)).toFixed(2)} %` : "target exceeded";
  const ciText = `${fmt(ci.mean)} [${fmt(ci.lo)}, ${fmt(ci.hi)}]`;
  console.log(`${(REQ[ep] || "PR2").padEnd(3)}  ${ep.padEnd(19)}  ${runP95.map((x) => fmt(x)).join(", ").padEnd(21)}  ${(fmt(100 * cv, 0) + "%").padStart(5)}  ${String(ci.n).padStart(7)}  ${ciText.padEnd(25)}  ${fmt(maxSeen, 0).padStart(8)}  ${String(nReq).padStart(5)}  ${missUB.padEnd(20)}  ${(fmt(target / Math.max(...runP95), 0) + "x").padStart(8)}`);
});
console.log("\nCV = between-run coefficient of variation of the per-run p95.");
console.log("P(miss target) 95% UB: rule-of-three upper bound on the chance one request exceeds its target, valid only when no request in any run did.");
