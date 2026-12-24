# Security

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Plain code guards every border. A person, a program, an outside text or the model itself can ask for anything, but only code decides what happens. This tab lists 34 ways in which things could go wrong, what stops each one, and how we know.

*Diagram: Whatever crosses a border is checked by plain code (The borders of the product and what is checked at each one)*

- Not trusted
- People, programs: every request
- Other agents: every tool call
- Other systems: every message
- Outside texts: emails, pages, files
- The AI model: every answer
- Way in: Who is it? For which customer? Is the signature right, and is it new? How many calls are still allowed? Is the text marked as from outside?
- The program: 20 modules and the agent No key to the database for the agent
- Action layer: May this person? What would change? Is a yes needed? Is it saved?
- Way out: Is this address on the list? Is there a consent? Is it the right time?
- Data: locked for each customer
- Outside: only what was allowed
- Blue: plain code that checks. The model can ask, but it never decides.

## Who is it, and may they?

- **People** sign in with the system of their own company, or with a passkey. The program never sees a password.
- **Programs** use a key that is shown once, ends by itself, and can be tied to certain networks.
- **Our agent** has an identity of its own, but always acts for one person. It can do what both of them may do, and never more.
- **Our support team** gets in only after the customer’s yes, and for at most 24 hours.
- **A session** ends after a time without use. Actions with a high risk ask for the passkey again.

## Keys

| Key | What it locks | Who can destroy it |
| --- | --- | --- |
| Main key of the region | The keys of the customers. It never leaves the vault of the cloud | Nobody alone |
| Key of a customer | Sign-ins to connected systems, texts that went to the model, copies, sealed files | We, when a customer leaves. The customer, when it holds its own key |
| Key of a person in the log | Names and addresses of this person in the log | The program, when the person has to be deleted |

Keys change by themselves every 90 days, and old data is locked again in the background. All data is also encrypted on the disks and on every line.

## The 34 threats

“Tested” means that tests in the agents’ folder try all of it today, on made-up data. “In part” means that they try some of it. The numbers name the tasks of the execution plan that build and test the rest. The codes from ASI01 to ASI10 come from the [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/), a public list of risks for AI agents. The plan covers all ten.

### Customers stay apart

| What could go wrong | What stops it | How we know | What is left |
| --- | --- | --- | --- |
| A mistake in the code shows one customer the data of another | The database itself locks each of the 214 tables to one customer, also for the owner of the table. The customer is set again for each transaction and is gone when it ends. A function lists each table that breaks a rule, and stops the release | Tested | A fault in PostgreSQL itself. A customer that can’t accept this gets a database of its own |
| What one customer’s sales teach the product becomes visible to another | Shared learning is off until a customer turns it on. It takes only numbers, and only when at least five customers are in them | In part. Task G.16 | A very small market with five customers that know each other |
| One customer’s load slows everybody down | Limits for each customer on calls, jobs, exports and agent runs. Queues are shared out fairly, so a large job waits and a small one goes on | Task 15.9, 16.1 | A few seconds of delay while the limits take hold |

### People and permissions

| What could go wrong | What stops it | How we know | What is left |
| --- | --- | --- | --- |
| A person sees a record, a count or a total that they may not open | One permission service for screens, search, reports, exports and the agent. The filter is inside the query, so counts and pages are right | In part. Task 1.3, 2.11 | A sum over very few records can still give a hint about one of them. Labels close this for amounts that are marked |
| Somebody lost access, and still sees the data in a running conversation, a saved view or an open link | Access is worked out again within 5 seconds and checked again at every step of a run. Links to files end after five minutes | Task 1.3, 5.9 (ASI03) | What was read or downloaded before |
| A program guesses the numbers of records that it may not see | Each record in a call is checked for this person. “Not there” and “not allowed” get the same answer. IDs are long and random | In part. Task 1.3, 14.1 | Nothing that we know of |
| A price, a discount or a text is changed after the yes | The yes belongs to exactly one request, and to the values that were shown. An offer that was sent can’t change in the database | Tested (ASI09) | Nothing that we know of |

### Sign-in and keys

| What could go wrong | What stops it | How we know | What is left |
| --- | --- | --- | --- |
| A password, a session or a key is stolen | Passkeys, and the customer’s own sign-in system. Short sessions, allowed networks, and one button that ends a session. Keys for programs end by themselves and are shown only once. Personal data and keys are locked with a key of each customer | In part. Task 1.9, 1.13, 14.1 (ASI03) | An open laptop. Sessions end after a time without use, and restricted actions ask for the passkey again |
| Somebody claims the web domain of another company and takes over its sign-in | A domain counts only after an entry in its DNS proves it. One domain belongs to one customer | Task 1.9 | A company that loses control of its own domain |
| A key lands in the code or in a log | A scan before each commit and in every check. Logs hold IDs, never names, texts or keys. Keys live in a vault and change by themselves | Task 0.4, 1.16 | Nothing that we know of |

### The agent

| What could go wrong | What stops it | How we know | What is left |
| --- | --- | --- | --- |
| An email, a web page or a file gives the agent an order | Outside text is marked as information in every step. After a run has read any of it, everything that goes out needs a yes. The agent has no more rights than its person | In part. Task 5.6, 7.7 (ASI01) | A wrong sentence in a summary. The yes shows the change itself, not the words of the agent |
| The agent sends data out in a hidden way, such as inside the address of a picture | Every request that leaves is checked against a list of allowed addresses, and so is every link in a text. Pictures in emails are loaded through our own server | In part. Task 5.6, 14.8 (ASI01, ASI02) | An allowed address that is taken over |
| The agent uses the right action in the wrong way, such as changing thousands of records | A dry run before each change. At most 50 records in one run without asking. A batch needs a yes after a person has checked 300 changes, or all if there are fewer. Undo | Tested (ASI02) | Fifty wrong changes, which can be undone |
| The agent gets more rights than the person it works for | It always acts for one person, and the permission service is asked about that person. It has no key to the database | Tested (ASI03) | Nothing that we know of |
| A model, a package or a tool from outside is poisoned | Fixed versions with checksums, and a wait of seven days before a new one. A list of all parts for each release, and signed images. Tools of other makers only after an admin has added them, with their text frozen. A new model has to pass the whole test set first | Task 0.3, 5.12, 7.10 (ASI04) | An attack that nobody has found after seven days |
| The agent is led to run code | It has no command line and can’t run code. Formulas, filters and automations are data, read by a small interpreter that can’t reach files or the network | In part. Task 5.3, 14.5 (ASI05) | Nothing that we know of |
| A false fact gets into the agent’s memory and works there for months | Each memory has a source, a date, a record and an end date. What comes from outside is only proposed, and a person accepts it. People can read and delete all of it | Task 5.7, 14.8 (ASI06) | A person who accepts a false fact |
| One agent passes a wrong order on to another | Agents don’t talk to each other. A specialist gets a job with fixed fields from the plan, and works under the same person and the same limits. Agents of other companies come in only through the public interfaces, with a key of one person | Task 5.4, 14.2 (ASI07, ASI03) | Nothing that we know of |
| One mistake runs on through automations, agents and connections | A chain ends after 10 rounds, and the database enforces it. Three failures in a row pause an automation. The caretaker compares each hour with the usual one and stops what stands out | In part. Task 14.5, G.10 (ASI08) | What happened before the stop. Each change has an undo |
| People say yes without looking, because the agent is usually right | The card shows old and new values, not a summary. A batch needs a real sample. The confirmation comes from the saved record, never from the model. Admins see how many requests got a yes within two seconds | In part. Task 4.1, 4.3, 5.5 (ASI09) | A tired person. This is why the level of each kind of work rests on checked samples |
| An agent goes on although it was stopped, or works against its job | A stop applies within 5 seconds, because every step asks first. A kind of work loses its level after mistakes. A breach of a safety rule sends it to level 1 at once | In part. Task 5.2, 5.10 (ASI10) | Nothing that we know of |

### Other systems and the public side

| What could go wrong | What stops it | How we know | What is left |
| --- | --- | --- | --- |
| Our server is made to call an address inside our own network | Only addresses on a list. The name is looked up once, private networks are refused, and redirects are checked again | In part. Task 14.1, 14.8 | Nothing that we know of |
| Somebody sends us a false message in the name of a connected system | Each message is checked for its signature and its time. A message only triggers a new look into the other system. Its own content is not believed | Task 3.1, 10.3, 14.1 | A system that is itself taken over |
| A form, a chat or the portal is flooded, or used to find out who is a customer | Limits for each address and each form. The same answer for known and unknown people. A check against robots when the numbers rise | Task 12.5, 13.4 | Some false leads, which are easy to delete together |
| A file or a text carries harmful code to the person who opens it | Each file is scanned first, and comes from a web address of its own. Text is always shown as text, and the browser runs only our own scripts | Task 2.3, 16.2 | A new virus that no scanner knows |
| Our product is used to send spam or false offers | A new customer is checked against sanctions lists and starts with small limits. Mail leaves only from a domain with the right entries. Complaints stop a mailing by themselves | Task 7.13, 13.3 | Nothing that we know of |
| Somebody is written to or called although they said no, or at a forbidden time | The database refuses to send without a look at the consent. The strictest rule applies to an unknown country | In part. Task 6.4, 14.9 | A no that was given only by phone and never written down |

### Our own side

| What could go wrong | What stops it | How we know | What is left |
| --- | --- | --- | --- |
| An agent that builds the product leaves a weak spot, or makes a rule softer | A second session tries to break each change. Scans on every change, with planted mistakes to test the scans. An outside firm attacks the product. Hard rules, threats and risks can only get stronger | In part. Task 7.10, 16.2, C.6 | What nobody finds. A reward for people who report a weak spot helps |
| Our own staff looks at customer data | Nobody sees anything before the customer says yes, and never for longer than 24 hours. Every step is in the log that the customer can read | In part. Task 1.12 | Nothing that we know of |
| Somebody changes the log to hide what they did | The app can only add to the log. Each entry is linked to the one before it, so a gap or a change shows. The links are also kept in a second account | In part. Task 1.8, 15.6 | Nothing that we know of |
| An attacker or a mistake deletes everything | Copies in a second account that can’t be deleted for 35 days. A restore is practised, and needs the yes of two people | In part. Task 1.15, 7.11 | At most 5 minutes of work |

### Data that must stay or go

| What could go wrong | What stops it | How we know | What is left |
| --- | --- | --- | --- |
| A deleted person comes back, out of a backup, an index or a connected system | A map says for each table whether it can hold personal data. After each restore, everybody on the list of deleted people is deleted again. Each connected system is asked, and read back | In part. Task 1.14, 15.3 | First names and nicknames in free text. The agent looks for them, and a person says yes |
| Data that is under a legal hold is deleted | A hold stops every way of deleting | In part. Task 1.14 | Nothing that we know of |
| Personal data leaves its region | Database, files, search, backups, logs and calls to the model stay in the home region. Only the name of the customer and its region are kept in one list for the world | Task 1.2, 5.1 | What the customer itself sends to another country |

## What outsiders check

Agents build this product, so agents alone don’t judge it. A second agent attacks each change. Scans look at the code, the packages and the servers. An outside company attacks the whole product before the first customer’s data comes in, and once a year after that. The aim is level 2 of the public standard OWASP ASVS 5.0, and level 3 for sign-in, rights and the separation of customers.
