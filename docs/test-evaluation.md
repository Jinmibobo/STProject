# Evaluation of the Testing Process (LO4)

This document looks at the testing *process* as a whole: what it missed
(4.1), the target level set for each procedure and why (4.2), how the
results compare with those targets (4.3), and what it would take to reach
the targets that were missed (4.4). Wherever a figure is an estimate, it is
reported with a 95 % interval rather than as a bare number. The scripts that
produce every figure are listed in §5.

## 1. Gaps and omissions (LO4.1)

| # | Gap | Consequence | Evidence |
|---|---|---|---|
| G1 | **Integration tests run only by hand.** They are not in CI | A regression in SR8, DR1 or DR3, which only real MongoDB exposes, would go unnoticed until someone runs `test:integration` | `test-plan.md` |
| G2 | **Most checking happens on a test double.** 141 of 222 tests and almost all coverage come from the fake store | The double has already produced one false positive (`{email: []}`) and hidden one gap (`{new: true}`) until mutation testing exposed it. It doesn't model query operators, so component-level fuzzing can't see operator injection (D15) | `test-results.md` §4 |
| G3 | **Mutation testing covered only the in-process suites**, and each equivalence judgement was made by one person | 5 integration-only mutants are argued to be covered, not measured. The adjusted score depends on my classification rules | `evidence/mutation/classification.txt` |
| G4 | **Concurrency is barely tested.** There is one race (duplicate registration) | Update/delete races on one order and simultaneous role changes are untested | `integration/api` |
| G5 | **The performance environment is not representative.** The load generator and server share one laptop, MongoDB is local, and INV-1 logs a warning on every registration. There is **no soak test** | Absolute latencies won't transfer to a deployment. Slow leaks would go unseen, including **D23** (see below) | `evidence/performance-*` |
| G6 | **Some quality attributes are not specified, so they are not tested**: rate limiting / brute-force protection, token revocation, availability, the expected peak load (A3) | The tests can only confirm what the requirements state. Brute-forcing `/login` is untested | `requirements.md` §7 |
| G7 | **The supplied system tests are still weak (D18) and were not re-run** | Their 42 green results carry little weight | `defects.md` |
| G8 | **Supply-chain and secret checks are missing.** `npm install` reported 20 moderate vulnerabilities (24 after my test tooling was added, so the tooling itself adds risk), and `API_SECRET` is committed in `.env` | Neither would be caught by any functional test | your `npm install` output, `.env` |
| G9 | **Several statistical bounds are weak.** 20 runs bound flakiness only below 15 %, 150 cases per endpoint bound violations below 2 %, and the capture–recapture interval is wide | Some "zero failures" claims sound stronger than the data supports | §3 |
| G10 | **The start-up half of RR4 is untested**, and the **20 known product defects are unfixed** | The system is not releasable as tested. The suite shows the defects but does not remove them | `defects.md` |

**D23, found during this evaluation:** `instrumentation/metrics.js` stores
every latency sample in an array that is never trimmed. At the 120 req/s
reached in the stress test that is about 10 million samples, or about 83 MB,
per day. No test catches it because no test runs long enough (G5). It is a
defect in the instrumentation I added, not in the original product.

## 2. Target levels and why (LO4.2)

| Procedure | Measure | Target | Why this level |
|---|---|---|---|
| Unit + component | Statement / branch coverage of product code | ≥ 90 % / ≥ 85 % | About 5 % of product statements can't be reached (dead route D17, catch blocks around code that can't throw), so 100 % is impossible without deleting code. 90 % allows only those |
| Mutation testing | Raw score, **95 % CI lower bound** | ≥ 80 % | Stryker's own "high" threshold. Using the lower bound means a small mutant set can't pass by luck |
| | Adjusted score (excluding equivalent and unreachable), CI lower bound | ≥ 95 % | Once mutants that can't be killed are removed, almost every remaining fault should be detected |
| | Genuine test gaps | 0 | Each one is a fault the suite would let through |
| Specification-based | Partitions, decision-table rules, transitions (including invalid ones), handlers under fault injection | 100 % each | Each set is finite and cheap to enumerate, so anything below 100 % is an omission |
| Requirements | H-priority / all requirements with an executed test | 100 % / ≥ 95 % | High-priority requirements carry security or data-loss risk |
| Fuzzing | Cases per endpoint; violations outside known defects | ≥ 150; 0 | 150 clean cases bound the per-endpoint violation rate below 2 % (rule of three) for a suite that still runs in seconds |
| Flakiness | 95 % upper bound on P(flaky failure per run) | < 5 % (needs ≥ 60 consecutive green runs) | A suite that fails 1 time in 20 for no reason trains people to ignore red builds |
| Performance | PR1–PR3 p95 (worst of ≥ 3 runs), 0 × 5xx, 0 failed users | as in `requirements.md` | Defined in LO1 from the supplied thresholds |
| | Between-run spread of each endpoint's p95 | CV ≤ 25 %, **or** a range within 2 ms where p95 is near Artillery's 1 ms resolution | If runs disagree by more than that, a verdict from any single run is unreliable. The 2 ms allowance is needed because Artillery reports whole milliseconds: going from 1 to 2 ms is already a 50 % CV |
| | **Capacity**: sustained new users/s with p95 < 500 ms and < 1 % failed users | ≥ 20 (2× the PR load) | The real peak is unknown (A3), so 2× headroom over the specified load is a conventional safety margin |
| Residual defects | Upper end of the capture–recapture 95 % interval for undetected functional defects | ≤ 5 | Turns "how many defects remain?" into a number that can be tracked |
| Process | Integration suite in CI on every commit | yes | Closes G1 |

## 3. Achieved vs targets (LO4.3)

| Measure | Target | Achieved | Met? | Why the result differs from the target |
|---|---|---|---|---|
| Statement / branch coverage | ≥ 90 / ≥ 85 % | 92.9 % / 91.1 % | ✓ | Every uncovered statement is dead, unreachable or behind a known defect |
| Mutation score, raw | CI lower bound ≥ 80 % | **83.7 % [79.7, 87.0]** | ✗ (just) | The point estimate passes, but with 392 mutants the interval still reaches below 80 % |
| Mutation score, adjusted | CI lower bound ≥ 95 % | **96.5 % [93.9, 98.0]** | ✗ (just) | Same reason. The 7 defect-shadowed mutants count against it until D2, D10 and D20 are fixed |
| Genuine mutation gaps | 0 | 0 (from 85) | ✓ | |
| Partitions / rules / transitions / handlers | 100 % | 22/22, 40/40, 7/7, 13/13 | ✓ | |
| H-priority / all requirements tested | 100 % / ≥ 95 % | 100 % / 97 % (34/35) | ✓ | QR2 is met by design, not by a test |
| Fuzzing | ≥ 150 per endpoint, 0 violations | 150 per endpoint, 0 (login P1 excluded for D5) → **< 2.0 % per endpoint, < 0.2 % overall** | ✓ | The bound only holds for the generator's input distribution |
| Flakiness | < 5 % | 20/20 green locally → < 15 %; **60/60 green in CI #6 → < 5 %** | ✓ (after LO5) | The nightly CI job provided the repetitions the local run lacked |
| PR1–PR3 | p95 < target in every run | All pass in 3/3 runs, by at least 33× (worst: GET /orders/all 15 ms vs 500 ms) | ✓ | No single request in any run exceeded its target (slowest order request 24 ms), so by the rule of three P(one request misses its target) < **0.23 %** per order endpoint and login, and < 0.53 % for GET / (`evidence/perf-stats.txt`) |
| Between-run spread of p95 | CV ≤ 25 % or range ≤ 2 ms | 4 endpoints CV 0 %; POST /order 2–3 ms and GET /order/:id 1–2 ms (within resolution); **GET /orders/all 2–15 ms, CV ≈ 119 %** | ✗ (1 of 7) | At the 95th percentile, whether that endpoint's requests waited behind a 13–14 ms bcrypt call is close to a coin toss (D22) |
| Capacity | ≥ 20 users/s | p95 45 ms and 0 failures at ≈ 31 users/s; the knee is at 31–39 users/s | ✓ | 1.5–2× above this target, but only 3–4× above the PR load, because synchronous bcrypt sets the ceiling. **The bottleneck model is confirmed**: on the test Mac bcrypt takes 13.42 ms [13.36, 13.47] per call, which predicts a ceiling of **37.3 users/s [37.1, 37.4]**, inside the observed knee of 31–39 (`evidence/bcrypt-bench-mac.txt`) |
| Undetected functional defects (Chapman) | upper bound ≤ 5 | **≈ 12, 95 % interval 0–31** | ✗ | The two technique families overlap on only 2 of 17 defects. Because they target different *kinds* of fault, the independence assumption fails, which biases the estimate upwards. It is therefore a pessimistic bound: the true number is probably lower, but the data can't show it is below 5 |
| Integration in CI | yes | yes: runs on every push (CI #1–#6) | ✓ (after LO5) | |

**Summary.** Every *coverage-style* target was met: once a technique's input
set is finite, it was covered completely. The targets that were missed are
the ones that ask **how confident** we can be: the CI lower bounds on the
mutation score, flakiness, run-to-run variability and residual defects. All
of them come down to sample size or to the same open defects, not to missing
tests. One more point: the PR targets pass mostly because they sit at about a
quarter of the measured capacity. If the real peak turned out to be 4× the
specified load, the system would fail it (D22).

## 4. What it would take to reach the targets (LO4.4)

| Target missed / at risk | Action | Expected effect (projected) |
|---|---|---|
| Mutation CI lower bounds | Fix D2, D10 and D20. Their `it.failing` tests already exist and become ordinary tests, which kill the 7 defect-shadowed mutants. Run Stryker against the integration suite too, to measure the 5 integration-only mutants | Raw score ≈ 340/392 = 86.7 % [83.0, 89.7] and adjusted ≈ 98.5 % [96.6, 99.3]: **both lower bounds pass** |
| Flakiness bound | A nightly CI job running the unit + component suite 60× (about 6 minutes) | 60/60 green → P(flaky) < 5 % (300 runs → < 1 %) |
| Variability and capacity (D22) | Switch to async `bcrypt.hash` / `bcrypt.compare`, which run on libuv's thread pool (4 threads by default). The event-loop regression test is already written | The `GET /orders/all` tail should drop to ≈ 2 ms (CV well under 25 %). Capacity is predicted to rise about 4× (one bcrypt stream per pool thread) to ≈ 140 new users/s. **Must be confirmed by re-running the stress ramp** |
| Residual defect estimate | Add a third, independent detection method: a peer code review against a checklist, or schema-driven fuzzing against real MongoDB, which would see operator injection. Then use a multi-sample capture–recapture estimator | More overlap between methods narrows the interval. With three samples the dependence between methods can be modelled instead of assumed away |
| Integration in CI (G1) | A GitHub Actions / GitLab job with a MongoDB service container running `test:coverage:all` | Closes G1 and keeps D15/D16-class behaviour checked on every commit (LO5) |
| Representative performance (G5, D23) | Load generator on a separate machine, server in the Docker image, logging off, ≥ 5 runs; a 1-hour soak test watching memory | Latencies that transfer to deployment; D23 becomes visible (and is fixed with a bounded reservoir sample) |
| Requirement gaps (G6) | Ask the stakeholders to agree a peak load (A3), an admin bootstrap rule (A1), and rate-limiting and token-revocation requirements | Targets that come from real needs rather than my assumptions |
| Supply chain (G8) | `npm audit --audit-level=high` and secret scanning in CI, plus moving `API_SECRET` out of the repository | Catches a class of risk that functional tests can't see |
| Releasability (G10) | Fix the 20 product defects test-first. The 25 `it.failing` tests are ready-made red tests, in priority order: D15, D12, D4, D1, D5/D20, D22 | Each fix flips one marker. Without the fixes, the suite documents the system's risks but doesn't reduce them |

## 5. How the figures were produced

| Figure | Script | Evidence |
|---|---|---|
| Mutation CIs, fuzzing and flakiness bounds, capture–recapture | `node scripts/test-statistics.js 20` | `evidence/test-statistics.txt`, `evidence/detection-matrix.json`, `evidence/flakiness-20-runs.txt` |
| Per-endpoint p95 CIs, CV, P(missing the target) | `node scripts/perf-stats.js performance-run{1,2,3}.json` | `evidence/perf-stats.txt` |
| bcrypt cost and predicted ceiling | `node scripts/bench-bcrypt.js 300` | `evidence/bcrypt-bench-*.txt` |
| Capacity knee | stress ramp | `evidence/stress-knee.txt` |
| Event-loop blocking | `component/event-loop` | `evidence/event-loop-blocking.txt` |
