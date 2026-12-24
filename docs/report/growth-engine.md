# Growth engine

Text of the report of 23 December 2026. Drawings are described in words. SPEC.md and plan/tasks.json win when they say something else.

The agent plans the way to a revenue goal, learns which way of selling works, shows honestly what it added, and looks after the product itself. Fifteen features do this. The core of twelve is written and tested on made-up data, and no customer has used any of them yet.

[Try them on the demo page](https://claude.ai/artifact/RVBorSAxoyuX3Lrh1oJJaU). It runs the same code.

## From a goal to proven growth

*Diagram: The agent runs the whole loop, and you step in twice (The growth loop · 8 steps, 2 of them yours)*

- The caretaker keeps the product running · Sync, field mapping, queues, sign-ins, data quality, speed, errors, access, cost and backups
- 1. Goal and limits · You set the goal, the hours and the budget
- 2. Find · Open sales, waiting deals, and ways to reach people
- 3. Plan · The best moves that fit your limits
- 4. Try in a copy · Real actions run, then all goes back
- 5. Your yes · You see each change, and say yes once
- 6. Do · Each move runs at its own level of freedom
- 7. Learn · Each closed deal shows which way really works
- 8. Prove · Compared with the accounts that stay without

A message to a customer still needs a yes of its own until that kind of work has earned more freedom.

## The 15 features

The agent does the work in all of them. “Tested code” means that the core exists in the pack and passes its tests on made-up data. The screens, the real data and the rights of each person come with the task in the last column.

### One live model of the customer’s business

| Feature | What it does | What a person does | Today | Task |
| --- | --- | --- | --- | --- |
| One live model | Links deals, people, invoices, support cases and product use, also with new kinds of links. Every value shows its source, and a label such as “confidential” follows it into every total | An admin adds links and labels | Tested code | G.1, G.2 |
| What-if copies | Runs up to 50 real actions in a copy, and compares the results | Says yes once, and gets exactly what the copy showed | Tested code | G.3 |
| Record of decisions | Keeps the question, the options, the evidence, the person and, later, the result | Nothing | To build | G.4 |

### Growth

| Feature | What it does | What a person does | Today | Task |
| --- | --- | --- | --- | --- |
| Goal planner | Finds the best moves for a revenue goal inside the hours, days and budget of the team, and names what holds growth back | Sets the goal and the limits, and says yes to the plan | Tested code | G.5 |
| Growth finder | Finds what similar customers use and this one doesn’t. Customers with an open problem come last | Nothing | Tested code | G.6 |
| Bottleneck finder | Shows where deals wait, what that costs and what it hangs on | Nothing | Tested code | G.6 |
| Ways to people | Finds the strongest introduction to somebody, inside the rights of the viewer | Confirms a tie when asked | Tested code | G.7 |
| Learning while selling | Learns from every closed deal which way of selling works, and shows how sure it is | Nothing | Tested code | G.13 |
| Fair tests of two ways | Compares two ways in groups that code draws. People may look at the result every day | Says yes to a test | Tested code | G.13 |
| Growth proof | Compares with one account in ten that stays without growth work, and shows a range | Nothing. Nobody can move an account | Tested code | G.14 |
| Shared learning | Gives a new customer a better start from what at least five others learned. Only numbers, and only with consent | Each customer agrees or not | Tested code | G.16 |

### A product that runs itself

| Feature | What it does | What a person does | Today | Task |
| --- | --- | --- | --- | --- |
| Set-up by the agent | Reads the customer’s CRM, proposes fields, roles and first jobs, and tries everything in a copy | Signs in, answers up to ten questions and says yes | To build | G.9 |
| Caretaker | Checks sync, sign-ins, speed, cost and more every few minutes. It repairs, looks again, and puts a repair back when it didn’t help | Signs in again when a sign-in expires | Tested code | G.10 |
| Updates that take themselves back | Each update goes to a small group first, and returns when errors rise | Nothing | To build | G.11 |
| Rules learned from decisions | Finds the rule behind people’s decisions in older ones, and tests it on newer ones | An admin says yes to each rule | Tested code | G.15 |

## What the tests showed

*Chart: In 39 of 40 made-up companies, the engine closed more than the usual way (sim/year.ts in the pack · 40 made-up companies, 1,500 accounts and about 300 deals a month each)*

- More revenue in the first year, with the same people and the same hours. One bar is one company
- 13.9%, the middle if the agent knew from the first day what works
- 6.4%, the middle in the first year
- The companies are sorted from the smallest gain to the largest

**This shows that the parts work together. It doesn’t show how much a real company will grow.** We made up the companies and how well each way of selling works in them. In a real company the gain could be smaller, or zero.

The first version of the engine closed 5% less than the usual way, because a third of all deals went into fair tests. So the agent now learns while it sells, and keeps fair tests for one question at a time.

| Tested on made-up data, where the truth is known | Result |
| --- | --- |
| Goal planner: 200 small cases, compared with every possible plan | It found the best plan each time |
| Goal planner: 300 open deals with four limits | Ready in under half a second, and at most 1% of the possible gain below the best plan |
| Goal planner: 10,000 random cases | No plan went over a limit |
| Growth finder: one purchase in five hidden among 1,000 customers | 33 of 100 first suggestions were right. Chance gives 13, and the best possible is 37 |
| Learning: the second year of the 40 companies | 10.5% more than the usual way, in the middle |
| Shared learning: a new customer’s first year | 6.9% more than the usual way. A start without it gives 4.7% |
| Fair test of two equal ways, looked at every day | 2 to 3 of 100 tests name a wrong winner. With an ordinary test, it is 42 of 100 |
| Growth proof when the agent adds nothing | It claims growth in 3 of 100 companies |
| Growth proof when the agent adds something | The range holds the truth in 95 of 100 companies |
| Caretaker: five planted faults | It found all five, repaired four alone, and called a person for the sign-in |
| Rules from decisions: a planted habit | Found in 94 of 100 cases. Without a habit, it proposed no rule in 500 cases |

## What rivals have, and what comes from Palantir

Three parts were not found in any CRM so far: a plan that says how close it is to the best possible one, learning from every deal inside the limits of the team, and a growth proof that is built in. The other parts exist somewhere, often one at a time.

| Part | Who has it | What is different here |
| --- | --- | --- |
| Next best step for a deal | [Standard in AI sales tools](https://www.twinsai.com/resources/best-ai-revenue-agents) | All steps are chosen together, so that they fit the hours, days and budget of the team |
| The gap to the goal | [Clari shows it](https://codebrewtools.com/blogs/ai-sales-forecasting-best-predictive-revenue-agents-2026) | The way to close the gap, and how far the plan is from the best one |
| Trying out plans | [Fullcast, for the size of sales teams](https://www.fullcast.com/content/sales-plan/) | The same actions as in daily work, made real with one yes |
| Set-up by chat | [Salesforce, since 26 May 2026](https://salesforcedictionary.com/blogs/setup-with-agentforce-admin-guide-2026) | The whole set-up is tried in a copy and compared first |
| Proof with a group that stays without | [Known as a method](https://markin.ai/roi-report) | Built in. Code draws the group, and nobody can change it |

Six ideas come from Palantir’s platform. They are built here in our own way:

| Idea at Palantir | What we build from it |
| --- | --- |
| [One model of the company](https://palantir.com/docs/foundry/architecture-center/ontology-system/) with data, rules, actions and security | The live model, on top of the one door for changes |
| [Scenarios with up to 50 actions](https://www.palantir.com/docs/foundry/workshop/scenarios-concepts/index.html) | What-if copies |
| [Decisions kept with their options and effects](https://www.palantir.com/docs/foundry/ontology/why-ontology) | The record of decisions, and rules learned from it |
| [Access rules that travel with the data](https://www.palantir.com/docs/foundry/ontology/why-ontology) | Labels that follow a value into every total and answer |
| [An agent that runs the platform itself](https://www.palantir.com/docs/foundry/ai-fde/overview) and proposes changes on a branch | The set-up by the agent, and the caretaker |
| [A working first case in five days](https://www.pixelmatters.com/insights/top-ai-agent-development-companies) with the customer’s own data | The five-day proof for prospects, task M.14 |

**Take ideas, not material.** Palantir sued former employees who founded a rival. A judge [stopped them from hiring away its people, but not from their work](https://www.yahoo.com/news/articles/us-judge-blocks-ex-palantir-205432278.html). So use none of Palantir’s names, screens, documents or inside knowledge. No patent search was done.

## What it can’t do

- **It can’t promise a number for more revenue.** Contracts and sales talks must not name one.
- **One company alone rarely gets a clear proof within a year.** In the simulation, 1 of 40 did. All 40 together did: between 3.7% and 15.3% more, and the truth was 7.4%.
- **People still act.** They set the goal, say yes to what leaves the company, sign, and hold the talks.
- **No feature makes a product win its market.** Palantir replaced its own old CRM with an AI-first one on its platform [within a few months](https://www.aol.com/finance/palantir-pltr-q1-2026-earnings-231459141.html). That shows that the idea works, and it makes Palantir a possible rival.

Shared learning is probably the hardest part to copy, because it gets better with each customer that agrees to it.

## What it adds to the plan

18 of the 228 tasks build this part. Twelve of them come before the pilot and take about two weeks of it. The rest follows after gate 1, and shared learning waits until five customers have agreed.
