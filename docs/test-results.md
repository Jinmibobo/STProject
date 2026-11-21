# Test Execution, Adequacy and Results (LO3)

This document compares the testing actually carried out with the plan in
`test-plan.md` and `test-strategy.md` (3.1). It also explains how adequacy is
judged for each technique (3.2), summarises the results with pointers to the
raw evidence (3.3), and evaluates those results against the adequacy criteria (3.4).

## 1. Planned vs implemented techniques (LO3.1)

| Technique (from strategy §2) | Planned | Implemented | Where | Notes / deviation |
|---|---|---|---|---|
| Equivalence partitioning + BVA | ✓ | ✓ | `unit/validators` (25), `unit/models` (20) | Mutation testing showed a **missing partition** (trailing text after the TLD). It was added as I10/I11 |
| Negative security tests on tokens | ✓ | ✓ | `unit/auth` (12) | As planned |
| Decision table (access control) | ✓ | ✓, extended | `component/access-control` (43) | All 35 rules, plus 5 multi-order rules added after mutation testing showed that single-order fixtures could not distinguish `findOne({_id})` from `findOne({})` |
| State-based (order lifecycle) | ✓ | ✓ | `component/orders` (13) | Valid and invalid transitions |
| Scenario / effect-checking API tests | ✓ | ✓ | `component/users` (27) | As planned |
| Fault injection | ✓ (3 endpoints) | ✓ **all 13 handlers** | `component/fault-injection` (13), `component/robustness` | Widened in LO3 because mutation testing reported most catch blocks as uncovered. **Found D20** |
| Property-based (seeded) | ✓ | ✓ | `component/instrumentation` | 5 seeds × 25 operations |
| Runtime invariants | ✓ | ✓ | `instrumentation/invariants.js` | Checked on every response in every test |
| **Fuzzing** | ✗ (named as a gap in LO1.4) | ✓ **added** | `component/fuzz` (12) | fast-check: arbitrary JSON bodies and ids against 9 endpoints, 150 cases each, with shrinking. **Widened D5.** One apparent finding was a fake-store false positive, caught by the integration suite (§4) |
| **Mutation testing** | "planned" | ✓ **added** | `stryker.config.json`, `npm run test:mutation` | Used as an adequacy criterion, not as a test (§2) |
| Integration vs real MongoDB | ✓ | ✓ | `integration/api` (9) | Run on a local MongoDB: 9/9 (`evidence/coverage-all-run.txt`). The ninth test checked a fuzz finding and showed it was a false positive |
| System tests (supplied) | ✓ | not re-run | `__tests__/api` | Unchanged. Known to pass vacuously in places (D18) |
| Load testing (Artillery) | ✓ | ✓ profile **fixed (D19)** and run | `__tests__/performance/*.yml`, `scripts/check-performance.js` | 3,308 requests at 10 arrivals/s, all 2xx. See §3 for a caveat about which server build answered |

Totals: **213 unit and component tests** (72 unit, 141 component, all
passing; 25 of them pin known defects), **9 integration tests**, and the
supplied system and performance suites.

## 2. Adequacy criteria and why each was chosen (LO3.2)

| Technique | Adequacy criterion | Why this criterion |
|---|---|---|
| All in-process suites | **Statement and branch coverage** (Istanbul) of product code | Cheap, and it shows code that no test executes. It is *necessary but not sufficient*: executing a line doesn't mean any assertion would notice it being wrong |
| All in-process suites | **Mutation score** (Stryker, 392 mutants of `app.js`, `endpoints/`, `models/`, `utils/`), with every surviving mutant *classified* | Measures the **fault-detection** ability of the assertions directly. That is the weakness of coverage, and it matters for a suite whose oracles were mostly status codes. Classification separates real test gaps from equivalent and unreachable mutants, so the score isn't misread |
| EP / BVA | **Partition coverage**: every identified valid and invalid class has at least one test | That is what EP promises. Mutation testing then checks whether the partitions are complete |
| Decision table | **Rule coverage**: every (endpoint × actor) rule executed, and every refusal checked for no side effect | Access control fails on *missing combinations*, so rule coverage is the natural measure |
| State-based | **Transition coverage, including invalid transitions** | Defects cluster on transitions into or out of "does not exist" |
| Fault injection | **Handler coverage**: every handler's storage dependency is failed at least once | A handler that has never seen a failure has an unverified catch block |
| Fuzzing | **Number of generated cases per endpoint** (150, seeded) + properties P1–P4 | Fuzzing has no natural end. A fixed seed and case budget make runs comparable and repeatable |
| Requirements | **Requirement coverage**: share of requirements with at least one *executed* test | Ties all the code-level measures back to what the system must do |
| Performance | **p95 latency per endpoint vs PR targets, 0 % 5xx, 0 failed virtual users**, judged on the *worst* of repeated runs | Latency is a distribution, so a single mean hides tail behaviour. Taking the worst of several runs guards against judging on one lucky run |

## 3. Results (LO3.3)

| Measure | Result | Evidence |
|---|---|---|
| Unit + component tests | **213 / 213 pass** (25 pin known defects) in ≈ 3 s | `evidence/unit-component-run.txt` |
| Integration tests | **9 / 9** on a local MongoDB; all 222 tests pass in the combined run | `evidence/coverage-all-run.txt` |
| Coverage with integration included | **unchanged** (95.17 % statements across all files): the integration suite adds no new lines, only new *behaviour* (indexes, operators, D15/D16) | `evidence/coverage-all-run.txt` |
| Statement / branch coverage, product code | **92.9 % (209/225) / 91.1 % (51/56)**. Functions 96.0 % | `evidence/unit-component-run.txt`, `coverage/unit/` |
| …contributed by unit tests alone | 16.4 % / 17.9 % | the component level does most of the work, see §4 |
| Mutation score (raw) | **62.0 % → 83.7 %** after one round of test improvement | `evidence/mutation/baseline.json`, `after.json` |
| Mutation score, excluding equivalent and unreachable mutants | **71.5 % → 96.5 %** | `evidence/mutation/classification*.txt` |
| Undetected mutants that are genuine test gaps | **85 → 0** | same |
| EP partitions (email) | 6 valid + 11 invalid + 5 type classes: 22/22 | `unit/validators` |
| Decision-table rules | 35/35 + 5 multi-order rules | `component/access-control` |
| Order-lifecycle transitions | 4/4 valid, 3/3 invalid (2 expose D10) | `component/orders` |
| Handlers under fault injection | 13/13 (12 degrade correctly, login does not: **D20**) | `component/fault-injection` |
| Fuzzing | 9 endpoints × 150 cases = 1,350 generated requests; 1 genuine shrunk counterexample (password `0`), 2 fake-store artefacts | `component/fuzz`, `evidence/fuzz-login-counterexample.txt` |
| Performance, PR1–PR3 (run 0) | **all PASS** with a wide margin: p95 GET / 1 ms, order operations 2–16 ms, login 19.9 ms; 0 5xx, 0/620 failed virtual users. *Caveat:* the freshly started server failed with EADDRINUSE, so an already-running server (possibly an older build) answered. A clean repeat is needed | `evidence/performance-run0-*.txt` |
| Requirement coverage | 34 of 35 have executed tests; QR2 is met by design | traceability matrix in `test-plan.md` |
| Defects | **19 product defects** (D1–D17, D20, D21; D5 widened) + 2 in the supplied tests (D18, D19) | `defects.md` |

### Defect yield by technique

The technique that *first* exposed each defect:

| Technique | Defects | Count |
|---|---|---|
| Example / scenario tests checking state | D1, D2, D4, D8, D12 | 5 |
| State-based (invalid transitions) | D9, D10 | 2 |
| Equivalence partitioning | D3, D7, D11 | 3 |
| Robustness / negative input | D5, D13 | 2 |
| Fault injection | D6, **D20** | 2 |
| Runtime invariants | D14 | 1 |
| Integration vs real MongoDB (predicted in review) | D15, D16 | 2 |
| Coverage analysis | D17 | 1 |
| Mutation analysis | D21 (and the missing email partition) | 1 |
| Test-suite review | D18, D19 | 2 |
| Fuzzing | widened D5 | (0 new IDs, 1 new trigger) |
| Property-based testing | a bug in my own audit instrumentation | (instrumentation) |

## 4. Evaluation of the results (LO3.4)

**Coverage looks strong, but it was not a reliable measure of test quality on
its own.** At the start of LO3 statement coverage was already 92 %, yet the
mutation score was only 62 %. Of the mutants that survived, 85 were real
gaps, and they fell into five patterns:

1. **Weak oracles.** Tests asserted status codes but not error bodies, so
   blanking any `"message"` survived. Fixed with an error-contract check in
   the decision table and the fault-injection suite.
2. **Unasserted side effects.** Six audit event types (and one failure
   reason) were recorded but never checked. Fixed with one test per event type.
3. **Thin fixtures.** With only one order in the store, a lookup that ignored
   its id still found the right order. Fixed with multi-order fixtures
   where the attacker's order is stored *first*.
4. **Untested failure paths.** 10 of 13 handlers had never seen a storage
   failure. Fixing that found **D20**.
5. **A gap in the test double.** The fake store ignored Mongoose's
   `{new: true}`, so "the response is the *updated* order" couldn't be
   checked. The fake was fixed, and its fidelity notes were updated.

After one round of improvement **no genuine gap remains**. The 64
undetected mutants are equivalent (27, e.g. removed `console.log`),
unreachable (25, including the dead duplicate route D17), only observable
once a known defect is fixed (7), or only observable against real MongoDB
(5: unique index and collection names). The classification is rule-based
and reproducible (`scripts/classify-mutants.js`), but each rule is still my
own judgement about equivalence, which is the main threat to the 96.5 %
figure.

**The levels complement each other.** Unit tests cover only 16 % of the
product code, but they carry the precise token-attack partitions that are
awkward to set up through HTTP. The component level gives the breadth.
Integration tests cover the five mutants and two defects (D15, D16) that
only a real database can show.

**Fuzzing showed both what it can do and where it is limited.** Its *shrunk*
counterexample `0` showed that any non-string password crashes login, so D5
is broader than the example tests implied. Its other counterexample,
`{email: []}`, looked like a second trigger for D20, but the integration test
on real MongoDB showed Mongoose answers 404 (it casts the array to `$in`). The
**fake store was wrong, not the API.** I fixed the fake and kept the case as a
regression test. Re-fuzzing then shrank to an operator object, which the fake
deliberately does not model and the integration suite covers (D15). Lesson:
fuzzing on a test double inherits that double's fidelity, so its findings must
be confirmed one level up.

**Coverage did not register the integration level's value.** Adding the
integration suite left coverage unchanged at 95.17 %, yet only that level
exposed D15 and D16 and refuted a fuzzing false positive. Line coverage
measures which code ran, not which *environment* it was tested against.

**Performance meets every target by roughly two orders of magnitude**, e.g.
order operations p95 ≤ 16 ms against a 500 ms target. The checker judges
each endpoint separately, so a regression on one endpoint can't be hidden by
the aggregate. This is one run on one laptop, against a server whose build
could not be confirmed, so it supports "comfortably within target" but not a
precise figure. Repeated runs and the stress profile are needed for LO4.

**What the results do *not* yet show.**
* **Variability between runs** and the load at which latency degrades (the
  stress profile).
* **Concurrency** beyond one duplicate-registration race.
* **Mutation testing of the integration suite.** Stryker ran only the
  in-process suites, so the 5 integration-only mutants are argued to be
  covered, not measured.

These gaps carry into LO4, where the targets and the confidence they justify
are discussed.
