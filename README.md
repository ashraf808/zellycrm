# CRM agent pack

Everything that a team of twelve AI agents needs to build, sell and run the CRM. The report explains the plan to you. This folder is what the agents work from.

Start with `owner/FIRST-DAY.md`. `owner/YOUR-PART.md` lists the 15 short acts that only you can do. To see the idea first, open `demo/index.html` in a browser. It is a page to click through, with made-up data and the real growth engine.

## What is inside

| Folder | What it holds |
| --- | --- |
| `SPEC.md` | Your build spec, version 4, with 35 changes. The last table shows where each change went |
| `AGENTS.md` | The rules for every session |
| `plan/` | 228 tasks with their agent, steps, order and checks, the team, 19 routines, the exit tests of each stage and the settings of the loop. Also the design as lists: 20 modules, 269 actions, 159 events, 34 threats, 21 errors and the size of the servers. `floor.json` holds the rules that agents may never make weaker |
| `owner/` | Your first day, your part, the mandate with your limits, and the inbox where the agents ask you |
| `docs/` | The architecture, the threat model, five open questions, the public API, the technical plan and the report as text, 264 requirements, progress and decisions |
| `prompts/` | What each agent is told: 12 sheets for the agents, and one text for each kind of session |
| `scripts/` | The loop, the mandate, the door for acts outside, the plan reader and the checks |
| `db/`, `src/core/`, `tests/` | The complete database of the product with 214 tables, the action layer, what-if copies, the safety rules and the tests |
| `src/access/`, `src/service/`, `src/quotes/`, `src/sales/`, `src/approvals/`, `src/govern/` | The difficult parts as code: lists for each viewer, working hours, prices, forecast, approvals, deleting a person, copying a customer |
| `src/growth/` | The growth engine: goal planner, finders, learning while selling, fair tests and growth proof |
| `src/care/` | The caretaker that keeps the product running, and the rules that it learns from decisions |
| `sim/`, `demo/` | The engine for two years in 40 made-up companies, and the demo page |
| `agent/` | The agent inside the CRM: how free it is in 49 kinds of work, its limits, its instructions, 39 test tasks and 56 attacks |
| `business/` | The money plan, the guide for ten talks, the pilot offer, the standard order and the points for each contract |

## Useful commands

    node scripts/ready.mjs                        is this computer ready for the agents?
    npm run check                                 every check of the plan, the design and the code
    npm run design                                writes the API and the module list again after a change of the design
    node scripts/capacity.mjs                     how large the servers have to be
    node scripts/plan.mjs status                  how far the plan is, and what it cost
    node scripts/plan.mjs next                    what can start now
    node scripts/plan.mjs show 1.4                one task in full
    node scripts/plan.mjs forecast 2027-01-04     the dates, slow, planned and fast
    node business/model.mjs                       the money, slow, planned and fast
    node scripts/plan.mjs you                     what only you can do, and when
    node scripts/plan.mjs acts                    what reached somebody outside, and which rule allowed it
    npm run check:loop                            tests of the loop itself, with a stand-in agent
    npm run sim                                   the growth engine in 40 made-up companies
    npm run demo                                  builds the demo page again

## What was tested, and what was not

Tested on 24 December 2026:

- 91 tests pass: the core and all 214 tables on PostgreSQL 18, the difficult parts, the growth engine and the caretaker. 68 mistakes were planted on purpose. The tests catch 67, and the other one only makes the planner slower.
- The design fits together: 26 planted mistakes in the lists are all found. Two outside checkers accept the description of the API.
- Lists, search and totals were measured with 10 million contacts on a small server: `docs/reports/database.md`.
- 45 tests of the loop, the team, the mandate, the door and the readiness check pass. They cover the budget, the time limit, the `STOP` file, questions, clashes, an outage, sessions that are cut off, three judges, the second key, people who don't answer, and the numbers that stop the plan. 42 mistakes were planted there, and the tests catch all of them.
- The real Claude Code program, version 2.1.358, ran tasks through the loop on Linux, two at a time. The model was a stand-in, so this shows that the parts fit together, and not how good the work is.
- The whole plan ran with stand-ins and a signed mandate: all 228 tasks in the right order, in 689 sessions, 113 of them daily work. The owner was asked 16 times: for the 15 acts, and for one question that was planted.
- Without a mandate, the same plan asked the owner 44 times.
- The demo page passed 123 checks, at the width of a laptop and of a phone.

Not tested:

- Of the 269 actions, one runs as an example. The others are lines in a list until the agents build them.
- The load of many customers at once. `plan/capacity.json` marks which numbers are guesses.
- No real model has run this plan yet, and nobody has tried it on a Mac. `node scripts/ready.mjs` tests both in a minute. Then do a few tasks with `--once`.
- No real bank, mail service or signature service is connected to the door. That is task 0.11.
- No customer has used the growth engine. In the made-up companies, 39 of 40 closed more than the usual way in the first year, 6.4% in the middle. That is a test of the parts, not a forecast.
- Nobody knows yet how well agents sell to large companies. The plan counts on half as many later customers as people would win, and that is a guess.
- The dates and the money rest on guesses. `business/assumptions.json` marks each one.
- No lawyer has checked the mandate or anything in `business/`.
