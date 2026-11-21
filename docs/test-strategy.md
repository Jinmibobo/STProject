# Test Strategy (LO1.3, LO1.4)

## 1. Test levels and harnesses

| Level | What is real | What is replaced | Harness | Config / script |
|---|---|---|---|---|
| Unit | One module: validator, schema, JWT middleware, instrumentation | Database (stubbed with `jest.spyOn`) | Jest | `jest.unit.config.js` / `npm run test:unit` |
| Component | The whole Express stack: routing, auth, handlers, instrumentation, real Mongoose schemas | Persistence only, via a **fake store** (`__tests__/helpers/fake-store.js`) | Jest + supertest, in-process | same as unit |
| Integration | App + Mongoose + a real MongoDB | Nothing (throwaway database) | Jest + supertest + mongodb-memory-server (or `TEST_DB_URI`) | `jest.integration.config.js` / `npm run test:integration` |
| System | Running server in Docker + MongoDB, over the network | Nothing | Jest + axios (supplied suites) | `jest.config.js` / `npm run test:system` |
| Performance | Running server under load | Nothing | Artillery (supplied profile) | `npm run performance` |

The **component** level was added because the supplied tests jumped straight
from DB-only tests to full system tests. That made every check of handler
logic depend on Docker, and made the handlers' error branches almost
impossible to reach. Splitting `app.js` from `server.js` (QR2) is what makes
this level possible.

## 2. Requirement → technique mapping

| Requirements | Technique | Why this technique fits | Where |
|---|---|---|---|
| FR2, DR1 (email rule) | **Equivalence partitioning + boundary values**: 6 valid and 9 invalid partitions, 5 non-string types, minimal-length boundary `a@b.c` vs `a@.c` | The rule is a pure predicate over a large input space, and partitions show which kinds of input the rule really covers | `unit/validators` |
| FR1, FR2, FR5, RR5 (schemas) | **EP on enums and required fields**: each required field removed in turn, enum values at and just outside the boundary (`Box3`, `box1`, `""`) | The schemas are declarative, so checking each constraint once per partition is enough | `unit/models` |
| SR1–SR3 (token check) | **Negative / security testing**: missing, empty, garbage, wrong-secret, expired, `alg=none` and payload-tampered tokens, plus a forged role claim | Authentication fails in specific, known ways. Each attack is one test, and the DB stub proves rejection happens *before* any lookup | `unit/auth` |
| SR4, FR6–FR8 (who may do what) | **Decision table**: (endpoint × actor {anon, owner, other user, admin}), 35 rules, plus checks that denied requests change nothing | Access control is a combinatorial rule set. A table makes missing combinations obvious and is the specification in executable form | `component/access-control` |
| FR5, FR6, RR1 (order lifecycle) | **State-based testing**: none → created → updated → deleted → 404, and a negative test on every transition | Orders have a lifecycle, and the defects found cluster at transitions into or out of "does not exist" | `component/orders` |
| FR1–FR4, FR8, SR5, SR6 | **Scenario / example-based API tests** checking stored state, not just status codes | Several defects (D1, D4) return the right status with the wrong effect, so only checking state catches them | `component/users` |
| RR3, RR4 | **Fault injection**: the fake store switches into "database down" for one model, then all of them | DB failure is hard to cause at system level; injecting it in-process is cheap and deterministic | `component/robustness`, `unit/auth` |
| DR2 | **Property-based (randomised, seeded) testing**: random create/delete sequences of 25 ops for 5 seeds; property: created − deleted = stored, and the audit trail agrees | "No order is ever lost" is a property over *all* sequences, which examples alone can't cover. Seeding keeps failures reproducible | `component/instrumentation` |
| SR6, DR2, QR1 | **Runtime invariant checking** (instrumented code): INV-1..3 check *every* JSON response in every test | One mechanism covers every endpoint, including ones added later, instead of one assertion per endpoint | `instrumentation/invariants.js` |
| DR1, SR8, DR3, FR11 (DB behaviour) | **Integration testing against real MongoDB**, including a concurrency test (two simultaneous registrations) | Unique indexes, operator casting and cross-collection effects are MongoDB behaviour that the fake does not reproduce | `integration/api` |
| FR3, FR9, SR2 end to end | **System testing** (supplied suites, kept) | Confirms the deployed container, network and configuration, not just the code | `__tests__/api` |
| PR1–PR3 | **Load / statistical performance testing**: Artillery arrival-rate profile with percentile latencies. In-process sampling gives a cheap early signal | Latency is a distribution, so targets are stated as p95 rather than single timings, which a single slow run can dominate | Artillery, `component/instrumentation` |
| QR1, QR4, SR7 | **Review** (the code review is part of LO5) plus coverage gaps | Qualitative properties and design questions such as A1 can't be settled by a passing test | coverage report, review notes |

## 3. How known defects are handled in the suite

A test that exposes a defect asserts the **required** behaviour and is marked
`it.failing(...)`. Jest then reports it as passing *while the defect exists*.
Once someone fixes the defect, Jest flags that test so the marker gets
removed. The suite therefore stays green for CI, yet every known defect stays
visible and is checked on every run. Each such test names its defect ID
(`D1`–`D18`), which links to `docs/defects.md`.

## 4. Is this the right approach? (LO1.4)

**Where the approach is strong**

* Every **H**-priority requirement has at least one test at the cheapest level
  that can show it is broken. Every H requirement except SR8 has a unit or
  component test, and the whole unit + component suite runs in about 2 s with
  no infrastructure.
* The techniques match the shape of each requirement: partitions for
  predicates, tables for combinatorial rules, state models for lifecycles,
  properties for invariants. Applying the same style of test everywhere would
  have missed D2, D10 and D12.
* Tests check **effects as well as status codes**. The supplied tests mostly
  checked status codes, and several of them pass vacuously (D18).

**Where it is weak, and what that costs**

1. **The fake store is a model, not MongoDB.** It reproduces the Mongoose
   behaviour the handlers depend on (strictQuery dropping unknown filter
   keys, CastErrors, update without validators, timestamps). It does not
   reproduce query operators, real indexes or concurrency, so SR8, DR1 under
   concurrency and DR3 rely on the integration suite. There is a risk the fake
   *agrees with the code but not with MongoDB*. The integration tests that
   re-check D2 and D11 against a real database exist to control that risk.
2. **Predictions had to be checked against the real thing.** Four integration
   tests encoded defects predicted from code review and the Mongoose source.
   Run against a real MongoDB, all four behaved as predicted (8/8), so D15 and
   D16 are confirmed. The suite is not yet in CI, so it only protects against
   regressions when someone runs it.
3. **Performance targets are assumptions** (A3). In-process latency sampling
   has no network, no real DB and no concurrency, so it only catches gross
   regressions. Results against PR1–PR3 need Artillery against the
   containerised system, and the supplied Artillery profile points at URLs
   that don't exist (`/users/register`, `/users/login`, `/orders`), so as
   supplied it measures 404s (D19).
4. **Security testing is example-based.** It covers known attack shapes but is
   not exhaustive. There is no fuzzing of request bodies and no dependency
   vulnerability scan. The hard-coded `API_SECRET` in `.env` is a review
   finding, not something a test can catch.
5. **Requirements I derived myself (marked D) encode my assumptions.** SR7/A1
   in particular may contradict what the original authors intended, which is
   why it is recorded as an ambiguity rather than a confirmed defect.
6. **Nothing tests usability or a UI**, since there is no UI. That is
   reasonable for an API-only system, but it means FR acceptance is judged
   from the API contract alone.
