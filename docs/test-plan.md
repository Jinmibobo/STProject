# Test Plan (LO2.1, LO2.2)

The plan follows the course's test-driven approach: it is a **living plan**.
Each iteration below records what prompted new tests, what was added and what
the tests found. New requirements enter as failing tests first.

## 1. Scope, entry and exit criteria

* **In scope:** all requirements in `requirements.md` (FR1–FR11, SR1–SR9,
  RR1–RR5, DR1–DR3, PR1–PR3, QR1–QR4).
* **Out of scope:** UI (there is none), deployment hardening, and third-party
  libraries (bcrypt, jsonwebtoken, Express are trusted; only how this code
  *uses* them is tested).
* **Entry criteria for a change:** for any new or changed requirement, there is
  a test that fails before the code change.
* **Exit criteria for this phase:** every H-priority requirement has at least
  one test; every known defect has a test that fails while the defect is
  present; the unit + component suite is green; statement coverage is ≥ 85 %
  and branch coverage ≥ 80 % on the unit + component run. Targets are
  justified and evaluated under LO4.

## 2. Suites and how to run them

| Suite | Command | Needs | Tests | Runtime |
|---|---|---|---|---|
| Unit | `npm run test:unit` | nothing | 72 | |
| Component | (same command) | nothing | 143 | ≈ 10 s total (fuzzing included) |
| Coverage | `npm run test:coverage` | nothing | the two above | ≈ 3 s |
| Integration | `npm run test:integration` | MongoDB (auto-downloaded by mongodb-memory-server, or `TEST_DB_URI`) | 9 | < 1 s (`docs/evidence/coverage-all-run.txt`) |
| System | `npm run test:system` | running server + MongoDB | 42 supplied | unchanged |
| Combined coverage | `npm run test:coverage:all` | MongoDB | unit + component + integration | |
| Mutation | `npm run test:mutation` | nothing | 392 mutants | ≈ 6 min |
| Performance | `npm run performance` then `npm run performance:check` | running server + MongoDB | Artillery profile (fixed in LO3, D19) | 70 s |

The latest unit + component run with coverage is in
`docs/evidence/unit-component-run.txt`: **215 tests, all passing; 26 of them
are known-defect tests**; product-code statements 92.9 %, branches 91.1 %.
LO3 results are in `docs/test-results.md`.

## 3. Iteration log: how the test set evolved

| # | Trigger | Tests added or changed | Outcome |
|---|---|---|---|
| 0 | **Baseline review** of the supplied tests | None. Reviewed the 6 supplied suites (42 tests) | Nearly all tests sit at system level and need Docker. Several pass vacuously (D18). One is a placeholder. The "mock demo" mocks axios, not the app. The Artillery URLs are wrong (D19). **Decision:** add unit and component levels underneath. |
| 1 | QR2: handler logic can't be tested without a server | Split `app.js` (builds the app) from `server.js` (connects to the DB and listens). Behaviour-preserving move | Makes in-process testing with supertest possible |
| 2 | FR2, DR1, RR5: pure rules | `unit/validators` (EP/BVA, 23 tests) and `unit/models` (19 tests). Moved the duplicated email regex into `utils/validators.js` | The rule's limits are documented (`a..b@x.com` accepted). Schema-level requirements pass |
| 3 | SR1–SR3: authentication is the highest-risk unit | `unit/auth`: 12 tests covering token attacks, role-from-DB and DB failure | **Found D6, D7** |
| 4 | FR3–FR8, SR4–SR9, RR1–RR4 need the full stack | Built the **fake store** (real schemas, in-memory persistence). Added the `access-control` decision table (38), `users` (27), `orders` (11) and `robustness` (9) | **Found D1–D5, D8–D13.** Coverage exposed the dead duplicate route **D17**. Replaying a baseline test proved **D18** |
| 5 | **New requirement FR11**: orders must carry timestamps (motivated by the instrumentation evaluation: without timestamps, order tracking can't show *when* something happened) | Wrote two FR11 tests **first**. Red run: `docs/evidence/tdd-fr11-red.txt` (2 failed). Then added `timestamps: true` to the Order schema. Green run: `tdd-fr11-green.txt` | The change rippled through the tests: the fake store had to emulate Mongoose's pre-save timestamp hook (a test-infrastructure change), and an integration test was added to check `updatedAt` advances in a real DB, which the fake only approximates |
| 6 | QR3, SR6, DR2: properties that hold across *all* requests | Instrumentation (see `instrumentation.md`) plus `instrumentation` tests (17): tracing, audit, a seeded randomised **order-conservation property**, invariants INV-1..3, the diagnostics endpoint | The property test **found a bug in my own audit module** (an order's `type` overwrote the event type). Fixed, with a regression test. INV-1 confirmed D1 on all 3 endpoints at once. INV-3 **found D14** |
| 7 | Things the fake can't reproduce (operators, indexes, concurrency, other collections) | `integration/api` (8 tests) with real MongoDB | Four tests encoded *predictions* made from code review and the Mongoose source. Run against a local MongoDB: **8/8 as predicted**, so D15 and D16 are confirmed and D2/D11 are re-confirmed outside the fake (`integration-run.txt`) |
| 8 (LO3) | Measuring adequacy: 92 % coverage but a **62 % mutation score** | Mutation testing (Stryker). Then error-contract oracles, audit assertions, multi-order fixtures, fault injection on all 13 handlers, fixed the fake's `{new}` handling, added the missing email partitions, and fuzzing with fast-check (12). Fixed the Artillery profile (D19) and added `check-performance.js` | Mutation score rose to **83.7 %** (96.5 % adjusted), with 0 genuine gaps left. **Found D20 and D21; widened D5.** See `test-results.md` |
| 9 (LO4) | Evaluating the process: how confident can we be? | Statistics scripts (`test-statistics.js`, `perf-stats.js`, `bench-bcrypt.js`); 20 repeated runs for flakiness; D22 event-loop regression test | See `test-evaluation.md`. **Found D23** in my own instrumentation |
| next | LO4 / LO5 | Add the integration suite to the CI pipeline; measure PR1–PR3 with the fixed profile; fix defects test-first (each `.failing` test is already the red test); mutation testing (Stryker) to measure how well the tests detect faults | |

## 4. Traceability matrix

Status: **Pass** = the requirement is shown to hold. **Defect** = a test
shows a violation (ID). **Pending** = a test exists but has not run. **Gap** =
no test yet.

| Req | Tests (file → focus) | Status |
|---|---|---|
| FR1 | unit/models (complete user, default role); component/users (201, hash stored) | Pass |
| FR2 | unit/validators (23 partition cases); unit/models (required fields); component/users (400 ×6, 409) | Pass, except **D3, D8** |
| FR3 | component/users (JWT claims and 24 h expiry, 401, 404); system | Pass |
| FR4 | component/users (/me read, update, role refused); access table | Pass |
| FR5 | unit/models; component/orders (default, owner binding); access table | Pass |
| FR6 | component/orders (lifecycle, list own); access table | Pass |
| FR7 | access table (admin rows) | Pass, except **D2** |
| FR8 | access table; component/users (delete user, admin protected) | Pass, except **D9** |
| FR9, FR10 | component/robustness; system | Pass |
| FR11 | component/orders ×2 (TDD); integration ×2 | Pass (component and integration) |
| SR1 | unit/auth (9 token cases); access table (anon rows) | Pass, except **D7** |
| SR2 | unit/auth; component/users (token dies with user) | Pass |
| SR3 | unit/auth (forged role claim ignored) | Pass |
| SR4 | access table (35 rules + 3 no-side-effect checks) | Pass |
| SR5 | component/users (hash on register) | Pass, except **D4** (update) |
| SR6 | component/users; INV-1 on every response | **Defect D1** |
| SR7 | component/users (role change refused) | Pass; **A1 open** |
| SR8 | integration (operator payloads) | **Defect D15** (login); register safe |
| SR9 | component/orders (create binding; reassignment) | **Defect D12** |
| RR1 | component/orders (GET 404); users | Partly: **D2, D9, D10** |
| RR2 | component/orders (malformed id → 400) | Pass |
| RR3 | component/robustness; component/fuzz (1,350 generated requests) | Pass, except **D5** (widened), **D20** |
| RR4 | component/fault-injection (all 13 handlers); robustness; unit/auth | Pass, except **D6, D20**; start-up exit is a **Gap** |
| RR5 | unit/models (enum); component/orders (create) | Pass, except **D11** (update) |
| DR1 | unit/models (lower-case and trim); integration (concurrent registration) | **D3**; concurrent registration Pass |
| DR2 | component/orders (binding); property test ×5 seeds; INV-2 | Pass |
| DR3 | integration | **Defect D16** |
| PR1 | Artillery profile + checker (3 runs); in-process p95 | Pass |
| PR2, PR3 | Artillery profile (fixed) + `check-performance.js` (3 runs); stress ramp | Pass at the specified load; capacity limit **D22** |
| QR1 | INV-3; component/robustness | **D13, D14** |
| QR2 | met by iteration 1 | Pass |
| QR3 | component/instrumentation (tracing, audit) | Pass |
| QR4 | coverage report | **D17** |

## 5. Evaluation of the plan (LO2.2)

**Strengths**

* Every requirement maps to at least one test or is explicitly marked Gap,
  so omissions are visible rather than hidden.
* Each test level justifies its cost. The fast levels (≈ 2 s, no
  infrastructure) carry most of the checking, and the slow levels are kept
  for what only they can show.
* The plan has already *paid for itself*: 17 product defects (15 found at unit or
  component level, 2 predicted and then confirmed against real MongoDB) and
  2 test-asset defects. The supplied suite reported none of
  them, and one of its tests passed *because of* a defect (D18).
* Known defects are recorded in the suite itself (`it.failing`), so the plan
  and the code can't silently drift apart.

**Weaknesses and omissions**

1. **The integration level runs only locally so far.** It passed 8/8 against
   a local MongoDB, confirming all four predicted defects, but it is not in
   the CI pipeline yet, so nothing stops a later change from regressing SR8,
   DR1 or DR3 unnoticed.
2. **Fake-store fidelity.** Component results are only as good as the fake's
   model of Mongoose. Its fidelity rules are listed in the file header, and
   integration tests re-check the two defects that depend most on Mongoose
   semantics (D2, D11). Other differences could still hide defects or
   invent them.
3. **Performance is barely covered.** PR2 and PR3 have no tests, and PR1 only
   has an in-process indication. That is the largest gap in the plan, and it
   is blocked by D19.
4. **No concurrency testing below integration level**, and only one
   concurrency scenario overall. Races between update and delete of the same
   order are not considered.
5. **The start-up half of RR4 is untested** (`server.js` exits if the DB is
   unreachable), because `server.js` connects and listens when it is loaded.
6. **Coverage is high but not proof of adequacy.** 92 % of statements are
   *executed*, but nothing yet measures whether the assertions would *catch*
   a fault. Mutation testing is planned to measure that.
7. **Requirements gaps found while testing:** there is no requirement on
   brute-force protection or rate limiting for `/login`, and no requirement on
   token revocation other than deleting the user. Neither is tested, because
   neither is required yet, but both are noted for the requirements owner.
