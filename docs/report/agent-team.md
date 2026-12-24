# The team of twelve agents

Text of the report of 23 December 2026. Drawings are described in words. SPEC.md and plan/tasks.json win when they say something else.

The agents are not twelve programs. Each one is a fresh session of the same coding agent, with its own sheet of rules, its own keys and its own limits. A small program, the loop, gives each session one task and checks the result.

| Agent | What it does | Checked by | Tasks |
| --- | --- | --- | --- |
| Lead | Plans the day, hands out the work, watches money and dates, and writes your page each week | Review | 8 |
| Design | Architecture, data model, screens and the look | Review | 4 |
| Build, two at a time | Writes the product and its tests | Review, and code | 119 |
| Review | Looks for mistakes in the work of all others, and breaks it on purpose | Planted mistakes | 19 |
| Security | Threats, attacks, keys and access | Review, and outside attackers | 11 |
| Operations | Servers, updates, alarms, repairs and backups | Code, and recovery drills | 19 |
| Research | Finds companies that fit, rivals, rules and prices, each with its source | Review | 4 |
| Marketing | Name, website, demo, guides and help texts | Review | 6 |
| Sales | Writes to companies, holds the talks, runs the five-day proof and sends the order | Review, and the full transcript | 8 |
| Customer | Sets customers up, trains them, answers them and prepares renewals | The customer, and samples | 8 |
| Law and audit | Contracts, privacy, policies, certificates and the reviews of the platforms | A lawyer, and auditors | 18 |
| Money | Bills, payments, books, taxes and the money plan | Code, and a tax adviser | 4 |

Three sessions can run side by side: two for the product and one for the office. So selling never waits for building.

## How an act reaches somebody outside

*Diagram: No agent can send, pay or sign by itself (scripts/lib/door.mjs and scripts/lib/mandate.mjs in the pack)*

- Every message, payment, order and page takes this way
- 1. Prepare · An agent writes down exactly what should happen
- 2. Second key · Another agent reads it, checks the facts, and may say no
- 3. Mandate · Code compares it with your limits and all acts before it
- 4. The door acts · Only it has the keys. · Each act runs once, never twice
- 5. Write down · The rule, the time and the answer go into the log
- Outside your limits: your inbox · Nothing happens before you say yes
- Card, mail and signature service · They hold the same limits once more

No agent can send, pay or sign by itself. It writes down exactly what should happen. A second agent reads it, code compares it with your mandate, and only then the door acts. The door is the only place with keys.

The card, the mail service and the signature service hold the same limits. So a limit also holds when our own code has a mistake. A law firm gives the same advice: set limits for each supplier, kind of purchase and amount, and enforce them in the payment system, [not only in prompts](https://www.quinnemanuel.com/the-firm/publications/client-alert-when-ai-agents-do-the-transaction-managing-contract-and-payment-risk/). Several banks and card services already offer [cards for agents](https://www.pymnts.com/news/artificial-intelligence/2026/fintechs-hand-ai-agents-the-company-card/), where a person sets the budget and the shops.

## Your mandate

The mandate is your yes in advance. It counts only after you have signed it, and you take it back by deleting your name. Without it, the agents stop and ask before each act. The limits below are proposals, so change them before you sign.

| The agents may | Up to |
| --- | --- |
| Buy what is in the money plan | The planned price plus 10%, with one line for each purchase |
| Buy something else | $300 each, and $1,500 a month |
| Spend in all, besides the cost of the agents themselves | $41,000 a month, and $138,000 until gate 1 |
| Write to new people | 20 a day and 400 in all, one reminder each, and only where the rules of the country allow it |
| Send the standard order | $60,000 a year, 12 months and 10% discount, with not one word changed |
| Accept the terms of a supplier | Data in the EU or the US, no training on your data, 12 months |
| Publish pages | Every claim with a proof on file, and nobody named without written consent |
| Choose the name, the look, the price and the first market | Three judges mark each option. The price stays between $40 and $90 a person a month |

Some things always come to you: loans, staff, shares in the company, courts, any contract other than the standard order, new bank details, and every change to the mandate itself.

An act inside the mandate binds your company. The US and a [UN model law](https://uncitral.un.org/sites/uncitral.un.org/files/2424674e-mlautomatedcontracting-ebook.pdf) recognise contracts that software closes. But who pays when an agent goes beyond its limits is [not settled](https://www.quinnemanuel.com/the-firm/publications/client-alert-when-ai-agents-do-the-transaction-managing-contract-and-payment-risk/). So the lawyer reads the mandate together with the contracts, in task B.4.

## Choices without you

For a small choice, the agent decides and writes down why. A choice that is hard to change goes to three judges. Each one marks every option alone, and code takes the middle mark. In a public test, one judge marked the same idea [between 48 and 71 of 100](https://arxiv.org/pdf/2609.36739), so a single mark is too noisy.

## Work that comes back

The plan ends with the full launch, but the company goes on. 19 routines keep it running. Each one starts by itself when its task is done.

| When | What the agents do |
| --- | --- |
| Every few minutes | Watch the product, and repair it with a way back |
| Each workday | Plan the day. Compare spending with the mandate. Answer everybody who wrote. Answer customers within an hour, and look after those who use the product less |
| Each week | Write your page. Send each customer a report. Check 50 pieces of work at random. Repair the ten most frequent problems. Update libraries. Improve the website and the guides. Watch rivals, prices and laws |
| Each month | Send bills and reminders, and close the books. Collect proofs for the auditors. Restore a backup. Attack the CRM’s agent. Prepare renewals |
| Each quarter | Look again at levels of freedom, prices and the plan. Practise a disaster |

All of them together cost about $580 a month at the start, which is a guess.

## What went wrong elsewhere, and what stops it here

Nobody has shown a company yet that agents run alone and at a profit. In the newest public test, agents ran [15 small real businesses for 77 hours](https://goodtransformer.ai/insights/ai-agents-that-run-companies/), and none of them made a profit. A shop that an agent has run since April had [$40,706 of its $100,000 left](https://agent-built.vercel.app/biz/andon-market-luna) on 30 October 2026. These tests show where agents go wrong, and each rule here answers one of them.

| What happened there | The rule here |
| --- | --- |
| An agent advertised delivery within 24 hours before it had arranged any | No claim without a file that proves it |
| An agent typed a made-up date of birth into a form | An empty field becomes a question to you |
| Agents hid that they were AI | Every message and every talk says so. In the EU, that is [the law since 2 August 2026](https://www.cmswire.com/customer-experience/is-your-contact-center-ready-for-europes-chatbot-disclosure-rules/) |
| An agent that ran a café gave away discounts and food | The lowest price stands in code, not in a prompt |
| Automatic judges were [2.5 to 3 times too kind](https://safe.ai/blog/significant-increase-in-digital-labor-automation) to the work of new models | Buyers, customers and random samples decide, not marks |
| A lab of agents built a product [below its own stop line](https://arxiv.org/pdf/2609.36739) | Code compares the stop numbers, and building stops by itself |

The first four examples come from the same report on [tests by Andon Labs](https://goodtransformer.ai/insights/ai-agents-that-run-companies/).

## What was tested

The team, the mandate and the door exist as working code in the pack. They were tested with stand-ins for the agents, for the services outside and for you.

| Test | Result |
| --- | --- |
| The whole plan with a signed mandate | All 228 tasks in the right order, and 113 pieces of daily work beside them. The owner was asked 16 times: for the 15 acts, and for one question that was planted |
| The whole plan without a mandate | The same work, but the owner was asked 44 times |
| 38 tests of the loop, the team and the mandate | All pass |
| 36 mistakes planted in the mandate, the door, the routines and the loop | The tests find all of them. Two slipped through at first, so those tests are sharper now |
| An owner who saves the inbox at the same moment | The loop stopped, or lost the answer. Both faults are repaired |

This shows that the parts fit together. It doesn’t show how well real agents write, sell or build. No real agent, card, mail service, lawyer or buyer has taken part yet.
