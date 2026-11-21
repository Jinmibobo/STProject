// scripts/bench-instrumentation.js
// Measures the per-request CPU cost of the instrumentation middleware
// (request tracer + invariant guard) in isolation, with logging silenced.
// Usage: LOG_LEVEL=silent node scripts/bench-instrumentation.js
const { EventEmitter } = require("events");
const { requestTracer } = require("../instrumentation/request-tracer");
const { invariantGuard } = require("../instrumentation/invariants");
const metrics = require("../instrumentation/metrics");

process.env.LOG_LEVEL = process.env.LOG_LEVEL || "silent";
const N = 50000;
const body = Array.from({ length: 20 }, (_, i) => ({ _id: String(i), type: "Box1", user: "u", description: "x" }));

const fakeRes = () => {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.setHeader = () => {};
  res.json = () => res;
  res.sendStatus = () => res;
  return res;
};

const run = (instrumented) => {
  const tracer = requestTracer(); const guard = invariantGuard();
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) {
    const req = { method: "GET", headers: {}, originalUrl: "/orders/all", route: { path: "/orders/all" } };
    const res = fakeRes();
    if (instrumented) { tracer(req, res, () => {}); guard(req, res, () => {}); }
    res.json(body);
    res.emit("finish");
  }
  return Number(process.hrtime.bigint() - t0) / 1e3 / N; // µs per request
};

run(true); run(false); metrics.reset(); // warm-up
const bare = run(false);
const inst = run(true);
console.log(JSON.stringify({
  requests: N, responseItems: body.length,
  bareMicros: +bare.toFixed(2), instrumentedMicros: +inst.toFixed(2),
  overheadMicrosPerRequest: +(inst - bare).toFixed(2)
}));
