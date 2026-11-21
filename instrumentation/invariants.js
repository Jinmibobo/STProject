// instrumentation/invariants.js
// Runtime assertions ("instrumented invariants") on API behaviour.
//
// The guard wraps res.json so every JSON response body is checked before it
// is sent. Violations are counted, logged and kept for inspection; with
// INVARIANTS_STRICT=true they also throw, which makes any test that triggers
// one fail loudly.
//
// Current invariants:
//   INV-1  No response body contains a `password` field (requirement SR6).
//   INV-2  Every order returned by the API has an owning user (DR2).
//   INV-3  Every error response (4xx/5xx) has a JSON `message` (QR1).
const logger = require("./logger");
const metrics = require("./metrics");

let violations = [];

const containsKey = (value, key, depth = 0) => {
  if (value === null || typeof value !== "object" || depth > 6) return false;
  if (Array.isArray(value)) return value.some((v) => containsKey(v, key, depth + 1));
  return Object.keys(value).some((k) => k === key || containsKey(value[k], key, depth + 1));
};

const toPlain = (body) => {
  try {
    return JSON.parse(JSON.stringify(body));
  } catch (e) {
    return body;
  }
};

const looksLikeOrder = (o) =>
  o && typeof o === "object" && ("type" in o) && ["Box1", "Box2"].includes(o.type) && !("email" in o);

const violate = (id, req, detail) => {
  const v = { id, method: req.method, path: req.originalUrl, requestId: req.requestId, detail };
  violations.push(v);
  metrics.inc(`invariant.${id}`);
  logger.warn("invariant.violation", v);
  if (process.env.INVARIANTS_STRICT === "true") {
    throw new Error(`Invariant ${id} violated on ${req.method} ${req.originalUrl}: ${detail}`);
  }
};

const check = (req, statusCode, body) => {
  const plain = toPlain(body);

  if (containsKey(plain, "password")) {
    violate("INV-1", req, "response body exposes a password field");
  }

  const orders = Array.isArray(plain) ? plain : [plain];
  if (req.originalUrl.startsWith("/order") && statusCode < 300) {
    orders.filter(looksLikeOrder).forEach((o) => {
      if (!o.user) violate("INV-2", req, `order ${o._id} has no owning user`);
    });
  }

  if (statusCode >= 400 && !(plain && typeof plain.message === "string")) {
    violate("INV-3", req, `error response ${statusCode} has no message`);
  }
};

const invariantGuard = () => (req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    check(req, res.statusCode, body);
    return originalJson(body);
  };
  // res.send with an object routes through res.json in Express 4, so it is
  // covered; res.sendStatus() is checked here because it bypasses res.json.
  const originalSendStatus = res.sendStatus.bind(res);
  res.sendStatus = (code) => {
    if (code >= 400) violate("INV-3", req, `error response ${code} has no message`);
    return originalSendStatus(code);
  };
  next();
};

module.exports = {
  invariantGuard,
  violations: () => [...violations],
  reset: () => { violations = []; },
  _check: check
};
