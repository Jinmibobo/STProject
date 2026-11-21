# Requirements Catalogue: ST Sample "Box Shop" API

The supplied project has no formal specification. These requirements were
**derived** from three sources, and each one records which:

* **R**: the README (stated behaviour, e.g. roles and box types)
* **C**: the code's own comments and intent (e.g. "Admins can NOT add orders for other members")
* **D**: derived by me from good practice for this kind of system, where the README is silent
  (e.g. password hashes must not leak). Derived requirements are the most open to challenge, so they are flagged.

**Levels.** **U** = unit (one function or module, no I/O), **I** = integration
(components together, e.g. endpoint + auth middleware + DB), **S** = system
(the running service over HTTP, end to end).

**Priority.** This is the risk if the requirement is broken: **H** (security or data
loss), **M** (wrong behaviour a user would notice), **L** (cosmetic or consistency).

## 1. Functional requirements

| ID | Requirement | Src | Level(s) | Pri |
|---|---|---|---|---|
| FR1 | A visitor can register with name, email, password and address. Role is `User` or `Admin` and defaults to `User`. Success returns 201 and the created user. | R, C | U (schema), I, S | H |
| FR2 | Registration is refused with 400 if the email is malformed or a required field is missing, and with 409 if the email is already registered. | C | U (validator, schema), I | M |
| FR3 | `POST /login` with correct credentials returns 200, a JWT valid for 24 h and the user's id/email/role/name. A wrong password returns 401 with `accessToken: null`. An unknown email returns 404. | C | I, S | H |
| FR4 | An authenticated user can read (`GET /me`) and update (`PUT /me`) their own profile, but cannot change their own role (403). | C | I, S | H |
| FR5 | An authenticated user can place an order of type `Box1` or `Box2` (default `Box1`) with an optional description. The order is always owned by the caller: nobody, admins included, can place an order for someone else. | R, C | U (schema), I | H |
| FR6 | A user can list their own orders, read one of their own orders, update it and delete it. | C | I, S | M |
| FR7 | An Admin can list all users, read any user, list any user's orders and read, update or delete any order. | R, C | I, S | M |
| FR8 | An Admin can delete a simple user but not another Admin (403). | C | I, S | M |
| FR9 | `GET /` is an unauthenticated health check returning 200 `{"message":"OK"}`. | C | S | L |
| FR10 | Unknown routes return 404. | C | S | L |
| FR11 | Every order records when it was created and last updated (`createdAt`, `updatedAt`). *Added during development, test-first (see test-plan.md, iteration 5).* | D | U, I | M |

## 2. Security requirements

| ID | Requirement | Src | Level(s) | Pri |
|---|---|---|---|---|
| SR1 | Every endpoint except `/`, `/register` and `/login` needs a bearer JWT. A missing token gives 401. An invalid, tampered, unsigned or expired token gives 403. | C | U (middleware), I | H |
| SR2 | A token belonging to a deleted user is rejected (403), even if it has not expired. | C | U, I, S | H |
| SR3 | The caller's role comes from the database on every request, never from the token, so a forged or stale role claim has no effect. | C | U | H |
| SR4 | A simple user cannot read, modify or delete another user's data or orders (403), and a denied request changes nothing. | R, C | I | H |
| SR5 | Passwords are stored only as bcrypt hashes, including after a profile update. | R | I | H |
| SR6 | No API response ever contains a password hash. | D | I, S | H |
| SR7 | A user cannot raise their own privileges. *Open question A1: may an anonymous visitor self-register as Admin?* | R, D | I | H |
| SR8 | Request fields used in database queries are treated as values, not query operators (no NoSQL operator injection, e.g. `{"$ne": null}`). | D | I | H |
| SR9 | A user cannot change who owns an order (no mass assignment of `user` / `_id`). | C, D | I | H |

## 3. Robustness requirements

| ID | Requirement | Src | Level(s) | Pri |
|---|---|---|---|---|
| RR1 | Operations on a resource that does not exist return 404, not 400 or 500. | C | I | L |
| RR2 | A malformed id (not an ObjectId) returns 400 and does not crash the service. | D | I | M |
| RR3 | Missing or malformed request bodies (missing fields, invalid JSON) give a 4xx answer. The process never crashes and the request never goes unanswered. | D | I, S | H |
| RR4 | If the database fails mid-request, the client gets an error response, not a hang. If the database is unreachable at start-up, the process exits with an error. | C (server.js) | I | M |
| RR5 | An order can never hold a type outside {Box1, Box2}, whether it gets there by create **or** update. | R | U, I | M |

## 4. Data-integrity requirements

| ID | Requirement | Src | Level(s) | Pri |
|---|---|---|---|---|
| DR1 | Email addresses are unique regardless of case or surrounding whitespace, including under concurrent registrations. | C (schema) | U, I | M |
| DR2 | Every order created through the API references an existing user. The schema allows 0..N, so the API must enforce this. | C | U, I | M |
| DR3 | Deleting a user leaves no orphaned orders. *Open question A2.* | D | I | M |

## 5. Measurable quality attributes (performance)

The README gives no figures. These targets are assumptions, set from the
supplied `app.performance.test.js` thresholds (100 ms) and the Artillery
profile (10 arrivals/s for 10 s). They are recorded so they can be argued
with.

| ID | Requirement | Measure | Level | Pri |
|---|---|---|---|---|
| PR1 | Health check is fast. | p95 < 100 ms at 10 req/s on a developer laptop | S | L |
| PR2 | Order operations stay responsive under the Artillery profile. | p95 < 500 ms for POST/GET/PUT/DELETE order, 0 % 5xx, at 10 arrivals/s for 10 s | S | M |
| PR3 | Login stays usable even though bcrypt is deliberately slow. | p95 < 1000 ms at 10 req/s (bcrypt cost 8) | S | M |

## 6. Qualitative requirements

| ID | Requirement | How it is judged | Pri |
|---|---|---|---|
| QR1 | Errors use one consistent JSON format: `{"message": "..."}`. | Checked by the runtime invariant INV-3 and by review | L |
| QR2 | Testability: the HTTP application can be exercised without starting a server or a real database. | Met by splitting out `app.js` (see test-plan.md, iteration 1) | M |
| QR3 | Observability: every request can be traced (request id, latency, outcome), and security-relevant events are audited. | Met by the instrumentation (instrumentation.md) | M |
| QR4 | Maintainability: no duplicated or unreachable code paths. | Code review and coverage gaps (e.g. duplicate `GET /user/:userID`) | L |

## 7. Open questions and ambiguities

| ID | Question | Assumption made for testing | Why it matters |
|---|---|---|---|
| A1 | May anyone self-register as Admin? The README describes elevated Admin rights but `/register` accepts `role` from the caller. The supplied test setup creates Admins this way. | Assumed **no** (SR7). The test is marked as a known deviation, not a confirmed bug. | If the assumption is wrong, the "defect" is really a missing admin-bootstrap mechanism. |
| A2 | What happens to a user's orders when the user is deleted? | Assumed they should be removed or blocked (DR3). | Orphaned orders break DR2 and leak data in admin views. |
| A3 | Are the performance figures in section 5 the right ones? | Taken from the supplied tests (PR1–PR3). | Without a stated load profile, performance results are only indicative. |

## 8. Coverage of requirement types and levels

| Type | Count | U | I | S |
|---|---|---|---|---|
| Functional | 11 | 4 | 9 | 8 |
| Security | 9 | 3 | 8 | 2 |
| Robustness | 5 | 1 | 5 | 1 |
| Data integrity | 3 | 2 | 3 | 0 |
| Performance (measurable) | 3 | 0 | 0 | 3 |
| Qualitative | 4 | n/a | n/a | n/a |

Most requirements sit at the integration level, because this is an API whose
behaviour mostly comes from handlers, middleware and the database working
together. Unit-level requirements cluster around the pure logic: the email
rule, schemas and the token check.
