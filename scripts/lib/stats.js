// scripts/lib/stats.js
// Small, dependency-free statistics helpers used by the LO4 evaluation scripts.

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

const sd = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1));
};

// Two-sided 95% Student-t critical values for small samples (df = n - 1).
const T95 = { 1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
  12: 2.179, 15: 2.131, 20: 2.086, 25: 2.06, 30: 2.042, 40: 2.021, 60: 2.0, 120: 1.98 };
const tCrit = (df) => {
  if (df <= 0) return NaN;
  const keys = Object.keys(T95).map(Number).sort((a, b) => a - b);
  const k = keys.filter((x) => x <= df).pop() || 1; // conservative: next lower df
  return df > 120 ? 1.96 : T95[k];
};

/** 95% confidence interval for a mean (t distribution). */
const meanCI = (a) => {
  const m = mean(a); const h = tCrit(a.length - 1) * sd(a) / Math.sqrt(a.length);
  return { mean: m, lo: m - h, hi: m + h, n: a.length };
};

/** Wilson score 95% interval for a binomial proportion k/n. */
const wilson = (k, n, z = 1.96) => {
  const p = k / n; const d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d;
  const h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return { p, lo: c - h, hi: c + h };
};

/** "Rule of three": 95% upper bound on an event's probability after 0 occurrences in n trials. */
const ruleOfThree = (n) => 3 / n;

/** Percentile bootstrap 95% CI of statistic f over samples a (seeded for reproducibility). */
const bootstrap = (a, f, iterations = 5000, seed = 42) => {
  let s = seed;
  const rand = () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; };
  const stats = [];
  for (let i = 0; i < iterations; i++) {
    const sample = a.map(() => a[Math.floor(rand() * a.length)]);
    stats.push(f(sample));
  }
  stats.sort((x, y) => x - y);
  return { lo: stats[Math.floor(0.025 * iterations)], hi: stats[Math.floor(0.975 * iterations)] };
};

/**
 * Chapman's bias-corrected Lincoln-Petersen capture-recapture estimate of the
 * total population (here: defects) from two detection "samples".
 *   n1, n2 = defects found by method A and B; m = found by both.
 */
const chapman = (n1, n2, m) => {
  const N = ((n1 + 1) * (n2 + 1)) / (m + 1) - 1;
  const v = ((n1 + 1) * (n2 + 1) * (n1 - m) * (n2 - m)) / ((m + 1) ** 2 * (m + 2));
  const observed = n1 + n2 - m;
  return { N, sd: Math.sqrt(v), lo: Math.max(observed, N - 1.96 * Math.sqrt(v)), hi: N + 1.96 * Math.sqrt(v), observed };
};

module.exports = { mean, sd, meanCI, wilson, ruleOfThree, bootstrap, chapman, tCrit };
