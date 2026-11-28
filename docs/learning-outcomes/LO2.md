# LO2: Design and implement comprehensive test plans with instrumented code

> **In one sentence:** the test plan grew iteration by iteration in a
> test-driven way, from 42 supplied system tests to 215 unit and component
> tests plus 9 integration tests. It traces every requirement to its tests,
> and it is backed by instrumentation that serves as a test oracle and was
> itself tested and evaluated.

| Grading element | Where the evidence is |
|---|---|
| 2.1 Construction of the test plan | [`docs/test-plan.md`](../test-plan.md) §1–§4 |
| 2.2 Evaluation of the plan | [`docs/test-plan.md`](../test-plan.md) §5, [`docs/defects.md`](../defects.md) |
| 2.3 Instrumentation of the code | [`docs/instrumentation.md`](../instrumentation.md) §1–§2, [`instrumentation/`](../../instrumentation) |
| 2.4 Evaluation of the instrumentation | [`docs/instrumentation.md`](../instrumentation.md) §3 |

---

## 2.1 Construction of the test plan

### A living plan, not a one-off document
The plan sets out scope, **entry criteria** (a failing test must exist before
any change), **exit criteria** (every high-priority requirement tested,
coverage targets met) and how to run each suite. Its core is the **iteration
log** (§3), which records *why* each batch of tests was added and *what it
found*:

| # | Trigger | What was added | What it found |
|---|---|---|---|
| 0 | Review of the supplied tests | (none) | Tests pass vacuously (D18); the load profile hits wrong URLs (D19) |
| 1 | Handler logic couldn't be tested without a server | Split `app.js` from `server.js` | Made in-process testing possible |
| 2 | Pure rules | Validator and schema unit tests | Limits of the email rule documented |
| 3 | Authentication is the highest risk | JWT middleware unit tests | D6, D7 |
| 4 | The full stack needs testing | Fake store + decision table + users/orders/robustness tests | D1–D5, D8–D13, D17 |
| 5 | **A new requirement (FR11, order timestamps)** | Tests written **first** | Red → green (see below) |
| 6 | Properties across all requests | Instrumentation + property tests | A bug in my own audit module; D14 |
| 7 | Things only a real database shows | Integration suite | D15, D16 |
| 8 | Measuring adequacy (LO3) | Mutation testing, fuzzing, fault injection everywhere | D20, D21 |
| 9 | Evaluating the process (LO4) | Statistics scripts, event-loop test | D23 |

### Test-driven development in practice (FR11)
This mirrors the grading scheme's OrderBot example of a *new* requirement
arriving mid-project:

1. **New requirement:** every order records `createdAt` and `updatedAt`.
2. **Tests first:** two component tests, which were run and **failed**
   → [`evidence/tdd-fr11-red.txt`](../evidence/tdd-fr11-red.txt).
3. **Implementation:** `timestamps: true` in the Order schema → tests
   **pass** → [`evidence/tdd-fr11-green.txt`](../evidence/tdd-fr11-green.txt).
4. **Ripple effects on other tests,** which is the question the scheme asks:
   * the fake database had to imitate Mongoose's timestamp hook, so the
     **test infrastructure** changed;
   * an **integration** test was added to check that `updatedAt` really
     advances in MongoDB, which the fake only approximates.

### Known defects are part of the plan
A test that exposes a bug asserts the *correct* behaviour and is marked
`it.failing`, citing the defect ID. The suite stays green while the bug
exists. When someone fixes it, the test "unexpectedly passes" and the build
fails until the marker is removed, so the plan and the code can't drift apart.
This is demonstrated for real in CI (LO5, demo 2).

### Traceability
§4 maps **all 35 requirements** to their tests and to a status: Pass, Defect
(with its ID), Pending or Gap. Gaps are listed openly, not hidden.

---

## 2.2 Evaluation of the quality of the test plan

**What the plan achieved:** testing and review found **24 product defects
and 4 defects in the supplied tests and CI** ([`defects.md`](../defects.md)).
None of them was reported by the supplied test suite. One supplied test even
passed *because of* a defect: "should hit admin user error" passes only
because D2 makes the endpoint return 200, which skips the assertion inside
its `.catch()`.

**Strengths**
* Every requirement either maps to a test or is explicitly marked as a gap.
* The cost of each test level is justified: the fast levels (about 10 s, no
  infrastructure) carry most of the checks.
* Known defects live *in the suite* (`it.failing`), so the defect log can't
  go stale.

**Weaknesses and omissions** (§5)

| Weakness | Why it matters |
|---|---|
| Little concurrency testing | Only one race (duplicate registration) is tested; update/delete races are not |
| Reliance on the fake database | Component results are only as good as its model of Mongoose |
| Coverage doesn't measure fault detection | 92 % of lines executed says nothing about whether assertions would catch a bug. This motivated mutation testing in LO3 |
| The start-up behaviour of RR4 is untested | `server.js` connects as soon as it is loaded |
| Unspecified requirements | No rate limiting or token revocation required, so none tested |

---

## 2.3 Instrumentation of the code

The supplied code had only `console.log(error)` in catch blocks. Several
requirements **can't be observed from outside the API**, so I added:

| Instrument | File | What it records | Requirement it serves |
|---|---|---|---|
| Structured logger | [`logger.js`](../../instrumentation/logger.js) | JSON lines; level and file configurable; tests can capture records | QR3 |
| Request tracer | [`request-tracer.js`](../../instrumentation/request-tracer.js) | Request id (propagated via `X-Request-Id`), latency, route pattern, status, user | QR3, PR1–PR3 |
| Metrics | [`metrics.js`](../../instrumentation/metrics.js) | Counters + per-route p50/p95 latency | PR1–PR3 |
| Audit trail | [`audit.js`](../../instrumentation/audit.js) + 10 hooks in the endpoints | **Timestamped** events: logins, refusals, the order lifecycle, user deletion | DR2, SR4, QR3 |
| Runtime invariants | [`invariants.js`](../../instrumentation/invariants.js) | Checks **every** response: INV-1 no password field, INV-2 every order has an owner, INV-3 every error is JSON | SR6, DR2, QR1 |

**Each instrument is used as a test oracle**, for example:
* the audit trail lets a **property test** reconcile "orders created −
  orders deleted = orders stored" over random operation sequences (DR2, the
  scheme's "ensure none are lost" example);
* INV-1 found the password-hash leak on **three endpoints at once**, and later
  on **every registration** of the live load test
  ([`evidence/server-log-inv1-excerpt.txt`](../evidence/server-log-inv1-excerpt.txt)).

A real access-log line is shown in [`instrumentation.md`](../instrumentation.md) §1.

---

## 2.4 Evaluation of the instrumentation

**Was it trustworthy?** The instruments were **tested before their readings
were trusted** ([`unit/instrumentation`](../../__tests__/unit/instrumentation.unit.test.js)).
That paid off: the property test exposed a bug in **my own** audit module (an
order's `type: "Box1"` field overwrote the event type, giving created −
deleted = −11). It was fixed, and a regression test was added.

**What did it cost?** About **10 µs per request**, measured by
[`scripts/bench-instrumentation.js`](../../scripts/bench-instrumentation.js)
([`evidence/instrumentation-overhead.txt`](../evidence/instrumentation-overhead.txt)).
That is negligible against millisecond latencies.

**Deficiencies and how to improve them**

| Deficiency | Improvement |
|---|---|
| Data is in-memory and per-process, so it is lost on restart | Export to Prometheus/OpenTelemetry |
| The audit trail is not tamper-evident | Hash-chained entries |
| Audit hooks are manual, so a new endpoint could forget them | Emit events from Mongoose middleware |
| INV-1 checks the key name `password`, which is a heuristic | Check against the schema's hidden fields |
| Synchronous file logging would distort load tests | Asynchronous transport, or logging off during load tests |
| Login latency isn't split into bcrypt time vs database time | Timing spans around each step |
| **Latency samples are never trimmed (D23, found in LO4)** | A bounded reservoir sample |

The scheme's own example of an instrumentation deficiency is that *order
tracking should have been timestamped*. Here that gap was found, closed
test-first (FR11), and the audit events carry timestamps too.
