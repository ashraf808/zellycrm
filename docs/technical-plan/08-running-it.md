# Running it

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Each region is a complete copy of the product, made from code. A new region, or a lost one, is built again with one command. Nobody clicks anything together by hand, and nobody has standing access to live data.

*Diagram: One region: when a single part fails, another one takes over (The servers and databases of one region)*

- List for the whole world: only the name of each customer and its region
- Two hosts of AI models: in the region. If one fails, the other answers
- One region
- Way in: shield against attacks, encryption, spreads the calls
- Data centre 1
- Servers: answer calls
- Workers: do long jobs
- Main database: takes every change
- Data centre 2
- Servers: answer calls
- Workers: do long jobs
- Second database: takes over within 30 minutes
- Data centre 3
- Servers: answer calls
- Workers: do long jobs
- Copy for reading: lists, search, reports
- Files and vault: files stand in all three data centres, keys never leave the vault
- Second account: copies of everything. Nobody can delete them for 35 days, not even we

## How large it has to be

The pilot is 10 customers with 50 people each. Full size is 200 customers with 1,500 people each. The numbers are calculated from what we measured on a small server, and from guesses that a load test has to replace.

| At the busiest moment | Pilot | Full size | From |
| --- | --- | --- | --- |
| People | 500 | 300,000 | The execution plan |
| Changes in a second | 1 | 825 | A guess: one in four actions of the agent changes something |
| Reading calls in a second | 6 | 3,275 | The same |
| Processor cores that the databases need | Less than 1 | 79 | Measured for changes, a guess for reading. With this many, they are at most half busy |
| Processor cores that the databases get | 4 | 128 | 1 database, and later 4 with a copy for reading each |
| Processor cores for servers and workers | 16 | 58 | A guess |
| Proof of all changes in a day | 31 MB | 19 GB | Measured for one change |

`plan/capacity.json` holds these numbers, and `scripts/capacity.mjs` does the sums. When a load test gives a better number, the agents change one line.

The product grows in three ways, in this order. More servers and workers join by themselves when the calls rise. A copy for reading takes over lists and reports. Then customers move to further databases, one at a time, with the tool that copies a customer.

## When something fails

| What fails | What people notice | What happens |
| --- | --- | --- |
| A server or a worker | Nothing | Another one takes over. Long jobs go on after their last finished step |
| The main database | A break of at most 30 minutes, and at most 5 minutes of work lost | The second database takes over |
| The copy for reading | Lists get a little slower | The main database answers |
| The cache | Pages get a little slower | Everything still works, because the cache holds nothing that exists only there |
| The queue for long jobs | New jobs start later | Jobs wait as rows in the database |
| One host of the AI model | Slower answers | The second host answers |
| Both hosts | The agent says that it can’t work right now | Every screen still works by hand |
| A connected system | “Sync is waiting” | Changes wait and then go out in order |
| A whole region | The service is down | A second place for the same region costs extra. You decide when a customer asks for it |

## How a new version goes live

1. **The check.** All tests run on a fresh copy. One red test stops the version.
2. **The database first, in two steps.** A new column or table comes with one version, and the old one goes with a later one. So the version before keeps working, and going back never loses data.
3. **A small group first.** The new version goes to our own agency, then to a tenth of the customers, then to all. Before each step, code compares errors and speed with the others.
4. **It takes itself back.** When errors rise or answers get slower, the old version returns by itself.
5. **New features have a switch.** A feature can be live in the program and still be off for a customer.

## What we watch

Every call has a number that goes through all parts of the program. So one failed click can be followed down to the slow query behind it. Logs hold IDs, never names, texts or keys.

| What | When the alarm rings |
| --- | --- |
| Errors | More than 1 of 100 calls for five minutes |
| Speed | 95 of 100 reading calls take longer than 0.3 seconds, for ten minutes |
| Events and long jobs | Something waits for more than a minute |
| Sync | No sign of life for 15 minutes |
| The log | A seal is missing or wrong, at once |
| Separation of customers | A table without a lock, or a refused look at another customer, at once |
| Cost of the AI model | Twice as high as on a usual day |
| Copies | The last good copy is older than a day |
| Disks, certificates, keys | Less than 20% free, or less than 14 days left |

The caretaker looks every five minutes. It repairs what has a way back, and calls a person for the rest. Each alarm has a page that says what to do, and an agent can follow it.

## Copies and restore

- Changes are copied all the time, so at most five minutes of work can get lost. A full copy is made each night.
- Copies stand in a second account for 35 days, where nobody can delete them. They are locked with the keys of the customers.
- Each month, a copy is restored on purpose and compared. A copy that was never restored doesn’t count as one.
- One customer can go back to a chosen moment without anybody else noticing. People who were deleted since then are deleted again.

The numbers for alarms, copies and steps are our starting values, and each one is a setting. What the servers cost stands in [the execution plan](https://claude.ai/artifact/3kjEhNUCocfQLjnEtsj6s2).
