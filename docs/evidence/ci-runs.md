# CI run evidence (LO5.4)

Fill in after pushing (see docs/ci.md §3). Paste the run URL from the Actions tab.

| Branch / trigger | Expected | Actual | Run link |
|---|---|---|---|
| main (push) | ✅ all jobs | | |
| demo/1-regression | ❌ unit | | |
| demo/2-fix-D20 (1st commit) | ❌ unit ("Failing test passed") | | |
| demo/2-fix-D20 (2nd commit) | ✅ | | |
| demo/3-lint | ❌ static | | |
| main (Run workflow: nightly jobs) | ✅ mutation ≥ 80 %, 60/60 flakiness | | |
