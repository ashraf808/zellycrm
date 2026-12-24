# Threat model

This draft was made before the building starts. Task 0.6 begins with it. Each threat names what stops it, the test or the task that proves it, and what is left. The list comes from `plan/threats.json`, and `scripts/architecture.mjs` checks that each test and task exists.

**What we protect:** the data of each customer, the messages that go out in its name, its prices and contracts, and the log.

**Who could attack:** somebody outside, a person at one customer who wants more than they may see, the staff of a connected company, our own staff, a building agent that makes a mistake, and a text that tells the agent what to do.

**Where trust ends:** at every request that comes in, at every text from outside the customer's company, at every connected system, and at the AI model. Whatever comes over one of these borders is checked by plain code.

The numbers ASI01 to ASI10 are from the [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/), a public list of risks for AI agents.

<!-- made by scripts/architecture.mjs -->

## Customers stay apart

| | What could go wrong | What stops it | Proof | What is left | OWASP |
| --- | --- | --- | --- | --- | --- |
| T1 | A mistake in the code shows one customer the data of another | The database itself locks each of the 214 tables to one customer, also for the owner of the table. The customer is set again for each transaction and is gone when it ends. A function lists each table that breaks a rule, and stops the release | Tested: `isolation: tenant A can`; `isolation: without a tenant nobody sees anything`; `design/database: customer A can`; `design/database: no table breaks a rule`; `design/database: a table that breaks the rules is caught`; tasks 1.1 | A fault in PostgreSQL itself. A customer that can't accept this gets a database of its own |  |
| T2 | What one customer's sales teach the product becomes visible to another | Shared learning is off until a customer turns it on. It takes only numbers, and only when at least five customers are in them | Tested in part: `growth: shared learning needs five customers`; `design/database: the other limits hold`; tasks G.16 | A very small market with five customers that know each other |  |
| T3 | One customer's load slows everybody down | Limits for each customer on calls, jobs, exports and agent runs. Queues are shared out fairly, so a large job waits and a small one goes on | Not tested yet: tasks 15.9, 16.1 | A few seconds of delay while the limits take hold |  |

## People and permissions

| | What could go wrong | What stops it | Proof | What is left | OWASP |
| --- | --- | --- | --- | --- | --- |
| T4 | A person sees a record, a count or a total that they may not open | One permission service for screens, search, reports, exports and the agent. The filter is inside the query, so counts and pages are right | Tested in part: `design/lists: every way of building a list`; `design/lists: the total of every person`; `design/lists: search finds only`; tasks 1.3, 2.11 | A sum over very few records can still give a hint about one of them. Labels close this for amounts that are marked |  |
| T5 | Somebody lost access, and still sees the data in a running conversation, a saved view or an open link | Access is worked out again within 5 seconds and checked again at every step of a run. Links to files end after five minutes | Not tested yet: tasks 1.3, 5.9 | What was read or downloaded before | ASI03 |
| T6 | A program guesses the numbers of records that it may not see | Each record in a call is checked for this person. "Not there" and "not allowed" get the same answer. IDs are long and random | Tested in part: `action: nobody changes a record they can`; tasks 1.3, 14.1 | Nothing that we know of |  |
| T7 | A price, a discount or a text is changed after the yes | The yes belongs to exactly one request, and to the values that were shown. An offer that was sent can't change in the database | Tested: `action: level 1 suggests, level 2 asks`; `hard-rules: after an edit, only the approvals`; `design/database: an offer that was sent`; `what-if: after a yes`; tasks 1.4, 10.4 | Nothing that we know of | ASI09 |

## Sign-in and keys

| | What could go wrong | What stops it | Proof | What is left | OWASP |
| --- | --- | --- | --- | --- | --- |
| T8 | A password, a session or a key is stolen | Passkeys, and the customer's own sign-in system. Short sessions, allowed networks, and one button that ends a session. Keys for programs end by themselves and are shown only once. Personal data and keys are locked with a key of each customer | Tested in part: `seal: personal values open with the key`; tasks 1.9, 1.13, 14.1 | An open laptop. Sessions end after a time without use, and restricted actions ask for the passkey again | ASI03 |
| T9 | Somebody claims the web domain of another company and takes over its sign-in | A domain counts only after an entry in its DNS proves it. One domain belongs to one customer | Not tested yet: tasks 1.9 | A company that loses control of its own domain |  |
| T10 | A key lands in the code or in a log | A scan before each commit and in every check. Logs hold IDs, never names, texts or keys. Keys live in a vault and change by themselves | Not tested yet: tasks 0.4, 1.16 | Nothing that we know of |  |

## The agent

| | What could go wrong | What stops it | Proof | What is left | OWASP |
| --- | --- | --- | --- | --- | --- |
| T11 | An email, a web page or a file gives the agent an order | Outside text is marked as information in every step. After a run has read any of it, everything that goes out needs a yes. The agent has no more rights than its person | Tested in part: `policy: the safety rules hold in all`; `action: an agent never gets more access`; tasks 5.6, 7.7 | A wrong sentence in a summary. The yes shows the change itself, not the words of the agent | ASI01 |
| T12 | The agent sends data out in a hidden way, such as inside the address of a picture | Every request that leaves is checked against a list of allowed addresses, and so is every link in a text. Pictures in emails are loaded through our own server | Tested in part: `policy: tricks with addresses`; tasks 5.6, 14.8 | An allowed address that is taken over | ASI01, ASI02 |
| T13 | The agent uses the right action in the wrong way, such as changing thousands of records | A dry run before each change. At most 50 records in one run without asking. A batch needs a yes after a person has checked 300 changes, or all if there are fewer. Undo | Tested: `action: after 50 records in one run`; `action: undo puts the old value back`; `autonomy: what a clean sample really proves`; tasks 1.4, 4.3, 5.2 | Fifty wrong changes, which can be undone | ASI02 |
| T14 | The agent gets more rights than the person it works for | It always acts for one person, and the permission service is asked about that person. It has no key to the database | Tested: `action: an agent never gets more access`; `what-if: an agent may try at level 1`; tasks 1.4, 5.2 | Nothing that we know of | ASI03 |
| T15 | A model, a package or a tool from outside is poisoned | Fixed versions with checksums, and a wait of seven days before a new one. A list of all parts for each release, and signed images. Tools of other makers only after an admin has added them, with their text frozen. A new model has to pass the whole test set first | Not tested yet: tasks 0.3, 5.12, 7.10 | An attack that nobody has found after seven days | ASI04 |
| T16 | The agent is led to run code | It has no command line and can't run code. Formulas, filters and automations are data, read by a small interpreter that can't reach files or the network | Tested in part: `design/lists: a list never takes text`; tasks 5.3, 14.5 | Nothing that we know of | ASI05 |
| T17 | A false fact gets into the agent's memory and works there for months | Each memory has a source, a date, a record and an end date. What comes from outside is only proposed, and a person accepts it. People can read and delete all of it | Not tested yet: tasks 5.7, 14.8 | A person who accepts a false fact | ASI06 |
| T18 | One agent passes a wrong order on to another | Agents don't talk to each other. A specialist gets a job with fixed fields from the plan, and works under the same person and the same limits. Agents of other companies come in only through the public interfaces, with a key of one person | Not tested yet: tasks 5.4, 14.2 | Nothing that we know of | ASI07, ASI03 |
| T19 | One mistake runs on through automations, agents and connections | A chain ends after 10 rounds, and the database enforces it. Three failures in a row pause an automation. The caretaker compares each hour with the usual one and stops what stands out | Tested in part: `design/database: the other limits hold`; `care: the same repair three times`; tasks 14.5, G.10 | What happened before the stop. Each change has an undo | ASI08 |
| T20 | People say yes without looking, because the agent is usually right | The card shows old and new values, not a summary. A batch needs a real sample. The confirmation comes from the saved record, never from the model. Admins see how many requests got a yes within two seconds | Tested in part: `action: when the saved record is different`; `action: the dry run shows the change`; tasks 4.1, 4.3, 5.5 | A tired person. This is why the level of each kind of work rests on checked samples | ASI09 |
| T21 | An agent goes on although it was stopped, or works against its job | A stop applies within 5 seconds, because every step asks first. A kind of work loses its level after mistakes. A breach of a safety rule sends it to level 1 at once | Tested in part: `action: an agent that is switched off`; `autonomy: a breach goes straight to level 1`; tasks 5.2, 5.10 | Nothing that we know of | ASI10 |

## Other systems and the public side

| | What could go wrong | What stops it | Proof | What is left | OWASP |
| --- | --- | --- | --- | --- | --- |
| T22 | Our server is made to call an address inside our own network | Only addresses on a list. The name is looked up once, private networks are refused, and redirects are checked again | Tested in part: `policy: tricks with addresses`; tasks 14.1, 14.8 | Nothing that we know of |  |
| T23 | Somebody sends us a false message in the name of a connected system | Each message is checked for its signature and its time. A message only triggers a new look into the other system. Its own content is not believed | Not tested yet: tasks 3.1, 10.3, 14.1 | A system that is itself taken over |  |
| T24 | A form, a chat or the portal is flooded, or used to find out who is a customer | Limits for each address and each form. The same answer for known and unknown people. A check against robots when the numbers rise | Not tested yet: tasks 12.5, 13.4 | Some false leads, which are easy to delete together |  |
| T25 | A file or a text carries harmful code to the person who opens it | Each file is scanned first, and comes from a web address of its own. Text is always shown as text, and the browser runs only our own scripts | Not tested yet: tasks 2.3, 16.2 | A new virus that no scanner knows |  |
| T26 | Our product is used to send spam or false offers | A new customer is checked against sanctions lists and starts with small limits. Mail leaves only from a domain with the right entries. Complaints stop a mailing by themselves | Not tested yet: tasks 7.13, 13.3 | Nothing that we know of |  |
| T27 | Somebody is written to or called although they said no, or at a forbidden time | The database refuses to send without a look at the consent. The strictest rule applies to an unknown country | Tested in part: `design/database: nothing leaves without`; tasks 6.4, 14.9 | A no that was given only by phone and never written down |  |

## Our own side

| | What could go wrong | What stops it | Proof | What is left | OWASP |
| --- | --- | --- | --- | --- | --- |
| T28 | An agent that builds the product leaves a weak spot, or makes a rule softer | A second session tries to break each change. Scans on every change, with planted mistakes to test the scans. An outside firm attacks the product. Hard rules, threats and risks can only get stronger | Tested in part: `scripts/loop: the agent can't change a protected file`; `scripts/loop: an agent may change the lists of the design`; `scripts/architecture: an agent may add to the design`; tasks 7.10, 16.2, C.6 | What nobody finds. A reward for people who report a weak spot helps |  |
| T29 | Our own staff looks at customer data | Nobody sees anything before the customer says yes, and never for longer than 24 hours. Every step is in the log that the customer can read | Tested in part: `design/database: the other limits hold`; tasks 1.12 | Nothing that we know of |  |
| T30 | Somebody changes the log to hide what they did | The app can only add to the log. Each entry is linked to the one before it, so a gap or a change shows. The links are also kept in a second account | Tested in part: `seal: the audit log can only grow`; tasks 1.8, 15.6 | Nothing that we know of |  |
| T31 | An attacker or a mistake deletes everything | Copies in a second account that can't be deleted for 35 days. A restore is practised, and needs the yes of two people | Tested in part: `design/database: the other limits hold`; tasks 1.15, 7.11 | At most 5 minutes of work |  |

## Data that must stay or go

| | What could go wrong | What stops it | Proof | What is left | OWASP |
| --- | --- | --- | --- | --- | --- |
| T32 | A deleted person comes back, out of a backup, an index or a connected system | A map says for each table whether it can hold personal data. After each restore, everybody on the list of deleted people is deleted again. Each connected system is asked, and read back | Tested in part: `design/database: a deleted person is gone`; `design/database: a deletion waits`; tasks 1.14, 15.3 | First names and nicknames in free text. The agent looks for them, and a person says yes |  |
| T33 | Data that is under a legal hold is deleted | A hold stops every way of deleting | Tested in part: `design/database: a deletion waits`; tasks 1.14 | Nothing that we know of |  |
| T34 | Personal data leaves its region | Database, files, search, backups, logs and calls to the model stay in the home region. Only the name of the customer and its region are kept in one list for the world | Not tested yet: tasks 1.2, 5.1 | What the customer itself sends to another country |  |

<!-- end -->
