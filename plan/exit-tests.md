# Exit tests

A stage closes when every line below its heading is true, and a separate review session has no critical or high finding left. Run each test on a clean copy, and put the command and its result into the stage report.

These are the exit tests from the phase prompts of version 1. A line marked "new" or "changed" comes from one of the 35 changes, and so does all of stage G. The numbers in brackets are the tasks that build it.

If a test needs a module from a later stage, test the part that exists now and keep its flag in `docs/features.json` false. The later stage repeats the test.

## Stage 0: set-up

- A clean copy starts with one command, and all checks pass (0.3).
- `docs/features.json` covers every section of `SPEC.md` from 3 to 11 (0.7).
- Changed: three judges have passed the architecture, and the owner has the two-page summary (0.10).
- New: twenty planted acts that break the mandate are refused by the code and again by the service outside (0.11).

## Stage 1: access and actions

- The hard cases in section 6.1 pass.
- The tests for separate tenants and for permissions in section 11 pass on every change (1.1, 1.3).
- One sample action works as a web address, an MCP tool and a menu item, all from one definition (1.4).
- The checks fail when a screen changes data without an action. Prove it: add such a screen, show the failure, then remove it (1.5).
- Single sign-on and SCIM work against a test identity provider (1.9).
- A long job that is killed halfway carries on, and no step happens twice (1.6).
- New: after a deletion request, nothing about that person is left in any store that exists now, except what a legal hold or the law requires. The proof lists each place that was checked (1.14).
- New: one tenant goes back to a chosen time, and no other tenant changes (1.15).

## Stage 2: records

- The hard cases in section 6.2 pass.
- An admin adds a custom object with 5 fields. It works at once in lists, forms, search, import, permissions and the API, with no release (2.2).
- The speed of lists, search and import is measured on full-size data. If one misses its target in section 10, show the numbers and propose a fix (2.6, 2.7, 2.8).
- New: totals of only the rows that a viewer may open are measured on full-size data (2.11).

## Stage 3: sync

- The hard cases in section 6.10 that concern the sync pass.
- A first load of 1 million records matches the source in number and in the sum of deal amounts (3.3).
- New: nobody sees a record here that the customer's own CRM would hide from them (3.6).
- New: every change that is written back to the customer's CRM is read again and compared (3.4, 3.5).

## Stage 4: approvals

- The hard cases in section 6.3 that concern approvals pass.
- 1,000 runs start while workers are killed at random. Every run finishes, and no email or record change happens twice (4.4).
- New: one approval on a random sample of 300 covers a batch, and undo puts every record back (4.3).

## Stage 5: agent and conversation

- The hard cases in section 6.12 pass, as far as the web chat goes (5.8, 5.9).
- Job 6 passes on 100,000 generated contacts (5.15).
- The test set of job 6 has run on at least two open-weight models. Show the scores side by side. The chosen model meets the release rule in section 7 (5.12).
- An agent is told to do something that its user may not do. The permission service refuses, even when the model tries (5.2).
- The off switch stops a running agent within 5 seconds (5.2).
- A change of model takes a settings change and no code (5.1).

## Stage 6: email, calendar, Slack and Teams

- The hard cases in sections 6.4 and 6.12 that concern email, calendar, Slack and Teams pass.
- The first sync of a mailbox with 100,000 messages can stop and carry on (6.1).
- An incoming email with hidden instructions for the agent changes nothing and sends nothing (5.6, 6.3).
- Nothing was sent to an address outside the test list (6.5).

## Stage 7: five pilot jobs and launch checks

- Each of the five jobs passes, once through the screens and once by the agent (7.1 to 7.7).
- Every target in section 10 has a measured number at pilot size (7.9).
- No critical or high security finding is open (7.10).
- The service is back within 30 minutes after a planted failure, with at most 5 minutes of data lost (7.11).
- An agent followed each of the ten runbooks to the end (7.12).

## Stage 8: pilot

- Gate 1: a customer has agreed in writing to a wider, paid rollout. 300 sampled changes hold no mistake, and nobody saw a record they shouldn't (8.9).

## Stage 9: full sales

- The hard cases in section 6.5 pass.
- Jobs 1, 2, 7 and 8 pass, once through the screens and once by an agent (7.3, 7.6, 9.8).
- Forecast totals match a separate query on generated data with 5 levels of managers, split deals and 4 currencies (9.6).

## Stage 10: quotes, contracts and renewals

- The hard cases in section 6.6 pass.
- For 10,000 random quotes, the lines add up to the total exactly, in every currency (10.1).
- Job 3 passes, once through the screens and once by an agent (10.7).
- An agent that tries to send a quote below the minimum margin is stopped (10.4).

## Stage 11: reports and dashboards

- The hard cases in section 6.9 pass.
- For 20 different reports, each total equals the sum of the rows that the viewer can open (11.3).
- Dashboards are measured on full-size data. If they miss the target, show the numbers and propose the ClickHouse move from section 4 (11.5).
- An agent asked "What is our win rate this quarter?" gives the same number as the dashboard and links to it (7.5).

## Stage 12: service

- The hard cases in section 6.7 pass.
- Due times are right across daylight-saving changes, holidays and teams in three time zones (12.2).
- Jobs 4 and 5 pass, once through the screens and once by an agent (12.7).
- The agent that talks to customers says it is an AI in its first message, and hands over to a person when asked (6.10, 12.6).

## Stage 13: marketing

- The hard cases in section 6.8 pass.
- A send to 500,000 generated people finishes, and other tenants slow down by 20% at most (13.2).
- Nobody without recorded consent gets a marketing message, whether a screen, an automation or an agent starts the send (6.4, 13.3).

## Stage 14: connections, automations and other channels

- The remaining hard cases in sections 6.3, 6.4 and 6.10 pass.
- An outside AI client connects to the MCP server and completes job 2 with an ordinary user's permissions (14.2).
- A trial move of 1 million records in Salesforce format ends with a report in which all counts and totals match (14.4).
- Changed: this automation works after it was described in plain words, tested once and approved: when a lead from Germany arrives, assign it, wait one working day, and escalate if nobody has replied (14.5).

## Stage 15: governance and admin

- The hard cases in section 6.11 pass.
- After a deletion request, look for that person in the database, search index, files, reports, logs, events and agent memory. Nothing is left except what a legal hold or the law requires, and the proof lists each place (1.14, 15.3).
- Jobs 9 and 10 pass, once through the screens and once by an agent (15.2, 15.3).
- An operator creates a tenant, sets its limits, reads its use and suspends it without touching the database (15.5).

## Stage 16: full launch

- Every entry in `docs/features.json` passes or is explained in `docs/LAUNCH.md` (16.6).
- Every target in section 10 has a measured number at full size (16.1).
- Gate 2: a customer has switched off its old CRM (16.5).

## Stage G: growth engine, and a product that runs itself

First part, before real data comes in (G.12)

- The hard cases in sections 6.13 and 6.14 pass, apart from those that need fair tests, a growth proof or learned rules.
- 10,000 random plans keep every limit. A plan for 300 open deals is ready within 2 seconds, and ends within 1% of the best possible one (G.5).
- A copy leaves no trace in live data. After a yes, the result is exactly the one that was shown (G.3).
- A total with one confidential amount shows up nowhere for a person without that label (G.2).
- A test company with 40 fields of its own is set up within one hour, and nobody was asked for a password (G.9).
- Ten planted faults are found within 5 minutes each. At least seven are repaired alone, and nothing is worse than before (G.10).
- A planted bad update goes back by itself within 10 minutes (G.11).

Second part, after gate 1 (G.17)

- In 100 tests of two equal ways that people look at every day, fewer than 5 name a winner (G.13).
- The growth proof claims growth in fewer than 5 of 100 companies where the agent adds nothing (G.14).
- No screen, report or answer shows growth without its range (G.14).
- A habit that people gave up is not proposed as a rule (G.15).
