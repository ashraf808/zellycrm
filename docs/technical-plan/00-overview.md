# Enterprise CRM technical plan

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Dec 24, 2026

This plan says what the product is made of and how each part works, so that agents can build it without guessing. It has no dates and no road map. It only says which part needs which. The order of the work stands in [the execution plan](https://claude.ai/artifact/3kjEhNUCocfQLjnEtsj6s2).

## The product on one page

*Diagram: Every way in ends at one door, and the database keeps customers apart (All parts of the product and how they connect)*

- Web and phone: 9 screens, 1 menu for every action
- Chat and email: Slack, Teams, mail: ask, say yes or no
- Other programs: Public API with 261 addresses
- Other AI agents: MCP with 24 tools
- One application with 20 modules, as server and as worker
- Way in: Who is it, for which customer, and how much may still be sent today
- Conversation, agents, growth, care of the product: Plan, work, wait and remember. No key to the database
- Sales, quotes, service, marketing: The work of the four teams
- Messages, automations, reports: Mail, chat, phone, rules, totals
- Companies, people, objects, products, approvals: What all others build on
- Action layer: the only door for a change: Permission, dry run, yes if needed, save, read back, log, undo 269 actions, the same for people, programs and agents
- Outside
- AI models: Two hosts in the region
- Old CRM: Salesforce, HubSpot
- Mail, calendar: Google, Microsoft
- Services: Phone, chat, signature, bills
- One home region for each customer. Nothing here leaves it
- PostgreSQL: 214 tables, each locked to one customer
- Files: Scanned first, links end after 5 minutes
- Long jobs: Go on after a crash, can wait for months
- Cache: For speed only

The product is one application with 20 parts, called modules. People, other programs and AI agents come in through different doors, but every change goes through the same 269 actions. The design holds 214 tables, 159 kinds of events, and 34 threats with their answers. An event is the message by which one module tells the others what happened. The database exists and runs. The actions, events and threats are lists that a computer checks. A table without an owner, an event that nobody sends or a link in the wrong direction stops the check.

| Tab | What it answers |
| --- | --- |
| Modules | What are the parts, what must always hold, and who hears about what? |
| Data | How is everything stored, who sees which record, and how fast is it? |
| Interfaces | How do other programs and other AI agents use the product? |
| Agent | How does the agent work, and what stops it? |
| Connections | How do Salesforce, HubSpot, mail, chat and phone connect? |
| Screens | What do people see, and how fast does it have to be? |
| Security | What could go wrong, what stops it, and how do we know? |
| Running it | Which servers, how large, and what happens when one fails? |
| Tests | How is each rule tested, and what has nobody tested yet? |
| All tables, All actions | The complete lists |

## The ten decisions that shape everything

Nine of the ten were tried in code before they went into this plan. The measurements come from a small server with two processor cores, 10 million contacts, 1 million deals and 5,000 people.

| Decision | Why | What the test showed |
| --- | --- | --- |
| One application instead of many small services | A change stays in one place. That helps people and agents | Not tested. A part gets split off only when a load test shows the need |
| Every change is an action | People, programs and agents pass the same checks | 279 changes a second for one caller, 669 for eight |
| The database keeps customers apart, not the program | A mistake in the program can’t show one customer the data of another | In all 214 tables, one customer tried to read, change, delete and add rows of another, and failed |
| The agent can do no more than its person | A text that fools the agent gives nobody new rights | The safety rules hold in all 7,680 combinations of risk, freedom and situation |
| The program picks one of three ways to build a list | The usual query needed up to 14.7 seconds for people with few records | 95 of 100 lists took at most 0.21 seconds |
| Totals are worked out while saving | Adding up a million deals at each look is too slow | For 10 of 10 people, the total was the sum of the deals they may open |
| Search is a function inside the database | A plain search under the lock took 7 to 9 seconds | 95 of 100 searches took at most 0.14 seconds |
| Modules call down and send events up | No module needs itself through another, so each one can be built and tested alone | 244 links between tables, all in the right direction |
| One list makes the public API, the tools for other AI agents and the checks | They can’t drift apart | Two outside checkers accept the description of the API |
| One tool copies a customer | Restore, move, test copy and export would otherwise become four tools with four kinds of mistakes | One customer moved into an empty database with every row, and nobody else came along |

Two things are not tested yet: the full load of 200 customers at once, and the agent with a real AI model. The first needs a larger environment, the second an account at a host of AI models.

## How an agent builds from this plan

The agents’ folder holds this plan as files that a computer can check. For each module, an agent does the same eight steps.

1. **Pick** a module whose needs are already built. `plan/modules.json` says what each one needs.
2. **Load** its tables. They are ready as SQL in `db/design/`.
3. **Turn each hard rule into a test**, before writing the code.
4. **Write each action** from its line in `plan/actions.json`. The line gives the input, the risk, the event and whether it can be undone. A test compares the code with the line.
5. **Write what the module does** when an event comes, and within how many seconds.
6. **Build the screens** on the public API alone. What a screen can do, a program can do too.
7. **Run the check.** It stops when code reaches into another module, when a table has no lock, or when a list and the code differ.
8. **Let a second agent attack the result.** It gets the threats of this module and tries each one.

| In the folder | What it is |
| --- | --- |
| `db/`, `db/design/` | The complete database, 214 tables |
| `plan/modules.json` | The modules with their tables, needs, events and hard rules |
| `plan/actions.json` | All 269 actions with input, answer, risk and undo |
| `plan/errors.json`, `plan/threats.json` | The errors of the API, and the threats with their proofs |
| `plan/floor.json` | The hard rules, threats and risks. Agents can make them stronger, and only you can make them weaker |
| `docs/api/` | The public API and the tools for other AI agents, made from the lists |
| `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md` | The same design to read |
| `src/` | Working code for the difficult parts: action layer, lists, prices, forecast, working hours, approvals, deleting a person, copying a customer |
| `tests/` | 91 tests of the database and the difficult parts |

## Five open questions

The plan is built on the suggested answers. Without an answer from you, the agents go on with them.

| Question | Suggested answer | What another answer changes |
| --- | --- | --- |
| May one person work for several customers with one sign-in? | Yes, but only for one customer at a time. The staff of an agency can switch between its clients and never see two of them at once | With a no, one small list and one switch in the top bar fall away. A view across all clients would need a new layer in the permissions, and we advise against it |
| Which emails does the product keep? | Only emails with people who are in the CRM. The rest of a mailbox is never copied | Whole mailboxes need far more storage and bring in private mail. With no emails at all, the agent loses its best source for next steps |
| Do we write down who looked at which record? | Only for exports, records with a label such as “confidential”, our support staff and agents. A customer can switch on more | Writing down every look adds about 60 million rows a day at full size. That is a guess: 300,000 people who open 200 records a day |
| Who wins when the old CRM and our product change the same field in the same minute? | A person wins against an agent. Otherwise the later change wins, and the log keeps both | If the old CRM always wins, the sync gets simpler, but changes of the agent can disappear again |
| How long do we keep the log and the steps of the agent? | The log for seven years, the steps for one year, the texts that went to the AI model for 30 days | At full size, the proof of all changes fills about 19 GB a day, by our estimate. Longer periods cost storage, and shorter ones make old changes harder to explain |
