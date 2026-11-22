# Code Review and Inspection (LO5.1)

## 1. Scope and method

**Reviewed artefacts.** I chose the code where testing showed the most risk,
plus the build and CI files, which no test exercises:

| Artefact | Size | Why it was selected |
|---|---|---|
| `endpoints/auth.js` | 41 lines | Every protected request passes through it |
| `endpoints/users.js` | 240 lines | Registration, login and admin actions: highest defect density in testing |
| `endpoints/orders.js` | 150 lines | Ownership checks |
| `models/user.js`, `models/order.js` | 69 lines | Data rules |
| `package.json`, `Dockerfile`, `docker-compose.yml`, `.env`, `.gitlab-ci.yml` | n/a | Build, configuration and CI: invisible to tests |
| `__tests__/api/*` (supplied system tests) | 3 files | The tests themselves need review (D18) |

**Process.** I made two passes over each artefact:

1. A **manual checklist pass**, using the criteria in §2.
2. An **automated pass**: ESLint (`npm run lint`, config in `eslint.config.js`) and
   `npm audit --omit=dev`.

Each finding is recorded with its criterion, its location and whether testing
had already found it. Findings that are defects get an ID in `defects.md`.

## 2. Review criteria (checklist)

The security criteria follow the OWASP API Security Top 10 (2023) categories
that apply to a small REST API.

| ID | Criterion | What I checked |
|---|---|---|
| C1 | **Object- and function-level authorisation** (OWASP API1, API5) | Every handler that reads or changes a record checks that the caller owns it or is an Admin, and checks it *before* acting |
| C2 | **Authentication** (API2) | Token parsing and verification, secret handling, password hashing and its cost factor, expiry and revocation |
| C3 | **Property-level authorisation** (API3) | No wholesale `req.body` writes (mass assignment); no sensitive fields in responses |
| C4 | **Input validation and injection** (API8/10) | Types checked before values reach a query; validators also run on update |
| C5 | **Resource consumption** (API4) | Rate limiting; blocking (synchronous) work in request handlers |
| C6 | **Error handling** | Every async path has an error path; null checks happen before dereferencing; errors are logged and answered consistently |
| C7 | **Data integrity** | Uniqueness and enum rules hold on every write path; deletes cascade |
| C8 | **Maintainability** | No dead or duplicated code; no unused imports or dependencies; consistent declarations |
| C9 | **Configuration and build** | No secrets in the repository; pinned versions; production and development dependencies separated; reproducible images |
| C10 | **CI and test quality** | A failing test can fail the pipeline; assertions are reachable; no implicit globals |

## 3. Findings

**Key.** *Test* means testing found it first. *Review* means only review found
it. *Review → test* means review predicted it and a test later confirmed it.

| # | Criterion | Location | Finding | Found by | Defect |
|---|---|---|---|---|---|
| R1 | C2, C9 | `.env:5`, `.env.local:5` | The JWT signing secret is the guessable string `ThisIsAnAPISecret`, **committed to the repository**. Anyone who reads the repo can mint a valid token for *any* user id, including an Admin's, and ids are returned by several endpoints. Because the role comes from the DB (SR3), forging a role claim doesn't work, but forging a **user id** gives a full account takeover | Review | **D24** (High) |
| R2 | C10 | `.gitlab-ci.yml:36` | `allow_failure: true` on the only test stage: **the supplied pipeline can never fail**, whatever the tests report. The images (`docker:latest`) aren't pinned either | Review | **D25** (High) |
| R3 | C9 | `package.json` | `jest` and `jest-measure` are listed as **production** dependencies. **All 20** vulnerabilities `npm audit --omit=dev` reports come through them. 11 of 16 production dependencies (e.g. `cors`, `express-session`, `jwks-rsa`) are never required by server code | Review + `npm audit` | **D26** (Medium) |
| R4 | C9 | `package.json`, `Dockerfile:1` | 12 of 16 production dependencies pinned to `"latest"`, and `FROM node:latest`: builds are not reproducible, so a test result is tied to whatever versions were current that day | Review | **D27** (Medium) |
| R5 | C2, C5 | `users.js:34, 71` | bcrypt cost factor 8 is below OWASP's recommended minimum of 10. **It can't simply be raised**: with synchronous hashing every +1 doubles the event-loop block, which would halve the capacity found in LO3/LO4 (D22). It has to become async first | Review (interaction with D22) | (D22) |
| R6 | C5 | `users.js` `/login` | No rate limiting or lockout on login. Combined with R1's knowledge of ids, nothing slows password guessing | Review | requirements gap G6 |
| R7 | C2 | `auth.js:17` | `jwt.verify` doesn't pin `algorithms: ['HS256']`. jsonwebtoken v9 is safe by default (`alg=none` is rejected, as the unit test shows), but the defence depends on a library default. The 24 h tokens can't be revoked except by deleting the user | Review (+ unit test) | Low, advisory |
| R8 | C6 | `orders.js:69, 145`; `users.js:172` | Three `catch (error)` blocks discard the error without logging it, so failures there leave no trace | ESLint (`no-unused-vars`) | Low, advisory |
| R9 | C6 | `users.js:58` | `message: err` where the variable is `error`: a ReferenceError inside the callback | Test (fault injection) → **ESLint `no-undef`** | D20 |
| R10 | C7, C8 | `models/user.js:16` | `required` declared twice on `email` | Mutation analysis → **ESLint `no-dupe-keys`** | D21 |
| R11 | C7, C8 | `users.js:10` | `Order` is imported but never used in the user endpoints. This is a hint that deleting a user was meant to clean up their orders | Review → test | D16 |
| R12 | C4 | `users.js:55` | `req.body.email` passed straight into `findOne`, so an operator object is evaluated as a query | Review → test | D15 |
| R13 | C3 | `users.js:33, 203`; `orders.js:114` | One pattern, three places: `{ ...req.body }` / `findByIdAndUpdate(id, req.body)` writes whatever the client sends | Test (D12, D4); review generalised it to all three sites (also A1 at register) | D4, D12, A1 |
| R14 | C3 | `users.js` responses | Whole Mongoose documents returned, including `password` | Test + INV-1 | D1 |
| R15 | C6 | `orders.js:107, 136`; `users.js:163` | Property read on a possibly null result *before* the null check | Test | D9, D10 |
| R16 | C7 | `users.js:203`; `orders.js:114` | Updates run without `runValidators` | Test | D8, D11 |
| R17 | C1 | `users.js:141, 230` | Wrong filter field (`user` instead of `_id`), and the route is registered twice (the second copy is dead) | Test; coverage | D2, D17 |
| R18 | C10 | `__tests__/api/api.users-generic.test.js:215–228` | Two implicit globals (`userToDeleteNow`, `userToDeletegenericConfig`) leak between tests. **Fixed** | ESLint `no-undef` | **D28** (test asset, fixed) |
| R19 | C10 | `__tests__/api/*` | Assertions inside `.catch()` are skipped when the request succeeds | Test replay | D18 |
| R20 | C8 | `endpoints/*.js` | `var` mixed with `const`/`let` (5×); `let` that is never reassigned (2×) | ESLint | Style, advisory |

## 4. Evaluation of the review

* **Review and testing find different kinds of defect.** Of the 20 review
  findings, **8 were found only by review or static analysis** (R1–R8). All
  of them are about configuration, build, CI or design trade-offs, which no
  functional test can observe. The serious ones are the committed JWT secret
  (D24) and the CI stage that can never fail (D25). Testing, in turn, found
  behaviour that a read-through missed or under-rated: D5 (a crash on
  non-string input) and D22 (capacity).
* **Review made the testing better.** It *predicted* D15 and D16 before the
  integration tests confirmed them (R11, R12). It also generalised D12
  from one endpoint to the shared `req.body` pattern in three places (R13),
  so the fix is one design rule rather than three patches.
* **Automating the review pays off.** ESLint's `no-undef` and
  `no-dupe-keys` flag D20 and D21 in under a second. Testing needed fault
  injection and mutation analysis to find them. So these rules now **fail the
  CI build** (§5), and the two known instances carry `eslint-disable` comments
  that cite their defect IDs, the static-analysis counterpart of `it.failing`.
* **Limits of this review.** It was done by one reviewer, who had also written
  the tests and so knew where to look. That isn't independent inspection,
  which is why LO4 recommends a peer review as a third detection method. No
  formal metrics (inspection rate, defects per KLOC) were kept beyond the
  counts above. About 500 lines of product code were reviewed, and 14 of the
  20 findings are in them (≈ 28 per KLOC, a high density, as expected for a teaching sample).

## 5. What is automated in CI

| Check | Tool | Gate |
|---|---|---|
| Undefined variables, duplicate keys, other `eslint:recommended` errors | `npm run lint` | Fails the build on any error. Warnings are reported only |
| Known vulnerabilities in production dependencies | `npm run audit:ci` (`--audit-level=high`) | Fails on high or critical. Today: 0 high, 20 moderate (all D26) |
