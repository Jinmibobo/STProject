// instrumentation/metrics.js
// In-process counters and latency samples, keyed by "METHOD route".
// Used to (a) check measurable quality attributes (latency percentiles,
// error rates) from tests and (b) see which routes a test run exercised.
const counters = {};
const latencies = {};

const inc = (name, by = 1) => {
  counters[name] = (counters[name] || 0) + by;
};

const observe = (name, ms) => {
  (latencies[name] = latencies[name] || []).push(ms);
};

// Nearest-rank percentile.
const percentile = (samples, p) => {
  if (!samples || samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
};

const summary = (name) => {
  const s = latencies[name] || [];
  return {
    count: s.length,
    p50: percentile(s, 50),
    p95: percentile(s, 95),
    max: s.length ? Math.max(...s) : null
  };
};

const snapshot = () => {
  const lat = {};
  Object.keys(latencies).forEach((k) => { lat[k] = summary(k); });
  return { counters: { ...counters }, latency: lat };
};

const reset = () => {
  Object.keys(counters).forEach((k) => delete counters[k]);
  Object.keys(latencies).forEach((k) => delete latencies[k]);
};

const get = (name) => counters[name] || 0;

module.exports = { inc, observe, percentile, summary, snapshot, reset, get };
