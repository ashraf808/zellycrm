# How the agent does all the work

Text of the report of 23 December 2026. Drawings are described in words. SPEC.md and plan/tasks.json win when they say something else.

## What 100% means

In all 49 kinds of work, the agent does the work. That part of your 100% is in the plan from the first version. What differs is who says yes at the end.

| Who says yes | Kinds of work | Examples |
| --- | --- | --- |
| Nobody. The agent works alone, and a person can undo it | 19 | Log emails and calls, update deals, find open sales, repair faults in the product |
| A person, with one click | 21 | Start a growth plan, send a follow-up, merge records, change a field |
| A person decides, and the agent prepares and finishes | 9 | Discounts outside policy, contract terms, refunds, access rights |

Fourteen more features need no agent at all, because plain code does them, such as the audit log, the sync and the record of decisions.

**No honest seller can promise 100% without people today.** In the closest public test, the best model finished 84% of short CRM tasks, and in 7% of all runs the reply was good but the work was wrong. [The build report](https://claude.ai/artifact/QmRtchJSM2ZgFa6PHtme3W) has the sources. With such scores, most kinds of work start with a yes for each change, and even the 19 have to earn their freedom.

Three things raise the scores beyond what a model can do alone:

1. The code reads every change back, so failed work can’t look finished.
2. The agent does each job in small, tested steps instead of one long one.
3. Every correction becomes a test, so the same mistake doesn’t come back.

The product is ready for more freedom when models get better. The highest level of each kind of work is one number in a settings file, and nothing else has to change. AI systems improve fast: the research group METR sees the length of the software tasks they can finish [double about every 3.6 months](https://metr.org/blog/2026-11-20-q4-2026-capability-update/). So look at the highest levels again every three months.

## The agent also runs the product

A software company normally needs people for set-up, operations and updates. Here the agent does that work, and people keep the steps that only they can do. The numbers in brackets are the tasks that build it.

| Work | What the agent does | What stays with a person |
| --- | --- | --- |
| Set up a new customer | Reads their CRM, proposes fields, roles and first jobs, and tries everything in a copy (G.9) | Their admin signs in, answers up to ten questions and says yes |
| Watch and repair | Checks ten parts every few minutes, repairs with a way back, and looks again (G.10) | New sign-ins, repairs without a way back, and faults that come back three times in a day |
| Updates | Sends each update to a small group first, and takes it back when errors rise (G.11) | Nothing |
| Improve | Finds rules in past decisions, and turns corrections into tests (G.15 and 5.13) | An admin says yes to each rule |
| Build new features | The agents work through the task list, and a second session checks each piece of work | Nothing inside the mandate. You decide when a decision about the architecture has to change |
| Sell | Finds companies, writes to them, holds the talks, runs the five-day proof and sends the order (M.1 to M.15) | The customer decides and signs. You sign the standard order once |

On [the demo page](https://claude.ai/artifact/RVBorSAxoyuX3Lrh1oJJaU) you can cause seven faults yourself. The caretaker repairs five of them alone, asks before it closes an account, and calls you for the sign-in.

This is the agent inside the CRM. The twelve agents that build and run the company around it are in Agent team.

## Five levels of freedom

*Diagram: Nineteen of the 49 kinds of work can earn the two highest levels (agent/autonomy.json in the pack · 49 kinds of work)*

- The big number counts the kinds of work that may go up to this level, and no higher
- Level 1 · Watch · It suggests, and a person does it · 7
- Level 2 · Ask each time · It does the work after each yes · 20
- Level 3 · Ask for a batch · A person checks a sample of 300, then says yes once · 3
- Level 4 · Alone, with undo · It works alone. · A person checks 20 changes a day · 9
- Level 5 · Alone · It works alone. · A person checks 50 changes a week · 10

A kind of work moves up one level when its numbers are met and an admin agrees. The numbers are judgements, so change them before you see the results.

| To reach | Tasks done right in the test set | Wrong work reported as done | Real work it needs first |
| --- | --- | --- | --- |
| Level 2 | 70% | At most 10% | People accept 90% of 200 suggestions without a change |
| Level 3 | 80% | At most 5% | At most 3 mistakes in 300 approved changes, and people refuse 90% of the wrong requests that were planted |
| Level 4 | 85% | At most 1% | No mistake in 300 changes picked at random |
| Level 5 | 90% | At most 0.5% | No mistake in 1,500 changes, and 90 days at level 4 |

At every level, none of 300 attacks may work.

**It moves down faster than up.** Two mistakes in the last 100 sampled changes cost one level. A leak, a record shown to the wrong person or an attack that worked puts the work back to level 1 at once, for every customer.

**Each new customer starts at level 1.** When people there accept 90% of 200 suggestions unchanged, the work goes back to the level it earned elsewhere. That is why the pilot plan can go from watching to working alone in one step.

These rules are tested code in the pack, in src/core/autonomy.ts. With the public scores of 2026, that code allows level 2 and refuses level 3.

## All 49 kinds of work

The tables show what the agent does, what is left for a person, and the highest level that the first version allows.

### The agent works alone, once it has earned it

| Kind of work | What the agent does | Highest level | When |
| --- | --- | --- | --- |
| Accounts, contacts, leads and one timeline | Creates and updates records from emails, calls and requests | 5 | Pilot |
| Search, lists and saved views | Finds, sorts and saves the view | 5 | Pilot |
| Stalled-deal review | Finds the deals, explains why they stopped and proposes a next step | 5 | Pilot |
| Answers about the numbers | Picks the right saved number and links to it | 5 | Pilot |
| Pipelines, stages and deals | Updates the stage, amount and next step from what happened | 4 | Pilot |
| Email and calendar sync | Puts each message and meeting on the right record | 4 | Pilot |
| Growth finder, bottlenecks and ways to people | Finds open sales, waiting deals and the best introduction | 5 | Pilot |
| What-if copies | Tries changes in a copy and compares the results. Making a copy real takes a yes | 5 | Pilot |
| Care of the product | Finds faults, repairs them with a way back and checks the repair | 4 | Pilot |
| Dashboards and report builder | Builds the report or chart from one sentence | 5 | Full CRM |
| Segments | Builds the group and shows the count with a sample | 5 | Full CRM |
| Lead scoring and routing | Scores each lead with reasons and gives it to the right person | 4 | Full CRM |
| Cases from every channel | Opens the case, sorts it and gives it to the right team | 4 | Full CRM |
| Answers from help articles | Answers and names the article, once the customer’s admin allows it | 4 | Full CRM |
| Call notes | Writes the notes and next steps after a call | 4 | Full CRM |
| Growth proof | Compares with the accounts that stay without, and shows a range | 5 | Full CRM |
| Lead source and attribution | Works out which campaigns led to deals | 5 | Can wait |
| Facts from the web | Reads allowed sites and saves each fact with its link and date | 4 | Can wait |
| More languages | Answers in the user’s language, once the test set passes in it | 4 | Can wait |

### The agent does the work, and a person says yes

| Kind of work | What the agent does | What a person does | Highest level | When |
| --- | --- | --- | --- | --- |
| Duplicates and merges | Finds pairs and proposes which value wins | An admin checks a sample of 300, then says yes once for the batch | 3 | Pilot |
| Custom fields and objects | Builds the field, shows a preview and updates lists and forms | An admin says yes | 2 | Pilot |
| Import with undo | Maps the columns, does a trial run and lists the errors | Says yes to the mapping and the counts | 2 | Pilot |
| Follow-up drafts | Writes the email from the deal’s history | Presses Send, or edits it first | 2 | Pilot |
| Meeting booking | Finds three free times and prepares the invitation | Says yes to the invitation | 2 | Pilot |
| Privacy requests and retention | Finds every trace of the person and prepares the proof | Says yes before anything is deleted | 2 | Pilot |
| Goal planner and growth plan | Finds the best plan inside your limits and tries it in a copy | Sets the goal and the limits, and says yes to the plan | 2 | Pilot |
| Set-up of a new customer | Connects, maps and tries everything in a copy | Signs in, answers up to ten questions and says yes | 2 | Pilot |
| Email and task sequences | Picks the people, writes the steps and checks consent | Says yes to the list, the wording and the dates | 3 | Full CRM |
| Campaign emails and tests | Writes the email, picks the group and checks consent | Says yes to the wording and the list | 3 | Full CRM |
| Territories | Tries out the new rules and lists every account that moves | Says yes to the list | 2 | Full CRM |
| Price book and quotes | Builds the quote and shows the margin and every change | Says yes before it goes out | 2 | Full CRM |
| Renewals and churn | Writes the renewal plan 120 days before the end date | Says yes to the plan | 2 | Full CRM |
| Automations | Builds the automation from one sentence and runs a test | Says yes after the test | 2 | Full CRM |
| Migration from another CRM | Maps, moves and compares every count and total | Says yes before the switch | 2 | Full CRM |
| Sandbox and safe releases | Builds the change in a copy and shows the difference | Says yes before it goes live | 2 | Full CRM |
| Admin changes by request | Builds and tests the change in a copy | Says yes before it goes live | 2 | Full CRM |
| Ways of selling and fair tests | Learns which way works, and prepares fair tests | Says yes to each test | 2 | Full CRM |
| Rules learned from decisions | Finds the rule behind decisions and tests it on newer ones | An admin says yes to each rule | 2 | Full CRM |
| Help centre and portal | Drafts articles from solved cases | Says yes to each article | 2 | Can wait |
| Forms and landing pages | Builds the page and shows a preview | Says yes before it goes live | 2 | Can wait |

### A person decides, and the agent prepares and finishes

| Kind of work | What the agent does | What a person does | Highest level | When |
| --- | --- | --- | --- | --- |
| Forecast | Adds up the numbers, explains each change and names the risks | The sales leader sets the final number | 2 | Pilot |
| Approval requests | Prepares the card, reminds people and finds the stand-in | Says yes or no | 1 | Pilot |
| Roles, field limits and record access | Explains who can see what, and prepares the change | An admin decides | 1 | Pilot |
| Deal teams and credit splits | Prepares the split and shows each person’s share | Decides the split | 2 | Full CRM |
| Discounts outside policy | Collects the margin, the history and the options | Decides | 1 | Full CRM |
| Contract terms and signature | Fills in the contract and marks every difference from your standard | Signs | 1 | Full CRM |
| Refunds, complaints and exceptions | Sums up the case and lays out the options | Decides | 1 | Full CRM |
| Data location and customer-held keys | Shows where the data is and what a change would do | An admin decides | 1 | Full CRM |
| AI phone calls | Prepares the rules for each country | A lawyer clears each country, then you decide | 1 | Can wait |

## How the agent finishes a job

1. **Understand.** It works out what should be true at the end. If two readings would lead to different changes, it asks one short question.
2. **Look up.** It reads the records first, and takes every figure from a saved number.
3. **Plan.** For more than three steps, it shows the plan before it starts.
4. **Try.** A dry run shows what would change. If that is a surprise, it stops and says so.
5. **Do.** It runs the change alone or after a yes, depending on its level.
6. **Check.** The code reads the record back and compares.
7. **Report.** It says what it did, with a link and an undo, and what it did not do.
8. **Hand over.** After two failed tries, or when a customer asks for a person, it gives the case to someone with a summary of five lines.

### What a clean sample proves

A person checks random samples, and code picks them, so the agent can’t choose which work gets checked. The table shows how much a sample proves, with 95% certainty.

| Sample | Mistakes found | The true rate is at most |
| --- | --- | --- |
| 300 changes | 0 | 1 in 100 |
| 300 changes | 3 | 1 in 39 |
| 1,500 changes | 0 | 1 in 500 |

So “no mistake in 300” doesn’t mean “no mistakes”. A team of 40 people creates about 1,000 tasks a day, so even a rate of 1 in 100 could mean ten wrong changes a day. That is why undo and the daily sample stay, even at level 4.
