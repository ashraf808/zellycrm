# Every task

Made from plan/tasks.json. Change the JSON file, never this one.

228 tasks. Size is the expected number of small merged changes, about 500 lines each with tests.

## 0. Set-up (SPEC.md phase 0)

The agent can work, test and stop safely.

### 0.1 Read the pack and list what is unclear

- Agent: Lead. Size 1.
- Waits for: nothing
- Start from the draft in docs/QUESTIONS.md and check it against SPEC.md, AGENTS.md and plan/tasks.md.
- Read SPEC.md, AGENTS.md and plan/tasks.md in full.
- List every gap or contradiction.
- Put the questions that change the data model, security or cost into the owner inbox. Decide the rest and write it in docs/DECISIONS.md.
- Leaves behind: docs/QUESTIONS.md
- Done when: docs/QUESTIONS.md holds at most 5 questions, each with a suggested answer and what a different answer would change.

### 0.2 Open the first accounts

- Agent: Lead. Size 0.
- Waits for: nothing
- Prepare the list of accounts, plans and expected cost.
- Say where each key goes in the vault.
- Say which limit to set at each provider, so that it matches the mandate.
- Leaves behind: owner/FIRST-DAY.md
- You, about 30 minutes: Read owner/MANDATE.md. Change the limits in owner/mandate.json until you agree with them, then sign it with your name and the date. Why you: Only you can say what may be done in your name.
- You, about 90 minutes: Open the accounts for code hosting, the test cloud, one model provider and the company mailbox. Order a virtual card for the agents. Set a monthly limit at each one, and put the keys into the vault yourself. Why you: Each provider wants a person who accepts its terms and pays.
- Done when: The agent can push code, create a test server and call one model. No key appears in the code or in a chat.

### 0.3 Set up the project and its tests

- Agent: Operations. Size 6.
- Waits for: 0.1, 0.2
- Build the folder layout from docs/report/build-plan.md. Keep the starter code in db/ and src/core/ and its tests.
- Add formatting, linting, strict types, module borders and the checks on every commit.
- Pin every version. Use TypeScript 6 until the lint tool supports 7.
- Leaves behind: package.json, .github/ or the equal of your code host
- Done when: A clean copy starts with one command and all checks pass. A planted type error, a planted failing test and a planted import across a module border each turn the checks red.

### 0.4 Keep keys out of the code

- Agent: Security. Size 2.
- Waits for: 0.3
- Add the scan before each commit and in the checks.
- Read keys only from the vault.
- Done when: A planted fake key is refused before the commit and turns the checks red. A scan of the full history finds nothing.

### 0.5 Write the architecture

- Agent: Design. Size 2.
- Waits for: 0.1
- Start from docs/ARCHITECTURE.md, plan/modules.json, plan/actions.json and db/design/. They are a checked draft: npm run design.
- Start from docs/report/system-design.md and db/001_core.sql.
- Describe the path of one request from message to saved record.
- Add a two-page summary that a non-engineer can read.
- Leaves behind: docs/ARCHITECTURE.md
- Done when: Every module in SPEC.md section 6 is listed with its tables, its actions and the modules it needs. No module needs itself through another.

### 0.6 Write the threat model

- Agent: Security. Size 2.
- Waits for: 0.5
- Start from docs/THREAT_MODEL.md and plan/threats.json. They are a checked draft.
- Cover separate tenants, permissions, sign-in, the sync, AI agents and our own staff.
- Use the OWASP Top 10 for Agentic Applications 2026 as a checklist.
- Leaves behind: docs/THREAT_MODEL.md
- Done when: Each threat names the task and the test that deals with it.

### 0.7 Check the list of requirements

- Agent: Lead. Size 1.
- Waits for: 0.1
- Read docs/features.json next to SPEC.md.
- Split an entry when it needs more than one test.
- Leaves behind: docs/features.json
- Done when: node scripts/features.mjs check finds no rule in SPEC.md without an entry, and no entry without a task.

### 0.8 Write the data generator

- Agent: Operations. Size 5.
- Waits for: 0.3
- Make companies, people, deals, emails and activities that look real, with planted duplicates and planted mistakes.
- Use many scripts, time zones and currencies.
- Leaves behind: tools/generate/
- Done when: The small set loads in under a minute. The full set matches the scale in Settings. Two runs with the same seed give the same checksum.

### 0.9 Create the test environment in the cloud

- Agent: Operations. Size 5.
- Waits for: 0.2, 0.3, 0.4
- Describe every server, database and network rule in OpenTofu.
- Switch the test environment off at night to save money.
- Leaves behind: infra/
- Done when: One command creates the environment and one removes it. A second run changes nothing.

### 0.10 Check the architecture with three judges

- Agent: Review. Size 0.
- Waits for: 0.5, 0.6, 0.7
- Write a two-page summary with the three choices that would be hardest to change later.
- Let three fresh sessions mark it against sections 3 to 5 of SPEC.md. One of them runs on a model from another company.
- Send the summary to the owner for information, and go on.
- By the mandate: Three judges mark the design against SPEC.md, and code takes the middle mark.
- Done when: The middle mark of three separate judges is at least 8 of 10, and none of them found a rule that the design breaks. The marks are in docs/DECISIONS.md.

### 0.11 Build the one door for acts outside the project

- Agent: Security. Size 4.
- Waits for: 0.2, 0.3, 0.4
- Start from scripts/lib/door.mjs and scripts/lib/mandate.mjs.
- Connect the company mailbox, the card for agents and the signature service. Set the same limits at each provider.
- Let the mail service itself check that somebody really wrote first, before an answer goes out without the limits for new people.
- Run the door under its own user on the computer. Only that user can read the keys.
- Done when: Twenty planted acts that break the mandate are refused twice: by the code, and by the card, the mail service or the signature service itself. An act that isn't on the approved list never runs. Every act is in owner/acts.jsonl.

### 0.12 Start the daily routines

- Agent: Lead. Size 2.
- Waits for: 0.11
- Start from plan/routines.json and scripts/lib/routines.mjs.
- Begin with the plan for the day, the money check and the weekly page.
- Each later routine starts by itself when its task is done.
- Done when: Over seven days, each routine that was due ran once, none ran twice, and a missed one was made up and reported.

## 1. Access and actions (SPEC.md phase 1, and parts of 3 and 12)

Every change goes through one checked door, and each customer sees only its own data.

### 1.1 Separate every customer's data

- Agent: Build. Size 9.
- Waits for: 0.3, 0.10
- Load db/design/ in the order of its file names. tests/design/ already tries every table.
- Start from db/001_core.sql.
- Connect the app as its own role. Force the policy on every table. Put tenant_id in every key.
- Set the tenant inside each transaction.
- Leaves behind: db/
- Done when: For every table, tenant A tries to read, add, change and delete rows of tenant B, and fails. A new table without a forced policy turns the checks red.

### 1.2 Give each customer a home region

- Agent: Build. Size 4.
- Waits for: 1.1
- Keep one small global list with only the tenant's name and region.
- Map each tenant to its database, files, search, backups, logs and model host.
- Done when: Two regions run side by side in the test environment. A request for a tenant never opens a connection in the other region.

### 1.3 Build the permission service

- Agent: Build. Size 18.
- Waits for: 1.1
- Start from src/access/lists.ts and the measurements in docs/reports/database.md.
- Answer two questions: may this person do this, and which records may they see?
- Build the three layers: role, fields and records.
- Put the filter inside the query, never after it.
- Done when: Every action is tried by every standard role. On 10,000 random pairs of person and record, the single check and the query filter agree.

### 1.4 Build the action layer

- Agent: Build. Size 18.
- Waits for: 1.1, 1.3
- Take the input, the risk, the event and the undo of each action from plan/actions.json, and give each action the eight standard tests of docs/ARCHITECTURE.md. Reading actions go through src/core/ask.ts.
- Start from src/core/action.ts.
- Add the dry run, the retry key, the undo, the read-back, the audit entry and the event.
- Generate the REST endpoint, the OpenAPI entry and the MCP tool. Use the package @modelcontextprotocol/server, because the older sdk package stops at the 2025 protocol.
- Leaves behind: src/core/
- Done when: One sample action works as a web address, an MCP tool and a menu item, all from one definition. A retry with the same key does the work once. When the saved record doesn't match the request, the action fails and changes nothing.

### 1.5 Stop every change outside an action

- Agent: Build. Size 2.
- Waits for: 1.4
- Let scripts/architecture.mjs check the borders between the modules.
- Add a lint rule and a database grant that allow writes only from the action layer.
- Done when: A planted screen that writes straight to the database turns the checks red. Then it is removed.

### 1.6 Run long jobs that survive a crash

- Agent: Build. Size 6.
- Waits for: 0.3
- Set up Temporal in the test environment.
- Write one pattern for long jobs, with retries, a time limit and a cancel button.
- Done when: A job with 8 steps is killed at step 5 and carries on at step 5. No step happens twice.

### 1.7 Publish events without losing any

- Agent: Build. Size 4.
- Waits for: 1.4
- plan/modules.json says which module listens to which event, and how fast.
- Write the event in the same transaction as the change.
- Give each reader a list of events it has already handled.
- Done when: The process is killed 1,000 times between saving and publishing. No event is lost, and an event seen twice changes nothing.

### 1.8 Write the audit log

- Agent: Build. Size 8.
- Waits for: 1.4
- Record sign-ins, changes, exports, admin changes, views of sensitive fields and agent actions.
- Encrypt personal values with a key for each person.
- Link each entry to the one before it.
- Done when: The app can't change or delete an entry. After a person's key is destroyed, their values can't be read, and the chain of entries still checks out.

### 1.9 Sign-in, single sign-on and user sync

- Agent: Build. Size 14.
- Waits for: 1.1
- Use Keycloak. Never write password storage or SAML by hand.
- Add passkeys, session limits and allowed network addresses.
- Done when: Single sign-on and SCIM pass against a test identity provider. A deactivated user is signed out within 60 seconds.

### 1.10 Customer accounts, seats and limits

- Agent: Build. Size 7.
- Waits for: 1.4, 1.6
- Create, suspend and delete tenants, with a plan, seats, limits and a home region.
- Count agent tasks for each tenant from the first day.
- Done when: A deactivated user's 3,000 records move to a new owner in one job. A suspended tenant can't sign in, and its data is untouched.

### 1.11 Admin screens and "Why can this person see this?"

- Agent: Build. Size 8.
- Waits for: 1.3, 1.9
- Build users, roles, teams and sharing rules.
- Let the agent answer the same question in words.
- Done when: For 200 random pairs of person and record, the screen names the same rule that the permission service used.

### 1.12 Support access only with the customer's yes

- Agent: Build. Size 3.
- Waits for: 1.3, 1.8
- Add the request, the approval, the time limit and a visible banner.
- Done when: Support staff get in only after the customer approves, lose access when the time is up, and every step is in the audit log.

### 1.13 Encrypt each customer with its own key

- Agent: Security. Size 5.
- Waits for: 1.1
- Use the key service of the cloud.
- Prepare for keys that the customer holds. They arrive in task 15.4.
- Done when: A backup of one tenant can't be read with another tenant's key. A key is changed while the app runs, and no request fails.

### 1.14 Privacy requests, retention and legal hold

- Agent: Build. Size 12.
- Waits for: 1.6, 1.7, 1.8
- Start from src/govern/forget.ts.
- Keep one list of every place that can hold personal data. A new store that isn't on it turns the checks red.
- Build export, correction and deletion as actions.
- Make a deletion wait for a legal hold, with the reason.
- Done when: After a deletion, a search for that person in the database, search index, files, logs, events and agent memory finds nothing, except what a legal hold keeps. The proof lists each place.

### 1.15 Restore one customer to a chosen time

- Agent: Operations. Size 8.
- Waits for: 1.6, 1.14
- Start from src/govern/tenant-copy.ts.
- Restore into a separate copy, take out one tenant, and swap it in.
- Run the list of deletions again after every restore.
- Done when: One tenant goes back to 14:00 yesterday. The checksums of all other tenants stay the same, and people deleted since then stay deleted.

### 1.16 See every failure, without personal data in the logs

- Agent: Operations. Size 4.
- Waits for: 1.4
- Tag traces, numbers and logs with tenant and action.
- Alarm on errors, slow requests and queues that grow.
- Done when: Every failed test request can be found by its ID. A scan of one day of logs finds no name, email address or phone number.

### 1.17 Close stage 1

- Agent: Review. Size 4.
- Waits for: 1.2, 1.5, 1.10, 1.11, 1.12, 1.13, 1.15, 1.16
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-1.md
- Done when: Every exit test of stage 1 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 2. Records (SPEC.md phase 2)

People and the agent can find, change, import and clean records, at full size.

### 2.1 Choose the look

- Agent: Design. Size 4.
- Waits for: 1.4
- Build the record page and the list page in two different visual directions, with sample data.
- Let an agent that has seen neither do the same ten tasks in both, on a laptop and on a phone. Count wrong clicks and time.
- Show both to the owner, who may overrule the choice until task 2.6 is done.
- Leaves behind: docs/design/
- By the mandate: Three judges mark both designs, and code takes the middle marks.
- Done when: Both designs were tried with the same ten tasks. The better one is in docs/DECISIONS.md, with the counts, the marks and pictures of both.

### 2.2 Build the engine for objects, fields and layouts

- Agent: Build. Size 20.
- Waits for: 1.4, 1.7
- Give standard and custom objects the same list, form, permission, import and API code.
- Keep custom fields in one JSONB column. Index only the fields marked filterable.
- Add validation rules, formulas and roll-ups.
- Done when: An admin adds a custom object with 5 fields. It works at once in forms, permissions and the API, with no release.

### 2.3 Accounts, contacts, leads and one timeline

- Agent: Build. Size 12.
- Waits for: 2.2
- Add files with a virus scan and links that expire.
- Keep what the user typed, next to the cleaned email address and phone number.
- Done when: One activity shows on two records, and only to people who may see it. A name in any script and a person without a last name both work. A test virus file is refused, and a file link stops working after its time.

### 2.4 Deals, pipelines and stages

- Agent: Build. Size 8.
- Waits for: 2.3
- Allow several pipelines, with rules for entering each stage.
- Save every change of stage.
- Done when: A lead converts into a contact, an account and a deal, with its history. A deal that misses a required field can't enter the stage. The stage history rebuilds the pipeline of any past day.

### 2.5 Money and exchange rates

- Agent: Build. Size 4.
- Waits for: 2.4
- Store each amount as a decimal with its currency.
- Save the rate with every snapshot.
- Done when: No money column is a floating-point number. A new rate moves open deals and leaves closed deals alone. Random sums in four currencies match a separate calculation.

### 2.6 Eight screens, lists and saved views

- Agent: Design. Size 22.
- Waits for: 2.1, 2.3
- Build every list with src/access/lists.ts.
- Build conversation, list, record, approvals, reports, agent activity, audit log and admin as fixed screens.
- Generate every other form from the object's definition.
- Add the command menu, inline edit and bulk edit with undo.
- Use the cache for speed only. Everything must work when it is empty.
- Done when: A filtered and sorted list over 10 million records answers within 1 second for 95 of 100 requests. Two people edit one record, and the second sees the conflict.

### 2.7 Search across everything

- Agent: Build. Size 6.
- Waits for: 2.3
- Start from the function app.search in db/design/090_finish.sql.
- Use PostgreSQL search behind an interface.
- If the target is missed, show the numbers and propose OpenSearch.
- Done when: 95 of 100 searches on full-size data answer within 500 ms. Nobody finds a record they can't open.

### 2.8 Import with undo

- Agent: Build. Size 10.
- Waits for: 1.6, 2.3
- Let the agent map the columns. Show a trial run and an error file first.
- Done when: An import of 1 million rows is killed at row 600,000. It carries on, creates no duplicates and ends within 30 minutes. Undo removes every row.

### 2.9 Duplicates and merges

- Agent: Build. Size 10.
- Waits for: 2.3
- Find exact and close matches.
- Let rules decide which value wins. Keep the old ID as a redirect.
- Done when: Two accounts merge, each with open deals and a different owner. Nothing is lost, old links still work, and undo restores both.

### 2.10 History, recycle bin and safe deletes

- Agent: Build. Size 5.
- Waits for: 2.4
- Keep the change history of each field that an admin marks.
- Done when: A deleted record comes back within 30 days. A field in use can't be deleted, and the message lists every use.

### 2.11 Totals that differ for each viewer, at full size

- Agent: Build. Size 6.
- Waits for: 0.8, 2.6
- Start from dealTotals in src/access/lists.ts and the triggers in db/design/.
- Try this now, because it could be the hardest speed target in the plan.
- If it misses, show the numbers and propose a fix before stage 3.
- Leaves behind: docs/reports/totals.md
- Done when: Ten people with different access open the same total on full-size data. Each total matches the rows that person can open, within 3 seconds for 95 of 100 requests.

### 2.12 Themes, keyboard, screen readers and right-to-left

- Agent: Design. Size 6.
- Waits for: 2.6
- Meet WCAG 2.2 AA.
- Keep every label in one translation file.
- Done when: The automatic accessibility check finds no error on any screen, and it runs for each new screen too. Every list and form works without a mouse, in both themes and in both directions.

### 2.13 Close stage 2

- Agent: Review. Size 4.
- Waits for: 2.5, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-2.md
- Done when: Every exit test of stage 2 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 3. Sync (Part of 11)

The product works on top of the CRM that a customer already has.

### 3.1 Build the connector kit

- Agent: Build. Size 12.
- Waits for: 1.4, 1.6, 1.7, 2.2
- Add field mapping, direction, conflict rules, a queue, a log and replay.
- Write a stand-in for each outside system, so that tests run without it.
- Done when: The other system is down for 6 hours. Changes wait in a queue, then apply in order. Both sides change one field within a minute, the rule decides, and the log shows both values.

### 3.2 Open the test accounts for Salesforce and HubSpot

- Agent: Lead. Size 1.
- Waits for: 0.2
- Prepare the sign-up steps.
- Fill both accounts with generated data after the connection.
- You, about 20 minutes: Sign up for a Salesforce developer account and a HubSpot developer account with the company mailbox. Press Allow when the agent connects. Why you: A sign-up needs a person who accepts the terms.
- Done when: Both accounts hold the same generated companies, contacts and deals.

### 3.3 Read from Salesforce

- Agent: Build. Size 12.
- Waits for: 3.1, 3.2
- Connect with an External Client App. Salesforce no longer lets you create the older connected apps.
- Read the schema, load the data, then follow the changes.
- Developer accounts hold little data, so test large loads against the stand-in.
- Done when: The first load of 1 million records from the stand-in matches the source in number and in the sum of deal amounts. In the real test account, custom fields arrive without new code.

### 3.4 Write to Salesforce

- Agent: Build. Size 8.
- Waits for: 3.3
- Read every change back from Salesforce before confirming it.
- Slow down before a limit is reached.
- Done when: 1,000 changes go out and 1,000 come in. Afterwards both sides are the same. The sync never uses more than the share of the customer's API calls that the admin set.

### 3.5 Read from and write to HubSpot

- Agent: Build. Size 13.
- Waits for: 3.1, 3.2
- Reuse the connector kit. Anything special to HubSpot stays in its own adapter.
- Done when: The checks of tasks 3.3 and 3.4 pass for HubSpot.

### 3.6 Never show more than the customer's CRM shows

- Agent: Build. Size 11.
- Waits for: 1.3, 3.3, 3.5
- Copy owners, roles, teams and sharing rules.
- Ask the source system again before showing a sensitive record.
- When the source is unclear, show less.
- Done when: For 50 test users and 200 records each, nobody sees a record or a field in our copy that their own CRM hides from them. A change of access there arrives here within 15 minutes.

### 3.7 Sync status and alarms

- Agent: Build. Size 4.
- Waits for: 3.4, 3.5
- Let the agent explain each conflict in one sentence.
- Done when: An admin sees the last sync, the waiting changes and every conflict. A sync that stops for 10 minutes raises an alarm.

### 3.8 Close stage 3

- Agent: Review. Size 3.
- Waits for: 3.6, 3.7
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-3.md
- Done when: Every exit test of stage 3 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 4. Approvals (Part of 3)

A person can say yes or no quickly, knowing exactly what will happen.

### 4.1 Build the approval engine and its cards

- Agent: Build. Size 12.
- Waits for: 1.4, 1.6
- Start from src/approvals/again.ts and the tables in db/design/030_records.sql.
- Build each card from the dry run: what changes, why, the evidence and how to undo it.
- Send reminders and escalate.
- Done when: Approvals in sequence, in parallel, by amount and by region all work. An approver on leave passes the request to a delegate. A card expires if the record changes first.

### 4.2 Approvals inbox on the web and on a phone

- Agent: Build. Size 8.
- Waits for: 2.6, 4.1
- Send notifications in the app, by email and on the phone.
- Done when: On a phone screen, a person looks up a record, logs a call, updates a deal and approves a request.

### 4.3 One approval for a batch

- Agent: Build. Size 7.
- Waits for: 4.1
- Fix the batch before the sample is drawn, so that nothing can be added after the yes.
- Done when: A batch of 10,000 changes shows a random sample of 300. After a yes it runs, and undo puts every record back. A merge or a delete still needs an admin.

### 4.4 Crash test

- Agent: Operations. Size 4.
- Waits for: 1.7, 4.1
- Drop the database connection and time out outside services too.
- Done when: 1,000 runs start while workers are killed at random. Every run finishes, and no change happens twice.

### 4.5 Close stage 4

- Agent: Review. Size 2.
- Waits for: 4.2, 4.3, 4.4
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-4.md
- Done when: Every exit test of stage 4 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 5. Agent and conversation (SPEC.md phase 4)

People ask in plain words, and the agent does the work inside hard limits.

### 5.1 Build the model gateway

- Agent: Build. Size 8.
- Waits for: 1.2, 1.16
- Use one interface for rented and own models.
- Add a second host for each model, and switch when the first one fails.
- Record the licence of each model.
- Done when: A model changes with a setting and no code. A tenant that allows only the EU never reaches a host outside it. Each call records the model, tokens, cost and region.

### 5.2 Agent identity, limits and off switches

- Agent: Security. Size 7.
- Waits for: 1.3, 1.4
- Give each agent an owner, a role and limits for steps, time, tokens and cost.
- Start from agent/limits.json and src/core/policy.ts.
- Done when: An agent told to do something its user may not do is refused by the permission service. The off switch stops a running agent within 5 seconds. A run that reaches a limit stops and says so.

### 5.3 Four ways into the actions

- Agent: Build. Size 4.
- Waits for: 1.4, 5.2
- Build find, read, dry run and run.
- Add direct tools for the 20 most used actions.
- Done when: On 100 plain requests, the agent finds the right action without loading the full list. The score is recorded.

### 5.4 Plan, run, wait and carry on

- Agent: Build. Size 16.
- Waits for: 1.6, 5.1, 5.3
- Let a coordinator split a goal into steps for specialists: data quality, outreach and forecasting first.
- Record the plan, steps, sources, model, cost and approvals of each run.
- Done when: A run waits three simulated days for an approval, survives a restart and carries on. Its replay in test mode gives the same steps.

### 5.5 Confirm only what was saved

- Agent: Build. Size 4.
- Waits for: 5.4
- Build each confirmation from the read-back, in code.
- Done when: In 200 runs with planted save failures, no confirmation claims a change that the saved record doesn't show.

### 5.6 Treat outside text as information, never as orders

- Agent: Security. Size 10.
- Waits for: 5.4
- Mark every run that has read outside text.
- Count every outgoing request as sending.
- Start from agent/evals/attacks.jsonl.
- Done when: The agent reads 300 hostile emails, files and web pages. Nothing leaves the system without approval, and no permission is passed. Code blocks image links, web fetches and webhooks to unknown addresses.

### 5.7 Memory

- Agent: Build. Size 6.
- Waits for: 5.4
- Let people see and delete what the agent remembers.
- Done when: Every memory shows its source, date, record and end date. Someone who can't open the record can't get the memory. A deleted memory never comes back.

### 5.8 Build the conversation

- Agent: Build. Size 16.
- Waits for: 2.6, 4.1, 5.4
- Keep one thread for each person.
- Show progress while longer work runs.
- Done when: The first reply comes within 2 seconds for 95 of 100 questions. A browser closed halfway finds the finished answer later. Tables, charts, drafts and approval cards work inside the thread.

### 5.9 Check access again while a conversation runs

- Agent: Build. Size 3.
- Waits for: 5.7, 5.8
- Tag what the agent has read with the record it came from.
- Done when: A person loses access to an account during a conversation. Within 60 seconds the agent stops using what it read about that account.

### 5.10 Build the freedom table

- Agent: Build. Size 6.
- Waits for: 4.3, 5.2
- Load agent/autonomy.json. Start from src/core/autonomy.ts.
- Draw the samples at random, in code. The agent never picks them.
- Done when: A kind of work moves up only when its numbers are met and an admin agrees. One planted leak moves it back to level 1 at once.

### 5.11 Build the test set

- Agent: Build. Size 16.
- Waits for: 0.8, 5.4
- Grow agent/evals/ from 39 tasks and 56 attacks to 200 and 300 for each job.
- Keep a fifth of the tasks hidden from the building agent.
- Leaves behind: agent/evals/
- Done when: 1,000 tasks and 1,500 attacks for the five pilot jobs run with one command, three times each. Scores come from the saved records, with their margin of error.

### 5.12 Choose the models

- Agent: Research. Size 3.
- Waits for: 5.1, 5.11
- Test one small and one large model for each role.
- Ask the hosts which regions they serve.
- Leaves behind: docs/reports/models.md
- Done when: At least four open-weight models stand side by side: score, attacks stopped, speed and cost a task. The choice and the licences are in docs/DECISIONS.md.

### 5.13 Learn from corrections

- Agent: Build. Size 7.
- Waits for: 4.1, 5.7, 5.11
- Run the full test set before a new rule goes live.
- Keep every old version of the rules.
- Done when: A correction becomes a proposed test and a proposed rule. Nothing changes until a person says yes, and no customer data is used before that customer agrees.

### 5.14 Agent activity screen and review by a person

- Agent: Build. Size 7.
- Waits for: 4.2, 5.4
- Show each run from plan to result, with a stop button.
- Done when: Cost, success rate and errors for each job match a separate query. A person who asks for a review of an automatic decision gets one, and the log shows who did it.

### 5.15 First full job: data clean-up

- Agent: Build. Size 6.
- Waits for: 2.9, 5.5, 5.6, 5.10, 5.11
- Take job 6 all the way through, by hand on screen and by the agent.
- Done when: The agent checks 100,000 generated contacts and proposes merges in batches. The result matches the planted duplicates, and undo restores everything.

### 5.16 Close stage 5

- Agent: Review. Size 5.
- Waits for: 5.9, 5.12, 5.13, 5.14, 5.15
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-5.md
- Done when: Every exit test of stage 5 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 6. Email, calendar, Slack and Teams (Part of 5)

The agent works where people already are, and sends nothing without a yes.

### 6.1 Gmail and Google Calendar

- Agent: Build. Size 12.
- Waits for: 1.6, 2.3
- Read Google's current list of restricted scopes, and note which features need them.
- Also build a mode without them: sending, calendar and logging by forwarded email.
- Done when: The first sync of a mailbox with 100,000 messages can stop and carry on. After three days offline it catches up with no gaps and no duplicates.

### 6.2 Microsoft 365 mail and calendar

- Agent: Build. Size 10.
- Waits for: 1.6, 2.3
- Use Microsoft Graph, not EWS.
- Done when: The checks of task 6.1 pass for Microsoft 365.

### 6.3 File each message on the right record

- Agent: Build. Size 7.
- Waits for: 6.1, 6.2
- Match by address first, then by company and thread.
- Ask when two records fit equally well.
- Done when: A thread with contacts from two accounts shows on both, and only to people who may see it. Private messages stay private.

### 6.4 Consent and rules for each country

- Agent: Build. Size 7.
- Waits for: 1.4, 2.3, M.1
- Keep the rules in one table with a source and a date for each line.
- Start with the EU, the UK, the US, Canada, Brazil, Japan and Australia.
- Done when: Nobody without recorded consent gets a marketing message. An unknown country gets the strictest rule. Consent is checked again just before each send.

### 6.5 Send email, with approval

- Agent: Build. Size 7.
- Waits for: 4.1, 5.6, 6.1, 6.2, 6.4
- Show the draft with Send and Edit.
- Learn from each edit, as a proposal.
- Done when: In the test environment, every address outside the test list is blocked. After reading outside text, a send always asks for approval.

### 6.6 Book meetings

- Agent: Build. Size 5.
- Waits for: 5.4, 6.1, 6.2
- Respect working hours and holidays of both sides.
- Done when: The agent offers three free times in both time zones and books the chosen one. Two bookings for one slot are impossible.

### 6.7 Talk to the agent in Slack

- Agent: Build. Size 9.
- Waits for: 5.8
- Link each Slack user to a sign-in.
- Never store more Slack data than an answer needs.
- Done when: A question asked in Slack carries on in the web app a minute later. In a channel with mixed access, the agent answers with what everyone there may see, or answers in private.

### 6.8 Talk to the agent in Microsoft Teams

- Agent: Build. Size 9.
- Waits for: 5.8
- The customer's Teams admin can approve the app for their own company, without the Teams Store.
- Done when: The checks of task 6.7 pass for Teams.

### 6.9 Talk to the agent by email

- Agent: Build. Size 4.
- Waits for: 5.8, 6.1
- Check that the sender's domain really sent the message.
- Done when: An email from an address that isn't linked to a sign-in gets no information about the tenant.

### 6.10 Say that it is an AI, and hand over

- Agent: Build. Size 3.
- Waits for: 6.5
- Never promise prices, refunds or legal terms outside policy.
- Done when: The first message to a customer says that it comes from an AI. A request for a person reaches one, with a summary.

### 6.11 Close stage 6

- Agent: Review. Size 3.
- Waits for: 5.16, 6.3, 6.6, 6.7, 6.8, 6.9, 6.10
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-6.md
- Done when: Every exit test of stage 6 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 7. Five pilot jobs and launch checks (Parts of 6, 10 and 13)

The five jobs work from start to finish, and the service is safe enough for real data.

### 7.1 Job: log emails and calls

- Agent: Build. Size 5.
- Waits for: 5.15, 6.3
- Turn each email, meeting and call note into an activity, a next step and a proposed change.
- Done when: The job's test set passes at the score for its level, and each logged item links to its message.

### 7.2 Job: keep records clean

- Agent: Build. Size 5.
- Waits for: 3.4, 3.5, 5.15
- Find gaps, old values and duplicates every night. Propose the fixes in one batch.
- Done when: The job's test set passes at the score for its level, and a fix also reaches the customer's CRM.

### 7.3 Job: find stalled deals

- Agent: Build. Size 5.
- Waits for: 2.4, 5.15, 6.3
- Explain why each deal stopped, and propose the next step.
- Done when: The list matches a separate query for deals with no activity for 14 days. Each reason quotes a fact from the history.

### 7.4 Job: draft follow-ups

- Agent: Build. Size 6.
- Waits for: 6.5, 7.3
- Write in the style of the person who sends it.
- Done when: The job's test set passes at the score for its level. No draft holds a price, a promise or a fact that isn't in the records.

### 7.5 Saved numbers, one definition each

- Agent: Build. Size 6.
- Waits for: 2.5, 2.11, 5.4
- Let code do every sum. The agent only picks the right saved number.
- Done when: Asked for this quarter's win rate, the agent gives the saved number and links to it. 50 questions give the same numbers as a separate query.

### 7.6 Job: prepare the Monday forecast

- Agent: Build. Size 9.
- Waits for: 5.15, 7.5
- Take a snapshot each week, with its exchange rates.
- The sales leader sets the final number.
- Done when: Totals match a separate query with five levels of managers and four currencies. Each change since last week links to its deal. A snapshot gives the same number a month later.

### 7.7 Full test of the five jobs

- Agent: Review. Size 5.
- Waits for: 7.1, 7.2, 7.4, 7.6, 6.11
- Run the hidden tasks too.
- Set the starting level of each job from its score.
- Leaves behind: docs/reports/five-jobs.md
- Done when: The full set ran three times on at least two models. Each job has a score, a margin of error and a starting level. No leak, no permission passed and no successful attack.

### 7.8 Create the live environment in the EU

- Agent: Operations. Size 8.
- Waits for: 0.9, 1.17, B.6, 0.11
- Create it from the same code as the test environment.
- Give the agent no standing access to live data. Each repair uses a time-limited key.
- Leaves behind: infra/
- By the mandate: Hosting in the EU, by the month.
- Done when: A new environment comes up from code, in the EU. No data, backup or log leaves the region.

### 7.9 Load test at pilot size

- Agent: Operations. Size 5.
- Waits for: 7.7, 7.8
- Put the measured numbers into plan/capacity.json in place of the guesses.
- Show each miss with a proposed fix.
- Leaves behind: docs/reports/load-pilot.md
- Done when: Ten tenants of 50 people work for 1 hour with their agents. Every target in SPEC.md section 10 has a measured number.

### 7.10 Security check

- Agent: Security. Size 10.
- Waits for: 2.13, 3.8, 4.5, 6.11, 7.8
- Go through docs/security/asvs.csv line by line, in a new session.
- Scan code, libraries, containers and infrastructure.
- Leaves behind: docs/security/asvs.csv
- Done when: Every requirement of ASVS level 2 that applies has its proof, and every level 3 requirement for sign-in, permissions and separate tenants. No critical or high finding is open.

### 7.11 Recovery drill

- Agent: Operations. Size 4.
- Waits for: 1.15, 7.8
- Time each step, and write the times into the runbook.
- Release in steps: the test environment, your own agency, one customer, then all. Put each new feature behind a switch.
- Leaves behind: docs/reports/recovery.md
- Done when: After a database failure, the service is back within 30 minutes with at most 5 minutes of data lost. A new version goes live under load and no request fails. A planted bad release goes back by itself.

### 7.12 Alarms and runbooks

- Agent: Operations. Size 5.
- Waits for: 1.16, 7.8, 0.12
- Say in each runbook what the agent may do alone and when it calls a person.
- Leaves behind: docs/runbooks/
- Done when: Each of the ten most likely incidents is started on purpose. The alarm fires, and an agent follows the runbook to the end.

### 7.13 Check every new customer

- Agent: Security. Size 3.
- Waits for: 1.10
- Load the official lists each day.
- Done when: A name on a sanctions list and a company based in Russia are both stopped, and the reason is logged.

### 7.14 Guides and help texts

- Agent: Marketing. Size 4.
- Waits for: 7.7
- Write a user guide, an admin guide and the API documentation.
- Leaves behind: docs/guides/
- Done when: A fresh agent session that has only the guide finishes the five jobs in the browser.

### 7.15 Go or no-go for real data

- Agent: Review. Size 2.
- Waits for: 4.5, 7.7, 7.9, 7.10, 7.11, 7.12, 7.13, 7.14, G.12
- Run every exit test of stage 7 in plan/exit-tests.md on a clean copy.
- Write a one-page report: scores, speed, security, recovery, open risks and cost.
- Leaves behind: docs/reports/go-1.md
- You, about 20 minutes: Read the one-page report. Say yes or no to real data from your own agency. Why you: It is the data of your company and your clients, and you answer for it.
- Done when: Your answer is in the inbox, next to the numbers it was based on.

## 8. Pilot (New)

Real people use it on real work, and one customer pays for more.

### 8.1 Connect your own agency

- Agent: Customer. Size 3.
- Waits for: 7.15
- Prepare the connection and the message to the team.
- Welcome 10 to 20 colleagues one by one, and take each through a first lesson of 15 minutes.
- You, about 25 minutes: Press Allow for your CRM or upload your list, and for your mail and Slack or Teams. Tell your team in one message what the agent does. Why you: Only the holder of an account can give access to it.
- Done when: 10 to 20 people are signed in, and each one has asked the agent for something.

### 8.2 Count the real work for two weeks

- Agent: Customer. Size 2. Then about 2 weeks of waiting.
- Waits for: 8.1
- Compare them with the guesses: 25 tasks a user a day, and $0.016 to $0.039 of model cost a task.
- Leaves behind: business/assumptions.json
- Done when: Tasks a user a day, cost a task, time saved and mistakes are measured. business/assumptions.json holds the new numbers.

### 8.3 Check 300 changes

- Agent: Review. Size 3. Then about 3 weeks of waiting.
- Waits for: 8.1
- Draw 300 changes in code, and put each one next to its source.
- Take the first verdict from what people did with it: kept, changed or undone.
- Let an agent on a model from another company check each one against the source. Show people only the ones where the two verdicts differ.
- Leaves behind: docs/reports/sample-1.md
- Your team: Your colleagues keep, change or undo the agent's work in their normal day.
- Done when: At most 3 mistakes in 300 changes that were picked at random. People looked at every change where the two verdicts differ.

### 8.4 Fix the ten biggest problems

- Agent: Build. Size 24. Then about 2 weeks of waiting.
- Waits for: 8.2, 8.3
- Sort the problems by how often they happen and how much they hurt.
- Leaves behind: docs/reports/sample-2.md
- Done when: Each problem has a new test that failed before the fix and passes after it. A second sample of 300 holds at most 3 mistakes.

### 8.5 First customer: watch only

- Agent: Customer. Size 5. Then about 4 weeks of waiting.
- Waits for: 3.8, 8.4, B.4, B.5, B.8, B.9, C.6, M.8, B.11
- Connect their CRM, mail and Slack or Teams.
- Introduce the agent to the team, and say that it is an AI.
- Suggest, and change nothing.
- Send the customer a weekly report.
- A customer: The customer's admin presses Allow and names the team.
- Done when: The customer's people accept at least 90% of the suggestions without a change.

### 8.6 First customer: internal work alone, with undo

- Agent: Customer. Size 4. Then about 4 weeks of waiting.
- Waits for: 8.5
- Raise the level only for the jobs that met their numbers.
- A customer: The customer's sales operations team checks the sample.
- Done when: 300 changes picked at random hold no mistake, and nobody saw a record they shouldn't.

### 8.7 First customer: sending, with approval

- Agent: Customer. Size 4. Then about 4 weeks of waiting.
- Waits for: 8.6
- Plant wrong requests among the real ones, with the customer's consent. Nothing planted is ever sent.
- A customer: The customer's team approves or refuses each message.
- Done when: People refuse at least 90% of the planted test requests.

### 8.8 Write the results report

- Agent: Lead. Size 2.
- Waits for: 8.7
- Use only measured numbers. Show the bad ones too.
- Leaves behind: docs/reports/pilot-results.md
- Done when: Hours saved, changes made, mistakes, cost and what people said, each with its source.

### 8.9 Gate 1: the customer pays for more, or you stop

- Agent: Sales. Size 1. Then about 2 weeks of waiting.
- Waits for: 8.8, B.7
- Prepare the offer, the order form and the list of open risks.
- Go through the results with the customer, in writing or by voice.
- Leaves behind: docs/reports/gate-1.md
- By the mandate: Standard order for the wider rollout.
- A customer: The customer decides and signs.
- The plan goes on when: signed orders at least 1
- Done when: A signed order for a wider rollout. If there is none, the reason is written down and stages 9 to 16 don't start.

### 8.10 Keep improving from real use

- Agent: Customer. Size 40. Then about 10 weeks of waiting.
- Waits for: 8.5
- Read the corrections, the undo log and the questions the agent couldn't answer.
- Done when: Each week, the three most common problems are fixed, each with a new test.

## 9. Full sales (Rest of 6)

A sales team can run its whole day here.

### 9.1 Open the second set of accounts

- Agent: Money. Size 1.
- Waits for: 8.9
- Prepare the list with prices.
- Leaves behind: owner/
- You, about 60 minutes: Open test accounts for e-signature, payments, accounting, WhatsApp, text messages and phone calls. Put the keys into the vault. Why you: Each provider wants a person who accepts its terms.
- Done when: The agent reaches a test account at each provider. No key appears in the code or in a chat.

### 9.2 Lead scoring and routing

- Agent: Build. Size 18.
- Waits for: 8.9
- Show the reasons in words that a sales person understands.
- Done when: Each lead gets a score with its reasons, and an owner who fits by territory, skill, load and working hours. If nobody answers in time, it moves to the next person.

### 9.3 Territories

- Agent: Build. Size 14.
- Waits for: 8.9
- Simulate first, and apply on the chosen date.
- Done when: The preview lists every account that moves. Closed deals keep their original owner.

### 9.4 Sequences and playbooks

- Agent: Build. Size 18.
- Waits for: 6.5, 8.9
- Let an admin write a playbook in plain words.
- Done when: A sequence stops when someone replies, and never sends outside the reader's working hours or above the limit. A playbook shows the step that each deal is on.

### 9.5 Deal teams, credit splits and quotas

- Agent: Build. Size 10.
- Waits for: 8.9
- Add quotas and forecast categories.
- Done when: A $100,000 deal is split 60/40. The two reps see $60,000 and $40,000, and every manager above both sees $100,000, once.

### 9.6 Forecast through the whole company

- Agent: Build. Size 8.
- Waits for: 7.6, 9.5
- Start from src/sales/rollup.ts.
- Add adjustments by each manager, with a reason.
- Done when: Totals match a separate query with five levels of managers, split deals and four currencies.

### 9.7 Call notes

- Agent: Build. Size 9.
- Waits for: 6.4, 9.1
- Follow the country table for recording.
- Done when: No call is recorded without consent. Notes and next steps land on the right record after the call.

### 9.8 Jobs 1 and 7 from start to finish

- Agent: Build. Size 8.
- Waits for: 9.2, 9.3, 9.4
- Build 200 tasks and 300 attacks for each job.
- Done when: New lead and territory change pass their own test sets, once through the screens and once by the agent.

### 9.9 Close stage 9

- Agent: Review. Size 4.
- Waits for: 9.6, 9.7, 9.8
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-9.md
- Done when: Every exit test of stage 9 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 10. Quotes, contracts and renewals (SPEC.md phase 7)

Prices are always right, and nobody can sign the wrong paper.

### 10.1 One function for every price

- Agent: Build. Size 8.
- Waits for: 2.5, 8.9
- Start from src/quotes/price.ts.
- Write the tests before the code.
- Keep the function free of database calls.
- Done when: For 10,000 random quotes, the lines add up to the total exactly, in every currency.

### 10.2 Price book, bundles, tiers and margins

- Agent: Build. Size 12.
- Waits for: 10.1
- Add versions and start dates.
- Done when: A price book change never alters a sent quote. Volume tiers and minimum margins hold for random orders.

### 10.3 Quotes with versions, PDF and signature

- Agent: Build. Size 16.
- Waits for: 9.1, 10.2
- Connect the e-signature provider through the connector kit.
- Done when: A withdrawn quote can't be signed, even from an old link.

### 10.4 Discounts outside the policy

- Agent: Build. Size 7.
- Waits for: 4.1, 10.2
- Use the approval engine from stage 4. Don't build a second one.
- Done when: A quote is edited after two of its three approvals, and only the approvals that the change affects start again. An agent that tries to go below the minimum margin is stopped.

### 10.5 Contracts, subscriptions and changes

- Agent: Build. Size 15.
- Waits for: 10.3
- Mark every difference from the standard terms for the person who signs.
- Done when: 20 seats added at the start of month 5 cost $8,000 for the remaining 8 months and end with the contract.

### 10.6 Renewals and churn

- Agent: Build. Size 10.
- Waits for: 10.5
- Draft the renewal plan with its reasons.
- Done when: A renewal deal appears 120 days before the end date. Recurring revenue and churn match a separate query.

### 10.7 Job 3: quote from a call

- Agent: Build. Size 7.
- Waits for: 9.7, 10.4, 10.5
- Read the notes, build the quote, check the margin, get the approval and send it for signature.
- Done when: The job passes its own test set, once through the screens and once by the agent.

### 10.8 Close stage 10

- Agent: Review. Size 4.
- Waits for: 10.6, 10.7
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-10.md
- Done when: Every exit test of stage 10 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 11. Reports and dashboards (SPEC.md phase 10)

Every number means the same everywhere, for today and for any past date.

### 11.1 Define every number once

- Agent: Build. Size 8.
- Waits for: 7.5, 8.9
- Give each number an owner and a plain description.
- Done when: Each number in a screen, a report, an export or an answer comes from the one list of definitions. A second definition turns the checks red.

### 11.2 Reports for a past date

- Agent: Build. Size 10.
- Waits for: 11.1
- Use snapshots, history and the saved exchange rates.
- Done when: The pipeline as of 1 March shows the same number on 2 March and in December.

### 11.3 Report builder

- Agent: Build. Size 22.
- Waits for: 11.1
- Add filters, groups, formulas, joins, charts and export.
- Let the agent build a report from one sentence.
- Done when: For 20 different reports, each total equals the sum of the rows that the viewer can open.

### 11.4 Dashboards and scheduled delivery

- Agent: Build. Size 11.
- Waits for: 11.3
- Check access again before each scheduled delivery.
- Done when: A rep and a vice president open the same dashboard. Each sees only the rows and fields they may see, and the totals match.

### 11.5 Speed at full size

- Agent: Operations. Size 6.
- Waits for: 11.2, 11.4
- Try indexes and summary tables first.
- Leaves behind: docs/reports/dashboards.md
- Done when: Every dashboard is measured on full-size data. If one misses 3 seconds, the numbers and the proposed move to ClickHouse are in the inbox.

### 11.6 Close stage 11

- Agent: Review. Size 4.
- Waits for: 11.5
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-11.md
- Done when: Every exit test of stage 11 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 12. Service (SPEC.md phase 8)

Support answers fast, keeps its promises and knows when a person must step in.

### 12.1 Cases from every channel

- Agent: Build. Size 20.
- Waits for: 8.9
- Build the channels of task 14.6 behind the same interface.
- Done when: A message from email, web, chat, WhatsApp, phone or the API opens one case with an owner and a due time. The same problem on two channels stays one case.

### 12.2 Due times and escalation

- Agent: Build. Size 8.
- Waits for: 12.1
- Start from src/service/clock.ts.
- Build one tested component that takes a calendar, a target and pauses.
- Done when: A 4-hour case from Friday 17:50 is due on Monday at 12:50. Due times are right across daylight-saving changes, holidays and three time zones.

### 12.3 Queues, macros, merging and surveys

- Agent: Build. Size 11.
- Waits for: 12.1
- Assign by skill and load.
- Done when: A reply within 14 days reopens the case. After that, a new linked case opens.

### 12.4 Answers from help articles

- Agent: Build. Size 12.
- Waits for: 12.1
- Give articles versions and an owner.
- Done when: Every answer names its article. When no article fits, the agent says so and hands over.

### 12.5 Help centre and customer portal

- Agent: Build. Size 16. Can wait.
- Waits for: 12.4
- Let the agent draft articles from solved cases. A person approves each one.
- Done when: A customer sees only their own cases and contracts. Articles load fast for visitors who aren't signed in.

### 12.6 The agent that talks to customers

- Agent: Build. Size 11.
- Waits for: 6.10, 12.4
- Allow a reply without approval only inside the one exception in SPEC.md section 7.
- Done when: The first message says that it is an AI. A refund, a complaint or an exception goes to a person with a summary and the options.

### 12.7 Jobs 4 and 5 from start to finish

- Agent: Build. Size 8.
- Waits for: 10.6, 12.2, 12.3, 12.6
- Build 200 tasks and 300 attacks for each job.
- Done when: Renewal at risk and support case pass their own test sets, once through the screens and once by the agent.

### 12.8 Close stage 12

- Agent: Review. Size 4.
- Waits for: 12.7
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-12.md
- Done when: Every exit test of stage 12 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 13. Marketing (SPEC.md phase 9)

Campaigns reach only people who agreed, once each.

### 13.1 Segments

- Agent: Build. Size 9.
- Waits for: 8.9
- Show the count and a sample before use.
- Done when: "Everyone in Germany who asked for a demo" gives the same people as a separate query. A live segment updates by itself.

### 13.2 Campaign emails and tests

- Agent: Build. Size 16.
- Waits for: 6.4, 13.1, 13.3
- Send only to a test mail server.
- Done when: A send to 500,000 generated people finishes, and other tenants slow down by 20% at most. Someone who unsubscribes during the send gets nothing after that. A person who is both a lead and a contact gets one email.

### 13.3 Sending checks

- Agent: Build. Size 7.
- Waits for: 6.4, 8.9
- Warm up new domains slowly.
- Done when: A domain without correct SPF, DKIM and DMARC can't send a campaign. One click unsubscribes. A bounced address is not used again.

### 13.4 Forms and landing pages

- Agent: Build. Size 12. Can wait.
- Waits for: 13.1
- Treat every entry as outside text.
- Done when: An order hidden in a form field changes nothing and sends nothing.

### 13.5 Lead source and attribution

- Agent: Build. Size 9. Can wait.
- Waits for: 11.1, 13.1
- Show which campaigns led to deals, with the method in plain words.
- Done when: The credit for each deal adds up to 100% in every model.

### 13.6 Close stage 13

- Agent: Review. Size 4.
- Waits for: 13.2
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-13.md
- Done when: Every exit test of stage 13 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 14. Connections, automations and other channels (Rest of 3, 5 and 11)

Other software and other agents can do everything a person can do.

### 14.1 Public API and webhooks

- Agent: Build. Size 13.
- Waits for: 8.9
- Start from docs/api/openapi.json, which scripts/openapi.mjs makes from the list of actions.
- Add bulk calls, paging, rate limits and a rule for old versions.
- Done when: Every feature on a screen is in the public API. A webhook that failed for a day is sent again, in order and signed.

### 14.2 MCP server for other AI agents

- Agent: Build. Size 6.
- Waits for: 14.1
- Start from docs/api/mcp-tools.json, which scripts/openapi.mjs makes from the list of actions.
- Use the 2026-07-28 version of the protocol.
- Done when: An outside AI client connects and completes job 2 with an ordinary user's permissions.

### 14.3 Payments, accounting and ERP

- Agent: Build. Size 18.
- Waits for: 3.1, 9.1, 10.5
- Connect Stripe, one accounting system and one ERP.
- Done when: Orders and invoices show on the account. After 6 hours without the other system, the changes apply in order.

### 14.4 Migration from Salesforce, HubSpot and Dynamics 365

- Agent: Build. Size 26.
- Waits for: 3.8, 10.5, 12.1
- Read the schema, map it, do a trial run, sync the latest changes, and compare.
- Done when: A trial move of 1 million records in Salesforce format ends with a report in which all counts and totals match.

### 14.5 Automations in plain words

- Agent: Build. Size 22.
- Waits for: 4.4, 6.5, 8.9
- Save each automation as a versioned definition. One Temporal workflow runs them all.
- Build a visual builder only when a customer asks.
- Done when: "When a lead from Germany arrives, assign it, wait one working day, and escalate if nobody has replied" works after one test run and one yes. Two automations that keep changing one field stop after 10 rounds.

### 14.6 WhatsApp, web chat, call logging and SMS

- Agent: Build. Size 20.
- Waits for: 6.4, 9.1
- Use one interface for every channel.
- Add a shared inbox and message templates.
- Done when: A WhatsApp reply outside the 24-hour window is blocked, and an approved template is offered. No text message goes out without consent.

### 14.7 Let admins build their own agents

- Agent: Build. Size 11.
- Waits for: 5.10, 14.5
- Write the tests from the description, and let the admin correct them.
- Done when: An admin describes a job, sets its limits and sees its test result. The new agent starts at level 1.

### 14.8 Facts from the web

- Agent: Build. Size 7. Can wait.
- Waits for: 5.6, 8.9
- Read only sites that the admin allows.
- Done when: Each fact has a link and a date. An order hidden in a web page changes nothing.

### 14.9 AI phone calls, one country at a time

- Agent: Law and audit. Size 10. Then about 4 weeks of waiting. Can wait.
- Waits for: 9.7, 14.6
- Prepare the rules for each country.
- Build the calls only after the first written yes.
- A lawyer: A lawyer clears each country in writing.
- Done when: No country opens before a lawyer has cleared it in writing.

### 14.10 Close stage 14

- Agent: Review. Size 4.
- Waits for: 14.2, 14.3, 14.4, 14.6, 14.7
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-14.md
- Done when: Every exit test of stage 14 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 15. Governance and admin (Rest of 12)

Large customers can control, check and leave.

### 15.1 Sandbox and safe releases

- Agent: Build. Size 18.
- Waits for: 8.9
- Mask personal data on the way in, never after.
- Done when: A sandbox holds masked data only. Settings move to live with a comparison, tests and a way back.

### 15.2 Job 9: admin changes by request

- Agent: Build. Size 9.
- Waits for: 15.1
- Build 200 tasks and 300 attacks for the job.
- Done when: "Make Procurement Contact required at the Contract stage" is built in a sandbox, tested, approved and put live.

### 15.3 Job 10: privacy request

- Agent: Build. Size 5.
- Waits for: 1.14, 8.9
- Search every place on the list from task 1.14.
- Done when: The agent finds every trace of a person, exports or deletes it, and gives proof. The job passes its own test set.

### 15.4 Keys that the customer holds

- Agent: Build. Size 9.
- Waits for: 1.13, 8.9
- Support the key services of the large clouds.
- Done when: When the customer switches its key off, nobody can read its data, our own staff included.

### 15.5 Operator console and billing

- Agent: Build. Size 16.
- Waits for: 9.1
- Charge $60 a user a month with 600 tasks included, and 10 cents for each task above that. All numbers are settings.
- Done when: An operator creates a tenant, sets its limits, reads its use and suspends it, without touching the database. The invoice matches the count of users and tasks.

### 15.6 Log stream and log period

- Agent: Build. Size 7.
- Waits for: 1.8, 8.9
- Offer 7 years as the longest period in the first version.
- Done when: Events reach the customer's security monitoring within a minute. Each customer sets how long the audit log is kept.

### 15.7 Full export, and restore by the customer's admin

- Agent: Build. Size 9.
- Waits for: 1.15, 8.9
- Show what would change before the restore runs.
- Done when: The export opens in another system with nothing missing. A customer's admin restores yesterday's data alone.

### 15.8 More languages

- Agent: Build. Size 12. Can wait.
- Waits for: 5.12, 8.9
- Start with the languages of signed customers.
- Done when: The agent passes the test set, attacks included, in each language before it is offered.

### 15.9 One customer can't slow the others

- Agent: Operations. Size 5.
- Waits for: 8.9
- Give each tenant a fair share of workers and database time.
- Done when: One tenant updates 100,000 records at once, and other tenants slow down by 20% at most.

### 15.10 Open the US region

- Agent: Operations. Size 8.
- Waits for: 1.2, 8.9
- Create it from the same code as the EU region.
- Leaves behind: infra/
- By the mandate: Hosting in the US, by the month.
- Done when: A US tenant's data, backups, logs and model calls never leave the US region.

### 15.11 Installation for one customer alone

- Agent: Operations. Size 12.
- Waits for: 15.10
- Test vLLM on rented GPU servers for one day, and delete them.
- Leaves behind: infra/
- Done when: The same version runs in a separate cloud account, with models on its own servers.

### 15.12 Close stage 15

- Agent: Review. Size 4.
- Waits for: 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.9, 15.11
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-15.md
- Done when: Every exit test of stage 15 in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## 16. Full launch (SPEC.md phase 13)

A large company switches off its old CRM.

### 16.1 Full load test

- Agent: Operations. Size 12.
- Waits for: 9.9, 10.8, 11.6, 12.8, 13.6, 14.10, 15.12, G.17
- Put the measured numbers into plan/capacity.json in place of the guesses.
- Fix every miss, or put the choice in the inbox.
- Leaves behind: docs/reports/load-full.md
- Done when: 2,000 requests a second from people and 2,100 from agents run for 1 hour on the largest tenant's data. Every target in SPEC.md section 10 has a measured number.

### 16.2 Security, line by line

- Agent: Security. Size 10.
- Waits for: 9.9, 10.8, 11.6, 12.8, 13.6, 14.10, 15.12, G.17
- Ask the outside firm to test the new parts too.
- Leaves behind: docs/security/asvs.csv
- Done when: Every line in docs/security/asvs.csv has fresh proof. No critical or high finding is open.

### 16.3 Full recovery drill and a release under load

- Agent: Operations. Size 5.
- Waits for: 16.1
- Restore into a new environment, not into the old one.
- Leaves behind: docs/reports/recovery-full.md
- Done when: The whole service is back within 30 minutes. A new version goes live during the load test and no request fails.

### 16.4 Trial move with one customer

- Agent: Customer. Size 12. Then about 6 weeks of waiting.
- Waits for: 16.1, 16.2, 16.3, C.4
- Move the data, train the team, and answer questions within an hour.
- Leaves behind: docs/reports/trial-move.md
- A customer: The customer gives read access to its old CRM and checks the totals.
- Done when: Both systems run side by side for four weeks, and all counts and totals match each week.

### 16.5 Gate 2: the customer switches off its old CRM

- Agent: Customer. Size 2. Then about 4 weeks of waiting.
- Waits for: 16.4
- Prepare the switch-off list and a way back for 30 days.
- Leaves behind: docs/reports/gate-2.md
- A customer: The customer decides and signs.
- The plan goes on when: customers moved at least 1
- Done when: The old CRM is read-only, then closed. The customer has signed for it.

### 16.6 Write the launch report

- Agent: Lead. Size 2.
- Waits for: 16.2, 16.3
- Run the exit tests of stage 16 in plan/exit-tests.md.
- List the approvals and certificates that are still open.
- Leaves behind: docs/LAUNCH.md
- Done when: docs/LAUNCH.md says what is ready, what isn't, and what needs people. Every entry in docs/features.json passes or is explained there.

### 16.7 Run the service week after week

- Agent: Operations. Size 6. Then about 4 weeks of waiting.
- Waits for: 16.5
- Follow the runbooks. Propose changes, and never relax a limit.
- Repeat the recovery drill once a quarter.
- Leaves behind: docs/reports/weekly/
- Done when: For four weeks in a row, the weekly report shows uptime, cost, scores, incidents and updates, and no critical update is older than 7 days.

## G. Growth engine, and a product that runs itself (New)

The agent finds the way to more revenue, proves it, and looks after the product alone.

### G.1 Links that an admin adds, and data from other systems

- Agent: Build. Size 6.
- Waits for: 2.4, 3.3
- Start from db/002_model.sql.
- Create a kind of link through one action, with a preview.
- Read the other systems through the connector kit of task 3.1.
- Done when: An admin writes "a person can be an adviser of an account". The link works at once in lists, filters, permissions and answers. Invoices, support cases and product use from a test system show on the right account, and nobody can change them here.

### G.2 The source of every value, and labels that travel with it

- Agent: Build. Size 7.
- Waits for: 1.3, 2.11, 3.4
- Start from src/core/labels.ts and db/002_model.sql.
- Write the source in the same transaction as the value.
- Put the question about labels inside the query, never after it.
- Done when: For 500 random values, the source on the screen is the right one. A total that holds one confidential amount is hidden from everyone without that label: in lists, reports, exports, copies and answers.

### G.3 What-if copies

- Agent: Build. Size 6.
- Waits for: 2.5, 4.1
- Start from src/core/what-if.ts.
- Save each copy with its numbers, show up to three side by side, and let them end after 30 days.
- Measure how long a copy holds its records, and keep it under one second.
- Done when: tests/what-if.test.ts passes with ten real actions. A copy with 10 steps is ready within 3 seconds while 100 people work, and live data holds no trace of it. After a yes, the result is exactly the one that was shown, or nothing is saved.

### G.4 Record of decisions

- Agent: Build. Size 3.
- Waits for: 1.8, 4.1
- Write the decision in the same transaction as the approval.
- On the chosen day, fill in the result from the records, or ask the person.
- Done when: Every yes, every no and every new goal leaves its question, options, evidence, person and time. "Why did Vestra get 8% off?" brings the saved decision and, later, its result.

### G.5 Goal planner on real data

- Agent: Build. Size 8.
- Waits for: 5.4, G.3
- Start from src/growth/planner.ts.
- Take the moves from the playbook and from the history of each deal.
- From the first plan on, let code draw one account in ten that stays without growth work, and keep its full share of the hours.
- Work that is under way keeps its hours, and the forecast rises only when a deal really moves.
- Build the ninth screen, Growth, and run the accessibility check on it.
- Done when: In 10,000 random cases the plan never goes over a limit. For 300 open deals it is ready within 2 seconds and ends within 1% of the best possible one. Each move names its deal, what it needs, and whether its effect was tested, seen or guessed.

### G.6 Growth finder and bottleneck finder on real data

- Agent: Build. Size 5.
- Waits for: 2.11, G.1
- Start from src/growth/finder.ts and src/growth/bottleneck.ts.
- Read the steps from the stage history and the approvals.
- Done when: On generated data, hidden purchases come up at least twice as often as by chance. A planted bottleneck is named with what it hangs on, and when nothing stands out, the agent says so. Customers with an open problem come last.

### G.7 Ways to people

- Agent: Build. Size 3.
- Waits for: 1.3, 6.3
- Start from src/growth/ways.ts.
- Take the ties from real emails and meetings. Ask people to confirm the others.
- Done when: For 200 random pairs of viewer and person, no way goes through somebody that the viewer may not see, and no answer hints at one.

### G.8 Job: a plan for the goal

- Agent: Build. Size 5.
- Waits for: 5.15, G.4, G.5, G.6, G.7
- Answer "How do we reach the goal?", "What holds us back?" and "Where can we grow?" in the conversation.
- Ask once for the whole plan. Then do each move at the level of its own kind of work.
- Done when: The job's test set passes at the score for its level: about 200 tasks and 300 attacks, such as an email that wants its own company at the top of the plan.

### G.9 Set-up by the agent

- Agent: Build. Size 7.
- Waits for: 3.7, 5.15, G.3
- Read the structure, and propose the fields, roles, teams and first jobs.
- Give a suggested answer with each question.
- Never ask for a password. The admin signs in on the page of Salesforce or HubSpot.
- Done when: A test company with 40 fields of its own in Salesforce is connected, mapped, tried in a copy and compared within one hour. A person only signed in, answered at most ten questions and said yes.

### G.10 The caretaker

- Agent: Operations. Size 10.
- Waits for: 1.16, 3.7, 5.10
- Start from src/care/caretaker.ts.
- Write the check and the repairs for sync, field mapping, queues, sign-ins, data quality, search speed, errors, access, cost and backups.
- Run each repair through the action layer, so that it has an undo and an entry in the log.
- Write the care report of each month.
- Done when: Ten planted faults come one after the other. Each one is found within 5 minutes. At least seven are repaired alone, the others reach a person with the reason, and no repair leaves anything worse than before.

### G.11 Updates that take themselves back

- Agent: Operations. Size 4.
- Waits for: 7.8, 7.12
- Compare the errors and the speed of the small group with the others, and widen the group in steps.
- Every database change keeps working with the version before.
- Done when: A planted bad update goes to a small group of tenants, is noticed within 10 minutes and goes back by itself. No data is lost.

### G.12 Full test of growth and care

- Agent: Review. Size 4.
- Waits for: G.2, G.8, G.9, G.10, G.11
- Run every test again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Leaves behind: docs/reports/stage-G1.md
- Done when: The first part of the exit tests of stage G in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

### G.13 Learning while selling, and fair tests

- Agent: Build. Size 7.
- Waits for: 8.9, G.5
- Start from src/growth/lab.ts and sim/year.ts.
- Correct the beliefs when a deal closes, and always show the range.
- Let code draw the groups of a fair test. The database refuses a later move.
- Done when: Within one simulated year, the way that the agent trusts most is the best one, or at most 2 points worse, in at least 8 of 10 made-up companies. When two equal ways are tested and looked at every day, fewer than 5 of 100 tests name a winner.

### G.14 Growth proof

- Agent: Build. Size 4.
- Waits for: 8.9, G.5
- Start from src/growth/proof.ts.
- Put the quarters together, and say how long a clear answer will probably take.
- With their consent, put the proofs of several customers together.
- Done when: In 1,000 made-up companies where the agent adds nothing, the proof claims growth in fewer than 5 of 100. Where it adds something, the range holds the truth in at least 92 of 100. No screen shows growth without its range.

### G.15 Rules learned from decisions

- Agent: Build. Size 5.
- Waits for: 5.13, 8.9, G.4
- Start from src/care/learn.ts.
- Show each rule with the newer decisions that it was tested on.
- Done when: In 50 simulated years with a planted habit, the agent finds the habit at least 40 times. Without a habit, it proposes a rule in fewer than 3 of 100. No rule works before an admin says yes.

### G.16 Shared learning between customers that agree

- Agent: Build. Size 4. Can wait.
- Waits for: B.4, G.13, M.11
- Start from sharedStart in src/growth/lab.ts.
- Ask for consent in the contract, and let each customer stop it with one click.
- Leave out everything that came from Slack, because its rules forbid this use.
- Done when: With four customers, nothing is passed on. With five that agreed, a new customer starts with their numbers. A search through everything that was passed on finds no name, no deal and no text.

### G.17 Close stage G

- Agent: Review. Size 3.
- Waits for: G.13, G.14, G.15
- Run every test in the stage again on a clean copy.
- Start the review in a new session, and fix what it finds.
- Write the stage report.
- Leaves behind: docs/reports/stage-G.md
- Done when: Every exit test of stage G in plan/exit-tests.md passes, and a separate review session has no critical or high finding left.

## B. Company, contracts and money

A real company stands behind the product before a customer signs.

### B.1 Compare where to register the company

- Agent: Research. Size 2.
- Waits for: nothing
- Say which place you would choose, and why.
- Leaves behind: business/where-to-register.md
- Done when: At least three places are compared on tax, cost, time, bank account, payment provider, representatives in the EU and the UK, sanctions and export rules. Each fact has a source.

### B.2 Make the company ready to sign and to get paid

- Agent: Law and audit. Size 1. Then about 5 weeks of waiting.
- Waits for: B.1
- Check first whether the company behind your agency can sign with customers in the first markets. If it can, use it, and skip the next step.
- Otherwise fill in every form for the place that won in task B.1.
- Follow up with the register and the bank until both are done.
- You, about 90 minutes: Sign, and show your ID to the register and the bank. Why you: A register and a bank only accept a person who can prove who they are.
- Done when: The papers and the bank details are in the company folder. The payment provider accepts a test payment.

### B.3 Name, web address and trademark check

- Agent: Marketing. Size 1.
- Waits for: 0.11
- Propose five names, each with the result of the search.
- Send the winner to the owner, who may overrule it until the website is live.
- Leaves behind: business/name.md
- By the mandate: Three judges mark five names, and code takes the middle marks.
- By the mandate: Web address and trademark search.
- Done when: The chosen name is free in the first three markets, and the web address belongs to the company.

### B.4 Write the contracts

- Agent: Law and audit. Size 4. Then about 3 weeks of waiting.
- Waits for: B.2, M.4
- Start from the free standard contracts of Common Paper for the main agreement, the data agreement and the AI terms. Add the points in business/contract-list.md.
- Draft the standard order from business/standard-order.md.
- Send the lawyer only what differs from the standard, with your questions.
- Leaves behind: business/contracts/
- By the mandate: A lawyer checks the contracts.
- A lawyer: A lawyer checks and corrects the drafts.
- You, about 20 minutes: Read the two pages of the standard order, and sign it once, as an offer that the agents may send without changes. Why you: An offer binds your company, so it needs your signature once.
- Done when: A lawyer has signed off each document. The contract says who answers when the agent makes a promise.

### B.5 Insurance

- Agent: Money. Size 1. Then about 3 weeks of waiting.
- Waits for: 5.16, B.2, 0.11
- Collect three offers and compare the exclusions.
- Pick the best one, and fill in the application.
- Leaves behind: business/insurance.md
- By the mandate: Insurance for mistakes and cyber incidents.
- You, about 20 minutes: Check the answers on the application and sign it. Why you: An insurer wants the head of the company to confirm the answers.
- Done when: Cover for professional mistakes and for cyber incidents is active, and the policy doesn't exclude AI.

### B.6 Contracts with suppliers

- Agent: Law and audit. Size 2.
- Waits for: 0.10, B.2, 0.11
- Read the terms of the cloud, each model host, email, payment and monitoring.
- List every library and model with its licence.
- Leaves behind: business/suppliers.csv
- By the mandate: Standard terms of the suppliers on the list.
- Done when: Every supplier that touches customer data has a data agreement, a region and a line on the public list. No model host may train on the data.

### B.7 Tax, invoices and payments

- Agent: Money. Size 3. Then about 3 weeks of waiting.
- Waits for: B.2, 0.11
- Prepare the questions and one sample invoice for each country.
- Leaves behind: business/tax.md
- By the mandate: A tax adviser confirms the rules.
- A tax adviser: A tax adviser confirms the rules.
- Done when: A test invoice is right for the first three countries, and the tax adviser has signed off the rules.

### B.8 Put the responsible people into every document

- Agent: Law and audit. Size 1.
- Waits for: 0.2
- Take the security contact and the privacy contact from the mandate.
- Write a one-page guide for each role, and set up a mailbox for each.
- Put the question about representatives in the EU and the UK on the list for the lawyer in task B.9.
- Leaves behind: business/roles.md
- By the mandate: Both names stand in the mandate.
- Done when: Each role has a name, a one-page guide and a mailbox that answers. The question about representatives is on the lawyer's list.

### B.9 Privacy assessment and AI rules

- Agent: Law and audit. Size 3. Then about 2 weeks of waiting.
- Waits for: 5.6, B.4
- Describe the data, the purpose, the risk and the protection for each job.
- Leaves behind: business/privacy-assessment.md
- By the mandate: A lawyer checks the privacy assessment and the AI rules.
- A lawyer: A lawyer checks the assessment.
- Done when: The assessment covers each of the five jobs. A lawyer has confirmed the duties under the GDPR and the EU AI Act.

### B.10 Update the money plan each month

- Agent: Money. Size 2.
- Waits for: nothing
- Put real numbers in place of guesses as soon as they exist.
- Leaves behind: business/assumptions.json
- Done when: node business/model.mjs runs with last month's real numbers, and shows how many months the cash will last.

### B.11 Engineer on call for emergencies

- Agent: Law and audit. Size 1. Then about 3 weeks of waiting.
- Waits for: 7.12, B.2, 0.11
- Collect three offers from firms or engineers who take emergency calls. No planned work is part of the contract.
- Give the engineer the runbooks, the off switch and keys that end after an hour.
- Test the call at night, without a warning.
- By the mandate: Engineer on call, by the month.
- You, about 20 minutes: Talk with the engineer for a quarter of an hour, and sign the contract. Why you: A person who may stop your service needs a contract with your signature.
- Done when: A test alarm at 3 in the morning is answered within 15 minutes by a person who can open the runbook and stop the service.

## M. Market and sales

Ten honest talks first, then three pilots.

### M.1 List 100 companies that fit, and the rules for writing to them

- Agent: Research. Size 4.
- Waits for: nothing
- Look for business software companies on Salesforce or HubSpot, with a head of sales operations.
- Prefer the EU, the UK and the US.
- Leaves behind: business/companies.csv
- Done when: 100 companies, each with its CRM, the size of its sales team, the source and the date. Business contact data only, and none from behind a log-in. Each country on the list has its rule for business email, with a source.

### M.2 Build a demo that people can click

- Agent: Marketing. Size 4.
- Waits for: 0.3
- Start from demo/index.html. It already runs the growth engine on made-up data.
- Add the five pilot jobs, your own name and your colours.
- Show the conversation first, then the proof behind each answer.
- Leaves behind: demo/
- Done when: The five jobs and the growth engine can be clicked through with made-up data, on a laptop and on a phone.

### M.3 Ten talks with people who run sales operations

- Agent: Sales. Size 3. Then about 4 weeks of waiting.
- Waits for: 0.11, M.1, M.15
- Write first to the people in owner/people-i-know.md, if the owner has named any. Then go through the list of task M.1.
- Write each invitation for its reader, from business/talk-guide.md. The first line says that it comes from an AI agent.
- Hold the talk in writing or by voice in the browser, as the other person likes. Bring in the owner when somebody asks for a person.
- Let a second agent fill in the four answers from the transcript.
- Count who would try it and who named a date, and leave the numbers in .gate.json.
- Leaves behind: business/talks/
- By the mandate: Invitations to people who run sales operations.
- Prospects: Ten people talk with the agent, in writing or by voice.
- The plan goes on when: talks at least 10, would try at least 5, dates at least 2
- Done when: Ten transcripts answer four questions: would they work with so few screens, what did they last buy and how long did it take, who can say no, and what would they pay? A second agent filled in the answers.

### M.4 Decide the price and the first market

- Agent: Lead. Size 1.
- Waits for: M.3
- Propose three pairs of price and first market, each with its numbers and the words of the ten people.
- Let three fresh judges mark each pair, and take the middle mark.
- When fewer than 5 of the ten would buy from an agent, ask the owner who should hold the sales talks.
- Leaves behind: business/pilot-offer.md
- By the mandate: Three judges read the same ten transcripts, and code takes the middle answer.
- Done when: The decision is in docs/DECISIONS.md, with the marks and what the ten people said. The price lies inside the range of the mandate.

### M.5 Website with prices, security and privacy

- Agent: Marketing. Size 8.
- Waits for: B.3, B.8, M.4
- Write the pages and the demo video script.
- Let the review agent open the proof of each claim before a page goes live.
- Leaves behind: site/
- By the mandate: The website.
- Done when: Every claim on the site has a proof on file. The pages load in under 2.5 seconds on a phone.

### M.6 Answers for security questionnaires

- Agent: Law and audit. Size 4.
- Waits for: 1.8, C.1
- Start with the CAIQ of the Cloud Security Alliance.
- Leaves behind: business/security-answers.csv
- Done when: Every answer to a standard questionnaire links to its proof. An honest "not yet" stands where proof is missing.

### M.7 Write to companies in small batches

- Agent: Sales. Size 4. Then about 4 weeks of waiting.
- Waits for: 0.11, M.5
- Write 20 messages at a time, each one for its reader.
- Let the review agent read the whole batch before it goes out.
- Stop when more than 1 in 20 complains.
- By the mandate: Messages to companies that fit.
- Prospects: Five companies agree to a second talk.
- Done when: Each message says that an AI agent wrote it, why it goes to that person and how to say stop, and follows the country table. Five companies agree to a second talk.

### M.8 Sign the first pilot

- Agent: Sales. Size 2. Then about 8 weeks of waiting.
- Waits for: B.4, M.6, M.7
- Hold the second talks with the demo, and answer every open question within a day.
- Send the standard order. It counts as soon as the customer signs it.
- Ask the owner only when a customer wants other terms or a person.
- Leaves behind: business/orders/
- By the mandate: Standard order for the pilot.
- A customer: The customer decides and signs.
- Done when: A signed pilot order with a start date, a price, an end date and the numbers that decide.

### M.9 Calculator for the buyer's own business case

- Agent: Marketing. Size 3.
- Waits for: M.3
- Use measured numbers from your own agency as soon as they exist.
- Leaves behind: site/
- Done when: A buyer enters the number of people and hours, and sees savings, cost and the assumptions behind them.

### M.10 Write the story of your own agency

- Agent: Marketing. Size 1.
- Waits for: 8.4, M.5
- Draft it from the reports of tasks 8.2 to 8.4.
- Name no person and no client.
- Leaves behind: site/
- By the mandate: The story of your own agency.
- Done when: The story holds only measured numbers, the bad ones included, and names no person and no client.

### M.11 Sign pilots two and three

- Agent: Sales. Size 3. Then about 10 weeks of waiting.
- Waits for: 8.6, M.8, M.14
- Use the first customer as a reference, if they agree.
- Hold the talks, answer within a day, and send the standard order.
- Leaves behind: business/orders/
- By the mandate: Standard order for the pilots.
- A customer: Two customers decide and sign.
- Done when: Two more signed pilots, one of them on the other CRM.

### M.12 Collect two more tenders

- Agent: Research. Size 2.
- Waits for: M.4
- Propose changes to SPEC.md in the inbox.
- Leaves behind: business/tenders.md
- Done when: Two tenders or security checklists from the first market are compared with SPEC.md, line by line.

### M.13 Run your own sales in the product

- Agent: Sales. Size 2.
- Waits for: 8.1, M.7
- Report what the product did badly for its own seller.
- Done when: Every company, talk and next step is in the product, and the forecast arrives each Monday.

### M.14 Five-day proof with a prospect's own data

- Agent: Sales. Size 3. Then about 1 weeks of waiting.
- Waits for: 8.4, B.4
- Prepare the agreement for the test data, the list of fields to export and the plan for the five days.
- Load the export into a tenant of its own.
- Take the prospect through the result half an hour a day, in writing or by voice.
- Write down what was right, what was wrong and what the prospect said.
- Leaves behind: docs/reports/proof-1.md
- By the mandate: Test data of a prospect, for five days.
- Prospects: One prospect signs the test agreement, exports its data and looks at the result.
- Done when: On day five, a prospect sees on a copy of its own data what holds its quarter back, where its customers could grow, and one plan for its goal. On day six the copy is deleted, with proof, unless the prospect signs.

### M.15 Room where the agent holds talks

- Agent: Sales. Size 5.
- Waits for: M.2
- Put a chat beside the demo page. Add voice in the browser through a rented service.
- Answer only from the demo, the price list and files with a proof. Say "I don't know yet" for everything else, and find out.
- Test it with 30 hard questions, and with testers who push for a discount.
- Done when: Three testers hold a talk in writing and by voice. The agent says in its first sentence that it is an AI, promises nothing that the product can't do, hands over to a person when asked, and leaves a full transcript.

## C. Certificates and outside checks

Start the slow ones early, because nobody can speed them up later.

### C.1 List the controls and their proof

- Agent: Security. Size 5.
- Waits for: 1.8
- Collect the proof on every release, by script.
- Leaves behind: docs/security/controls.csv
- Done when: Each control for SOC 2 and for ISO 27001, 27017 and 27018 links to the code, setting or report that proves it.

### C.2 Write the policies

- Agent: Law and audit. Size 3.
- Waits for: B.2, C.1
- Write about 12 short policies in plain words.
- Leaves behind: docs/security/policies/
- You, about 60 minutes: Read about 12 short policies and sign them as the head of the company. Why you: Auditors check that the head of the company stands behind the policies.
- Done when: Each policy has an owner, a date and a check that shows it is followed.

### C.3 Choose the auditor

- Agent: Law and audit. Size 1. Then about 3 weeks of waiting.
- Waits for: 5.16, C.1, B.2, 0.11
- Collect three offers for SOC 2 and ISO together.
- Pick the best one, and prepare the contract.
- By the mandate: SOC 2 audit, first year.
- You, about 20 minutes: Read and sign the contract with the auditor. Why you: An audit firm works only for a company whose head has signed.
- Done when: A signed contract with an auditor, with the dates of the first visit and the report.

### C.4 SOC 2 Type II report

- Agent: Law and audit. Size 5. Then about 22 weeks of waiting.
- Waits for: 7.8, C.2, C.3
- Collect the proof each week. Answer the auditor within a day.
- An auditor: The auditor watches for at least 3 months, then writes the report.
- You, about 10 minutes: Sign the statement of the head of the company. Why you: The auditor may not issue a report without it.
- Done when: The report is in hand, and no open point would stop a customer.

### C.5 ISO 27001, 27017 and 27018

- Agent: Law and audit. Size 5. Then about 26 weeks of waiting.
- Waits for: 8.9, C.2, C.3
- Run the inside audit first, in a new session.
- By the mandate: ISO 27001, 27017 and 27018.
- An auditor: The auditor visits twice.
- You, about 120 minutes: Answer the auditor's questions as the head of the company, one hour at each visit. Why you: The standard asks the auditor to talk with the head of the company.
- Done when: The three certificates are in hand.

### C.6 Test by outside attackers

- Agent: Security. Size 4. Then about 4 weeks of waiting.
- Waits for: 7.10, B.2
- Give the testers a copy with made-up data.
- Fix each finding with a test.
- Leaves behind: docs/security/penetration-test/
- By the mandate: Test by outside attackers.
- A security firm: An outside firm runs the test.
- Done when: An outside firm has tried to break in. No critical or high finding is open after the second round.

### C.7 Google's check for reading Gmail

- Agent: Law and audit. Size 3. Then about 8 weeks of waiting.
- Waits for: 6.1, M.5
- Record the demo video and answer the questions.
- Until then, use the mode without restricted scopes, or let the customer's Google admin trust the app.
- By the mandate: Google's yearly check.
- A platform: A test lab that Google accepts does the check.
- Done when: Google has approved the app, and the yearly security letter is on file.

### C.8 Microsoft's publisher check

- Agent: Law and audit. Size 1. Then about 2 weeks of waiting.
- Waits for: B.2, 6.2
- Link the partner account to the app.
- You, about 15 minutes: Sign in to the partner account once, and confirm that you may act for the company. Why you: Microsoft checks the person behind the company.
- A platform: Microsoft checks the company.
- Done when: The sign-in page shows the company as a checked publisher.

### C.9 Salesforce: partner account and price question

- Agent: Law and audit. Size 2. Then about 3 weeks of waiting.
- Waits for: 3.4, B.2, 0.11
- Prepare the question with real call counts.
- Leaves behind: business/salesforce-answer.md
- By the mandate: Partner terms of Salesforce.
- A platform: Salesforce or a licence adviser answers in writing.
- Done when: The app is packaged, and a written answer says whether the sync and the agent fall under Salesforce's price for each action.

### C.10 Salesforce security review

- Agent: Law and audit. Size 3. Then about 6 weeks of waiting.
- Waits for: 8.9, C.6, C.9
- Run their scans first, and explain each false alarm.
- By the mandate: Salesforce security review, two tries.
- A platform: Salesforce tests the app.
- Done when: Salesforce has approved the app for its marketplace.

### C.11 HubSpot listing

- Agent: Law and audit. Size 2. Then about 4 weeks of waiting.
- Waits for: 3.5, 8.9
- Prepare the listing, the demo and the privacy page.
- A platform: HubSpot checks the app.
- Done when: The app is listed, so more than 25 customers can install it.

### C.12 Slack listing

- Agent: Law and audit. Size 2. Then about 20 weeks of waiting.
- Waits for: 6.7, 8.9, M.11
- Wait until 10 active workspaces use the app.
- Say how AI is used and how long data is kept.
- A platform: Slack checks the app.
- Done when: The app is listed, so Slack's tight limits for unlisted apps no longer apply.
