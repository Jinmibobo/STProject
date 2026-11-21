// instrumentation/audit.js
// Timestamped audit trail for security- and business-relevant events
// (logins, access denials, order lifecycle, user deletion).
//
// Events are kept in a bounded in-memory ring buffer (inspectable by tests)
// and also written to the structured log. This lets tests check properties
// such as "every created order is either still present or has a matching
// delete event" (no lost orders) and "every 403 left an audit record".
const logger = require("./logger");
const metrics = require("./metrics");

const MAX_EVENTS = 10000;
let events = [];

const record = (type, details = {}) => {
  // Event type and timestamp are applied LAST so caller-supplied details can
  // never overwrite them. (Found by the order-conservation property test: an
  // order's own `type: "Box1"` field used to clobber the event type.)
  const event = { ...details, ts: new Date().toISOString(), type };
  events.push(event);
  if (events.length > MAX_EVENTS) events.shift();
  metrics.inc(`audit.${type}`);
  logger.info(`audit.${type}`, details);
  return event;
};

const all = () => [...events];
const ofType = (type) => events.filter((e) => e.type === type);
const reset = () => { events = []; };

module.exports = { record, all, ofType, reset };
