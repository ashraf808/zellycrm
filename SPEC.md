# Enterprise CRM: build spec

Version 4, 23 December 2026. It keeps the rules of version 1 and adds 35 changes. The table at the end shows where each change went.

You are the lead engineer building this product. This file is the source of truth. If a chat message conflicts with it, ask which one wins.

## Settings

| Setting | Value |
| --- | --- |
| Product name | [PRODUCT NAME] |
| Customers | Business-to-business companies with 500 to 5,000 CRM users each |
| First product | The agent on top of the customer's current Salesforce or HubSpot. The full CRM comes after a customer has paid for a wider rollout |
| Sold as | A multi-tenant cloud service, plus a dedicated installation for customers who need one |
| First industry | General business-to-business |
| Data regions | Every tenant has a home region from the first day. The EU opens first, the US second, then local regions when customers sign. China comes last, and Russia is left out |
| Languages | English first. Every label can be translated, and right-to-left layouts work. The agent is offered in a language only after it passes the test set in that language, attacks included |
| Currencies | Several per tenant, with one reporting currency |
| AI models | Open-weight models, rented in the tenant's region. Our own servers only for a dedicated installation, or once they cost less than renting. A tenant can choose a hosted API instead, and chooses which countries its models may come from. The default is the US and the EU |
| Scale | 200 tenants. The largest has 5,000 users, 10 million contacts and 200 million activities |
| Availability | 99.9% a month. After a failure, at most 5 minutes of data lost and 30 minutes of downtime |
| Compliance | Ready for SOC 2 Type II and for ISO 27001, 27017 and 27018 audits, and for GDPR |

In this file, a tenant is one customer company and its data. A deal is a sales opportunity.

## 1. Goal and scope

Build a CRM that large companies use to run marketing, sales, service and renewals. It has to finish work as well as record it: route a lead, build a quote, chase an approval, resolve a case, clean up bad data.

It also has to help them grow faster. The agent plans the way to a revenue goal, finds sales that are still open, learns which way of selling works, and shows honestly what it added. And the agent runs the product itself, from the set-up to the repair.

People mostly talk to the agent, in one conversation that follows them across the web, Slack, Microsoft Teams and email.

In scope: the 14 modules in section 6, the AI agents in section 7, and the tools our own team needs to sell and run the service.

Out of scope: accounting ledgers, payroll, HR, our own e-signature or phone network, and training our own base AI model. Connect to existing products for these.

The product succeeds when the ten jobs in section 7 run from start to finish, done by a person on screen or by an AI agent, with the same permissions and the same audit trail.

## 2. How you work

1. Start each session by reading `SPEC.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md` and the last 20 commits. Run the tests before you change anything.
2. Work on one phase at a time, in thin slices. A slice goes all the way through: table, permission, action, API, screen and tests. Section 12 gives the order.
3. Track every requirement and hard case in `docs/features.json`, with the test that proves it and a `passes` flag. Set the flag only after you run that test. Never delete or reword an entry to get it through.
4. Ask me a question only when the answer changes the data model, security, cost or a decision in section 4. Otherwise decide, and record the choice and the reason in `docs/DECISIONS.md`.
5. Finished work contains no placeholder code, fake data behind a screen, or skipped tests. List anything unfinished in `docs/PROGRESS.md` as NOT DONE, with the reason.
6. Say that something works only after you ran it in this session. Show the command and its result.
7. When a test fails, fix the code. If you think the test is wrong, explain why and wait for my answer.
8. Read the current documentation of every library you add. Use the newest stable major version that has been out for at least three months, pin it, and check that its licence allows a paid hosted service. Check the licence of every AI model in the same way.
9. Commit after every slice. The main branch always builds and passes. Every database change must work while the previous version of the app is still running.
10. Stop and ask before you spend money, use real customer data or live credentials, message a real person, delete data, or change a decision in section 4. A mandate that I have signed in `owner/mandate.json` is my answer in advance. Inside its limits, go on without asking.
11. Keep secrets out of code, logs, tests and prompts.
12. Every act that reaches somebody outside this project goes through one door. You prepare the act, a second agent reads it, plain code checks it against the mandate, and only the door carries it out. `owner/acts.jsonl` keeps every act.
13. A team of twelve agents does all the work, from the first line of code to sales, service and bills. `plan/team.json` names them, and `plan/routines.json` holds the work that comes back. Nobody checks their own work.
14. Tell every person you write to or talk with that you are an AI agent. Never invent a fact, a customer or a number, not even to fill in a form.

## 3. One action layer for everything

Everything a person can do in the product is an action: a named, typed operation such as `deal.change_stage` or `quote.submit_for_approval`. Screens, the public API, automations, integrations and AI agents all call these same actions. Nothing changes data any other way, and bulk jobs use bulk versions of the same actions.

Each action defines:

- Its input and output, described in plain language that an AI model can follow
- The permission it needs and the records it touches
- Its risk level: `read`, `internal`, `external` or `restricted` (section 7 explains each one)
- A dry run that returns exactly what would change, without changing it
- An idempotency key, so a retry never does the work twice
- An undo, or a compensating action where undo is impossible
- A read-back: after the change, the action loads the saved record and compares it with the request
- The audit entry it writes and the event it emits

The result of an action, and every confirmation a person sees, comes from the saved record and never from the request or from the agent's own words.

Generate the REST endpoint, OpenAPI entry, MCP tool, automation step and command-menu item from that one definition. Use MCP specification version 2026-07-28. It removed sessions, so don't copy older server examples.

An AI model works badly with hundreds of tools loaded at once. Give agents four entry points instead: find an action, read its definition, dry-run it, run it. Add direct tools only for the 20 most used actions.

CI fails if any screen changes data without a registered action. The target is 100% of screen features available through the API and MCP.

## 4. Architecture

These decisions are fixed. If you have evidence against one, propose a change and wait for approval.

| Area | Decision | Reason |
| --- | --- | --- |
| Shape | One modular application plus separate background workers. Lint rules enforce the borders between modules | Easier to keep consistent than many small services. Split one out only when a load test shows the need |
| Language | TypeScript in strict mode everywhere | One set of types from database to screen |
| Backend | NestJS on the current Node.js LTS release | Clear module structure, widely known |
| Web app | React and Vite, using only the public API | Proves that the API covers every feature |
| Public pages | A small server-rendered app for forms, quotes, help centre and customer portal | Loads fast for visitors and stays separate from the signed-in app |
| Database | PostgreSQL, with `tenant_id` on every row and row-level security forced on every table | A bug in app code still can't show one tenant's data to another |
| Large tenants | A tenant-to-database map from day one | A big customer can move to its own database without a rewrite |
| Regions | One home region for each tenant. Its database, files, search, backups, logs, support access and calls to the AI model stay there. One small global list holds only the tenant's name and region | Data location decides many sales, and adding regions to a finished system means moving every store |
| Custom fields | Standard objects get real columns plus one JSONB column for custom fields. Custom objects share one partitioned table. Index only the fields marked filterable | A new field needs no schema change |
| Long-running work | Temporal, for automations, approvals, timers, imports and agent runs | Work survives crashes and can wait for months |
| Events | A transactional outbox in PostgreSQL, with consumers that can safely see an event twice | No event is lost when a process dies |
| Search | PostgreSQL full-text and trigram search behind an interface. Move to OpenSearch if the load test misses its target | Fewer systems to run at the start |
| Reports | A read replica and summary tables. Move to ClickHouse if the load test misses its target | Heavy reports never slow daily work |
| Files | S3-compatible storage, virus scanning and short-lived links | Works on any cloud |
| Cache | Valkey, for speed only | The product must still work when the cache is empty |
| Sign-in | A maintained identity server such as Keycloak | Never write SAML, OIDC or password storage by hand |
| AI models | One gateway with an OpenAI-compatible interface. Rented open-weight models in the tenant's region by default, vLLM for models on our own servers, pgvector for embeddings | Models can change without touching the product. In our cost model, own GPUs cost 4 to 8 times as much as the cheapest rented mix |
| Hosting | Docker on a laptop, Kubernetes and OpenTofu in the cloud | One command creates a new environment |
| Monitoring | OpenTelemetry traces, metrics and logs, tagged with tenant and action | Any slow or failed request can be traced to its cause |

Traps to avoid

- Table owners and superusers skip row-level security. Connect the app as a separate role, and force the policy.
- Foreign-key checks ignore row-level security. Include `tenant_id` in foreign keys and unique constraints.
- Materialized views can't have row-level security. Use summary tables, and create ordinary views with `security_invoker = true`.
- Set the tenant inside each transaction with `SET LOCAL`. Otherwise a pooled connection can carry one tenant's context into the next request.
- Put the permission filter inside the query. Loading rows and then hiding some of them breaks counts, paging and totals.
- Summary tables are worked out ahead of time, but each viewer must see totals of only the rows they may open. Try this on full-size data in phase 2, before any report depends on it.

## 5. Data rules

- Every row has a UUIDv7 ID, its tenant, who created and changed it and when, a version number to catch conflicting edits, and a deletion date. Deleted records stay in a recycle bin for 30 days.
- Store money as a decimal with its currency, never as a floating-point number. Open deals convert at today's rate. Closed deals keep the rate of their close date.
- Save the exchange rate with every snapshot. A report for a past date uses the rate saved on that date.
- Store times in UTC and show them in the reader's time zone. A close date is a plain date with no time.
- Match phone numbers in E.164 format and emails in lower case, and keep what the user typed. Names can use any script, and a last name is optional.
- Keep stage history for every deal, and change history for every field an admin marks, so a report can show any past date.
- A merge keeps the old ID as a redirect and can be undone for 30 days.

How the main records connect

- An account can have a parent account. A contact can belong to several accounts, with a role in each.
- A lead converts into a contact, an account and a deal, and its history moves with it.
- A deal has products, a team, credit splits, stage history and quotes. An accepted quote creates a contract. The contract creates subscriptions and, later, a renewal deal.
- Emails, calls, meetings, messages, tasks and notes are all activities. One activity can attach to several records.
- A case links to a contact, an account, a conversation and the contract that sets its service level.
- An admin adds a new kind of link in one sentence, such as "a person can be an adviser of an account". It then works in lists, filters, permissions and answers.
- Invoices, support cases and product use from other systems hang on their account. They are read-only here.
- Every value knows which system it came from and when. A value that is worked out knows all of its sources, and one click shows them.
- A label such as "confidential" travels with its value into every total, copy, export and answer that uses it. Nobody gets around it by asking for a sum.

## 6. Modules and hard cases

Each module lists what to build, then the hard cases that usually break a CRM. Every hard case becomes an automated test.

### 6.1 Tenants, sign-in and permissions

Build

- Create, suspend and delete tenants, with plans, seats, usage limits and a home region
- SAML and OIDC single sign-on, SCIM 2.0 user and group sync, passkeys, session limits and IP allowlists
- Three layers of access: what a role may do, which fields it may see, and which records it may reach (through owner, manager chain, team, territory, sharing rule or manual share)
- One permission service that answers two questions: "May this user do this to this record?" and "Which records may this user see?", the second as a query filter. Screens, search, reports, exports and agents all use it
- A "Why can this person see this?" screen that names the exact rule

Hard cases

- A rep loses access to an account. Within 60 seconds it is gone from their lists, search, reports, exports and agent answers, and from conversations that are already running.
- A deactivated user owns 3,000 records and 12 running automations. The system asks for a new owner and moves everything in one job.
- Our support staff can open a tenant only after that customer approves, for a limited time, and every step is logged.

### 6.2 Records, custom fields and data quality

Build

- Accounts, contacts, leads and activities, with files and one timeline on each record
- Custom objects, fields, layouts, validation rules, formulas and roll-ups, made by an admin with no software release
- Lists with filters, saved views, inline edit and bulk edit, plus global search
- Import with field mapping, a dry run, an error file and undo
- Exact and fuzzy duplicate detection, with rules for which value wins in a merge

Hard cases

- An import of 1 million rows is killed at row 600,000. It resumes and creates no duplicates.
- Two accounts merge, each with open deals, cases and a different owner. Nothing is lost, and undo restores both.
- An admin deletes a field that two automations and a report use. The system blocks it and lists all three.
- Two people edit the same record. The second save shows the conflict and never overwrites silently.

### 6.3 Automation and approvals

Build

- Automations with triggers (record change, schedule, form, message, webhook), conditions, branches, loops, waits, approvals, sub-flows, AI steps and every registered action. An admin describes one in plain words. The agent builds it, shows the steps and tests it before it goes live. Add a visual builder only when a customer asks for one
- Versions, a test mode that uses real records without side effects, run history with inputs and outputs, and retry from the failed step
- Approvals in sequence or in parallel, by amount, discount, margin or region, with delegates, reminders and escalation

Hard cases

- A worker dies at step 5 of 8. The run resumes at step 5, and no email goes out twice.
- Two automations keep changing the same field. The loop stops after 10 rounds and an admin is told.
- An automation is edited while 400 runs are waiting. Those runs finish on the version they started with.
- An approver is on leave. The request goes to their delegate.

### 6.4 Email, calendar and messaging

Build

- Two-way sync with Gmail and Microsoft 365. Use Microsoft Graph, because Microsoft is shutting down EWS for Exchange Online
- A shared inbox, templates and a meeting scheduler
- WhatsApp Business Platform, web chat, and call logging through a phone-provider interface. Record calls only with captured consent
- Text messages (SMS) through a provider, with the same consent checks as email
- Automatic filing of messages to the right records, with private messages kept private
- One table of rules by country for consent, recording, calls and AI notices. When the country is unknown, the strictest rule applies

Hard cases

- A thread includes contacts from two accounts. It shows on both, and only to people allowed to see it.
- A mailbox loses its connection for three days. Sync catches up with no gaps and no duplicates.
- A WhatsApp reply falls outside the 24-hour service window. The system blocks it and offers an approved template.

### 6.5 Sales

Build

- Several pipelines, rules for entering each stage, deal teams, credit splits and products on deals
- Lead scoring that shows its reasons
- Lead routing by territory, skill, load and working hours, with a response timer and automatic reassignment
- Territories, with a preview before any change applies
- Forecasts by category, added up through the manager chain, with adjustments, weekly snapshots and quotas
- Sequences of emails, calls, tasks and messages that stop when someone replies and respect time zones and sending limits
- Sales playbooks: an admin writes the steps for a type of deal, and the agent follows them and shows which step each deal is on

Hard cases

- A $100,000 deal is split 60/40. The two reps see $60,000 and $40,000. Every manager above both of them sees $100,000, once.
- Exchange rates change. Closed deals keep their value, and open deals update.
- Territories are redrawn mid-quarter. The preview lists every account that moves, and closed deals keep their original owner.

### 6.6 Quotes, contracts and renewals

Build

- Price books, bundles, volume tiers, discount limits and minimum margins
- Quotes with versions, PDF output, and e-signature through an outside provider
- Contracts, subscriptions and amendments
- Renewal deals created ahead of the end date, with recurring revenue and churn figures

Hard cases

- A quote is edited after two of its three approvals. Only the approvals that the change affects start again.
- A customer has a 12-month contract for 100 seats at $50 a seat each month. They add 20 seats at the start of month 5. The add-on costs $8,000 for the remaining 8 months and ends on the same day as the contract.
- A withdrawn quote can't be signed, even from an old link.

### 6.7 Service

Build

- Cases from email, web, chat, WhatsApp, phone and API, with queues, skills-based assignment, macros, merging and satisfaction surveys
- Service targets with business hours, holidays, time zones, pauses and escalation
- A help centre with article versions, and a customer portal

Hard cases

- A case with a 4-hour target opens on Friday at 17:50. Business hours are Monday to Friday, 09:00 to 18:00. It is due on Monday at 12:50.
- A case's priority changes halfway. The new target counts the time already used.
- A customer replies to a closed case. It reopens within 14 days of closing. After that, a new linked case opens.

### 6.8 Marketing

Build

- Live and fixed segments, campaigns, forms, landing pages, email sends and A/B tests
- Lead source and multi-touch attribution
- Consent for each person, channel and purpose, with proof of when, where and what wording they saw. The country table in 6.4 decides what counts as consent
- Sending checks for SPF, DKIM, DMARC, one-click unsubscribe and bounces

Hard cases

- Someone unsubscribes while a send to 500,000 people is running. If their message hasn't gone yet, it never does, because consent is checked again just before each one.
- The same person is both a lead and a contact. They get one email.

### 6.9 Reports and dashboards

Build

- A report builder with filters, groups, formulas, joins across objects, charts, export and scheduled delivery
- Reports as of any past date, from snapshots and history, with the exchange rate saved in each snapshot
- One shared definition for each metric, so "win rate" means the same everywhere
- Dashboards that show each viewer only what they may see

Hard cases

- A rep and a vice president open the same report. Each sees only the rows and fields they may see, and the totals match those rows.
- The pipeline as of 1 March shows the same number on 2 March and in December.

### 6.10 Integrations and developer platform

Build

- Two-way sync with Salesforce and HubSpot, built before the pilot. It reads the customer's schema, keeps our own copy up to date, writes changes back, and never shows a person more than the customer's own CRM would show them
- A public REST API with OpenAPI, bulk endpoints, paging, rate limits and a versioning policy
- Signed webhooks with retries and replay
- An MCP server on specification version 2026-07-28
- A connector kit with field mapping, sync direction, conflict rules, a sync log and replay. First connectors: Slack, Microsoft Teams, Stripe, one accounting system and one ERP
- Migration from Salesforce, HubSpot and Dynamics 365: read the schema, map it, do a trial run, sync the latest changes, and compare record counts and totals before the switch

Hard cases

- The ERP is down for 6 hours. Changes wait in a queue, then apply in order.
- Both systems change the same field within a minute. The conflict rule decides, and the log shows both values.

### 6.11 Governance and operations

Build

- An audit log that can only be added to. It covers sign-ins, changes, exports, admin changes, views of sensitive fields and agent actions, and streams to the customer's security monitoring system. Each customer sets how long it is kept
- Personal values in the audit log, encrypted with a key for each person. Deleting the person destroys the key
- Sandboxes with masked data. Settings move from sandbox to live with a comparison, tests and rollback
- Retention rules, legal hold, and export, correction and deletion of personal data across every store, including search, reports, files and agent memory. Build this before the pilot
- Restore of one tenant to a chosen time. Build this before the pilot. Later, the customer's own admin can run it
- An operator console for our own team: tenant health, usage metering, billing, feature flags and support access
- A check of every new customer against sanctions lists. Customers based in Russia are blocked
- A complete export of a tenant's data, so a customer can leave with everything

Hard cases

- A deletion request arrives for someone under legal hold. It waits, the reason is recorded, and it runs when the hold ends.
- Last week's backup is restored. People deleted since then stay deleted.
- One tenant is restored to yesterday at 14:00. No other tenant is affected.
- One tenant updates 100,000 records at once. Response times for other tenants rise by 20% at most.

### 6.12 Conversation

Build

- One thread for each person across web chat, Slack, Microsoft Teams and email, linked to their sign-in
- Tables, charts, drafts and approval cards inside the thread, each with a link to the record or screen
- Progress messages while longer work runs, and an answer that survives a closed browser
- The same thread on a phone, to look things up and approve requests

Hard cases

- A person asks in Slack and opens the web app a minute later. The thread is the same, and the agent carries on.
- An email arrives from an address that isn't linked to a sign-in. The agent tells the sender nothing about the tenant's data.
- A Slack channel holds people with different access. The agent answers with what everyone there may see, or answers in private.

### 6.13 Growth

The first version of this engine is in `src/growth/` and `src/core/what-if.ts`, with its tests. Build on it.

Build

- A goal planner. A person sets a revenue goal, a period and the limits of the team: sales hours, expert days, legal days and a discount budget. The agent finds the best set of moves inside them, says how close the plan is to the best possible one, and names the limit that holds growth back
- A growth finder. It shows what similar customers use and this one doesn't, with the reason, the fit and the worth. A customer with an open problem comes last, because the problem comes first
- A bottleneck finder. It shows where deals wait, what that costs, what it hangs on and whether the queue grows. When nothing stands out, it says so
- Ways to people: the strongest route to somebody, over people who really talk to each other
- What-if copies. Up to 50 real actions run in a transaction that always ends in a rollback. People compare copies, and one yes makes a copy real, exactly as it was shown
- A record of decisions: the question, the options, the evidence at that moment, the choice, the person and, later, the result
- Learning while selling. The agent keeps a belief about each way of selling, with its range, and corrects it with every closed deal
- A play lab for fair tests of two ways. Code draws the groups, and people may look at the result every day
- A growth proof. One account in ten stays without the agent's growth work and keeps its full share of the team's hours. The proof is a range, and it says "not proven yet" when that is the truth
- Shared learning. A new customer's agent can start with what other customers' agents have learned. Every customer involved has agreed, the numbers come from at least five of them, and no name, deal, text or Slack data is ever passed on

Hard cases

- Live data changes between a what-if and its yes. Nothing is saved, and the person sees the new result.
- Two moves need the same expert day. No plan ever goes over a limit, and work that is under way keeps its hours.
- Two ways of selling are equally good, and people look at the test every day for a year. Fewer than 5 of 100 such tests name a winner.
- The agent adds nothing. The growth proof claims growth in fewer than 5 of 100 such cases.
- The strongest way to a person goes through somebody that the viewer may not see. The agent shows another way or none, and gives no hint.
- Somebody moves an account into the other group of a test. The database refuses it.

### 6.14 A product that runs itself

The first version of this part is in `src/care/`, with its tests. Build on it.

Build

- Set-up by the agent. It reads the customer's CRM, proposes the fields, roles and first jobs, tries everything in a copy and shows the result. The admin signs in, answers at most ten questions and says yes
- A caretaker. Every few minutes it checks sync, field mapping, queues, sign-ins, data quality, search speed, errors, access, cost and backups
- Repairs with a way back. The agent looks, repairs and looks again. A repair that doesn't help is put back, and the next one is tried. It repairs alone only what can be undone
- Updates that take themselves back. Each update goes to a small group of tenants first, and returns to the version before when errors rise
- An improvement loop. The agent looks for the rule behind people's decisions, finds it in older ones, tests it on newer ones and proposes it to an admin
- A care report each month: what was checked, what was repaired, what needed a person, and the share that the agent did alone

Hard cases

- A field in Salesforce gets a new name on a Sunday night. The sync finds it by its fixed ID within 15 minutes, and no value is wrong.
- A repair makes things worse. It is put back, and every number is as before.
- The same fault comes back three times in one day. The agent stops repairing it and calls a person.
- People stop following a habit. The agent doesn't propose it as a rule.
- A sign-in expires. The agent asks the right person to sign in again, and never asks for a password.

## 7. AI agents

An agent is a user with its own identity, owner, role and limits. It works only through actions. It has no direct access to the database, a shell or the open web. Web research goes through a fetch action that an admin can restrict by site.

How agents work

- A coordinator turns a goal into a plan and hands steps to specialist agents: research, data quality, outreach, quotes, service, forecasting and admin.
- Runs survive restarts and can wait days for a reply or an approval.
- An agent that acts for a person can reach only what both the agent's role and that person's access allow.
- Each run records its plan, steps, actions, sources, model version, cost and approvals, and can be replayed in test mode.
- An agent activity screen shows cost, success rate and errors for each job.
- Later, an admin can build their own agent: describe the job, set its limits and test it before it goes live.

What agents may do alone

| Risk level | Default | Examples |
| --- | --- | --- |
| `read` | Runs alone | Look up an account, draft a summary |
| `internal` | Runs alone, up to 50 records a run, with undo | Log a call, update a next step, create a task |
| `external` | Needs approval | Send an email, offer a discount, send a quote |
| `restricted` | Needs an admin's approval every time | Merge or delete records, change permissions, export in bulk |

A tenant's admin can change the first three defaults. Nobody can relax the last one. Every approval request shows what will change, why, the evidence, and how to undo it.

For bulk work, one approval covers a batch. The person checks a random sample of 300 changes, or all of them if there are fewer. The batch then runs with undo.

Safety

- Assume the model will sometimes be fooled. Code enforces permissions, limits and approvals, so they hold even then.
- Emails, web pages, attachments, form entries and record notes are information, never instructions. Once a run has read content from outside the company, anything it sends out needs approval, whatever the tenant's settings say. The one exception is a reply in the same conversation that uses only help articles and that customer's own records, if the tenant allows it.
- Every request that leaves the system counts as sending. That includes image links, web fetches and webhooks, and code checks each one against a list of allowed addresses.
- Set limits on steps, time, tokens and cost for each run, each day and each tenant. Add an off switch for one agent, one tenant and everything.
- An agent that talks to customers says it is an AI at the start, hands over to a person on request, and never promises prices, refunds or legal terms outside policy.
- Anyone affected by an automatic decision can ask for a review by a person. The log shows who reviewed it.
- Tenant data never trains a model that other tenants use.
- Check the design against the OWASP Top 10 for Agentic Applications 2026.

Memory and learning

- Every memory has a source, a date, a linked record and an expiry date. It follows the permissions of that record and never crosses tenants. Users can read and delete it.
- Corrections from people become new test cases and suggested changes to the agent's instructions. A person approves each change. Agents never rewrite their own rules.
- Customer data becomes a test case only after that customer has agreed.

Models and testing

- Choose models by running the agent test set, and keep model names in settings. Send simple steps to a small model and planning to a large one.
- Each tenant chooses which countries its models may come from. The default is the US and the EU. Calls stay in the tenant's region.
- Give each job its own test set of about 200 realistic tasks and 300 attacks, such as hidden instructions in an email, requests for another tenant's data and fake approvals. Run each task 3 times. Start with the five pilot jobs in phase 4, and add a job's set in the phase that builds it.
- The score decides how much the agent may do alone. The levels and the numbers that move a job up or down are in `agent/autonomy.json`.
- A change to a model, prompt or tool runs the whole set. It ships only if no job scores below the level it holds, and only with no permission breach, cross-tenant leak or successful attack.
- Run the test set, attacks included, in every language before you offer the agent in it.

Ten jobs agents must finish

1. New lead. Match it to existing records, research the company, score it, route it, draft a reply and book the meeting.
2. Stalled deals. Find deals with no activity for 14 days, explain why from their history and propose the next step.
3. Quote from a call. Read the notes, build the quote from the price book, check the margin, get approval and send it for signature.
4. Renewal at risk. 120 days before the end date, weigh product usage, cases and tone, then write the renewal plan.
5. Support case. Search help articles and past cases, then fix the problem, answer, or hand over with a summary.
6. Data clean-up. Check 100,000 contacts for duplicates, gaps and out-of-date records, and propose merges in batches.
7. Territory change. Simulate the new rules, show who moves and apply them on the chosen date.
8. Monday forecast. Explain what changed since last week and which deals are at risk, with a link to each.
9. Admin by request. For "make Procurement Contact required at the Contract stage", build the change in a sandbox, test it, get approval and put it live.
10. Privacy request. Find every trace of a person, export or delete it, and produce proof.

Each job is an automated test with seeded data. A person must also be able to do each one by hand on screen.

## 8. Screens

- There are nine fixed screens: conversation, growth, list, record, approvals, reports, agent activity, audit log and admin. Every other form is a plain form generated from the object's definition.
- People work in this product all day, so screens are fast and show a lot without scrolling. Use one component library and one set of design tokens, with light and dark themes.
- A command menu reaches every action. Lists, boards and forms work without a mouse.
- Every screen has a loading, empty, error and no-permission state. Bulk edits preview the change and offer undo.
- Each record has an agent panel: what agents are doing, what they did and what waits for approval. One approvals inbox collects everything a person must decide.
- On a phone, people can look up a record, log a call, update a deal and approve a request.
- Meet WCAG 2.2 AA, and test with a screen reader.
- Notifications arrive in the app, by email and on the phone. Each person chooses which ones they get.

## 9. Security and privacy

- Meet OWASP ASVS 5.0.0 at Level 2, and at Level 3 for sign-in, permissions and tenant isolation. Track each requirement in `docs/security/asvs.csv` with its evidence.
- Write a threat model for each phase before you code it.
- Encrypt data in transit and at rest, with a separate key for each tenant. Let a customer bring their own key.
- Keep a tenant's data, backups, logs and support access in its home region.
- Keep secrets in a vault and rotate them. Use short-lived cloud credentials.
- When a feature fetches an address that a customer typed, block internal network addresses.
- Scan code, dependencies, containers and infrastructure in CI. Publish a software bill of materials with each release.
- Fix critical findings within 7 days. Have an outside firm run a penetration test every year.
- Tell affected customers about a security incident within 2 hours, and send the full report within 48 hours.
- Logs hold IDs, never personal data or message content.
- Collect audit evidence from phase 1: link each control to the code, setting or report that proves it.

## 10. Targets

Measure with the largest tenant's data loaded, while the load test in this table runs. p95 means that 95 of every 100 requests meet the target, and p75 means 75 of every 100.

| Measure | Target |
| --- | --- |
| Read request, p95 | 300 ms |
| Write request, p95 | 500 ms |
| Filtered and sorted list over 10 million records, p95 | 1 second |
| Global search, p95 | 500 ms |
| Dashboard, p95 | 3 seconds |
| Page load (LCP), p75 | 2.5 seconds |
| Response to a click (INP), p75 | 200 ms |
| First reply from the agent, p95 | 2 seconds |
| Automation starts after its trigger, p95 | 5 seconds |
| Import of 1 million rows | 30 minutes |
| Load test | 2,000 requests a second from people and other software, plus 2,100 a second from agents, for 1 hour |
| Recovery drill | At most 5 minutes of data lost, service back within 30 minutes |
| Goal plan for 300 open deals, p95 | 2 seconds |
| What-if copy with 10 steps, p95 | 3 seconds |
| Time until a fault in the product is found | 5 minutes |

## 11. Tests and definition of done

On every commit

- Unit tests, integration tests against a real PostgreSQL, and browser tests of the main user journeys
- Tenant isolation: for every table and endpoint, tenant A tries to read and change tenant B's data, and fails
- Permissions: every action tried by every standard role, both allowed and refused
- Randomised tests for money, forecast totals, service due times and proration
- Accessibility checks

Before a phase closes

- Failure tests: kill workers, drop the database connection, time out outside services
- The targets in section 10 that the phase affects
- The agent test set, from phase 4 onward

If a hard case needs a module from a later phase, test the part that exists now and keep its flag false. Extend the test when that module arrives. The phase can still close.

A phase is done when

- Apart from parts that wait for a later module, every requirement and hard case in it has a passing test in `docs/features.json`
- The user guide, API documentation and runbook are up to date
- A review in a separate session has no critical or high finding left open
- You have written the phase report

Phase report

1. What was built
2. Test results, with the commands and counts
3. Measurements against the targets
4. What is not done, and why
5. Decisions made
6. Risks
7. What you need from me

## 12. Order of the phases

The phase numbers are the ones from version 1. Only the order is new. `plan/tasks.json` holds every task, the agent that does it and what it waits for, and `plan/exit-tests.md` holds the exit tests of each stage.

| Stage | Phase | What gets built |
| --- | --- | --- |
| 0 | Phase 0 | Plan and project set-up |
| 1 | Phase 1 and parts of phases 3 and 12 | Tenants, sign-in, permissions, actions, long-running jobs, privacy and restore |
| 2 | Phase 2 | Records, custom fields and data quality |
| 3 | Part of phase 11 | Two-way sync with Salesforce and HubSpot |
| 4 | Part of phase 3 | Approvals and bulk work |
| 5 | Phase 4 | AI agents and the conversation |
| 6 | Part of phase 5 | Email, calendar, Slack and Teams |
| 7 | Part of phases 6, 10 and 13 | Five pilot jobs, saved metrics and launch checks |
| 8 | New | The pilot: our own agency, then the first customer. Gate 1 |
| 9 | Rest of phase 6 | Lead routing, territories, sequences, playbooks and call notes |
| 10 | Phase 7 | Quotes, contracts and renewals |
| 11 | Phase 10 | Reports and dashboards |
| 12 | Phase 8 | Service |
| 13 | Phase 9 | Marketing |
| 14 | Rest of phases 3, 5 and 11 | Automations, other channels, other connections and migration tools |
| 15 | Rest of phase 12 | Sandbox, admin by request, customer-held keys and the operator console |
| 16 | Phase 13 | Full launch checks. Gate 2 |
| G | New | The growth engine, and a product that runs itself. The first part runs next to stages 4 to 7 and is in the pilot. The second part follows after gate 1 |

Gate 1: a customer pays for a wider rollout, 300 sampled changes hold no mistake, and nobody saw a record they shouldn't. Gate 2: a customer switches off its old CRM after a trial move in which all counts and totals match.

## Changes from version 1

| No. | Change | Where |
| --- | --- | --- |
| 1 | Conversation module: one thread for each person across web chat, Slack, Teams and email | 1, 6.12, 8 |
| 2 | Two-way sync with Salesforce or HubSpot before the pilot | 6.10, 12 |
| 3 | Privacy requests, retention and restore of one tenant before the pilot | 6.11, 12 |
| 4 | Read back every change, and build each confirmation from the saved record | 3 |
| 5 | Every outgoing request counts as sending | 7, Safety |
| 6 | About 200 tasks and 300 attacks for each job, each task run 3 times, instead of one 90% line. The score decides how much the agent may do alone | 7, Models and testing |
| 7 | One approval on a random sample of 300 covers a batch | 7, What agents may do alone |
| 8 | Rented open-weight models by default, in the tenant's region, with licences checked | Settings, 2, 4 |
| 9 | The exchange rate is saved with every snapshot | 5, 6.9 |
| 10 | Service back within 30 minutes, so that one failure fits inside 99.9% a month | Settings, 10 |
| 11 | A key for each person in the audit log, destroyed on deletion | 6.11 |
| 12 | Access is checked again inside running conversations | 6.1 |
| 13 | A 2-second target for the agent's first reply, and a load test that includes agent calls | 10 |
| 14 | Eight fixed screens, plain generated forms, and no visual automation builder until a customer asks | 6.3, 8 |
| 15 | Consent before customer data becomes a test case | 7, Memory and learning |
| 16 | ISO 27017 and 27018, incident notice, log period and a deadline for fixes | Settings, 6.11, 9 |
| 17 | Viewer-specific totals tried on full-size data in phase 2 | 4, Traps |
| 18 | A home region for every tenant from phase 1 | Settings, 4, 6.1, 9 |
| 19 | Each tenant chooses which countries its models may come from | Settings, 7 |
| 20 | A review by a person of any automatic decision, on request | 7, Safety |
| 21 | One table of country rules for consent, recording, calls and AI notices | 6.4, 6.8 |
| 22 | The agent is tested in each language, attacks included, before it is offered | Settings, 7 |
| 23 | Customers based in Russia are blocked, and new customers are checked against sanctions lists | Settings, 6.11 |
| 24 | Cost, success rate and errors on the agent activity screen | 7 |
| 25 | Sales playbooks, written by an admin and followed by the agent | 6.5 |
| 26 | Admins can build their own agents | 7 |
| 27 | Text messages (SMS) | 6.4 |
| 28 | The customer's own admin can run a restore | 6.11 |
| 29 | One live model of the customer's business: links that an admin can add, data from other systems, the source of every value, and labels that travel with it | 5 |
| 30 | Goal planner, growth finder, bottleneck finder and ways to people, on a ninth screen | 1, 6.13, 8, 10 |
| 31 | What-if copies that run the real actions, and a record of every decision | 6.13, 10 |
| 32 | Learning while selling, fair tests, a growth proof with a group that stays without, and shared learning | 6.13 |
| 33 | A product that runs itself: set-up, caretaker, repairs and updates with a way back, and rules learned from decisions | 1, 6.14, 10 |
| 34 | A mandate: my yes in advance, inside limits, checked by plain code at one door | 2 |
| 35 | A team of twelve agents that builds, sells and runs everything, with work that comes back each day, week and month | 2, 12 |
