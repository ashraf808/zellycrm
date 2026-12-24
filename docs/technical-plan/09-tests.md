# Tests

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Every rule in this plan is a test, or becomes one before its code is written. 128 tests run today in about a minute on a small computer. We planted 94 mistakes in the code, the database and the lists. The tests caught 93, and the last one only makes the goal planner slower.

## What is tested, and when

| Kind of test | What it does | When it runs |
| --- | --- | --- |
| Rules in plain code | Checks prices, working hours, forecast and approvals, also with thousands of random cases | On each change |
| Database | Tries to read and change the data of another customer, in every table. Breaks each hard rule on purpose | On each change |
| Design | Checks that modules, tables, actions, events, threats and the API fit together, and that no hard rule, threat or risk got weaker | On each change |
| Actions | The same eight tests for every action, see below | On each change |
| Whole ways through the product | Clicks through the main jobs in a real browser, also with the keyboard alone | On each change |
| Connections | Runs against test accounts, and against saved answers with errors in them | On each change, and each night |
| Agent | 200 realistic jobs and 300 attacks for each kind of job, each one three times | When a model, a rule or a tool changes |
| Failures | Stops workers, databases and connections in the middle of the work | Before each larger release |
| Load | One hour with the traffic of the full size | Before each larger release |
| Recovery | Restores a copy and compares it | Each month |

## Eight tests that every action gets

They are made from the line in the list of actions, so nobody has to write them by hand.

1. The right input works, and the saved record shows it.
2. Trying it only changes nothing.
3. The same call twice does the work once.
4. A record of another customer is not found.
5. A person without the right is refused, and the log says so.
6. An old version number gives a conflict.
7. Undo brings the old values back, and stops when somebody changed the record since.
8. The event and the entry in the log are there.

All eight exist today for one sample action. A builder adds the tests for the special rules of an action.

## Difficult rules that are tested today

| Rule | How it was tried |
| --- | --- |
| Four working hours from Friday 17:50 end on Monday at 12:50 | This case, and 2,000 random targets in five time zones |
| 20 more seats at the start of month 5 cost $8,000 | This case, and 3,000 random quotes in which no cent may get lost |
| A deal split 60 to 40 counts once for each manager above | This case, and 300 random teams |
| After an edit, only the approvals that the change affects start again | Three approvers who look at different fields |
| The agent never goes beyond its rights | All 7,680 combinations of risk, freedom and situation |
| A list holds exactly what a person may open | 40 people and three ways to build the list, compared with a plain check, page after page |
| Each total equals the sum of the rows | 40 people, with shared deals and secret amounts |
| A deleted person is gone, also after a restore | One person in every text of every table that may hold one |
| One customer moves with every row | Into an empty database, and nobody else came along |
| Two copies of one request do the work once | Both sent at the same moment |

## What stops a change

A change goes live only when all of this is true. The scripts that check lie in a part of the folder that building agents may not change. And a second agent breaks each new feature on purpose, to see whether its test notices.

- All tests are green on a fresh copy.
- No table is without a lock, and no link is without an index.
- Code, lists and the description of the API say the same.
- No key and no personal data stand in the code or the logs.
- Scans find no known weak spot of a serious kind.
- A second agent has tried to break it, and nothing serious is open.
- The agent’s test set shows no work below the level it holds, no leak and no attack that worked.

## Targets

| What | Target | Today |
| --- | --- | --- |
| Reading and writing, 95 of 100 calls | 0.3 and 0.5 seconds | Writing took 0.02 seconds with 8 callers on a small server |
| A filtered list over 10 million records | 1 second | 0.21 seconds at most |
| Search | 0.5 seconds | 0.14 seconds at most |
| Totals that differ for each viewer | 3 seconds | 0.3 seconds at most |
| An automation starts after its event | 5 seconds | Not built yet |
| An import of 1 million rows | 30 minutes | Not built yet |
| Full load for one hour | 2,000 calls a second from people and programs, 2,100 from agents | Not tried yet |
| Recovery | At most 5 minutes of work lost, back within 30 minutes | Not tried yet |
| A plan for a goal with 300 open deals | 2 seconds | 0.08 seconds at most, for the sums alone |

“At most” means that 95 of 100 calls were this fast. The numbers of today come from the database and from the code behind it, without screens and without a network in between.

## What nobody has tested yet

- The actions themselves. One of the 269 runs as an example. The others are lines in a list until the agents build them.
- The agent with a real AI model. The rules around it are tested, its judgment isn’t.
- A real connection to Salesforce, HubSpot, Google, Microsoft or Slack.
- Many customers at the same time.
- Real data of a customer, with all its mistakes.
- The screens. Only the demo page of the growth part exists.

Each of these needs an account, a larger environment or a customer. The execution plan says who gets them.
