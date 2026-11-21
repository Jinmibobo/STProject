// app.js
// Builds the Express application without connecting to the database or
// listening on a port. Separating this from server.js lets tests drive the
// real routing/middleware stack in-process (e.g. with supertest) while
// replacing the persistence layer with mocks or an in-memory database.
const express = require("express");

const { requestTracer } = require("./instrumentation/request-tracer");
const { invariantGuard } = require("./instrumentation/invariants");
const metrics = require("./instrumentation/metrics");

const createApp = () => {
  const app = express();
  app.use(express.json());

  // Instrumentation: request id + latency + structured access log, and
  // runtime checks on every JSON response body.
  app.use(requestTracer());
  app.use(invariantGuard());

  require("./endpoints/users")(app);
  require("./endpoints/orders")(app);

  app.get("/", async (req, res) => {
    try {
      return res.status(200).json({ "message": "OK" });
    } catch (err) {
      console.log(err);
      return res.status(400).json({
        "message": "Bad Request."
      });
    }
  });

  // Diagnostic endpoint, only exposed when explicitly enabled (never in production).
  if (process.env.METRICS_ENABLED === "true") {
    app.get("/__diagnostics/metrics", (req, res) => res.status(200).json(metrics.snapshot()));
  }

  return app;
};

module.exports = { createApp };
