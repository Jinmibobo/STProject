# LO4: Evaluate the limitations of a given testing process, using statistical methods where appropriate, and summarise outcomes

> **In one sentence:** I listed what the testing missed, set a target with a
> stated reason for every procedure, compared the results with those targets
> using confidence intervals rather than bare numbers, and worked out (with
> projected effects) what it would take to close each gap.

| Grading element | Where the evidence is |
|---|---|
| 4.1 Gaps and omissions | [`docs/test-evaluation.md`](../test-evaluation.md) §1 |
| 4.2 Target levels | [`docs/test-evaluation.md`](../test-evaluation.md) §2 |
| 4.3 Achieved vs target | [`docs/test-evaluation.md`](../test-evaluation.md) §3 |
| 4.4 What would be needed | [`docs/test-evaluation.md`](../test-evaluation.md) §4 |
| Statistics scripts | [`scripts/test-statistics.js`](../../scripts/test-statistics.js), [`perf-stats.js`](../../scripts/perf-stats.js), [`bench-bcrypt.js`](../../scripts/bench-bcrypt.js), [`lib/stats.js`](../../scripts/lib/stats.js) |

---

## The statistical methods used, in plain terms

| Method | What it answers | Where used |
|---|---|---|
| **Wilson confidence interval** | "The mutation score is 83.7 %, but how sure are we, given only 392 mutants?" | Mutation score |
| **Student-t confidence interval** | "What range is the true p95 latency likely in?" | Per-endpoint p95 |
| **Rule of three** | "We saw 0 failures in n trials; what is the highest failure rate still plausible?" Answer: 3/n, with 95 % confidence | Fuzzing, flakiness, missed latency targets |
| **Bootstrap** | Confidence interval for a derived quantity (capacity) | bcrypt capacity model |
| **Capture–recapture (Chapman)** | "Two methods found overlapping sets of defects; how many defects exist in total?" (borrowed from ecology, where it estimates animal populations) | Residual defect estimate |
| **Coefficient of variation** | "Do repeated runs agree?" | Run-to-run spread of p95 |

---

## 4.1 Gaps and omissions

| # | Gap | Consequence |
|---|---|---|
| G1 | Integration tests ran only by hand | Regressions in SR8/DR1/DR3 could go unnoticed. **Closed in LO5:** CI runs them on every push |
| G2 | Most checks run on a fake database | It produced one false positive and hid one fidelity gap |
| G3 | Mutation testing covered only the in-process suites | 5 integration-only mutants are argued, not measured |
| G4 | Almost no concurrency testing | Update/delete races are untested |
| G5 | Unrepresentative performance environment; no soak test | Latencies won't transfer to deployment; slow leaks are invisible, e.g. **D23** |
| G6 | Unspecified attributes (rate limiting, revocation, peak load) | Can't be tested against nothing |
| G7 | The supplied system tests are weak (D18) | Their green results carry little weight |
| G8 | No supply-chain or secret checks | 24 moderate npm vulnerabilities; JWT secret committed (D24) |
| G9 | Some statistical bounds are weak | e.g. flakiness bounded only below 15 % at first |
| G10 | 24 product defects are documented but unfixed | The system isn't releasable as tested |

**D23 was found during this evaluation**, in my own instrumentation: latency
samples are never trimmed, about 83 MB per day at stress-test rates. No test
caught it, because no test runs long enough (G5).

---

## 4.2 Target levels, each with a reason

| Procedure | Target | Reason |
|---|---|---|
| Coverage (statement / branch) | ≥ 90 % / ≥ 85 % | About 5 % of code is unreachable (dead route, catch blocks around code that can't throw), so 100 % is impossible without deleting code |
| Mutation score (raw) | **95 % CI lower bound** ≥ 80 % | Stryker's "high" threshold. Using the lower bound stops a small sample passing by luck |
| Mutation score (adjusted) | CI lower bound ≥ 95 % | Once unkillable mutants are removed, almost everything should be caught |
| Partitions / rules / transitions / handlers | 100 % | Finite and cheap to enumerate, so anything less is an omission |
| Requirements tested | 100 % high-priority; ≥ 95 % overall | High-priority requirements carry security or data-loss risk |
| Fuzzing | ≥ 150 cases per endpoint, 0 violations | Bounds the violation rate below 2 % (rule of three) |
| Flakiness | < 5 % per run | A suite that fails randomly trains people to ignore red builds |
| Performance | PR1–PR3 on the worst of ≥ 3 runs; run-to-run CV ≤ 25 % (or within 2 ms of tool resolution) | A verdict from runs that disagree is unreliable |
| Capacity | ≥ 20 new users/s (2× the specified load) | The real peak is unknown (A3), so 2× is a conventional safety margin |
| Residual defects | Upper end of the interval ≤ 5 | Makes "how many bugs remain?" a number that can be tracked |
| Process | Integration tests in CI | Closes G1 |

---

## 4.3 How the testing compares with the targets

| Measure | Target | Achieved | Met? |
|---|---|---|---|
| Coverage | 90 / 85 % | 92.9 / 91.1 % | ✓ |
| Mutation (raw) | lower bound ≥ 80 % | 83.7 % **[79.7, 87.0]** | ✗ just: the point estimate passes, but the interval dips below 80 |
| Mutation (adjusted) | lower bound ≥ 95 % | 96.5 % **[93.9, 98.0]** | ✗ just |
| Partitions / rules / transitions / handlers | 100 % | 22/22, 40/40, 7/7, 13/13 | ✓ |
| Requirements | 100 % H; ≥ 95 % | 100 %; 97 % | ✓ |
| Fuzzing | ≥ 150, 0 violations | 150 each, 0 → **< 2 %** per endpoint, < 0.2 % overall | ✓ |
| Flakiness | < 5 % | 20/20 locally → < 15 %; then **60/60 in CI → < 5 %**. Four further nightly runs make 300/300 → **< 1 %** | ✓ after LO5 |
| PR1–PR3 | p95 below target in every run | 3/3 runs; **no request over target**, so P(one request misses) **< 0.23 %** | ✓ |
| Run-to-run spread | CV ≤ 25 % | 6 of 7 endpoints; **GET /orders/all 2–15 ms (CV ≈ 119 %)** | ✗ 1 endpoint, explained by D22 |
| Capacity | ≥ 20 users/s | 31–39 users/s; the model predicts 37.3 [37.1, 37.4] | ✓ |
| Residual defects | upper bound ≤ 5 | **≈ 12, interval 0–31** | ✗ |
| Integration in CI | yes | yes, every push | ✓ after LO5 |

**Reading the misses:**
* **Every coverage-style target is met.** The misses concern **confidence**:
  sample sizes and the same few open defects, not missing tests.
* **Capture–recapture:** specification-based tests found 14 functional
  defects, generic oracles (invariants, fuzzing, fault injection) found 5,
  and only 2 were found by both. The small overlap gives a wide interval.
  The two families target *different kinds* of fault, which violates the
  independence assumption and biases the estimate **upwards**. The true
  number is probably lower, but the data can't prove it is below 5.
* **The performance verdict is honest:** the targets pass mainly because
  they sit at about ¼ of measured capacity. At 4× the specified load the
  system would fail them (D22).

---

## 4.4 What would be necessary to reach the targets

| Target at risk | Action | Projected effect |
|---|---|---|
| Mutation lower bounds | Fix D2, D10 and D20 (their `it.failing` tests become normal tests) and run Stryker against the integration suite | Raw ≈ 86.7 % **[83.0, 89.7]**, adjusted ≈ 98.5 % **[96.6, 99.3]**: both pass |
| Flakiness | A nightly 60-run job in CI | **Done in LO5:** < 5 %, and now < 1 % after 300 runs |
| Variability + capacity (D22) | Switch to async `bcrypt.hash` / `compare` (runs on libuv's 4-thread pool) | Tail ≈ 2 ms; capacity ≈ 4× (≈ 140 users/s). **To be confirmed** by re-running the stress ramp; the event-loop test is already the regression check |
| Residual defect estimate | A third, independent detection method (peer review, or schema-driven fuzzing against real MongoDB) | More overlap → narrower interval; three samples let dependence be modelled |
| Integration in CI | MongoDB service container in the pipeline | **Done in LO5** |
| Representative performance, D23 | Separate load machine, Docker image, logging off, ≥ 5 runs, 1-hour soak | Latencies that transfer; D23 becomes visible |
| Requirement gaps | Stakeholders agree on peak load, admin bootstrap, rate limiting | Targets based on real needs, not my assumptions |
| Supply chain | `npm audit` + secret scanning in CI; move test tools to devDependencies | Removes all 20 production-tree vulnerabilities (D26) |
| Releasability | Fix the defects test-first, highest risk first: D15, D12, D4, D1, D5/D20, D22 | Each fix flips one `it.failing` marker |
