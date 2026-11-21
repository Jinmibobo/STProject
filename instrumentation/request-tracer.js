// instrumentation/request-tracer.js
// Express middleware: gives every request an id (echoed as X-Request-Id),
// times it with a monotonic clock and records one structured access-log line
// plus metrics when the response finishes.
const crypto = require("crypto");
const logger = require("./logger");
const metrics = require("./metrics");
const audit = require("./audit");

const requestTracer = () => (req, res, next) => {
  const start = process.hrtime.bigint();
  req.requestId = req.headers["x-request-id"] || crypto.randomUUID();
  res.setHeader("X-Request-Id", req.requestId);

  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    // Use the matched route pattern (e.g. /order/:orderID) so metrics group
    // by endpoint rather than by individual id.
    const route = req.route ? req.route.path : "UNMATCHED";
    const key = `${req.method} ${route}`;

    metrics.inc("http.requests");
    metrics.inc(`http.status.${res.statusCode}`);
    metrics.inc(`route.${key}`);
    metrics.observe(key, ms);

    // Every authorisation refusal leaves an audit record, whichever handler produced it.
    if (res.statusCode === 401 || res.statusCode === 403) {
      audit.record("access.denied", {
        status: res.statusCode, method: req.method, route,
        userId: req.user ? req.user.id : undefined, requestId: req.requestId
      });
    }

    logger.info("http.request", {
      requestId: req.requestId,
      method: req.method,
      route,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Math.round(ms * 100) / 100,
      userId: req.user ? req.user.id : undefined,
      role: req.user ? req.user.role : undefined
    });
  });

  next();
};

module.exports = { requestTracer };
