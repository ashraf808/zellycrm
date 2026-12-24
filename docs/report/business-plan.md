# Business plan

Text of the report of 23 December 2026. Drawings are described in words. SPEC.md and plan/tasks.json win when they say something else.

## Who buys, and what they get

Sell first to business software companies whose sales team already works in Salesforce or HubSpot. One team of 20 to 50 people starts, and the agent works on top of the CRM they have. [The build report](https://claude.ai/artifact/QmRtchJSM2ZgFa6PHtme3W) compares six industries and explains this choice.

In the pilot the customer gets five jobs done: log emails and calls, keep records clean, find stalled deals, draft follow-ups and prepare the Monday forecast. The head of sales also gets a plan for the goal of the quarter. It shows what holds the team back, and where existing customers could buy more.

Five people decide together, and two of them can say no for everybody. The agent prepares something for each one.

| Person | What they want | What the agent prepares |
| --- | --- | --- |
| Head of sales, who signs | More time for selling, and a forecast to trust | A plan for the goal of the quarter, and a weekly report with hours saved, changes made and mistakes found |
| Head of sales operations, your daily contact | Clean data and less admin work | A demo with data like theirs, and a list of every conflict between the two systems |
| Head of security, who can say no | Proof, logs and limits | Answers to a standard questionnaire, each linked to its proof, and the report of the outside attack test |
| Legal and privacy, who can say no | A contract, deletion and AI rules | The data agreement, the privacy assessment and the list of subcontractors |
| Finance | A price that doesn’t jump | A calculator with their own numbers, and a price with a fixed amount of work inside |

## Prices

Charge $60 a person a month for the agent on top of the customer’s CRM. No buyer has seen this price yet, so test it in the ten talks.

| Plan | Price | What is in it |
| --- | --- | --- |
| Pilot | $3,000 once. It counts towards the first year | 13 weeks, one team of 20 to 50 people, five jobs and the growth plan |
| Agent on top of the current CRM | $60 a person a month | 600 tasks a person a month, shared across the company. Each task above that costs 10 cents |
| Full CRM | Test a price near $150 a person a month | Every module, after Gate 2 |
| Installation for one customer alone | Own offer. Two GPU servers alone cost about $35,000 a month | A separate cloud account, with the AI models on its own servers |

What is left of the $60 depends mostly on the AI models:

| For each person a month | Models made in the US | Cheapest rented mix |
| --- | --- | --- |
| AI models | $21.00 | $8.50 |
| Hosting | $1.00 | $1.00 |
| Support and other running costs, 22% | $13.20 | $13.20 |
| **Left for building, selling and profit** | **$24.80, or 41%** | **$37.30, or 62%** |

The model costs come from the cost model in the build report. Hosting and support are guesses.

## The first ten customers

Ten paying customers need about 50 serious sales talks. A first order of 40 people is worth $28,800 a year, and deals of $25,000 to $100,000 close in about 60 days with a win rate of 18% to 22%. That comes from [87 software companies and over 12,000 deals](https://intel.42agency.com/b2b-benchmarks/sales-cycle-by-acv/), collected by a marketing agency.

| Step | How many | When | What the agents do | Who else acts |
| --- | --- | --- | --- | --- |
| List of companies that fit | 100, with up to three people each | January 2027 | Find them, with the source of each fact and the rules for writing to them | Nobody |
| Talks to learn, with nothing to sell | 10 | By 15 February | Write the invitations, hold the talks in writing or by voice, and sum up each one | Ten people answer |
| Messages, at most 20 a day | About 100 | February and March | Write each one for its reader, and stop when people complain | Nobody |
| Second talks | 5 | March to May | Show the demo, answer every question within a day, and work out the business case | The buyer. You join when somebody asks for a person |
| Five-day proof | One for each serious prospect | From August 2027 | Load a copy of the prospect’s own data, show what holds its quarter back and write one plan. Delete the copy on day six | The prospect exports its data |
| Signed pilots | 1, then 2 more | May and December 2027 | Send the standard order | The customer signs |
| Paying customers | 3 | March 2028 | Report the results each week, and answer within an hour | The customer |
| Paying customers | 10 | August 2029 | Sell with the product itself, and prepare every renewal | The customer |

Cold messages get few answers. A seller of sales agents reports [2.4% at the start and 8.2% after six months](https://naoma.ai/blog/do-ai-sales-agents-work). So ten answers can take 120 to 420 invitations, and the list holds up to 300 people. You can make this quicker: name people you know, and the agents write to them first.

The agents write as your company, and the first line says that they are AI. They use business contact data only, and none from behind a log-in. A voice talk happens only when the other person has booked it, because in the US a call with an AI voice needs [the other person’s consent first](https://www.dwt.com/blogs/broadband-advisor/2024/02/fcc-rules-ai-robocalls-subject-to-tcpa-regulation). When a country has no clear rule for business email, the agents don’t write there.

The pack holds the first drafts: the invitation, ten questions for the talks, the pilot offer, the standard order and the points for each contract.

## Money over 36 months

*Chart: You risk about $161,000 up to gate 1, and about $291,000 if you go on (business/model.mjs in the pack · 3 cases, 36 months · every assumption is in the table below)*

- Money in minus money out since January 2027, in thousands of dollars
- Gate 1: go on or stop

In the planned case, income covers the cost from December 2028. By December 2029 you would have about 13 customers with 1,630 people, $98,000 of income a month and $69,000 of cost. In the slow case, income never catches up within three years. So the speed of selling matters more than the speed of building.

| Up to gate 1, planned case | Cost |
| --- | --- |
| Hosting and tools | $39,300 |
| Certificates and the outside attack test | $33,000 |
| The agents that build | $30,400 |
| Law and insurance | $28,500 |
| One engineer on call for emergencies | $25,000 |
| The agents that run the company | $4,700 |
| **Total** | **$161,000** |

Your own time isn’t counted, and neither is tax.

### Agents only, or a team with people

| Planned case, three years | Agents only, as in this plan | With two sales people and a second engineer |
| --- | --- | --- |
| Needed until income covers the cost | $291,000 | $401,000 |
| Income covers the cost from | December 2028 | July 2029 |
| Customers at the end of 2029, about | 13 | 22 |
| Money in minus money out by then | −$154,000 | −$260,000 |

This plan counts on half as many later customers when agents sell. No public number shows yet that agents sell to large companies as well as people do. Even with a quarter of the customers, three years end about the same as with people, at −$248,000. After three years, the team with more customers would pull ahead.

### What the numbers rest on

| Assumption | Value | Where it comes from |
| --- | --- | --- |
| Price | $60 a person a month | Guess, until ten buyers have seen it |
| Work for the whole plan | 1,622 small changes of about 500 lines | Guess. [OpenAI reports](https://openai.com/index/harness-engineering/) about 1,500 changes for one internal product that agents wrote in five months |
| Speed | 6 product changes a day with two sessions side by side, and up to 3 more for the office. Slow: half of that. Fast: 12 for the product | Guess. OpenAI reports 3.5 a day for each engineer who steered the agents |
| Cost of building | $30 a change | Guess. Two runs that [Anthropic published](https://www.anthropic.com/research/harness-design-long-running-apps) cost about $33 for each hour of agent work |
| AI models for users | $21 a person a month | The cost model in the build report |
| First order | 40 people, then 8 more a month up to 200 | Guess |
| New customers after gate 1 | Three by March 2028. Then one every four months, one every two months from October 2028, and three every four months from October 2029 | Guess |
| People | $5,000 a month for one engineer on call for emergencies, from the first customer on | Guess |
| SOC 2 Type II | $20,000 in the first year | [$15,000 to $25,000 for a startup](https://sesamedisk.com/soc-vs-iso-27001-comparison-startups/) |
| Outside attack test | $10,000 a year | [$5,000 to $20,000](https://soc2auditors.org/soc-2-penetration-testing-firms/) |
| Insurance | $10,000 a year | [$2,000 to $10,000 for cover of $1 to $2 million](https://joinalliancerisk.com/technology-errors-omissions-insurance-cost/) |
| Agents that run the company | $580 a month for all routines, and $600 for each new customer | Guess |
| Service for voice and demos | $300 a month | One supplier starts at $299 |

The income from the full CRM at $150 is not counted, because nobody has agreed to pay it. Change any number in business/assumptions.json, and the model works everything out again.

## Company, contracts and certificates

Nothing in this table can be sped up later, so the plan starts each line as early as it makes sense. None of the platform listings is needed for the pilot, because a customer’s own admin can allow the app.

| What | Who acts | Cost | Time | Starts | Needed for |
| --- | --- | --- | --- | --- | --- |
| Company and bank account | You sign, and show your ID | $2,000, a guess | 5 weeks, a guess | 6 Jan 2027 | Every contract |
| Contracts | A lawyer checks what differs from the standard | $8,000, a guess | 3 weeks, a guess | 22 Feb | The first pilot |
| Tax and invoices | A tax adviser | $3,000, a guess | 3 weeks, a guess | 11 Feb | The first payment |
| Salesforce partner account, and the question about its price for each action | Salesforce or a licence adviser | Not found | 3 weeks, a guess | 5 Apr | The price of the pilot |
| Google’s check for reading Gmail, [repeated every year](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) | Google and a test lab | [$675 to $9,000 at two labs](https://www.stingrai.io/blog/google-casa-assessment-2026) | About 6 weeks, not guaranteed | 30 Apr | Many customers. Until then [their Google admin can trust the app](https://support.google.com/cloud/answer/13464323?hl=en) |
| Microsoft’s publisher check | Microsoft | [No charge](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview) | Minutes, once the partner account is checked | 18 May | A sign-in page without a warning |
| Privacy assessment and AI rules | A lawyer | $4,000, a guess | 2 weeks, a guess | 11 May | The first customer |
| Insurance for mistakes and cyber incidents | The agents choose, and you sign | [$2,000 to $10,000 a year](https://joinalliancerisk.com/technology-errors-omissions-insurance-cost/) | 3 weeks, a guess | 25 May | The first customer |
| Test by outside attackers | A security firm | [$5,000 to $20,000](https://soc2auditors.org/soc-2-penetration-testing-firms/) | 4 weeks, a guess | 25 June | The first customer |
| Engineer on call for emergencies | A firm, and you sign | $5,000 a month, a guess | 3 weeks, a guess | 23 June | The first customer |
| SOC 2 Type II, an audit of how you protect data | An auditor | [$15,000 to $25,000 in the first year](https://sesamedisk.com/soc-vs-iso-27001-comparison-startups/) | [At least 3 months of watching](https://www.probo.com/blog/2025-03-04-what-is-soc2-cost), 6 to 12 months in all | 16 June | Large customers |
| ISO 27001, 27017 and 27018 | An auditor | [$6,000 to $25,000 for ISO 27001 alone](https://sesamedisk.com/soc-vs-iso-27001-comparison-startups/) | 4 to 8 months | After gate 1 | Tenders |
| Salesforce marketplace | Salesforce | [$999 for each try](https://www.cloudspress.com/appexchange-security-review-cost-fees-timing-and-what-to-budget/) | [1 to 2 weeks, then 3 to 4 weeks](https://developer.salesforce.com/docs/platform/isvforce/guide/security-review-how-it-works.html) | After gate 1 | A listing |
| HubSpot marketplace | HubSpot | Not found | Not found, 4 weeks planned | After gate 1 | [More than 25 customers](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/manage-apps-in-hubspot) |
| Slack marketplace | Slack | Not found | [Up to 10 business days, then up to 10 weeks](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide/) | Jan 2028 | [10 active workspaces must use the app first](https://docs.slack.dev/changelog/2026/09/01/slack-marketplace-install-requirement) |

The first line falls away if the company behind your agency can sign with customers. The agents check that first. The contracts start from the free standard ones of [Common Paper](https://commonpaper.com/standards/), so the lawyer reads only what is different.

Some insurance for software companies [now excludes damage from AI output](https://joinalliancerisk.com/technology-errors-omissions-insurance-cost/). The agent compares the exclusions of three offers before you sign one.

## People, risks and the numbers to watch

### People

The company has no staff. Large customers still want a name behind each promise, so these names stay.

| Who | From when | Why a person |
| --- | --- | --- |
| You | The first day | You sign, and you say yes or no to real data |
| A security contact and a privacy contact | January 2027 | Contracts and laws ask for a name. Both can be you, and the agents do the work behind the name |
| An engineer on call, by contract | July 2027 | The contract promises to be back within 30 minutes. The agents repair what the runbook covers, and this person can stop the service when they are stuck. No planned work |
| Somebody who sells, paid for each signed order | Only if buyers refuse an agent | The ten talks show it by 16 February 2027 |

### The biggest risks

| Risk | First sign | What the agents do | What you do |
| --- | --- | --- | --- |
| Buyers don’t want a CRM with so few screens | Fewer than 5 of 10 would try it | Stop building by themselves, and show which screens people missed | Change the idea, or stop |
| Buyers don’t buy from an agent | Fewer than 5 of 10 would | Say so after the ten talks | Hold the talks yourself, or pay somebody for each signed order |
| An agent does something in your name that it shouldn’t | An act in the log that you don’t know | Stay inside the mandate, and read every act twice before it happens | Delete your name from the mandate, and tell the other side |
| The CRM’s agent does wrong work that looks finished | The share of silent mistakes in the test set | Read every change back from the database, and drop one level | Never raise a level because of a deadline |
| One customer sees another customer’s data | A failed test in the isolation set | Block the release and call you | Tell the customer within 2 hours |
| Building is slower than planned | Fewer than 6 changes a day after stage 1 | Work out the new dates each week, and cut what can wait | Decide whether the project gets more time |
| Salesforce makes access expensive or closes it | A new price or rule | Report the change, and move work to HubSpot customers | Nothing, as long as there is one customer on each CRM |
| The agents spend too much | A day at the limit | Stop at the limit and say so | Look at the last sessions before you raise it |
| A customer expects a growth number that nobody can prove | A talk or a contract names one | Show growth only as a range, and say when it isn’t proven yet | Never promise a number |

### Numbers to watch every week

- Changes finished, and money for each change
- Acts that reached somebody outside, and how many the mandate refused
- Talks held, second talks, signed pilots
- For each customer: suggestions accepted, mistakes in the sample, messages refused
- Model cost for each task, against the guess of $0.016 to $0.039
- Months until the cash runs out
