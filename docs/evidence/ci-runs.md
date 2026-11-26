# CI run evidence (LO5.4)

Repository: https://github.com/Jinmibobo/STProject → Actions → CI (GitHub-hosted `ubuntu-latest` runners).
Screenshots of the run list and of the Demo 2a job graph were taken on 22 Nov 2026.

| Run | Branch / trigger | Commit | Expected | Actual | Duration | What it shows |
|---|---|---|---|---|---|---|
| CI #1 | `main` (push) | a05da50 | ✅ all jobs | ✅ success | 3 m 56 s | Static checks, unit tests (coverage gate), integration on MongoDB 7, the supplied system tests and the Artillery load test judged against PR1–PR3 all pass on a clean runner |
| CI #2 | `demo/3-lint` | 8664bb3 | ❌ static | ❌ failure | 24 s | ESLint `no-undef` stops the typo `userId`; the test jobs never start |
| CI #3 | `demo/1-regression` | f801133 | ❌ unit | ❌ failure | 1 m 26 s | The decision-table rule `[FR7/SR4] GET /users as owner -> 403` and the refusal-audit test catch the weakened admin check |
| CI #4 | `demo/2-fix-D20`, 1st commit | 5d6bc45 | ❌ unit | ❌ failure (after re-run) | 1 m 22 s | *"Failing test passed even though it was supposed to fail"*: a fix is blocked until the defect log is updated. Static ✅; unit ❌; integration ❌ (it re-runs the unit suite for combined coverage); later jobs skipped. The first attempt was **cancelled** by the 2b push, because the `concurrency` setting cancels superseded runs, and was then re-run by hand |
| CI #5 | `demo/2-fix-D20`, 2nd commit | 920af5f | ✅ | ✅ success | 1 m 18 s | With the marker removed, the fix is accepted |
| CI #6 | `main`, manual "Run workflow" | a05da50 | ✅ including nightly jobs | ✅ success | 17 m 12 s | Mutation testing passed its 80 % break threshold, and 60/60 repeated unit + component runs were green → P(flaky failure per run) < 5 % (rule of three) |

**Observation.** The cancelled first Demo 2a run shows the `concurrency:
cancel-in-progress` setting working as designed: in day-to-day work only the
newest commit on a branch matters. For a demonstration, though, commits have
to be pushed one run apart, or the superseded run re-run.
