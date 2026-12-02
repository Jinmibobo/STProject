# Software Testing Sample Project

**This is the sample test project for Software Testing Course at the University of Edinburgh**.

The project exposes an API related to operations regarding User registration, authentication and usage, allowing a simple order placement of predefined boxes of an imaginary food shop under a limited amount of choices (`Box1` and `Box2`). The system also poses different user access levels (`Admin` and `User`), with elevated permissions to the administrator and respective restrictions to the simple user.

The project is written in JavaScript (utilizing some of ES6 features such as destructuring and `async/await` instead of promises, while keeping some of CommonJS traits, such as module loading via `require`), utilizing `Node.js` engine. In addition, `MongoDB` is utilized for the Database, and `Mongoose` package is utilized for usage in the project (DB schema definition, CRUD operations).

The system utilizes `JWT` for authentication and `Bcrypt` for password encryption.
The system utilizes `Express` package for API buildup. 

For testing purposes, we utilize `Jest` for Unit & Integration Tests. Although a UI interface is not included, you can always build a UI on top of the system and utilize additional frameworks for testing, such as `Puppeteer`.

In addition, for performance testing and metrics reporting, we utilize [`Artillery`](https://www.artillery.io/).

## Testing Portfolio (Software Testing coursework)

Repository: https://github.com/Jinmibobo/STProject

**Start here:** one detailed page per learning outcome, each walking through its four grading elements (x.1–x.4) with links to the evidence ([index](docs/learning-outcomes/README.md)):

| LO | Detailed page |
|---|---|
| LO1: Analyse requirements to determine testing strategies | [`docs/learning-outcomes/LO1.md`](docs/learning-outcomes/LO1.md) |
| LO2: Test plans with instrumented code | [`docs/learning-outcomes/LO2.md`](docs/learning-outcomes/LO2.md) |
| LO3: Testing techniques, coverage and yield | [`docs/learning-outcomes/LO3.md`](docs/learning-outcomes/LO3.md) |
| LO4: Limitations of the testing process, with statistics | [`docs/learning-outcomes/LO4.md`](docs/learning-outcomes/LO4.md) |
| LO5: Reviews, inspections and automated testing (CI) | [`docs/learning-outcomes/LO5.md`](docs/learning-outcomes/LO5.md) |

The detailed pages draw on these supporting documents in `docs/`:

| Document | Learning outcome |
|---|---|
| [`docs/learning-outcomes/`](docs/learning-outcomes/README.md): one guided page per learning outcome (above) | LO1–LO5 |
| [`docs/requirements.md`](docs/requirements.md): 35 requirements by type, level and priority, plus open questions | LO1.1, LO1.2 |
| [`docs/test-strategy.md`](docs/test-strategy.md): technique per requirement, and an assessment of the approach | LO1.3, LO1.4 |
| [`docs/test-plan.md`](docs/test-plan.md): TDD iteration log, traceability matrix and plan evaluation | LO2.1, LO2.2 |
| [`docs/instrumentation.md`](docs/instrumentation.md): logger, tracer, metrics, audit, invariants and their evaluation | LO2.3, LO2.4 |
| [`docs/test-results.md`](docs/test-results.md): planned vs implemented, adequacy criteria, results, mutation analysis, defect yield | LO3 |
| [`docs/test-evaluation.md`](docs/test-evaluation.md): gaps, targets, achieved vs target with confidence intervals, what is needed | LO4 |
| [`docs/code-review.md`](docs/code-review.md): review criteria, 20 findings, review vs testing | LO5.1 |
| [`docs/ci.md`](docs/ci.md): pipeline design, gates, automation, demo branches | LO5.2–5.4 |
| [`docs/defects.md`](docs/defects.md): defects found, each linked to a test | LO2–LO5 |
| [`docs/evidence/`](docs/evidence): raw test runs, coverage, TDD red/green runs, mutation reports, performance and stress results, statistics, CI run log | all |

| Command | Runs | Needs |
|---|---|---|
| `npm run test:unit` | unit + component suites (215 tests, ~10 s) | nothing |
| `npm run test:coverage` | the same, with a coverage report in `coverage/unit/` | nothing |
| `npm run test:integration` | integration suite against a real MongoDB | MongoDB (auto-downloaded) or `TEST_DB_URI` |
| `npm run test:system` / `npm test` | supplied system tests | running server + MongoDB |
| `npm run test:coverage:all` | unit + component + integration with combined coverage | MongoDB via `TEST_DB_URI` |
| `npm run test:mutation` | Stryker mutation testing (~6 min); then `node scripts/classify-mutants.js` | nothing |
| `npm run performance` then `npm run performance:check` | Artillery load test, judged against PR1–PR3 | running server + MongoDB |

Tests named with `[Dn]` and declared with `it.failing` record **known defects**:
they assert the correct behaviour, fail while the defect exists, and are reported
as passing. See `docs/defects.md`.

## Prerequisites
[`Node.js`]("https://nodejs.org/en/"), [`MongoDB`]("https://www.mongodb.com/") and `npm` package need to be installed in your system.

## Setup Instructions
Setup by running `npm install` in the project folder.
This will generate a `node_modules` folder in your project folder containing all necessary packages.
Following that, and given you have downloaded and installed `MongoDB`, start it by doing `sudo systemctl start mongod`.
Once `MongoDB` is initiated, you can start your server by running `node server.js`.

## File Structure

Items marked **(coursework)** were added or rewritten for the Software Testing
coursework; everything else is the supplied sample project.

```bash
├── .env.local | The local configuration file
├── .env | The configuration file used on CI (supplied; see defect D24 in docs/defects.md)
├── .github/workflows/ci.yml | (coursework) GitHub Actions CI pipeline
├── .gitlab-ci.yml | (coursework) GitLab equivalent of the pipeline (original kept in docs/evidence/)
├── app.js | (coursework) Builds the Express app; separated from server.js for in-process testing
├── db-cleanup.js | A script for DB cleanup
├── docker-compose.yml | Docker services composition file
├── Dockerfile | Main application Docker file
├── docs | (coursework) Portfolio evidence
│   ├── learning-outcomes | One detailed page per learning outcome (LO1.md … LO5.md)
│   ├── requirements.md, test-strategy.md, test-plan.md, instrumentation.md,
│   │   test-results.md, test-evaluation.md, code-review.md, ci.md, defects.md
│   ├── ci-demos | Patches for the three CI demonstration branches
│   └── evidence | Raw outputs behind every figure in the docs
├── endpoints | Application Endpoint modules (audit hooks added)
│   ├── auth.js
│   ├── orders.js
│   └── users.js
├── eslint.config.js | (coursework) Automated code review rules
├── instrumentation | (coursework) Logger, request tracer, metrics, audit trail, runtime invariants
├── jest.config.js | System-test setup (supplied tests)
├── jest.unit.config.js | (coursework) Unit + component tests, with coverage gate
├── jest.integration.config.js | (coursework) Integration tests on a real MongoDB
├── jest.all.config.js | (coursework) All in-process levels with combined coverage
├── models | Mongoose DB schema definition modules
│   ├── order.js
│   └── user.js
├── package.json | Package installation and app setup file (new npm scripts added)
├── README.md
├── scripts | (coursework) Performance checker, statistics, mutant classifier, benchmarks
├── server.js | Main server file
├── stryker.config.json | (coursework) Mutation testing configuration
├── TestDockerfile | Test image on Docker creation file
├── utils | (coursework) Shared validators
└── __tests__ | Test files, structured by level
    ├── unit | (coursework) Validators, schemas, JWT middleware, instrumentation
    ├── component | (coursework) Whole app on a fake database: access control, users, orders,
    │             | robustness, fault injection, fuzzing, event loop, instrumentation
    ├── integration | (coursework) App against a real MongoDB
    ├── helpers | (coursework) Fake data store and test app setup
    ├── api | Supplied system tests
    │   ├── api.users-admin.test.js
    │   ├── api.users-generic.test.js
    │   └── api.users-simple.test.js
    ├── app
    │   ├── app.performance.test.js
    │   └── app.unit.test.js
    ├── db
    │   └── db.test.js
    ├── performance | Load test (fixed, defect D19) and stress test
    │   ├── performance-helper.js
    │   ├── performance-test.yml
    │   └── stress-test.yml
    └── setup | Tests Setup/Teardown helper files
        ├── quiet-console.js | (coursework)
        ├── setup.js
        ├── teardown.js
        └── test-helper.js
```

## Run Instructions
Before setting up the project, make sure that MongoDB is setup, by running:

```
sudo systemctl status mongod
```

You can start it by doing `sudo systemctl start mongod`, or stop it by doing `sudo systemctl stop mongod`.

To setup the server locally, run `node server.js`. The project will start.
You can then setup options such as port in the respective configuration file.

Keep in mind that you will need to use the *local* configuration, therefore it is recommended
thet you rename `.env.local` file to `.env` (discarding or renaming the existing `.env` file which relates to CI), configure your system so that it utilizes `.env.local` before you start the server locally or ignore local changes on `.env`file and rename the `.env.local`.

To execute the supplied system tests, run `npm test` (needs the server running).
Tests will then be executed and results will be displayed on console.
For the coursework test suites (unit, component, integration, mutation, performance checks), see the command table in the *Testing Portfolio* section above.

To execute Performance tests, run `npm run performance`.
Performance stress tests will then run and results will be displayed on console, but also be exported in `JSON` format in `performance.json` file on the base project folder.

To generate a report of performance results after their run, you can run `npm run report`.
This will automatically generate an `html` file, visually presenting the results in diagrams and statistics.

## Configuration
You can configure a certain number of parameters, such as system port and auth key secret at your `.env` configuration file.

## DB Cleanup
The test suite contains setup and teardown logic, leaving the database in a clean state after each run.

However, in case you ended up with a database containing unwanted test entries, you can clean it all up by running `node db-cleanup.js`.

## Continuous Integration

> **Updated for the coursework:** the pipeline is now `.github/workflows/ci.yml` (or the rewritten `.gitlab-ci.yml`), which uses a MongoDB service container and needs none of the runner setup below. See `docs/ci.md`. The original instructions are kept for reference.
In order to setup the application for Continuous Integration tests execution (which are all tests, excluding the ones for performance), we have included some Docker files related to it to the project. However, you need to make a number of steps in order to prepare your project to CI/CD. We used `Gitlab CI` in order to do so, but you are free to choose another technology in case you want to do so:

*Disclaimer: All actions are proposed in order to setup the project and are just suggestions. Since they require applying sudo permissions to processes. Use at your own risk and discretion. It is highly recommended not to do it on any device containing sensitive data.*

1. Clone the project to a new Gitlab repository.
2. Enable CI/CD in your project. You can find directions [here](https://docs.gitlab.com/ee/ci/enable_or_disable_ci.html).
3. Register a Gitlab Runner in a machine you wish to run it. Once again, you can follow the instructions provided in the [official Gitlab documentation](https://docs.gitlab.com/runner/register/). When prompted to insert image for the runner, insert `docker`.
4. Grant elevated permissions to the runner by modifying the `config.toml` file and setting `privileged = true` and `volumes = ["/cache", "/var/run/docker.sock:/var/run/docker.sock"]`. An indicated location for the runner is `/etc/
-runner`.
5. Install Docker and Docker Compose ([instructions here](https://docs.docker.com/engine/install/)) in that same machine, and set their permissions so that they can run without sudo command - so that they can be utilized by the CI pipeline on the runner.
6. Start gitlab runner by running `sudo gitlab-runner start`.
7. Setup a local docker network on your device, with the name "mynetwork". You can do so by running `docker network create mynetwork`. This is crucial, as otherwise your docker components will not be able to communicate each other.
8. Important note: make sure that your local `mongodb` instance or any other local service does not run on the same port with the one the docker containers are setup to run, as you will end up having conflicts. By default, we have setup the port `3000` for our API app, and `27017` for our `mongodb` instance.
9. You are all set! Commit to your repo and you should see the runner running your CI pipeline and the tests passing, upon successful installation.

## Troubleshooting
Here are some common issues that you might encounter with potential solution suggestions on how to resolve them on setup.
These are indicative however, and you might need to search deeper on each issue.

1. The project seems freeze upon start, not receiving any connections, and just giving me a warning.
*Suggestion:* Make sure that `mongodb` service has started, and that the `.env` file you use is for local use and not CI. The default `.env` file is for CI use, so if you want to run and test your application locally, you need to rename `.env` (e.g., to `.env.ci`) and consecutively, also rename `.env.local` to `.env`. You can also setup `.gitignore` so that you don't push the local file to your repo as well. You can also determine which file is for which usage, by checking the `NOTE` field in each file.
2. When running the project on GitLab CI, it tells me that address `3000`, `27017`, or any other, is in use.
*Suggestion:* If you setup your runner in the same machine with your local development, make sure that the ports of the applications that you use locally do not interfere with the CI runs, as the runner essentially will run the tests on your machine.
3. The CI gives me a 4XX error - e.g., 409.
*Suggestion:* Clean your database using the script provided - your DB is left in an inconsistent state.
4. The CI runner seems to be stuck.
*Suggestion:* Check if an existing failing pipeline is still running and stop it. If the problem persists, attempt (1) to pause and resume the runner from Gitlab settings, (2) to remove and reinstall a new runner, following the instructions above. Make sure your runner is also up and running in the machine setting up.
5. I receive lots of connection refused errors, towards MongoDB.
*Suggestion:* Check if you have setup docker network.
6. I cannot find the `config.toml` file.
*Suggestion:* Given your configuration (e.g., if you installed the runner with `sudo`), locations might vary. Check [this SO question](https://stackoverflow.com/questions/72269656/gitlab-runner-configuration-not-showing-in-config-toml) for more info.
7. My CI pipeline step seems to have failed.
*Suggestion:* Using Gitlab CI pipeline interface, you can open the step you want, check all console output and read about the cause of the failure.

**Disclaimer: This software is provided "as-is", with no guarantees. The developer makes no other warranties, express or implied, and hereby disclaims all implied warranties, including any warranty of merchantability and warranty of fitness for a particular purpose. The project is provided for educational purposes, and are no guarantees of any kind  that it is fault-free, despite the best of efforts and intentions of its developer to provide a comprehensive and stable result.**

