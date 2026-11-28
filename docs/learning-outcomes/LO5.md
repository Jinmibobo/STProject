# LO5: Conduct reviews and inspections and design and implement automated testing processes

> **In one sentence:** a checklist-driven code review found serious issues
> that no test could see, the most common defect patterns were turned into
> automated checks, and a CI pipeline with hard gates was built and shown on
> GitHub to fail exactly when it should and pass when it should.

| Grading element | Where the evidence is |
|---|---|
| 5.1 Review criteria applied to the code | [`docs/code-review.md`](../code-review.md) |
| 5.2 CI pipeline | [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml), [`docs/ci.md`](../ci.md) §1 |
| 5.3 Automated testing | [`docs/ci.md`](../ci.md) §2 |
| 5.4 Demonstration that the pipeline works | [`docs/evidence/ci-runs.md`](../evidence/ci-runs.md), [Actions runs](https://github.com/Jinmibobo/STProject/actions), [`docs/ci.md`](../ci.md) §3 |

---

## 5.1 Review: criteria, application and findings

### What was reviewed, and why
About **500 lines of product code**: the authentication middleware, the user
and order endpoints, and the models, where testing had shown the most risk.
Also the **build and CI files** (`package.json`, `Dockerfile`, `.env`, the
supplied `.gitlab-ci.yml`), which no test exercises.

### The criteria
A 10-point checklist, with the security items based on the **OWASP API
Security Top 10 (2023)**:

| ID | Criterion |
|---|---|
| C1 | Object- and function-level authorisation |
| C2 | Authentication: token handling, password hashing, secrets |
| C3 | Property-level authorisation: mass assignment, data exposure |
| C4 | Input validation and injection |
| C5 | Resource consumption: rate limiting, blocking work |
| C6 | Error handling: every async path, null checks |
| C7 | Data integrity: validators on update, cascades |
| C8 | Maintainability: dead code, duplication, unused dependencies |
| C9 | Configuration and build: secrets, pinned versions, dependency hygiene |
| C10 | CI and test quality: can tests fail the build? are assertions reachable? |

### Process
Two passes per artefact: a **manual checklist pass** and an **automated
pass** (ESLint + `npm audit`).

### Key findings (20 in total)

| Finding | Severity | Found by |
|---|---|---|
| **The JWT signing secret is committed** (`ThisIsAnAPISecret`), so anyone with the repo can forge a token for any user, including an admin (D24) | High | Review only |
| **The supplied CI stage can never fail** (`allow_failure: true`) (D25) | High | Review only |
| All 20 production-tree vulnerabilities come from test tools listed as production dependencies (D26) | Medium | Review + `npm audit` |
| Unpinned `latest` versions make builds unreproducible (D27) | Medium | Review only |
| bcrypt cost 8 is below OWASP's minimum, but can't be raised safely until hashing is async (interaction with D22) | Low | Review only |
| `err` used where the variable is `error` (D20) | High | Testing (fault injection) **and ESLint** |
| `required` declared twice in the User schema (D21) | Low | Mutation analysis **and ESLint** |
| An unused `Order` import hints that a cascade delete was intended (D16) | Medium | Review **predicted**; integration test confirmed |

### Evaluation of the review
* **Review and testing are complementary:** 8 of the 20 findings are
  invisible to any functional test (configuration, build, CI, design
  trade-offs).
* **Review improved the tests:** it *predicted* D15 and D16 before the
  integration tests confirmed them, and it generalised one mass-assignment
  bug to a pattern appearing in three places.
* **Automating the review pays off:** ESLint flags D20 and D21 in under a
  second, whereas testing needed fault injection and mutation analysis.
* **Limits:** a single reviewer, who also wrote the tests, so this isn't
  independent inspection. A peer review is recommended in LO4.

---

## 5.2 The CI pipeline

```mermaid
flowchart LR
  P[push / PR] --> S[static<br/>ESLint + npm audit]
  S --> U[unit + component<br/>coverage gate]
  S --> I[integration<br/>MongoDB 7 service]
  U --> SP[system + load test<br/>main only]
  I --> SP
  N[nightly / manual] --> M[mutation testing<br/>break below 80 %]
  N --> F[flakiness<br/>60 repeated runs]
```

| Design choice | Reason |
|---|---|
| **Fast jobs first, expensive ones later** | Lint and unit/integration finish in about a minute on every push; load (≈ 2 min), mutation (≈ 6 min) and flakiness (≈ 10 min) run on `main` or nightly |
| **Every job is a hard gate** | Fixes D25. Known defects stay visible without breaking the build via `it.failing` and annotated lint suppressions |
| **A MongoDB service container** | Replaces the supplied Docker-in-Docker setup, which needed a privileged self-hosted runner |
| **Secrets from GitHub, not the repo** | The load-test job uses a repository secret instead of the committed one (D24) |
| **Artifacts kept on every run** | Coverage, mutation reports, Artillery output and server logs are available even when a job fails |
| **GitLab equivalent provided** | [`.gitlab-ci.yml`](../../.gitlab-ci.yml) mirrors the same stages |

---

## 5.3 What is automated

| Activity | Before (supplied) | Now |
|---|---|---|
| Static review | none | ESLint + `npm audit` on every push |
| Functional tests | system tests in a job that couldn't fail | 215 in-process + 9 integration tests on every push, as gates |
| Coverage | not measured | Measured and **enforced** (≥ 90 % statements, ≥ 85 % branches) |
| Known-defect tracking | none | 29 `it.failing` tests + 2 annotated lint suppressions, re-checked on every run |
| Performance | manual, against wrong URLs (D19) | The fixed profile runs automatically and is judged against PR1–PR3 |
| Mutation testing | none | Nightly, fails below 80 % |
| Flakiness | none | Nightly, 60 repeated runs |

**Not automated, deliberately:** the stress ramp. It overloads the server by
design, and shared CI runners are too noisy for a stable capacity knee. The
event-loop regression test guards the mechanism (D22) on every push instead.

---

## 5.4 Demonstration: the pipeline does what it should

Three demo branches show each gate **failing when it should**, and the fix
path **passing when it should**. Every run is visible in the repository's
[Actions tab](https://github.com/Jinmibobo/STProject/actions) and summarised
in [`evidence/ci-runs.md`](../evidence/ci-runs.md):

| Run | Branch | Change | Result | What it proves |
|---|---|---|---|---|
| CI #1 | `main` | (baseline) | ✅ 3 m 56 s | All gates pass on a clean runner, including the system tests and the load test |
| CI #2 | `demo/3-lint` | Typo `userId` for `userID` | ❌ 24 s | ESLint stops it **before any test runs** |
| CI #3 | `demo/1-regression` | Admin check weakened | ❌ | The decision-table rule `[FR7/SR4] GET /users as owner -> 403` catches a security regression |
| CI #4 | `demo/2-fix-D20` (1st commit) | Fixes D20 but leaves its marker | ❌ | *"Failing test passed even though it was supposed to fail"*: a fix can't merge until the defect log is updated |
| CI #5 | `demo/2-fix-D20` (2nd commit) | Marker removed | ✅ | The fix is accepted |
| CI #6 | `main`, manual | Nightly jobs | ✅ 17 m 12 s | Mutation score ≥ 80 %; 60/60 flakiness runs |
| CI #7–#10 | `main`, scheduled | Nightly jobs, 23–26 Nov | ✅ all | Gates stay green over time; 300/300 repeated runs in total |
| CI #11 | `main` | Final documentation push | ✅ 4 m 15 s | The final state of the repository passes every gate |

**Something learned from operating it:** the first Demo 2a run was
**cancelled**, because the 2b commit was pushed seconds later and the
pipeline's `concurrency` setting cancels superseded runs. That is the right
behaviour for everyday work, but demonstrations need commits pushed one run
apart, or the cancelled run re-run (as was done here).

**Building the demos also turned up an unplanned finding:** fixing D20
*unmasked* another behaviour. While D20 made login hang, the fuzzer could
never see the error responses that operator-shaped emails produce. Once D20
was fixed, those responses appeared, which led to the fake database gaining
proper query-operator support.
