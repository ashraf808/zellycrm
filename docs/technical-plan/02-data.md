# Data

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Each home region has a PostgreSQL database with 214 tables. The database itself keeps customers apart, refuses values that break a rule, and knows where personal data sits.

*Diagram: Everything that happens hangs on the company (The main records and how they connect)*

- Campaign: mailing, form, page
- Lead: somebody who may buy
- Product and price: bundles, tiers, currencies
- Contact: a person, in any script
- Company: parents, territory, owner
- Deal: stage, team, shares, products
- Case: promised time, survey
- Activity: email, call, meeting, chat, task
- Quote: versions, lines, approvals
- Help article: versions, use
- Data from other systems: invoices, product use
- Contract: additions, subscriptions
- brings
- turns into
- works at
- buys
- asks
- has one timeline
- gets an offer
- is answered from
- is signed
- renewal

A lead turns into a contact, a company and a deal, and its history moves with it. An activity can belong to several records at once. Data from other systems, such as invoices, hangs on the company and can only be read.

## Eight rules for every table

1. **The number of the customer** is in each row, each key and each link between tables.
2. **The lock is on and forced.** PostgreSQL calls it row-level security. The program signs in with a role that owns nothing, so it can’t switch the lock off.
3. **IDs are UUIDv7.** Nobody can guess them, and they sort by time, so new rows land together.
4. **A version number** is in each record. Whoever saves an old version sees the conflict and overwrites nothing.
5. **Money** is a decimal with its currency. Open deals use the rate of today, closed deals keep the rate of their day.
6. **Times** are in UTC. A close date is a plain date without a time.
7. **Each link has an index**, so that deleting and restoring stay fast.
8. **Each table says what it can hold about a person.** That decides what happens when somebody asks to be deleted.

This is how the first two rules look for one table:

```sql
create table app.deal_split (
  tenant_id uuid not null, deal_id uuid not null, user_id uuid not null,
  share numeric(6, 5) not null check (share > 0 and share <= 1),
  primary key (tenant_id, deal_id, user_id),
  foreign key (tenant_id, deal_id) references app.deal (tenant_id, id)
);
alter table app.deal_split enable row level security;
alter table app.deal_split force row level security;
create policy own_tenant on app.deal_split
  using (tenant_id = app.tenant()) with check (tenant_id = app.tenant());
```

A function in the database lists every table that breaks a rule. The check of each change fails when the list isn’t empty.

## Rules that the database keeps itself

Most programs keep such rules only in their code. Here a mistake in the code can’t break them.

| Rule | What the database says |
| --- | --- |
| The shares of a split deal add up to one | “The shares of this deal add up to 0.9, not to 1” |
| An offer that was sent never changes | “Make a new version” |
| An offer that was withdrawn can’t be signed | “This offer was withdrawn, replaced or is out of date, so it can’t be signed” |
| An addition ends with its contract | “An addition ends on the same day as the contract” |
| A free WhatsApp reply is possible for 24 hours | “Use an approved template” |
| No message leaves without a look at the consent | Refused |
| Our support team gets at most 24 hours | Refused |
| A restore needs the yes of a second person | Refused |
| A chain of automations ends after 10 rounds | Refused |
| The log can only grow | “The audit log can only be added to” |

## Custom fields and own kinds of record

A new field is a new row in the table of fields. The database itself doesn’t change, so an admin can add a field while everybody works.

- The values of custom fields stand in one column of the record, as JSON.
- A field that people filter or sort by is stored a second time in `field_value`, as text, number or date. There it has a fast index.
- All own kinds of record share one table, `custom_record`, which is split into 16 parts.
- A field can’t be deleted while an automation, a report or a form uses it. The table `used_by` knows all of them.

Starting limits are 500 fields for each kind of record, 25 of them for filters, and 200 own kinds of record. These are our own choices, and each one is a setting.

## Who sees which record

Three questions decide. What may the role do? Which fields may it see? Which records can the person reach?

A person reaches a record as its owner or as the manager of its owner. Teams, territories and sharing rules open more records, and a single record can be shared by hand. All of this is worked out ahead and kept in two small tables, `access_group` and `record_access`. When something changes, they are up to date within five seconds, and access that is lost goes first.

The filter is always inside the query. That way pages, counts and totals are right without a second look. The program builds the query in one of three ways:

| When | Way |
| --- | --- |
| The person sees the records of up to 100 people | One short list for each owner, then merged |
| The filter uses a custom field, and up to 500 owners | The matches first, then the rows |
| Everybody else | One query in the order of the list, with the permission inside |

Measured with 10 million contacts and 5,000 people on a small server. The numbers are milliseconds, and 95 of 100 calls were at least this fast.

| What was asked | One person | Manager of 9 | Of 90 | Of 1,000 | Head of 5,000 |
| --- | --- | --- | --- | --- | --- |
| The newest 50 contacts | 4 | 7 | 39 | 30 | 29 |
| The newest 50 in one country | 3 | 19 | 104 | 38 | 30 |
| The first 50 by name | 4 | 19 | 86 | 37 | 35 |
| A range of a custom number field | 18 | 25 | 126 | 211 | 110 |
| Search for a rare name | 5 | 7 | 6 | 55 | 43 |
| Search for “anna” | 3 | 24 | 139 | 48 | 23 |
| All deals by stage and currency | 2 | 4 | 15 | 93 | 294 |

The target is one second for a list and three seconds for totals.

## Totals, search and history

- **Totals** are kept while saving. Each change of a deal also changes a small table with the sums of its owner. Shared deals and amounts with a label such as “confidential” are added for each viewer.
- **Search** is a function inside the database. It looks through titles, email addresses and texts, and gives back only what this person may open.
- **Counts** stop at 10,000. The list then says “more than 10,000”.
- **History** is kept for each stage of a deal and for each field that an admin marks. A snapshot each night keeps the pipeline with its exchange rates. So a report for a past day always shows the same number.
- **The recycle bin** keeps deleted records for 30 days. A merge leaves the old ID as a signpost and can be undone for 30 days.

## Where personal data sits

| What a table can hold | Tables | When a person is deleted |
| --- | --- | --- |
| Nothing about a person | 132 | Nothing to do |
| Only the ID of a person | 33 | The ID stays and leads nowhere |
| Names, addresses, phone numbers | 15 | Emptied |
| Free text that may name somebody | 30 | Searched for the full name, each address and each number |
| Locked values and fingerprints | 4 | The key is destroyed, so nobody can read them |

A test puts one person into every text of all these tables, deletes the person, and looks again. Nothing was left. First names and nicknames alone can’t be found this way, so the agent reads the person’s own timeline and proposes what else has to go. A person says yes.

## One tool copies a customer

The same code reads one customer out of the database and writes it into another one. Four things use it.

| Use | What is special |
| --- | --- |
| Restore one customer to a chosen moment | People who were deleted since then are deleted again. Nobody else notices |
| Move a customer to a database of its own | The map of customers points to the new place at the end |
| A test copy | Names, addresses and texts are always masked |
| A full export | The customer can leave with everything |

## How large it gets

| Table | Rows | Size with indexes |
| --- | --- | --- |
| Contacts | 10 million | 4.6 GB |
| One custom field for filters | 10 million | 2.2 GB |
| Search | 10 million | 5.0 GB |
| Proof of one change: run, log and event | 1 | 1.4 KB |

Six tables grow without end: the runs of actions, the log, the events, the history of fields, the calls to the AI model and the steps of the agent. Each night, a job moves rows older than three months into sealed files, where a search by record and by day still finds them. At full size, the proof of all changes fills about 19 GB a day, by our estimate.
