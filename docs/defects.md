# Defect Log

**Status key.** **Confirmed** means a test reproduces the defect in the
unit/component suite. **Confirmed (integration)** means the defect was first
predicted from code review and the Mongoose 6 source, then confirmed by the
integration suite against a real MongoDB (`docs/evidence/integration-run.txt`).
**Test asset** means the defect is in the supplied tests or tools, not the
product.

Each product defect has a test that asserts the *required* behaviour and is
marked `it.failing`. When the defect is fixed, that test starts failing as a
signal to remove the marker.

| ID | Requirement | Severity | Status | Symptom | Root cause (file) | Test |
|---|---|---|---|---|---|---|
| D1 | SR6 | High | Confirmed | `POST /register`, `GET /me` and `GET /users` return the bcrypt password hash | Raw Mongoose document is serialised (`users.js`); no `toJSON` transform or `select('-password')` | `users`: "never returns the password hash"; `instrumentation`: INV-1 |
| D2 | FR7, RR1 | Medium | Confirmed | `GET /user/:id` returns the *first* user whatever id is asked for, and never 404 | Queries `{ user: userID }`, which is not a User field, so strictQuery drops it and the filter becomes `{}` (`users.js`) | `users`: "returns the requested user" |
| D3 | FR2, DR1 | Low | Confirmed | Registering `ALICE@test.com` when `alice@test.com` exists gives 400, not 409 | The existence check uses the raw email, but the schema lower-cases on save, so the unique index fires instead | `users`: "differing only in case" |
| D4 | SR5 | High | Confirmed | `PUT /me {password}` stores the new password in plain text, and the user can no longer log in | Body passed straight to `findByIdAndUpdate`, with no hashing (`users.js`) | `users`: "stores a changed password as a hash" |
| D5 | RR3 | High | Confirmed | `POST /login` with a missing **or non-string** password (fuzzing found `0`) never answers. Per the Mongoose 6 source the exception is re-emitted at process level (crash or DoS risk) | `bcrypt.compareSync(undefined, …)` throws inside the `exec` callback, outside the `try` (`users.js`) | `users`: "login with no password" |
| D6 | RR4 | Medium | Confirmed | If the user lookup in the auth middleware fails, the request hangs, with an unhandled rejection | `User.findOne(...).then(ok)` has no rejection handler (`auth.js`) | `auth` (unit) and `robustness` |
| D7 | SR1 | Low | Confirmed | `Authorization: ""` or `"Bearer "` gives 403 (invalid) rather than 401 (missing) | `token == null` is false for `""` (`auth.js`) | `auth`: "401 when empty header" |
| D8 | FR2 | Medium | Confirmed | `PUT /me {email: "broken"}` is accepted | Update runs without `runValidators` (`users.js`) | `users`: "malformed email" |
| D9 | RR1 | Low | Confirmed | `DELETE /user/<missing id>` gives 400, not 404 | `userFound.role` on `null` throws (`users.js`) | `users`: "deleting a user that does not exist" |
| D10 | RR1 | Low | Confirmed | `PUT /order` and `DELETE /order/:id` on a missing order give 400, not 404 | `orderFound.user` is read before the null check (`orders.js`) | `orders` ×2 |
| D11 | RR5 | Medium | Confirmed | `PUT /order {type: "Box3"}` is stored | Update without `runValidators` bypasses the enum (`orders.js`) | `orders`; integration re-check |
| D12 | SR9 | High | Confirmed | The owner can reassign an order to another user (`{user: <id>}`) or orphan it | Whole body passed to `findByIdAndUpdate` (mass assignment) (`orders.js`) | `orders`: "cannot reassign" |
| D13 | QR1 | Low | Confirmed | Malformed JSON gets an HTML error page | No JSON error handler after `express.json()` (`app.js`) | `robustness` |
| D14 | QR1 | Low | Confirmed | A missing token gets plain-text `Unauthorized` rather than JSON | `res.sendStatus(401)` (`auth.js`) | `instrumentation`: INV-3 |
| D15 | SR8 | High | Confirmed (integration) | `POST /login {email: {"$ne": null}, password: <any user's password>}` logs in as the first user | Unvalidated body value used as a query filter (`users.js`) | `integration` |
| D16 | DR3 | Medium | Confirmed (integration) | Deleting a user leaves their orders behind | No cascade (`users.js`). See ambiguity A2 | `integration` |
| D17 | QR4 | Low | Confirmed | Second `GET /user/:userID` handler (lines 220–234) can never run | Duplicate route registration (`users.js`). Found from the coverage report | coverage report |
| D18 | (test asset) | Medium | Confirmed | Supplied system tests pass vacuously: their only `expect` sits inside `.catch()`, so a 2xx response asserts nothing. E.g. "should hit admin user error" passes *because of* D2. There is also a placeholder `expect(true).toEqual(true)` | Missing `expect.assertions(n)` or `rejects` (`__tests__/api/*`) | `users`: "baseline test … actually asserts something" |
| D19 | (test asset) | Medium | Confirmed by review | The Artillery profile calls `/users/register`, `/users/login` and `/orders`, none of which exist, so performance runs measure 404s | Stale URLs (`performance-test.yml`) | review; to fix under LO3 |
| D20 | RR4, RR3 | High | Confirmed | If the user lookup in `POST /login` fails (DB error), the request never answers and the error escapes to process level | The error branch sends `{message: err}`, but the variable is `error`, so it throws a ReferenceError inside the exec callback (`users.js`) | `fault-injection` |
| D21 | QR4 | Low | Confirmed by analysis | The User schema declares `required` twice on `email`; the first one is silently overridden | Duplicate object key (`models/user.js`). Found because its mutant was equivalent | mutation analysis |
| D22 | PR2, PR3 (capacity) | Medium | Confirmed (load + stress test) | Every request queues behind any password hash or check in progress, so CRUD p99 ≈ 16 ms at 10 users/s. Throughput saturates at **≈ 31–39 new users/s** (≈ 120 req/s), after which `/register` p95 climbs to 3.7 s and 11 % of users fail with EPIPE/ECONNRESET | `bcrypt.hashSync` / `compareSync` (≈ 13–14 ms each) block Node's single event loop (`users.js`). The model 1000 ÷ (2 × 13.5 ms) ≈ 37 users/s predicts the observed knee | `evidence/stress-knee.txt`, `performance-3runs-check.txt` |
| D23 | (instrumentation) | Low | Confirmed by review (LO4) | Memory grows without bound in long runs: ≈ 83 MB/day at 120 req/s | `metrics.observe` appends every latency sample to an array that is never trimmed (`instrumentation/metrics.js`). Introduced by my own instrumentation; no test runs long enough to see it (gap G5) | review; needs a soak test |
| D24 | SR3, SR4 (security) | High | Confirmed by review | Anyone who can read the repository can forge a valid JWT for any user id, including an Admin's: a full account takeover | The signing secret `ThisIsAnAPISecret` is committed in `.env` and `.env.local` | code review R1 |
| D25 | (CI) | High | Confirmed by review | The supplied GitLab pipeline can never fail on test failures | `allow_failure: true` on the test stage (`.gitlab-ci.yml`) | code review R2; replaced by the new pipeline |
| D26 | (build) | Medium | Confirmed by review + `npm audit` | The production install carries 20 known (moderate) vulnerabilities and 11 unused packages | Test tools (`jest`, `jest-measure`) listed under `dependencies`; unused libraries never removed (`package.json`) | code review R3. **Bit in practice on 1 Dec:** a critical `cross-spawn` advisory reached production deps via `jest` and failed nightly CI #17 (see `evidence/ci-runs.md`) |
| D27 | (build) | Medium | Confirmed by review | Builds are not reproducible: a test result may not hold for the next install | 12 dependencies pinned to `latest`; `FROM node:latest` (`package.json`, `Dockerfile`) | code review R4 |
| D28 | (test asset) | Low | **Fixed** | A supplied system test leaked two implicit globals between tests | Missing declarations (`api.users-generic.test.js`) | ESLint `no-undef` |
| A1 | SR7 | (open) | Ambiguity | Anyone can self-register with `role: "Admin"` | Requirement unclear. The supplied setup depends on it | `users`: "self-register as Admin" |
