# Instrumentation (LO2.3, LO2.4)

The supplied code had no instrumentation beyond ad-hoc `console.log(error)`
calls in catch blocks. Several requirements can't be observed from outside
the API: whether an order was ever lost (DR2), whether a hash leaked on
*some* endpoint (SR6), who was refused access and when (QR3), and how
latency is distributed (PR1–PR3). Each instrument below was added for a
specific requirement and is used by at least one test.

## 1. What was added

| Instrument | File | What it records | Requirement(s) | Used by tests |
|---|---|---|---|---|
| Structured logger | `instrumentation/logger.js` | JSON lines (`ts`, `level`, `event`, fields) to stderr or `LOG_FILE`, filtered by `LOG_LEVEL`. A `capture()` sink lets tests read log records | QR3 | `unit/instrumentation`, `component/instrumentation` (tracing) |
| Request tracer (middleware) | `instrumentation/request-tracer.js` | A request id (generated, or propagated from `X-Request-Id`), monotonic-clock latency, route *pattern*, status, user and role. One access-log line per request. Every 401/403 becomes an `access.denied` audit event | QR3, SR4, PR1 | tracing, correlation, route-grouping and audit tests |
| Metrics | `instrumentation/metrics.js` | Counters (`http.status.*`, `route.*`, `audit.*`, `invariant.*`) and latency samples per route, with nearest-rank p50/p95/max | PR1–PR3, QR3 | percentile unit tests; in-process latency test; `/__diagnostics/metrics` |
| Audit trail | `instrumentation/audit.js` + 10 hooks in `endpoints/*.js` | Timestamped events: `user.registered`, `login.succeeded` / `login.failed` (with reason), `auth.token_rejected`, `auth.unknown_user`, `order.created/updated/deleted`, `user.deleted`, `access.denied` | QR3, DR2, SR2, SR4 | login audit; access-denied audit; **order-conservation property** |
| Runtime invariants | `instrumentation/invariants.js` | Wraps `res.json` / `res.sendStatus` and checks **every** response: INV-1 no `password` field; INV-2 every returned order has an owner; INV-3 every error has a JSON `message`. Violations are counted and logged, and they throw when `INVARIANTS_STRICT=true` | SR6, DR2, QR1 | invariant tests; confirms D1 and found D14 |
| Diagnostics endpoint | `app.js` | `GET /__diagnostics/metrics` returns a metrics snapshot. **Only** registered when `METRICS_ENABLED=true` | PR1–PR3 | absent-by-default and enabled tests |
| Benchmark | `scripts/bench-instrumentation.js` | Per-request CPU cost of tracer + invariant guard | (evaluates the instrumentation itself) | `docs/evidence/instrumentation-overhead.txt` |

Real access-log line from a denied update (Bob editing Alice's order), `LOG_LEVEL=info`:

```json
{"ts":"2026-11-21T22:12:43.195Z","level":"info","event":"http.request","requestId":"19f2ac78-1ef7-4e9d-a5c1-8a5847787c4f","method":"PUT","route":"/order","path":"/order","status":403,"durationMs":4.11,"userId":"6b02175bcb2df6383b9556c6","role":"User"}
```

## 2. How the instrumentation changed what could be tested

* **Order conservation (DR2)** is checked as a *property*. After any random
  sequence of creates and deletes, `#created − #deleted` must equal the
  number of stored orders, and the ids must match. Without the audit trail
  the test could only count, not reconcile.
* **SR6** is checked on every response of every test through INV-1, not by
  one assertion per endpoint. It showed the hash leaking from three
  endpoints in one run, and it will catch any new endpoint that leaks too.
* **Tracing by route pattern** (`GET /order/:orderID`, not
  `GET /order/64b0…`) makes per-endpoint latency percentiles meaningful for
  PR2 once Artillery runs against the instrumented build.

## 3. Evaluation of the instrumentation (LO2.4)

**What works well**

* **The instruments were tested before their readings were trusted.**
  Percentile maths is checked against known data, and logger levels and
  sinks are tested. The tests caught a real bug: in `audit.record` the
  caller's details were spread *after* `type`, so an order's own
  `type: "Box1"` overwrote the event type. The conservation property exposed
  it as created − deleted = −11. It is fixed, with a regression test.
* **The overhead is negligible.** Tracer + invariant guard cost ≈ **10 µs per
  request** with a 20-order response body (`instrumentation-overhead.txt`),
  against latencies measured in milliseconds. Almost all of that cost is the
  JSON round-trip INV-1 uses to inspect the body.
* **Production safety.** Logging is silent under Jest, the diagnostics
  endpoint is off unless enabled, and strict mode is opt-in.

**Deficiencies, and how to improve them**

1. **Everything is in-memory and per-process.** Metrics and audit events are
   lost on restart and aren't aggregated across replicas, so they can't
   support availability or long-run claims (LO4). *Improvement:* export to
   Prometheus/OpenTelemetry, and persist the audit trail to an append-only
   store.
2. **The audit trail isn't tamper-evident.** Anyone with process access can
   rewrite it, which is acceptable for testing but not for a security audit.
   *Improvement:* hash-chained entries.
3. **Audit hooks are manual.** A new endpoint that forgets to call
   `audit.record` won't be audited. Only `access.denied` is automatic,
   through the tracer. *Improvement:* emit domain events from Mongoose
   middleware (`post('save')`, `post('findOneAndDelete')`) so persistence
   changes can't escape the audit. That would also cover direct DB writes.
4. **The invariants are heuristics.** INV-1 matches the key name `password`,
   so it would miss a hash stored under another name and would wrongly flag
   a harmless field such as `passwordPolicy`. INV-2 recognises an order by
   the shape of its fields.
   *Improvement:* check against the schema (fields marked `select: false`)
   rather than key names.
5. **`LOG_FILE` uses synchronous appends.** That is fine for tests, but it
   would add blocking I/O under load and distort the performance tests
   (PR2/PR3) if left on. Performance runs should use `LOG_LEVEL=warn` or an
   async transport.
6. **Login timing isn't broken down.** The tracer gives total latency only,
   so for PR3 it can't separate bcrypt time from DB time. *Improvement:* add
   timing spans around `bcrypt.compareSync` and the user lookup.
7. **The diagnostics endpoint has no authentication.** It is safe only
   because it is off by default. If it were ever enabled in production, it
   would expose usage patterns.
