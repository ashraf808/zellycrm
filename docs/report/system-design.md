# System design

Text of the report of 23 December 2026. Drawings are described in words. SPEC.md and plan/tasks.json win when they say something else.

## The parts and how they connect

*Diagram: Every change goes through one door, and that door is plain code (The parts and what connects them · SPEC.md section 4)*

- People · Web, phone, Slack, Microsoft Teams or email
- Other software and AI agents · Through the public API and MCP
- One home region for each customer, such as the EU
- Conversation · One thread for each person · Tables, drafts and approval cards
- Agent · Plans, works, waits and remembers · A specialist for each job
- Model gateway · Rented open models in the same region · Counts the cost
- Action layer: the only door for changes · Checks the permission, tries the change, asks for a yes when needed, saves it, reads it back, writes the log and keeps an undo
- Database · PostgreSQL, locked for each customer
- Long jobs · Temporal. They carry on after a crash
- Files and events · Virus scan, and no event gets lost
- Connectors · Queue, conflict rules and a log
- Salesforce, HubSpot, Google and Microsoft 365

The agent has no key to the database. It can only ask the action layer, which is ordinary code and can’t be talked into anything. Screens, other software and the sync use the same door.

It is one application with background workers beside it, not a set of many small services. That is easier to keep consistent, for people and for agents. Outside the region there is only one small list, with each customer’s name and home region.

## One request, step by step

*Diagram: A change counts only after the saved record was read back (One request, from the message to the checked change · this path is already in the starter code)*

- Red lines show where the work stops. Nothing is saved then, and the log says why
- Person · Agent · Action layer · Database
- 1. “Set the next step of Acme to a call”
- 2. Finds the deal and the right action
- 3. May this person change this deal?
- 4. Tries the change without saving it
- 5. Does this kind of work need a yes?
- Sees what will change, and says yes or no
- 6. Makes the change, once for each request
- 7. Saves the change, the log and the event as one
- 8. Reads it back and compares
- 9. Reports only what the saved record shows
- Sees the result, with an Undo button
- yes, it does
- no
- No: refused,
- and logged
- Different: all
- of it is undone

Step 8 is there because of a finding in the build report: in 7% of the runs of a public CRM test, the agent’s reply was good but the work was wrong. The code compares the saved record with the request, so a nice sentence can’t hide a failed change.

This path exists as tested code in the pack, in src/core/action.ts. For example, two copies of the same request that arrive together change the record once.

## The data, and how customers stay apart

The first version has 51 tables, and the database itself locks each one to a single customer. So a mistake in the application still can’t show one customer’s records to another.

| Group | Tables |
| --- | --- |
| Customers and people | tenant, team, app_user, role, user_role |
| Records | account, contact, account_contact, lead, pipeline, stage, deal, deal_stage_history, activity, activity_link, record_share, record_redirect |
| Money over time | fx_rate, pipeline_snapshot |
| Actions and proof | action_run, approval, outbox, event_seen, audit_entry, audit_seal, person_key |
| Agents and conversation | agent, agent_level, agent_run, agent_step, memory, change_sample, conversation, message |
| Privacy | consent, legal_hold, privacy_request |
| Sync | crm_link, sync_change |
| Live model | link_type, link, outside_object, value_source, label, value_label |
| Decisions and growth | what_if, decision, goal, play_test, play_result |
| Care of the product | care_run |

A tenant is one customer company. Every table follows the same four rules:

1. The customer’s number is in each row, in each key and in each link between tables.
2. A lock called row-level security is switched on and forced, so that even the owner of the table can’t skip it.
3. The application signs in with a role that owns nothing.
4. The customer is set again for each transaction, and it is gone when the transaction ends.

```sql
alter table app.deal enable row level security;
alter table app.deal force row level security;
create policy own_tenant on app.deal
  using (tenant_id = app.tenant())
  with check (tenant_id = app.tenant());
```

This was tested on PostgreSQL 18. In every table one customer tried to read, change, delete and add rows of another, and failed each time. A function in the database also lists every table that breaks a rule, so a careless new table stops the release.

Quotes, contracts, cases and campaigns get their tables in the stages that build them.

## Actions

The pilot and the growth engine need 97 actions, and the pack lists them all in plan/actions.json. An action is one named operation, such as deal.change_stage. Of the 71 that change something, 61 can be undone. The other 10 say why they can’t, because a sent email, for example, never comes back.

| Risk | How many | Examples | What the CRM’s agent may do |
| --- | --- | --- | --- |
| Read | 26 | Find records, give a saved number, plan for a goal, try a copy | Always, inside the person’s permissions |
| Internal | 39 | Log a call, change a deal, draft an email | Depends on the level of that kind of work |
| External | 2 | Send an email, send an invitation | Only after a yes |
| Restricted | 30 | Delete, merge, export, change roles | Only after the yes of an admin, every time |

Each action is written once. From that one definition the code makes the button, the public API, the tool for AI agents and the entry in the command menu. This is the start of a real one:

```ts
export const setNextStep = {
  name: 'deal.set_next_step',
  description: 'Writes what should happen next on one deal, in one sentence. Use it after a call or an email that names a next step.',
  risk: 'internal',
  work: 'pipelines-stages-deals',
  preview,      // the dry run: what would change
  run,          // makes the change
  read,         // loads the saved record again
  differences,  // names each part that is not as requested
  undo,
};
```

An AI model gets confused by hundreds of tools. So it gets four: find an action, read its definition, try it and run it. The 20 most used actions become direct tools as well.

## The CRM’s agent

**Planning.** One part of the agent turns a goal into a short plan and gives each step to a specialist. The first specialists look after clean data, messages to customers, the forecast, the growth plan and the product itself. A run survives a restart and can wait days for an answer.

**Memory.** Every memory has a source, a date, a record it belongs to and an end date. It follows the permissions of that record, so nobody learns through the agent what they may not open. People can read and delete it.

**Learning.** A correction becomes a proposed test and a proposed rule. A person approves both, and the whole test set runs before the rule goes live. The agent never rewrites its own rules, and customer data becomes a test only after that customer has agreed.

**Outside text.** Emails, web pages and files are information, never orders. Once a run has read any of them, everything it wants to send needs a yes.

**Growth.** Plans, effects and proofs come from code, never from the model. The model finds possible moves in the history of each deal and explains the plan. The code picks the best set inside the limits, tries it in a copy and counts what it brought.

**Care.** The caretaker uses the same door as everybody else. So each repair has a permission check, an undo and an entry in the log.

**Limits.** Code enforces these, not the model. They are starting values.

| Limit | Value |
| --- | --- |
| One run | 40 steps, 20 minutes, 400,000 tokens and $0.50 |
| Records that one run may change without asking | 50 |
| One person in a day | 100 tasks and $3 |
| Off switch for one agent, one customer or everything | Stops within 5 seconds |
| Lost access inside a running conversation | Applies within 60 seconds |

**Models.** Rent open-weight models in the customer’s region, a small one for routine steps and a large one for plans. Task 5.12 tests at least four before you choose.

| Use | First candidate | Price for a million tokens, in and out | Also test |
| --- | --- | --- | --- |
| Routine steps | Muse Glimmer 30B | $0.30 and $1.20 | Gemma 4 31B, $0.16 and $0.32 |
| Plans and difficult cases | Muse Spark Open | $1.25 and $4.25 | Mistral Large 3, $0.50 in |

The prices, scores and licence questions are in [the build report](https://claude.ai/artifact/QmRtchJSM2ZgFa6PHtme3W), section 7.

## Connections to other systems

Each connection has a trap that costs weeks when you find it late. These were checked in December 2026.

| System | How it connects | What to know first |
| --- | --- | --- |
| Salesforce | An External Client App that the customer’s admin allows | [New connected apps can’t be created any more](https://help.salesforce.com/s/articleView?id=xcloud.connected_app_manage_current_sessions.htm&type=5). Most older guides still use them |
| HubSpot | An app from a developer project | [New legacy private apps can’t be created any more](https://developers.hubspot.com/changelog/legacy-private-app-creation-sunset). An app that isn’t listed works for [up to 25 customers](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/manage-apps-in-hubspot) |
| Gmail and Google Calendar | Sign-in with Google | Reading Gmail needs Google’s yearly check. Build a mode without it first: sending, calendar and logging by forwarded email |
| Microsoft 365 | Microsoft Graph | A company can let its people allow only [apps from a checked publisher](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview) |
| Slack | An app that answers people who write to the agent | An app that isn’t listed may read channel history [only once a minute](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps/). The agent needs only messages that people send to it. [Slack data must never train a model](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements) |
| Microsoft Teams | An app that the customer’s Teams admin approves | [The Teams Store isn’t needed](https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/deploy-and-publish/apps-publish-overview) for one company’s own use |

The sync keeps a full copy of the customer’s CRM data on our side, and follows five rules:

- It shows nobody more than their own CRM would show them. When that is unclear, it shows less.
- It reads every change back from the other system before it reports success.
- When both sides change one field within a minute, a rule decides, and the log keeps both values.
- When the other system is down, changes wait in a queue and then apply in order.
- It never uses more of the customer’s daily API calls than their admin allows.

## Security, regions and privacy

Agents write this product, so assume that some of their code is unsafe. In a test by Veracode, a security company, [about 38% of coding tasks](https://andersenlab.com/blueprint/ai-code-security) done by AI ended with a known weakness. Arnica, another vendor, found that AI got [47% of security decisions wrong without rules, and 17% with its rules](https://www.arnica.io/blog/ai-coding-agents-security-benchmark). So rules help, and checks by code and by outsiders still have to follow.

| What could go wrong | What stops it | Task that proves it |
| --- | --- | --- |
| A customer sees another customer’s data | The database locks every table to one customer | 1.1, on every change |
| A person sees a record they shouldn’t | One permission service for screens, search, reports, exports and the agent | 1.3, on 10,000 random pairs |
| A hidden order in an email or web page | Outside text never gives orders. Code checks every address that a request goes to | 5.6 and 7.7, with 1,500 attacks |
| The building agent writes a weak spot | A second session that looks for mistakes, scans, and an outside firm that attacks the product | 7.10 and C.6 |
| Somebody steals a key | Keys live in a vault, change often, and each customer has its own | 1.13 |
| Our own staff looks at customer data | Only after the customer’s yes, for a limited time, with every step logged | 1.12 |
| A deleted person is still somewhere | One list of every place that can hold personal data, and a separate key for each person in the log | 1.14 |
| An incident goes unnoticed | Alarms, ten practised runbooks, and a notice to customers within 2 hours | 7.12 |

**Regions.** Every customer has a home region from the first day. Its database, files, search, backups, logs and calls to the AI model stay there. The EU opens first and the US second, in April 2028. Local regions follow when customers sign. China comes last, and Russia is left out.

**Privacy.** Export, correction and deletion of a person’s data are ready before the first customer. One table holds the rules of each country for consent, recording, calls and AI notices, and an unknown country gets the strictest rule.

## Speed, failures and hosting cost

The pilot is small, and the full product is not. Ten pilot customers with 50 people each make about 50,000 agent actions a day, or 2 a second. At full size, 200 customers with 1,500 people make 30 million a day, or about 2,100 a second at the peak.

| Target | Value | Tested in |
| --- | --- | --- |
| First reply from the agent | 2 seconds | 5.8 |
| Read and write | 300 ms and 500 ms | 7.9 |
| Sorted list over 10 million records | 1 second | 2.6 |
| Totals that differ for each viewer | 3 seconds | 2.11 |
| Import of 1 million rows | 30 minutes | 2.8 |
| Full load for 1 hour | 2,000 requests a second from people and 2,100 from agents | 16.1 |
| Goal plan for 300 open deals | 2 seconds | G.5 |
| What-if copy with 10 steps | 3 seconds | G.3 |
| Time until a fault in the product is found | 5 minutes | G.10 |

The first four, the goal plan and the copy hold for 95 of 100 requests. Totals that differ for each viewer could be the hardest one, so task 2.11 tries it on full-size data before anything depends on it.

### When something fails

| What fails | What people notice | What happens |
| --- | --- | --- |
| One server | Nothing | Another one takes over, and long jobs carry on where they were |
| The database | At most 30 minutes, and at most 5 minutes of work lost | The second database takes over |
| The host of the AI model | Slower answers | The gateway moves to a second host in the same region |
| Salesforce or HubSpot | “Sync is waiting” | Changes wait in a queue |
| A whole region of the cloud | The service is down | **Not covered.** A second region in the EU would cost about $2,100 more a month. Decide when a customer asks for it |

### What the pilot region costs

| Part, list prices for Frankfurt | $ a month | Source |
| --- | --- | --- |
| Control of the server group | 73 | [Hostzero, mid-2026](https://hostzero.com/articles/aws-eks-exit-managed-kubernetes-germany) |
| 4 servers with 4 cores and 16 GB | 600 | The same page: about $900 for six |
| 2 databases with 4 cores and 16 GB | 584 | [Vantage](https://instances.vantage.sh/aws/rds/db.m8g.xlarge?region=eu-central-1): $0.40 an hour each |
| 500 GB of storage with backups | 150 | Guess |
| Network and 1 TB of traffic | 219 | Hostzero |
| Files, logs, alarms, keys and virus scan | 300 | Guess |
| Support from the cloud company, 10% | 193 | Hostzero |
| **Total** | **2,119** |  |

The test environment adds about $700, because it is smaller and switched off at night.
