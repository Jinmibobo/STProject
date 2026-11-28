# LO3: Apply a wide variety of testing techniques and compute test coverage and yield according to a variety of criteria

> **In one sentence:** every planned technique was applied, and four were
> added beyond the plan. Each technique has its own adequacy criterion. The
> results show that 92 % coverage hid a 62 % mutation score, and a capacity
> limit was predicted from first principles and then confirmed by
> measurement.

| Grading element | Where the evidence is |
|---|---|
| 3.1 Range of techniques | [`docs/test-results.md`](../test-results.md) §1 |
| 3.2 Adequacy criteria | [`docs/test-results.md`](../test-results.md) §2 |
| 3.3 Results of testing | [`docs/test-results.md`](../test-results.md) §3, [`docs/evidence/`](../evidence) |
| 3.4 Evaluation of the results | [`docs/test-results.md`](../test-results.md) §4 |

---

## 3.1 Range of techniques: planned vs implemented

| Technique | Planned? | Done? | Tests | Notes |
|---|---|---|---|---|
| Equivalence partitioning + boundary values | ✓ | ✓ | 45 | Mutation testing exposed a **missing partition** (trailing text), which was then added |
| Negative security tests (tokens) | ✓ | ✓ | 12 | |
| Decision table (access control) | ✓ | ✓ extended | 43 | 35 rules + 5 multi-order rules added after mutation testing |
| State-based (order lifecycle) | ✓ | ✓ | 13 | Valid and invalid transitions |
| Scenario tests checking stored state | ✓ | ✓ | 27 | |
| Fault injection | ✓ (3 endpoints) | ✓ **all 13 handlers** | 13 | Widened in LO3 → **found D20** |
| Property-based (seeded) | ✓ | ✓ | 5 seeds | |
| Runtime invariants | ✓ | ✓ | every response | |
| Integration on real MongoDB | ✓ | ✓ | 9 | |
| Load testing (Artillery) | ✓ | ✓ **profile fixed (D19)** | 3 runs | The supplied profile measured only 404s |
| **Fuzzing** (fast-check) | ✗ | ✓ **added** | 1,350 requests | With automatic shrinking of counterexamples |
| **Mutation testing** (Stryker) | ✗ | ✓ **added** | 392 mutants | Used as an adequacy criterion |
| **Stress / capacity test** | ✗ | ✓ **added** | ramp 10 → 60 users/s | **Found D22** |
| **Event-loop regression test** | ✗ | ✓ **added** | 2 | Guards D22 in CI without a load tool |

Totals: **215 unit + component tests** (72 unit, 143 component), **9
integration tests**, the 42 supplied system tests, and the load and stress
profiles. Every planned technique was applied, and the additions are
explained.

---

## 3.2 Evaluation criteria for the adequacy of the testing

Each technique is judged by a criterion that suits it, and the choice is
explained:

| Technique | Adequacy criterion | Why this criterion |
|---|---|---|
| All in-process suites | Statement and branch coverage | Shows code that never runs. **Necessary but not sufficient** |
| All in-process suites | **Mutation score**, with every surviving mutant classified | Measures whether assertions would actually **catch** a fault, which coverage can't. Classification separates real gaps from mutants that can't be killed |
| EP / BVA | Partition coverage | That is what partitioning promises |
| Decision table | Rule coverage, plus a no-side-effect check on refusals | Access control fails on *missing combinations* |
| State-based | Transition coverage, including invalid transitions | Defects cluster on "does not exist" transitions |
| Fault injection | Handler coverage | A catch block that has never seen a failure is unverified |
| Fuzzing | A fixed, seeded budget per endpoint (150 cases) | Fuzzing never "finishes". A fixed seed makes it repeatable and comparable |
| Requirements | Requirement coverage | Links all code-level measures back to what the system must do |
| Performance | p95 per endpoint, on the **worst** of 3 runs; 0 % 5xx | Latency is a distribution, so means hide tails, and one run could be lucky |

---

## 3.3 Results of testing

| Measure | Result | Evidence |
|---|---|---|
| Unit + component tests | **215/215 pass** (25 pin known defects) | [`unit-component-run.txt`](../evidence/unit-component-run.txt) |
| Integration tests (real MongoDB) | **9/9 pass** (4 pin known defects) | [`coverage-all-run.txt`](../evidence/coverage-all-run.txt) |
| Statement / branch coverage (product code) | **92.9 % / 91.1 %** | same |
| Mutation score | **62.0 % → 83.7 %**; **96.5 %** excluding equivalent and unreachable mutants | [`mutation/`](../evidence/mutation), [`classification.txt`](../evidence/mutation/classification.txt) |
| Partitions / rules / transitions / handlers | 22/22, 40/40, 7/7, 13/13 | test files |
| Fuzzing | 1,350 requests; 1 genuine counterexample (password `0`) | [`fuzz-login-counterexample.txt`](../evidence/fuzz-login-counterexample.txt) |
| Performance, 3 clean runs | **All PR targets pass**; worst order-operation p95 15 ms vs a 500 ms target; 0 of 1,860 users failed | [`performance-3runs-check.txt`](../evidence/performance-3runs-check.txt) |
| Capacity (stress ramp) | Knee at **31–39 new users/s**; the server never crashed | [`stress-knee.txt`](../evidence/stress-knee.txt) |
| Defects | 24 product + 4 test/CI, each linked to a test or a review finding | [`defects.md`](../defects.md) |

**Defect yield by technique:** which technique found each defect *first*
([`test-results.md`](../test-results.md) §3):

| Technique | Defects |
|---|---|
| Scenario tests checking state | D1, D2, D4, D8, D12 |
| State-based (invalid transitions) | D9, D10 |
| Equivalence partitioning | D3, D7, D11 |
| Robustness / negative input | D5, D13 |
| Fault injection | D6, D20 |
| Runtime invariants | D14 |
| Integration on real MongoDB | D15, D16 |
| Coverage analysis | D17 |
| Mutation analysis | D21 |
| Load / stress testing | D22 |
| Review | D18, D19, D24–D28 |

---

## 3.4 Evaluation of the results

### Coverage was misleading on its own
At 92 % statement coverage the mutation score was only **62 %**. I traced
the 85 genuine gaps to **five causes** and fixed each one:

1. **Weak oracles:** tests checked status codes but not error messages.
2. **Unchecked side effects:** six audit event types were never asserted.
3. **Thin test data:** with one order in the store, a lookup that ignored its
   id still found the "right" order.
4. **Untested failure paths:** 10 of 13 handlers had never seen a database
   failure. Fixing this **found D20**.
5. **A flaw in the test double:** the fake database ignored Mongoose's
   `{new: true}` option.

After one round, **no genuine gap remained**. Every one of the 64 undetected
mutants is classified, reproducibly, by
[`scripts/classify-mutants.js`](../../scripts/classify-mutants.js).

### Different levels found different things
Adding the integration tests left coverage **unchanged** (95.17 %), yet only
they found D15 and D16, and they showed that one fuzzing "finding" was a
false positive caused by the fake database. **Line coverage measures which
code ran, not which environment it ran against.**

### Predicting the capacity limit (approach beyond the course material)
The load tests showed that *every* endpoint, even one with a 1 ms median,
had a p99 of about **16 ms**. That is roughly the time of one bcrypt
operation. Reasoning from performance and queueing models:

* the code uses **synchronous** bcrypt, which blocks Node's single thread for
  about 13.4 ms per call;
* each new user costs one hash + one compare, so the server **cannot**
  exceed 1000 ÷ (2 × 13.42) ≈ **37.3 new users/s**, with a 95 % CI of
  37.1–37.4 ([`bcrypt-bench-mac.txt`](../evidence/bcrypt-bench-mac.txt));
* the stress ramp then found the knee at **31–39 users/s**
  ([`stress-knee.txt`](../evidence/stress-knee.txt)), which matches the
  prediction.

This turned an anonymous symptom (tail latency) into a **root cause** (D22),
a **quantified capacity limit**, and a **regression test**
([`event-loop` test](../../__tests__/component/event-loop.component.test.js)).
It also showed that the PR targets pass only because they sit at about ¼ of
capacity. Measurement alone would not have produced that conclusion.
