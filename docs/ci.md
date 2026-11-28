# CI Pipeline and Test Automation (LO5.2–5.4)

## 1. Pipeline design (LO5.2)

`.github/workflows/ci.yml` (GitHub Actions). `.gitlab-ci.yml` is an equivalent
for GitLab, so the project runs on either.

```mermaid
flowchart LR
  P[push / PR] --> S[static<br/>ESLint + npm audit]
  S --> U[unit + component<br/>215 tests, coverage gate]
  S --> I[integration<br/>MongoDB 7 service, combined coverage]
  U --> SP[system + load test<br/>main branch only]
  I --> SP
  N[nightly 02:17 / manual] --> M[mutation testing<br/>break < 80 %]
  N --> F[flakiness<br/>60 repeated runs]
```

| Stage | Runs on | Gate (the job fails if…) | Requirement / LO link |
|---|---|---|---|
| **static** | every push and PR | ESLint reports an *error* (`no-undef`, `no-dupe-keys`, …); `npm audit` finds a **high** or **critical** vulnerability in production dependencies | LO5.1 automated review; D20, D21, D26 |
| **unit + component** | every push and PR | Any test fails, including a known-defect test that unexpectedly passes; coverage falls below 90 % statements / 85 % branches | LO2–LO3; targets from `test-evaluation.md` §2 |
| **integration** | every push and PR, in parallel with unit | Any of the 224 tests fails against a real MongoDB 7 service container | Closes gap **G1** (LO4) |
| **system + performance** | push to `main`, nightly, manual | Supplied system tests fail; the server doesn't start within 30 s; `check-performance.js` reports a PR1–PR3 miss, any 5xx or any failed virtual user | PR1–PR3; uses a **repository secret** for `API_SECRET` instead of the committed one (D24) |
| **mutation** | nightly, manual | Stryker score < 80 % (`thresholds.break`) | LO3/LO4 mutation target |
| **flakiness** | nightly, manual | Any of 60 repeated unit + component runs fails | LO4 flakiness target: 60/60 green gives P(flaky) < 5 % |

**Design choices**

* **Fast feedback first.** The two jobs on every push need no running server
  and finish in about a minute. The expensive checks (load test about 2 min,
  mutation about 6 min, 60 repeated runs about 10 min) run on `main` or
  nightly, where a slow red signal is still useful.
* **Nothing is allowed to fail silently.** The supplied pipeline marked its
  only test job `allow_failure: true` (D25). Here every job is a hard gate.
  Known defects stay visible without breaking the build, because they are
  `it.failing` tests and annotated `eslint-disable` lines that each cite their
  defect ID.
* **Service containers instead of Docker-in-Docker.** The supplied GitLab
  setup needed a self-registered, privileged runner and a manual Docker
  network. The new pipelines use the platform's MongoDB service, so they run
  on free shared runners with no setup.
* **Evidence is kept.** Coverage, mutation reports, Artillery JSON and server
  logs are uploaded as artifacts on every run, including failed ones
  (`if: always()`).

## 2. What is automated (LO5.3)

| Activity | Before (supplied) | Now |
|---|---|---|
| Static review | none | ESLint + `npm audit` on every push |
| Functional tests | system tests in a job that couldn't fail | 215 in-process + 9 integration tests on every push, as gates |
| Coverage | none | Measured and **enforced** (thresholds in `jest.unit.config.js`) |
| Known-defect tracking | none | 29 `it.failing` tests (25 unit/component + 4 integration) + 2 annotated lint suppressions, re-checked on every run |
| Performance | manual Artillery run against wrong URLs (D19) | Fixed profile run and judged automatically against PR1–PR3, with statistics |
| Mutation testing / flakiness | none | Nightly, with thresholds |

**Not automated (and why):** the stress ramp (D22's capacity knee) is left
manual. It deliberately overloads the server, shared CI runners are too
noisy for a stable knee, and the event-loop regression test
(`component/event-loop`) already guards the mechanism on every push.

## 3. Demonstrating the pipeline (LO5.4)

Three demo branches show that each gate **fails when it should** and **passes
when it should**. Each was checked locally first, and the patches are in
`docs/ci-demos/`.

| Branch | Change | Expected pipeline result | Verified locally |
|---|---|---|---|
| `main` | (baseline) | All jobs green; system + performance run | lint 0 errors, 215/215, coverage gate passes |
| `demo/1-regression` | Weakens the admin check on `GET /users` (an accidental security regression) | ❌ **unit**: the decision-table rule `[FR7/SR4] GET /users as owner -> 403` and the audit test for refusals fail | 2 failed / 213 passed |
| `demo/2-fix-D20`, 1st commit | Fixes D20 (login DB-error branch) | ❌ **unit**: *"Failing test passed even though it was supposed to fail"*. The pipeline won't accept a fix until the defect log is updated | 1 failed / 214 passed |
| `demo/2-fix-D20`, 2nd commit | Turns the D20 `it.failing` into a normal regression test | ✅ green | 215/215 |
| `demo/3-lint` | Typo `userId` for `userID` in `orders.js` | ❌ **static**: ESLint `no-undef`; the tests never run | lint exit 1 |

Demo 2 also showed something unplanned (found while building it): **fixing
one defect can unmask another.** While D20 hung the request, the login fuzzer
could never see a 5xx. Once D20 was fixed, an operator-shaped email produced
an answer the fuzzer could judge. That led to giving the fake store real
operator support, so component-level fuzzing now follows the D15 + D5 path.

### How to run it on GitHub

1. Create an **empty** repository on GitHub (no README). Make it readable by
   the auditors: public, or private with them added as collaborators.
2. Under **Settings → Secrets and variables → Actions**, add `API_SECRET`
   with any long random value.
3. In this folder (it is already a git repository with `main` and the three
   demo branches):
   ```bash
   git remote add origin https://github.com/Jinmibobo/STProject.git
   git push -u origin main
   git push origin demo/1-regression demo/3-lint
   git push origin demo/2-fix-D20~1:refs/heads/demo/2-fix-D20   # 1st commit: expect red
   # wait for that run to finish, then:
   git push origin demo/2-fix-D20                                # 2nd commit: expect green
   ```
4. **Actions → CI → Run workflow** on `main`, to run the nightly jobs once on demand.
5. Record the run links (or screenshots) in `docs/evidence/ci-runs.md`.

**Result (22 Nov 2026):** every run behaved as expected (`docs/evidence/ci-runs.md`). CI #1 and #6 on `main` were green, including the load test, a mutation score ≥ 80 % and 60/60 flakiness runs. Demos 1, 2a and 3 failed at the intended gate, and demo 2b was green.
