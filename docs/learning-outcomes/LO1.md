# LO1: Analyse requirements to determine appropriate testing strategies

> **In one sentence:** I turned a sample project with no specification into
> 35 testable requirements of six types, placed each at the test level where
> it can be checked, chose a technique to fit each one, and then criticised my
> own choices.

| Grading element | Where the evidence is |
|---|---|
| 1.1 Range of requirements | [`docs/requirements.md`](../requirements.md) §1–§6 |
| 1.2 Level of requirements | [`docs/requirements.md`](../requirements.md) §8, plus the "Level(s)" column of every table |
| 1.3 Test approach for each requirement | [`docs/test-strategy.md`](../test-strategy.md) §1–§2 |
| 1.4 Appropriateness of the approach | [`docs/test-strategy.md`](../test-strategy.md) §4 |

---

## 1.1 Range of requirements

### The starting point
The supplied project only has a README describing roles and box types. There
is no requirements document. So I **derived** the requirements myself, and I
recorded where each one came from, so that a reader can tell which
requirements are stated and which are my assumptions:

| Source tag | Meaning | Example |
|---|---|---|
| **R** | Stated in the README | "Admins can manage users" → FR7 |
| **C** | Implied by the code or its comments | "Admins can NOT add orders for other members" → FR5 |
| **D** | Derived by me from good practice, where the README is silent | "Password hashes must never be returned" → SR6 |

### What the catalogue contains

| Type | Count | Examples |
|---|---|---|
| Functional (FR) | 11 | FR3: login returns a JWT valid for 24 h; FR8: an admin can delete users but not other admins |
| Security (SR) | 9 | SR1: missing token → 401, invalid token → 403; SR8: no NoSQL operator injection; SR9: no mass assignment |
| Robustness (RR) | 5 | RR3: malformed bodies get a 4xx answer and never crash the process; RR4: graceful behaviour when the database fails |
| Data integrity (DR) | 3 | DR1: emails unique regardless of case, including under concurrent registration; DR3: no orphaned orders |
| **Measurable** performance (PR) | 3 | PR2: order operations p95 < 500 ms at 10 users/s, with 0 % 5xx |
| Qualitative (QR) | 4 | QR1: one consistent JSON error format; QR3: requests are traceable |

Each requirement also has a **risk priority** (High, Medium or Low), which
later decides which ones get the fastest and most thorough tests.

### Ambiguities are recorded, not guessed
Three questions could not be settled from the project itself, so they are
logged with the assumption made for testing (§7):

* **A1:** may anyone self-register as Admin? The code allows it, but it looks
  like a security hole. I assumed "no", and the test for it is marked as an
  open question rather than a confirmed bug.
* **A2:** what happens to a user's orders when the user is deleted?
* **A3:** are my performance figures the right ones? They came from the
  supplied tests' thresholds.

**How this meets the criterion:** the grading scheme asks for "a range of
different types… functional, measurable quality attributes, qualitative".
All three are present, plus security, robustness and data integrity, each
with concrete, testable wording.

---

## 1.2 Level of requirements

Every requirement is tagged with the level(s) at which it can be checked:
**U**nit, **I**ntegration or **S**ystem. §8 of the requirements document
counts them:

| Type | Unit | Integration | System |
|---|---|---|---|
| Functional | 4 | 9 | 8 |
| Security | 3 | 8 | 2 |
| Robustness | 1 | 5 | 1 |
| Data integrity | 2 | 3 | 0 |
| Performance | 0 | 0 | 3 |

**Why most requirements sit at integration level:** in a REST API,
behaviour emerges from a route handler, the authentication middleware and the
database working *together*. Unit-level requirements cluster around the pure
logic (the email rule, the schemas, the JWT check). System-level requirements
are the end-to-end flows and the performance attributes.

**How the system level is actually verified:**
* the supplied system tests run against the live server in CI;
* the Artillery load test runs against the live server and is judged
  automatically against PR1–PR3 (`.github/workflows/ci.yml`, job
  "system-and-performance");
* the stress test locates the capacity limit of the running system
  ([`evidence/stress-knee.txt`](../evidence/stress-knee.txt)).

**Honest weakness:** system level has the fewest requirements, and PR1–PR3
rest on targets I assumed (A3).

---

## 1.3 Identifying a test approach for each requirement

The strategy chooses each technique to **fit the shape of the requirement**,
instead of applying one style everywhere:

| Requirement shape | Technique | Example requirement | Test file |
|---|---|---|---|
| A rule over a large input space | Equivalence partitioning + boundary values | Email validity (FR2) | [`unit/validators`](../../__tests__/unit/validators.unit.test.js) |
| Declarative constraints | Partition each constraint | Required fields, enums (FR1, RR5) | [`unit/models`](../../__tests__/unit/models.unit.test.js) |
| Known attack patterns | Negative security tests | Expired, unsigned and tampered tokens (SR1–SR3) | [`unit/auth`](../../__tests__/unit/auth.unit.test.js) |
| A combinatorial rule set | Decision table (endpoint × actor × ownership) | Who may do what (SR4, FR6–FR8) | [`component/access-control`](../../__tests__/component/access-control.component.test.js) |
| A lifecycle | State-based testing, including invalid transitions | Order create → update → delete → 404 | [`component/orders`](../../__tests__/component/orders.component.test.js) |
| Behaviour under failure | Fault injection | Database down mid-request (RR4) | [`component/fault-injection`](../../__tests__/component/fault-injection.component.test.js) |
| A property over *all* sequences | Seeded property-based test | "No order is ever lost" (DR2) | [`component/instrumentation`](../../__tests__/component/instrumentation.component.test.js) |
| A property over *all* responses | Runtime invariants | No password in any response (SR6) | [`instrumentation/invariants.js`](../../instrumentation/invariants.js) |
| Real database behaviour | Integration tests on MongoDB | Unique index under concurrency, operator injection (DR1, SR8) | [`integration/api`](../../__tests__/integration/api.integration.test.js) |
| Latency distributions | Load testing with percentiles | PR1–PR3 | [`performance-test.yml`](../../__tests__/performance/performance-test.yml) |
| Qualitative properties | Review + coverage gaps | Maintainability (QR4) | [`code-review.md`](../code-review.md) |

The strategy also adds a **component level** that the supplied project didn't
have: the whole Express application running in-process on a fake database.
That made the handlers' error paths reachable in about 2 seconds without
Docker ([`test-strategy.md`](../test-strategy.md) §1).

---

## 1.4 Assessing the appropriateness of the approach

§4 of the strategy is a self-critique, written before the results were known
and later confirmed by them:

**Strengths**
* Every high-priority requirement has a test at the cheapest level that can
  show it failing.
* Tests check **stored state, not just status codes**. That turned out to
  matter: D1 (password hash leaked) and D4 (password stored in plain text)
  both return the *correct* status code with the *wrong* effect.

**Limitations I identified, and what happened to them**

| Limitation | Consequence | What happened |
|---|---|---|
| The fake database is only a model of Mongoose | It could agree with the code but not with MongoDB | Confirmed in LO3: one fuzzing "finding" was a fake-store false positive, caught by the integration tests |
| SR8 depends on the integration suite | Unverified until it runs | It ran in LO2 and confirmed D15 (NoSQL injection login) |
| Security testing is example-based | Unknown attack shapes are missed | Fuzzing was added in LO3 |
| Performance targets are assumptions (A3) | A "pass" may not mean much | LO3/LO4 showed the targets sit at about ¼ of measured capacity |
| My own derived requirements may be wrong | A1 may not be a bug at all | Recorded as an open question, not a defect |

**How this meets the criterion:** the scheme says *"understanding the
limitations of your approach is as important as having a perfect match."*
Each limitation is named, its consequence explained, and (where possible)
followed up with evidence.
