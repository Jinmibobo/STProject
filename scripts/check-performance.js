// scripts/check-performance.js
// Judges one or more Artillery JSON reports against the measurable quality
// attributes PR1-PR3 (docs/requirements.md) and prints a PASS/FAIL table.
//
// Usage:
//   node scripts/check-performance.js performance.json
//   node scripts/check-performance.js run1.json run2.json run3.json   # repeated runs
//
// With several runs it also reports the spread of each p95 across runs
// (mean, standard deviation, min-max), because a single run's percentile
// is itself a noisy estimate.
const fs = require("fs");

const TARGETS = [
  { req: "PR1", ep: "GET /", p95: 100 },
  { req: "PR2", ep: "POST /order", p95: 500 },
  { req: "PR2", ep: "GET /orders/all", p95: 500 },
  { req: "PR2", ep: "GET /order/:id", p95: 500 },
  { req: "PR2", ep: "PUT /order", p95: 500 },
  { req: "PR2", ep: "DELETE /order/:id", p95: 500 },
  { req: "PR3", ep: "POST /login", p95: 1000 }
];

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: node scripts/check-performance.js <artillery.json> [more.json ...]");
  process.exit(2);
}

const runs = files.map((f) => {
  const agg = JSON.parse(fs.readFileSync(f, "utf8")).aggregate;
  const s = agg.summaries || {};
  const c = agg.counters || {};
  const endpoint = (name) => {
    const lat = s[`plugins.metrics-by-endpoint.response_time.${name}`];
    const codes = {};
    Object.keys(c).forEach((k) => {
      const m = k.match(new RegExp(`^plugins\\.metrics-by-endpoint\\.${name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\.codes\\.(\\d+)$`));
      if (m) codes[m[1]] = c[k];
    });
    return { lat, codes };
  };
  const allCodes = {};
  Object.keys(c).forEach((k) => { const m = k.match(/^http\.codes\.(\d+)$/); if (m) allCodes[m[1]] = c[k]; });
  return {
    file: f, endpoint, allCodes,
    requests: c["http.requests"] || 0,
    vusersFailed: c["vusers.failed"] || 0,
    vusersCreated: c["vusers.created"] || 0,
    errors: Object.fromEntries(Object.entries(c).filter(([k]) => k.startsWith("errors.")))
  };
});

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => (a.length < 2 ? 0 : Math.sqrt(a.reduce((x, y) => x + (y - mean(a)) ** 2, 0) / (a.length - 1)));
const fmt = (n) => (n === undefined || n === null ? "-" : Number(n).toFixed(1));

let allPass = true;
console.log(`Runs: ${files.length}\n`);
console.log("Req  Endpoint             n(run1)  p50    p95    p99    target  5xx  non-2xx  Verdict");
console.log("---  -------------------  -------  -----  -----  -----  ------  ---  -------  -------");
const spreads = [];
TARGETS.forEach((t) => {
  const per = runs.map((r) => r.endpoint(t.ep));
  const first = per[0];
  if (!first.lat) {
    console.log(`${t.req}  ${t.ep.padEnd(19)}  no data (endpoint never called; check the profile)`);
    allPass = false;
    return;
  }
  const p95s = per.filter((p) => p.lat).map((p) => p.lat.p95);
  const worstP95 = Math.max(...p95s);
  const codes = per.reduce((acc, p) => { Object.entries(p.codes).forEach(([k, v]) => { acc[k] = (acc[k] || 0) + v; }); return acc; }, {});
  const fivexx = Object.entries(codes).filter(([k]) => k >= "500").reduce((x, [, v]) => x + v, 0);
  const non2xx = Object.entries(codes).filter(([k]) => !k.startsWith("2")).reduce((x, [, v]) => x + v, 0);
  // Verdict: the WORST run's p95 must meet the target and there must be no 5xx.
  const pass = worstP95 < t.p95 && fivexx === 0;
  if (!pass) allPass = false;
  console.log(`${t.req}  ${t.ep.padEnd(19)}  ${String(first.lat.count).padStart(7)}  ${fmt(first.lat.p50).padStart(5)}  ${fmt(first.lat.p95).padStart(5)}  ${fmt(first.lat.p99).padStart(5)}  <${String(t.p95).padEnd(5)}  ${String(fivexx).padStart(3)}  ${String(non2xx).padStart(7)}  ${pass ? "PASS" : "FAIL"}`);
  if (runs.length > 1) spreads.push(`${t.ep.padEnd(19)} p95 over ${p95s.length} runs: mean ${fmt(mean(p95s))} ms, sd ${fmt(sd(p95s))} ms, range ${fmt(Math.min(...p95s))}-${fmt(worstP95)} ms`);
});

console.log("\nRun-level checks:");
runs.forEach((r) => {
  console.log(`  ${r.file}: ${r.requests} requests, status codes ${JSON.stringify(r.allCodes)}, virtual users failed ${r.vusersFailed}/${r.vusersCreated}${Object.keys(r.errors).length ? ", errors " + JSON.stringify(r.errors) : ""}`);
  if (r.vusersFailed > 0) allPass = false;
});
if (spreads.length) { console.log("\nVariability across runs:"); spreads.forEach((l) => console.log("  " + l)); }
console.log(`\nOVERALL: ${allPass ? "PASS" : "FAIL"}  (verdict uses the worst run's p95; any 5xx or failed virtual user fails)`);
process.exitCode = allPass ? 0 : 1;
