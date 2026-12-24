# Modules

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Each of the 20 modules owns its tables and its actions, and nobody else changes them. A module uses only what stands below it in the drawing. So each one can be built and tested before anything above it exists.

*Diagram: A module uses only what stands below it (The 20 modules in ten layers)*

- Conversation: One thread for each person
- Growth: Goal, plan and proof
- Care of the product: Checks and repairs
- Agents: Runs, levels, memory, models and limits
- Reports: Numbers and dashboards
- Connections: Sync, API, webhooks
- Privacy, keys, restore: Delete, hold, move
- Service: Cases, clocks, help centre
- Marketing: Segments, mailings, forms
- Quotes and contracts: Offer, signature, renewal
- Automations: Triggers, steps, waits
- Mail, calendar, chat, phone: In and out, with consent
- Sales: Deals, forecast, territories
- Companies and people: Timeline, imports, merges
- Approvals: One yes, or a chain
- Products and prices: One function for prices
- Objects, fields, search, files: The same for standard and own kinds of record
- Customers: Region, plan, bill
- People and access: Sign-in, roles, reach
- Action layer: Check, try, save, read back, log
- calls go down
- events go up

## How modules talk

1. **Down by a call.** A module calls the public functions of a module on its own layer or below. A quote asks the products module for a price.
2. **Up by an event.** A module never calls upward. It saves an event together with its change, and whoever needs it listens.
3. **Nothing gets lost.** An event is a row in the database. When a worker dies, the next one finds the event and goes on.
4. **Twice does no harm.** An event can arrive twice. Each listener remembers which ones it has handled.
5. **Events hold no values.** An event names the record and what happened. The listener reads the record with its own rights.

*Diagram: One signature, and nine modules do their part (What happens after a customer signs a quote, and within how many seconds)*

- Quotes and contracts: saves the signature and the event quote.signed in one step
- Quotes and contracts: Prepares the contract, asks for the yes 60 s
- Sales: Moves the deal to the won stage 60 s
- Agents: Ends follow-ups that no longer fit 60 s
- Conversation: Tells the owner in the chosen channel 60 s
- Companies and people: Puts it on the timeline 5 s
- Search: Brings the entry up to date 5 s
- Automations: Starts those that wait for it 5 s
- Connections: Tells the old CRM and webhooks 60 s
- Privacy, keys, restore: Passes the log entry on 60 s

The quotes module only says that a quote was signed. It doesn’t know who listens. A new listener changes nothing in it.

## The modules one by one

The points under each module are rules that must always hold. Each one becomes a test before the code is written. The tables show what a module does when something happens elsewhere, and how soon. All tables and all actions have tabs of their own.

### Action layer

The only door for a change. It checks, tries, saves, reads back and writes down. 6 tables, 5 actions.

- The same retry key never does the work twice
- The answer comes from the saved record, never from the request
- Undo stops when somebody changed the record since

### Customers

Who uses the product, where their data lives, and what they pay. 6 tables, 8 actions. Uses: Action layer.

- A customer on a sanctions list gets no access
- A customer that is suspended can still take its data away

| When | Then this module | Within |
| --- | --- | --- |
| `user.changed`, `user.deactivated` | counts the seats again | 60 s |
| `tenant.closing` | stops the bills after the last day and books the deletion for 30 days later | 60 s |

### People and access

Who may sign in, what they may do and which records they may see. 15 tables, 15 actions. Uses: Action layer · Customers.

- Lost access applies everywhere within 60 seconds, running conversations included
- Counts and totals match the rows that a person may open
- Somebody who leaves hands over all records and automations in one job
- Our staff sees nothing before the customer says yes, and never for longer than 24 hours

| When | Then this module | Within |
| --- | --- | --- |
| `record.owner_changed`, `access.changed`, `user.changed`, `territory.applied`, `record.merged`, `deal.created`, `deal.changed` | works out again who sees which records | 5 s |
| `tenant.changed` | applies a block, or its end, to all sessions of the customer | 5 s |
| `user.deactivated` | ends the person’s sessions, keys and links to channels | 5 s |
| `support.allowed` | ends the access of our support team by itself, after 24 hours at the latest | 60 s |

### Objects and fields

Kinds of record, fields, forms, views, files, history and search, the same for standard and custom objects. 19 tables, 28 actions. Uses: Action layer · People and access. Keeps something outside its tables: files.

- A new field needs no change to the database
- A field that two automations and a report use can’t be deleted
- Two people edit one record: the second one sees the conflict

| When | Then this module | Within |
| --- | --- | --- |
| `account.*`, `contact.*`, `lead.*`, `deal.*`, `case.*`, `quote.*`, `contract.*`, `activity.*`, `record.*`, `article.published` | brings the search entry of the record up to date | 5 s |
| `file.attached` | checks the file for harmful code. Nobody can open it before that | 60 s |
| `field.changed`, `object.changed` | fills the index of a field that became searchable, as a long job | 60 s |
| `person.forgotten` | deletes the person’s files and builds the search entries of all touched records again | 60 s |
| `tenant.closing` | deletes all files of the customer after 30 days | 60 s |

### Companies, people and activities

The shared records of sales, service and marketing, with one timeline. 12 tables, 16 actions. Uses: Action layer · People and access · Objects and fields. Keeps something outside its tables: files.

- An import that is killed goes on at the next row, without duplicates
- A merge of two busy companies loses nothing and can be undone for 30 days

| When | Then this module | Within |
| --- | --- | --- |
| `mail.sent`, `mail.received`, `chat.received`, `chat.replied`, `sms.sent`, `call.received`, `call.placed`, `meeting.booked`, `meeting.changed`, `meeting.moved`, `meeting.cancelled`, `quote.sent`, `quote.signed`, `survey.sent`, `form.entry_taken` | puts it on the timeline of the right records | 5 s |
| `import.started`, `export.started` | runs the import or export as a long job that can stop and go on | 5 s |
| `person.forgotten`, `tenant.closing` | deletes files of imports and exports | 60 s |

### Approvals

Every yes that a person gives, for one act or for a chain of people. 4 tables, 8 actions. Uses: Action layer · People and access · Objects and fields.

- After an edit, only the approvals that the change affects start again
- A card runs out when its record changes first
- An approver who is away has a stand-in

| When | Then this module | Within |
| --- | --- | --- |
| `quote.changed`, `deal.changed`, `contract.changed` | starts again exactly those approvals whose values changed | 5 s |
| `stand_in.changed`, `user.deactivated` | passes waiting approvals to the stand-in or the manager | 60 s |

### Products and prices

What the customer sells, and at which price. 5 tables, 5 actions. Uses: Action layer · People and access · Objects and fields.

- One function works out every price in the product, and nothing else does

### Mail, calendar, chat and phone

Everything that goes out to people or comes in from them, and who may be contacted. 15 tables, 25 actions. Uses: Action layer · People and access · Objects and fields · Companies and people. Keeps something outside its tables: files, mailboxes, phone services.

- No message leaves without a look at the consent just before
- A free WhatsApp reply is possible for 24 hours, then only an approved template
- No recording and no AI voice without a consent on file
- After three days without a connection, the mailbox catches up without gaps or copies

| When | Then this module | Within |
| --- | --- | --- |
| `approval.decided` | sends what was approved, after it has checked consent, time of day and limits again | 5 s |
| `consent.changed`, `mail.reported` | takes the address out of everything that is planned | 5 s |
| `mailbox.changed` | starts or ends reading the mailbox | 60 s |
| `user.deactivated` | ends the connection to the person’s mailbox and passes open threads on | 60 s |
| `person.forgotten` | stops everything planned to this person and deletes the stored texts of their emails | 60 s |
| `tenant.closing` | ends all connections to mailboxes | 60 s |

### Sales

Deals from the first contact to the forecast. 26 tables, 27 actions. Uses: Action layer · People and access · Objects and fields · Companies and people · Products and prices · Mail, calendar, chat and phone.

- A split deal counts once for every manager above both people
- Closed deals keep their value and their owner
- A sequence stops at the first answer

| When | Then this module | Within |
| --- | --- | --- |
| `score_model.changed`, `routing_rule.changed` | scores all open leads again, as a long job | 1 hour |
| `lead.created`, `form.entry_taken` | scores the lead and gives it to the right person | 60 s |
| `contact.changed`, `activity.logged`, `mail.received` | scores the lead or deal again | 60 s |
| `mail.received`, `chat.received`, `call.received`, `meeting.booked`, `deal.created`, `case.created`, `consent.changed` | stops the sequence of this person | 5 s |
| `user.deactivated` | passes open deals, leads and tasks on, as one job | 60 s |
| `fx_rate.loaded` | works out the amounts of open deals in the main currency again | 1 hour |
| `quote.signed` | moves the deal to the won stage, if the pipeline says so | 60 s |

### Quotes, contracts and renewals

From the offer to the signature, and on to the renewal. 9 tables, 14 actions. Uses: Action layer · People and access · Objects and fields · Companies and people · Approvals · Products and prices · Sales. Keeps something outside its tables: signature service, files.

- A sent version never changes
- An offer that was withdrawn can’t be signed, not even from an old link
- An addition ends on the same day as the contract, and costs only the time that is left

| When | Then this module | Within |
| --- | --- | --- |
| `approval.decided` | marks the quote as approved, or gives it back with the reason | 5 s |
| `catalog.changed` | shows on drafts that a price has changed. Quotes that were sent keep theirs | 60 s |
| `quote.signed` | prepares the contract and asks for the yes | 60 s |
| `person.forgotten` | asks the signature service to delete what the law allows to delete | 1 hour |
| `tenant.closing` | fetches all signed files and ends the connection | 1 hour |

### Automations

Work that starts by itself when something happens. 4 tables, 6 actions. Uses: Action layer · People and access · Objects and fields · Approvals.

- A crash at step 5 of 8 goes on at step 5, and no email goes out twice
- Two automations that set each other off stop after ten rounds
- A run that waits finishes on the version it started with

| When | Then this module | Within |
| --- | --- | --- |
| any event | starts every live automation that waits for this event | 5 s |
| `field.changed`, `object.changed`, `pipeline.changed` | tests the automations that use the changed part, and pauses one that would fail | 60 s |
| `user.deactivated` | gives the person’s automations to somebody else, so that none stops | 60 s |

### Service

Questions and problems of customers, on time. 16 tables, 19 actions. Uses: Action layer · People and access · Objects and fields · Companies and people · Mail, calendar, chat and phone · Quotes and contracts.

- Four working hours from Friday 17:50 end on Monday at 12:50
- A new priority counts the time that is already used
- An answer to a closed case opens it again within 14 days, and a new case after that

| When | Then this module | Within |
| --- | --- | --- |
| `mail.received`, `chat.received`, `call.received` | opens a case, or adds the message to the open one | 5 s |
| `case.created`, `case.answered`, `case.changed`, `case.assigned`, `case.solved`, `service.changed` | starts, pauses or sets the clocks | 5 s |
| `contract.created`, `contract.changed`, `contract.ended` | sets the promised answer times of the customer | 60 s |
| `person.forgotten` | ends the person’s access to the portal | 60 s |

### Marketing

Reaching people who said yes, and knowing what it brought. 13 tables, 13 actions. Uses: Action layer · People and access · Objects and fields · Companies and people · Mail, calendar, chat and phone · Sales. Keeps something outside its tables: public pages.

- Somebody who unsubscribes during a send gets nothing more
- Somebody who is a lead and a contact gets one email

| When | Then this module | Within |
| --- | --- | --- |
| `contact.*`, `lead.*`, `deal.*`, `record.*`, `consent.changed` | brings the segments up to date | 60 s |
| `consent.changed`, `mail.reported` | takes the person out of all mailings that aren’t sent yet | 5 s |
| `deal.created`, `deal.stage_changed` | gives credit to the contacts that led to the deal | 1 hour |
| `person.forgotten` | looks for the person on public pages and reports each page that names them | 1 hour |
| `tenant.closing` | takes forms and pages offline | 60 s |

### Reports

Numbers with one meaning, for the eyes of each viewer. 8 tables, 6 actions. Uses: Action layer · People and access · Objects and fields · Sales · Service. Keeps something outside its tables: files.

- Two people open one report, and each total matches the rows that each may open
- The pipeline of 1 March is the same number in December

| When | Then this module | Within |
| --- | --- | --- |
| `pipeline.changed`, `fx_rate.loaded`, `metric.changed` | works out the totals that depend on it again | 1 hour |
| `person.forgotten`, `tenant.closing` | deletes sent report files that name the person | 1 hour |

### Connections

The way to and from other systems, for data, programs and other agents. 11 tables, 15 actions. Uses: Action layer · People and access · Objects and fields. Keeps something outside its tables: connected systems.

- When the other system is down, changes wait and then apply in order
- When both sides change a field, a rule decides and the log keeps both values
- A renamed field is found by its fixed ID

| When | Then this module | Within |
| --- | --- | --- |
| any event | sends the event to every address that asked for it | 60 s |
| `account.*`, `contact.*`, `lead.*`, `deal.*`, `activity.*`, `record.*` | sends the change to the connected CRM | 60 s |
| `person.forgotten` | deletes the person in every connected system, reads there that it is done, and lists what only a person can delete | 1 hour |
| `tenant.closing` | ends all connections and deletes the keys | 60 s |

### Privacy, keys and restore

Keeping, deleting, moving and restoring data. 10 tables, 15 actions. Uses: Action layer · Customers · People and access · Objects and fields · Companies and people. Keeps something outside its tables: backups, keys.

- Last week’s backup comes back, and deleted people stay deleted
- One customer goes back to yesterday at 14:00, and nobody else notices
- A deletion waits while a legal hold is on

| When | Then this module | Within |
| --- | --- | --- |
| any event | passes the entries of the log to the customer’s own system | 60 s |
| `hold.changed`, `retention.changed` | works out again what may be deleted, and when | 60 s |
| `tenant.closing` | after 30 days: deletes all data, destroys the key and writes the certificate | 60 s |
| `person.forgotten` | asks every module with something outside its tables for a report, and closes the request when all have answered | 1 hour |

### Agents

The agent as a colleague with a role, limits and a memory. 14 tables, 18 actions. Uses: Action layer · People and access · Objects and fields.

- Text from outside never gives an order
- A run survives a restart and can wait for days
- A new model or prompt goes live only after the whole test set

| When | Then this module | Within |
| --- | --- | --- |
| `approval.decided` | goes on with the job that waited for the answer | 5 s |
| `access.changed`, `user.deactivated` | stops jobs that work for a person who may no longer do this | 5 s |
| `quote.signed`, `quote.withdrawn`, `deal.stage_changed`, `case.solved` | ends waiting follow-ups that no longer fit | 60 s |
| `run.undone`, `sample.judged`, `review.decided` | counts it for or against the kind of work, and moves the level if a limit is reached | 60 s |
| `person.forgotten` | stops jobs that have read the person, and deletes facts about them | 60 s |
| `agent.stopped` | ends the running step and says what is done and what is open | 5 s |

### Conversation

One thread for each person, on every channel. 6 tables, 2 actions. Uses: Action layer · People and access · Agents. Keeps something outside its tables: Slack, Teams, phones.

- A question in Slack goes on in the web app a minute later
- In a channel with many people, the agent says only what everyone may see
- An unknown email address learns nothing

| When | Then this module | Within |
| --- | --- | --- |
| `approval.asked`, `approval.decided`, `approval.withdrawn`, `review.asked`, `quote.signed`, `agent.stopped`, `case.assigned`, `lead.routed`, `thread.assigned`, `chat.handed_over`, `task.created`, `import.started`, `export.started`, `care.repaired` | tells the right person once, in the channel that they chose | 60 s |
| `session.ended`, `user.deactivated` | stops messages to the device | 5 s |
| `person.forgotten` | replaces messages in Slack, Teams and on phones that name the person | 1 hour |
| `tenant.closing` | ends the links to Slack and Teams, and stops messages to phones | 60 s |

### Growth

A plan for the revenue goal, and an honest look at what it brought. 11 tables, 17 actions. Uses: Action layer · People and access · Objects and fields · Companies and people · Sales · Approvals · Agents.

- No plan ever goes over a limit
- Two equal ways: fewer than 5 of 100 tests name a winner
- The proof claims growth in fewer than 5 of 100 cases without any

| When | Then this module | Within |
| --- | --- | --- |
| `deal.stage_changed`, `deal.changed`, `meeting.booked` | counts the result for the goal, the plan and the fair test | 1 hour |
| `run.undone` | takes the change out of the proof of growth | 1 hour |

### Care of the product

The product looks after itself. 4 tables, 7 actions. Uses: Action layer · Customers · People and access · Objects and fields · Agents.

- A repair that doesn’t help is put back
- The same fault three times in a day calls a person

| When | Then this module | Within |
| --- | --- | --- |
| `tenant.created` | proposes the set-up | 60 s |
| `connection.changed`, `automation.changed`, `release.live`, `tenant.restored` | checks the parts that were touched right away | 60 s |
