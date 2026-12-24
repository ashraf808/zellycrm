# What the database can do

Measured on 24 December 2026 with PostgreSQL 18.7 on 2 processor cores and 7 GB of memory. One customer with 10 million contacts, 1 million deals and 5,000 people. A real server is larger, so these are careful numbers. Repeat them on the test environment in tasks 2.6, 2.7 and 2.11.

Each cell shows the middle time and the time that 95 of 100 calls stay under, in milliseconds. The columns stand for the people who ask: somebody who sees only their own records, a manager of 9, of 90 and of 1,000, and the head of all 5,000.

| What was asked | One person | 9 | 90 | 1,000 | 5,000 |
| --- | --- | --- | --- | --- | --- |
| The newest 50 contacts | 1 / 4 | 7 / 7 | 5 / 39 | 26 / 30 | 24 / 29 |
| The newest 50 in one country | 2 / 3 | 15 / 19 | 27 / 104 | 29 / 38 | 25 / 30 |
| The first 50 by name | 2 / 4 | 13 / 19 | 4 / 86 | 28 / 37 | 24 / 35 |
| A range of a custom number field, newest first | 14 / 18 | 21 / 25 | 90 / 126 | 154 / 211 | 100 / 110 |
| Search for a rare name | 1 / 5 | 6 / 7 | 5 / 6 | 52 / 55 | 24 / 43 |
| Search for "anna" | 1 / 3 | 21 / 24 | 4 / 139 | 46 / 48 | 21 / 23 |
| All deals by stage and currency | 1 / 2 | 3 / 4 | 14 / 15 | 88 / 93 | 243 / 294 |

The slowest one needs 294 ms. The targets are 1 second for a list and 3 seconds for totals.

## What we learned

1. **One query for everybody doesn't work.** The usual query, "owner is one of these people or the record is shared", took up to 14.7 seconds for people with few records. So `src/access/lists.ts` builds the query in one of three ways. It depends on how many people somebody sees, and on whether a custom field is part of the filter.
2. **The lock turns some indexes off.** Under row-level security, PostgreSQL uses an index only for comparisons that can't leak a value. That holds for numbers of the types int and float8, text, dates, times and IDs. It doesn't hold for numeric, JSON, `ilike` and text search. So numbers in custom fields are saved as float8 as well, and the search has a function of its own (`app.search`). Without it, one search took 7 to 9 seconds.
3. **Compare lists with each other, never row by row.** The search for shared records inside 50,000 matches took 2.1 seconds, and 12 ms after the change to `intersect`.
4. **Totals are kept while saving.** Triggers add each change to `app.deal_total`. Shared deals and amounts with a label are added for each viewer. For 10 of 10 viewers the total equalled the sum of the rows they may open.
5. **A count stops at 10,000.** The list says "more than 10,000". That took at most 25 ms. An exact count for the head of all people took 1.7 seconds.

## Changes

The real action layer saved 279 changes a second with one caller, and 669 with eight. Eight callers got 95 of 100 answers within 18 ms, with 32 callers it was 71 ms. Each change writes about 1.4 KB of proof: the run, the entry in the log and the event.

Twelve copies of one request arrived at the same moment. One of them did the work, and eleven got the same answer. The door for reading (`src/core/ask.ts`) adds 0.4 ms in the middle, and it stopped a question that ran too long after 202 ms, with a limit of 200.

## Sizes

| Table | Rows | Data | Indexes |
| --- | --- | --- | --- |
| `contact` | 10 million | 1.6 GB | 2.9 GB |
| `field_value`, one custom field | 10 million | 0.8 GB | 1.4 GB |
| `search_entry` | 10 million | 1.6 GB | 3.4 GB |
| `deal` | 1 million | 0.2 GB | 0.2 GB |
