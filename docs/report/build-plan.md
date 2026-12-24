# Build plan

Text of the report of 23 December 2026. Drawings are described in words. SPEC.md and plan/tasks.json win when they say something else.

## Tools and versions

SPEC.md asks for the newest main version that has been out for at least three months. Checked on 23 December 2026, that rule gives this list. The three rows with bold words hold a trap.

| Part | Use | First released | Why |
| --- | --- | --- | --- |
| Runtime | Node.js 26 | 5 May 2026 | [Long-term support since 28 October 2026, until April 2029](https://github.com/nodejs/Release) |
| Language | TypeScript 6.0.3 | April 2026 | **Not version 7 yet.** The lint tool typescript-eslint 8.77 supports only versions below 6.1 |
| Database | PostgreSQL 18.7 | 2025 | **Not version 19 yet.** It came out in November 2026, so the rule allows it from mid-February 2027 |
| AI tool protocol | @modelcontextprotocol/server 2.6 | 27 July 2026 | **Not the older package.** @modelcontextprotocol/sdk 1.32 stops at the protocol of November 2025, and SPEC.md asks for 2026-07-28 |
| Backend | NestJS 12.7 | 27 August 2026 | Clear structure of modules |
| Web app | React 19.3 and Vite 8.4 | 2024 and March 2026 |  |
| Checking inputs | Zod 4.6 | July 2025 | One definition gives the check and the type |
| Database access | Kysely 0.29 and pg 8.23 | 2021 and 2020 | Plain SQL with types, which row-level security needs |
| Long jobs | Temporal server 1.33, client 1.28 | 2022 | Jobs survive a crash |
| Tests | Vitest 5.1 and Playwright 1.66 | September 2026 and 2020 |  |
| Lint and module borders | ESLint 10.17, dependency-cruiser 18.9 | February and June 2026 |  |
| Sign-in | Keycloak 26.8 |  | Never write password storage by hand |
| Cache | Valkey 9.2 |  | For speed only |
| Cloud set-up | OpenTofu 1.13, Kubernetes 1.37 |  | One command creates an environment |
| Salesforce, HubSpot, Slack | jsforce 3.13, api-client 14.1, bolt 5.2 | 2024, June and July 2026 |  |

All the npm packages in the table use the MIT, Apache 2.0 or ISC licence, which allow a paid hosted service. The agent checks each new library in the same way before it adds one.

## Folders and code rules

The pack is the start of the project, and the agent grows it into this shape:

```
SPEC.md  AGENTS.md          the rules, changed only by you
plan/                       tasks, the team, routines, exit tests, settings
owner/                      your mandate, your part, your inbox, the log
prompts/                    what each of the twelve agents is told
scripts/                    the loop, and the one door for acts outside
business/                   the money model, the offer, the contracts
docs/                       decisions, progress, requirements, reports
db/                         changes to the database, numbered
src/core/                   action layer, what-if copies, safety rules
src/growth/                 goal planner, finders, learning, growth proof
src/care/                   caretaker, rules learned from decisions
src/modules/<name>/         records, sales, quotes, service, and so on
src/connectors/<name>/      Salesforce, HubSpot, Google, Microsoft, Slack
src/agent/                  planning, memory, conversation, model gateway
web/  public/               the app, and the pages for visitors
infra/                      servers and networks as code
tools/generate/             made-up data, small and full size
sim/  demo/                 a year in made-up companies, and the demo page
agent/                      levels, limits, instructions, test set
tests/                      every hard case of SPEC.md has its own test
```

Code checks these rules on every change:

1. A module uses another module only through its public functions.
2. Nothing writes to the database outside an action.
3. Every table is locked to one customer.
4. No key and no personal data appears in code, logs or tests.
5. A change to the database still works while the old version of the app is running.
6. The agent can’t change SPEC.md, the plan, the limits or its own rules. The loop refuses such work.

## Stages and the test that ends each one

The build has 17 stages, and stage G for growth and care runs beside them. A stage ends when its tests pass on a clean copy and a second session, which didn’t write the code, finds no serious mistake. The plan goes on by itself from stage to stage. It waits only for people outside, for your 15 acts, and for the numbers that may stop it. The exit tests of your prompts are in the pack, in plan/exit-tests.md.

*Chart: A customer decides after eleven months, before the full CRM is built (Dates from the pack’s own forecast: 228 tasks, 6 product changes a day, waiting times included)*

- Planned speed, two sessions for the product and one for the office, start on 4 January 2027
- Access and safety core
- Records, sync, approvals
- Agent and its five jobs
- Growth engine, caretaker
- Pilot in your own agency
- Pilot at the first customer
- The full CRM
- Trial move and full launch
- Side by side with the build
- Company and contracts
- Ten talks, then selling
- Outside checks
- Daily work of the agents

| Stage | Builds | Tasks | Size | Ends | It ends when |
| --- | --- | --- | --- | --- | --- |
| 0 | Set-up | 12 | 30 | 19 Jan 2027 | A clean copy starts with one command, planted mistakes turn the checks red, and twenty forbidden acts are refused |
| 1 | Access and actions | 17 | 134 | 26 Feb | One customer can’t reach another’s data in any table, and one customer is restored to 14:00 yesterday alone |
| 2 | Records | 13 | 117 | 29 Mar | An import of 1 million rows survives a crash, and totals are right for ten different viewers |
| 3 | Sync | 8 | 64 | 14 Apr | 1,000 changes go each way, and both systems match |
| 4 | Approvals | 5 | 33 | 9 Apr | 1,000 runs finish while workers are killed at random |
| 5 | Agent and conversation | 16 | 124 | 24 May | The agent cleans 100,000 contacts and is stopped within 5 seconds |
| 6 | Email, calendar, Slack and Teams | 11 | 76 | 7 June | An email with hidden orders changes nothing and sends nothing |
| 7 | Five pilot jobs and launch checks | 15 | 82 | 1 July | All five jobs pass 1,000 tasks and 1,500 attacks |
| 8 | Pilot | 10 | 88 | 9 Dec | **Gate 1.** A signed order for more |
| 9 | Full sales | 9 | 90 | 4 Jan 2028 | A $100,000 deal split 60/40 counts once for every manager |
| 10 | Quotes, contracts and renewals | 8 | 79 | 16 Feb | 10,000 random quotes add up exactly |
| 11 | Reports and dashboards | 6 | 61 | 16 Feb | The pipeline of 1 March is the same number in December |
| 12 | Service | 8 | 90 | 7 Mar | A 4-hour case from Friday 17:50 is due on Monday at 12:50 |
| 13 | Marketing | 6 | 57 | 17 Mar | A send to 500,000 people stops for each one who unsubscribes |
| 14 | Connections, automations and other channels | 10 | 137 | 5 Apr | 1 million records move in a trial, and every total matches |
| 15 | Governance and admin | 12 | 114 | 26 Apr | A customer switches its key off, and nobody can read its data |
| 16 | Full launch | 7 | 49 | 28 July | **Gate 2.** A customer closes its old CRM |
| G | Growth engine, and a product that runs itself | 17 | 91 | First part 30 June 2027, second part 7 Jan 2028 | Ten planted faults are found within 5 minutes each, no plan goes over a limit, and no screen shows growth without its range |

Size is the expected number of small changes, each about 500 lines with its tests. Three groups run beside the stages: company and contracts (11 tasks), market and sales (15) and outside checks (12).

Two sessions for the product work side by side, so the stages overlap. A third one does the office work. Seven of the tasks can wait, such as the help centre, landing pages, AI phone calls and shared learning. Task list marks them.

## Tests, releases and running the service

### Tests

| When | What runs |
| --- | --- |
| On every change | Types, lint, module borders, unit tests, tests on a real PostgreSQL, separate customers, every action with every role, accessibility, and a search for keys |
| Before a task counts as done | The “Done when” line, checked again by a second session that also breaks the feature on purpose |
| Before a stage ends | Everything on a clean copy, crash tests, the speed targets of that stage and the agent’s test set |
| Before every release to a customer | The full test set, the attacks and a trial of the change on a copy with made-up data |
| Once a quarter | A recovery drill |
| Once a year | Outside attackers |

### Releases

1. A change reaches the main version only after all checks pass.
2. The new version first runs in the test environment, then for your own agency, then for one customer, then for all.
3. Each new feature has a switch, so it can be turned off without a release.
4. When errors rise after a release, the old version comes back by itself.
5. A change to a model, a prompt or a tool counts as a release too.

### Ten incidents to practise

Task 7.12 starts each of these on purpose, and writes down what the agent may repair alone and when it calls a person.

1. The database fails.
2. A release breaks a screen.
3. The sync with Salesforce or HubSpot stops.
4. The host of the AI model is down.
5. The agent makes the same mistake many times.
6. Someone may have seen a record they shouldn’t. A person is called at once.
7. A key has leaked. A person is called at once.
8. Costs jump.
9. A mailbox or Slack connection is lost.
10. A backup can’t be read.
