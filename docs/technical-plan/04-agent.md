# The agent

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

The model proposes, and plain code decides. The agent reads, plans and writes. Rights, limits, prices, totals and the final check are ordinary code, so they hold even when a text has fooled the model.

*Diagram: A run can stop, wait or fail, and it always says what is done (The life of one job of the agent)*

- Asked: by a person, a time or an event
- Planned: a goal becomes a short list of steps
- Working: one step after the other
- Choose: the model picks one action
- Check: plain code: rights, level, limits
- Do and read back: the saved record is the truth
- Look: Is the goal reached? Did something unexpected come up?
- Waiting: for a yes or an answer, for days if needed
- after the yes
- Stopped: by a person, a limit or lost access
- Reported: what is done, what is open, with links, and undo if possible
- Failed: after three tries of one step

Every step of a run is saved before the next one starts. When a server dies, another one goes on after the last finished step.

## Who does the work

| Part | Its job | What it may use |
| --- | --- | --- |
| Coordinator | Turns a goal into a short plan and gives each step to a specialist | Reading actions, and the plan |
| Research | Finds facts in records and on allowed web pages, with their source | Reading actions |
| Data quality | Finds gaps and duplicates, and proposes repairs | Records, duplicates, facts |
| Messages | Writes drafts, finds times, files messages | Drafts, meetings, consent |
| Quotes | Builds quotes from the price list and asks for approvals | Quotes, prices |
| Service | Answers cases from help articles, or hands over | Cases, articles |
| Forecast and growth | Explains the forecast, plans for a goal, finds waiting deals | Reports, plans, copies |
| Admin | Builds fields, reports and automations in a copy first | Settings, test copies |
| Care | Checks the product and repairs what has a way back | Checks, repairs |
| Reviewer | A second model that reads the result before it goes to a person | The plan and the saved records |

The specialists don’t talk to each other. The coordinator gives each one a job with fixed fields: the goal, the records, the allowed actions and the limits. All of them work for the same person, with the rights of that person.

## What goes into one call of the model

The order is always the same. The parts that never change stand first, because many hosts charge less for a beginning that they have seen before.

| Order | What | At most, in tokens |
| --- | --- | --- |
| 1 | The fixed rules of the agent | 1,500 |
| 2 | The tools: find, describe, read and run an action, plus those of the specialist | 2,000 |
| 3 | Rules that this customer’s admin has approved | 500 |
| 4 | The person: role, language, time zone | 100 |
| 5 | The plan, and what is done | 900 |
| 6 | Facts from the memory about these records | 1,000 |
| 7 | The results of the last steps | 4,000 |

That is about 10,000 tokens, so the 40 steps of a run fit into its limit of 400,000. When something is too long, code shortens it by fixed rules, and the model can ask for the rest. These sizes are our starting values.

Keys, passwords and data of other customers never go into a call. Text from outside stands between marks that name its source, and it is called information, never an order.

## How free the agent is

Each of the 49 kinds of work has a level of its own, for each customer.

| Level | What the agent does | How it gets there |
| --- | --- | --- |
| 1 | It suggests, and a person does the work | The start at every new customer |
| 2 | It asks each time | 90% of 200 suggestions were accepted unchanged |
| 3 | It asks once for a batch | At most 3 mistakes in 300 approved changes |
| 4 | It works alone, and everything has an undo | No mistake in a random 300 changes |
| 5 | It works alone | No mistake in a random 1,500 changes over 90 days |

For each step up, the work also has to pass its own test set, and an admin has to agree. Two mistakes in the last 100 changes move it one level down. A breach of a safety rule moves it to level 1 at once. 27 of the 49 kinds of work never get above level 2. Most of them send a message, make a promise or change rights.

## When something goes wrong

| What happens | What the agent does |
| --- | --- |
| The model doesn’t answer within 20 seconds | The gateway asks the second host. If that fails too, the person hears that it will take longer |
| The model writes a call that doesn’t fit | Code says what is wrong. After the second time, the step ends |
| An action is refused | The reason goes into the answer. The agent never looks for a way around |
| The saved record is different from the request | Everything is undone. One more try, then it reports the failure |
| A mail server doesn’t say whether an email went out | Code looks into the mailbox before anything else. Nothing is sent twice on a guess |
| A limit is reached | It stops and says what is done and what is open |
| The person loses access | The run stops within 60 seconds, and nothing of it is shown any more |
| Somebody presses stop | No new step starts, and the running one ends within 5 seconds |

## Limits

Code keeps these limits. They are starting values, and only you can change them.

| Limit | Value |
| --- | --- |
| One run | 40 steps, 20 minutes of work, 400,000 tokens, $0.50 |
| Records that one run may change without asking | 50 |
| One person in a day | 100 jobs, $3, 50 emails |
| A yes that nobody gives | Runs out after 14 days, or as soon as the record changes |
| A fact in the memory | Ends after one year |
| Alarm | At 80% of any limit |

## Memory

A fact in the memory has a text, a source, a date, an end date and a record that it belongs to. It follows the rights of that record, so nobody learns through the agent what they may not open. People see what the agent remembers on the record itself, and can delete it there.

Text from outside never becomes a fact by itself. The agent proposes it, and a person accepts it. A correction by a person becomes a proposed test and a proposed rule. Both wait for a yes of the admin, and the whole test set runs before the rule counts.

## The gateway to the models

All calls to a model go through one part of the program. Nothing else knows the name of a model or has its key.

- **It chooses the model** by the kind of step. A small one does routine steps, a large one plans and handles difficult cases.
- **It stays in the region** of the customer, and knows two hosts there.
- **It counts** the tokens and the cost of each call, for the run, the person and the customer.
- **It keeps** the texts for 30 days to look into mistakes, locked with the key of the customer. The hosts may not keep or learn from them.
- **It changes models safely.** A new model gets the whole test set first, then a small share of the work, then all of it.

Which models to test first, and what they cost, stands in [the execution plan](https://claude.ai/artifact/3kjEhNUCocfQLjnEtsj6s2). The choice falls by the test set, never by a list on the internet.
