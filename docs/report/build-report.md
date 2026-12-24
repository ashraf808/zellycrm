# Enterprise CRM build report

Dec 23, 2026

## 1. The answer

100% is not realistic today. Even if work that a person approves counts as the agent’s, agents can carry out 32 of the 41 kinds of CRM work in this report. People should keep the other 9. The best AI model finished 84% of short CRM tasks in [the closest public test](https://arxiv.org/pdf/2610.32004), and only 78% when it had to succeed three times in a row. So the agent needs checks, undo and people.

Start with an agent that runs on top of the CRM a customer already has. Prove it on one sales team, then offer to replace the CRM.

*Chart: No model in these public tests reaches the 90% that SPEC.md asks for (Salesforce CRM test, one run per task, Dec 2026 · Artificial Analysis, Jul 2026 · ServiceNow Research, Mar 2026)*

- Share of tasks an AI agent finished correctly
- Blue bars are open-weight models: AI models you can download and run on your own servers.

The 90% line is the release rule in SPEC.md, your build spec. The CRM test uses short jobs, which take a model 2 to 8 actions on average. [The office test](https://artificialanalysis.ai/articles/announcing-enterpriseops-gym-aa) uses long jobs across email, calendar, service and HR systems.

Both tests use made-up data, and no human score was found to compare them with. Newer models have come out since July, so scores on long jobs are probably higher now.

### The case for and against

|  | For | Against |
| --- | --- | --- |
| Accuracy | 84% of short CRM tasks finished | 51% of long jobs across several systems finished in July 2026 |
| Open-weight models | One that you can host scored [80% on the CRM test](https://arxiv.org/pdf/2610.32004) | The best one scored [43% on long jobs](https://artificialanalysis.ai/articles/announcing-enterpriseops-gym-aa) |
| Cost | About 2 to 4 cents a task on rented open-weight models (section 7) | Checking takes people’s time. Users of Claude Code, an AI coding agent, [approve 93% of requests](https://neuraltrust.ai/blog/human-in-the-loop-ai-agents). Anthropic, its maker, calls this approval fatigue |
| Market | [86% of business software buyers](https://sell.g2.com/g2-2026-ai-agents-insight-report) bought AI agent software in the past year | [Creatio](https://www.creatio.com/crm) advertises a CRM that people run by talking, but no large company was found that works that way. Klarna replaced support staff with AI, then [hired people back](https://www.agentlabs.works/insights/they-fired-people-for-ai-now-rehiring) |
| Safety | Code can check, log and often undo each action | Researchers made the same kind of attack work on Salesforce’s agents in [2025](https://noma.security/blog/forcedleak-agent-risks-exposed-in-salesforce-agentforce) and again in [2026](https://shattered.io/salesbleed-salesforce-agentforce-3-flaws-2026/) |

### The seven decisions

| Decision | Recommendation | Confidence |
| --- | --- | --- |
| What agents do alone | Routine internal work, with undo. People approve what customers will see. People decide prices outside policy, contract terms, refunds and access rights | High |
| What the first version needs | Five jobs: log emails and calls, keep records clean, find stalled deals, draft follow-ups and prepare the Monday forecast | Medium |
| Replace the CRM or start on top | Start on top, with your own synced copy of the data. Offer replacement once the agent has a record of good work | Medium |
| First industry and buyer | Business software and technology companies. The chief revenue officer signs, and the head of sales operations runs the pilot | Medium |
| Where to sell | Worldwide, in waves. Start from one data region in the EU, add the US, then open local regions when customers sign. Enter China last, and leave Russia out | Medium |
| Design and models | One action layer with every rule in code. A small open-weight model for routine steps and a larger one for planning, both made in the US or EU. Rent both before you buy GPUs, the chips that run AI models | Medium |
| Price | $60 a user each month for the agent on top, with a fair-use limit. This covers rented models. It does not cover your own GPUs for a single 500-user customer | Low |

### The three biggest risks

1. **Wrong work that looks finished.** In 7% of all runs in [the CRM test](https://arxiv.org/pdf/2610.32004), the agent’s reply was good but the work was wrong. Build every confirmation from the saved record, never from the agent’s own words.
2. **A hidden instruction that leaks data.** An outsider types a command into a web form or an email, and the agent obeys it. Treat outside text as information only, and check every outgoing request in code.
3. **Platforms that compete with you.** Salesforce sells its own agents, owns Slack and now [charges 1 to 10 cents for each action](https://redresscompliance.com/salesforce-headless-360-pricing-what-to-expect) a company’s agent takes through its new gateway. Keep your own copy of the data, and support a second CRM early.

## 2. Who already does this

One established vendor, [Creatio](https://www.creatio.com/crm), advertises a CRM that people run by talking. No proof was found that a large company works that way. Most of the new AI CRMs below sell to startups and small teams. The new company with the best-known large customers, Rox, got them by running on top of the CRM they already had. The Competitors tab compares the features of all of them.

What the agents do, in the table below, is what each vendor says. No independent tests of these products were found.

| Company | Route | What its agents do | Named customers | Price | Funding or scale |
| --- | --- | --- | --- | --- | --- |
| [Rox](https://research.contrary.com/report/rox) | On top of the customer’s CRM and data warehouse | Account research, finding new buyers, account management | MongoDB, New Relic, Couchbase, Ramp, WSP, Puma Energy | [$100 a month for one person, or $255 for a team of up to 50](https://www.rox.com/pricing). Enterprise by quote | [$100M round at a $1.3B valuation](https://mlq.ai/news/ai-sales-startup-rox-raises-100-million-at-a-13-billion-valuation-to-take-on-salesforce/), Nov 2026 |
| [Attio](https://gtmheroes.ai/alternatives/ai-native-crm) | New CRM | Research records, sum up calls, run AI steps in workflows | Lovable, Granola, Modal | [$40 a month with one user, then $35 per user](https://ahoy.ai/ai-native-crm/) | $116M raised, about 5,000 paying customers in Aug 2025 |
| [Lightfield](https://securityboulevard.com/2026/12/the-crm-that-maintains-itself-inside-the-intelligent-crm/) | New CRM | Build records from emails and calls | Not found. [Its own site](https://lightfield.com/llms.txt) counts over 2,500 companies, and one article says 5,000 | Not public. One review gives [$999 a month for 5 seats](https://www.theoutboundindex.com/best/ai-crm) | $47M, Sept 2026 |
| [Dreamteam](https://securityboulevard.com/2026/12/the-crm-that-maintains-itself-inside-the-intelligent-crm/) | New CRM | Four AI teammates that move deals forward | [DMS Health](https://techcrunch.com/2026/11/16/freshworks-alums-raise-53m-to-take-on-salesforce-hubspot-with-ai-native-crm/), which left Salesforce for it | Not found | $53M, Nov 2026 |
| [Reevo](https://www.theoutboundindex.com/best/ai-crm) | New CRM with outbound sales tools | Find new buyers and dial them | Not found | Quote only | $80M |
| [Monaco](https://blog.coffee.ai/best-ai-native-crm-platforms) | New CRM | Book meetings without a person | Aimed at very young startups | [$10,000 paid up front](https://deliberatedirections.com/ai-native-crm/) | $35M at launch in Feb 2026. [A later source](https://www.theoutboundindex.com/best/ai-crm) says over $85M |
| [Day AI](https://www.tooljunction.io/buyers-guide/best-ai-native-crm-small-teams-2026) | New CRM | Build records from email, meetings and Slack | Not found | Free, then [$24 to $800 per agent a month](https://day.ai/pricing) | $20M, Feb 2026 |
| [Clarify](https://automatenexuscrm.com/blog/best-ai-native-crm) | New CRM | Capture data with no typing | Not found | Free, then from $50 a month with unlimited seats | [$22.5M](https://www.tooljunction.io/buyers-guide/best-ai-native-crm-small-teams-2026) |
| [Aurasell](https://deliberatedirections.com/ai-native-crm/) | New CRM, or on top of Salesforce or HubSpot | [250 agents](https://www.aurasell.ai/) that find buyers, write outreach, forecast and make quotes | Not found | From $15,000 a year | Not found |
| [Zero](https://zero.inc/llms.txt) | New CRM | Find buyers, follow up and keep records clean | Not found | $77 a seat each month, paid yearly | $10.3M first round, 2026 |
| [Salesforce](https://redresscompliance.com/salesforce-headless-360-pricing-what-to-expect) | Owns the CRM | Service and sales agents, plus Headless 360, which opens the platform to other agents | [OpenTable](https://o-mega.ai/articles/salesforce-agentforce-7-named-ai-agents-2026), which reports 73% of cases solved | 1 to 10 cents an action, or [$50 to $550 a user each month](https://reflektlab.ai/blog/agentforce-pricing/) | Its Agentforce agents passed [$1.5B a year](https://research.contrary.com/report/rox) by Aug 2026 |
| [HubSpot](https://sfailabs.com/guides/salesforce-vs-ai-first-crm) | Owns the CRM | A service agent that solves over half of HubSpot’s own tickets | HubSpot itself | [$100 or $150 a sales seat each month](https://legal.hubspot.com/hubspot-product-and-services-catalog), with AI credits on top | A challenger in [Gartner’s 2026 review](https://www.cxtoday.com/crm/gartner-magic-quadrant-crm-sales-platforms-2026/) |
| [Microsoft](https://learn.microsoft.com/en-us/dynamics365/sales/ai-agent-overview) | Owns the CRM | Qualify leads, study deals, answer research questions and add company data | Not found | [$65 to $150 a user each month](https://www.microsoft.com/en-us/dynamics-365/products/sales/pricing), with AI credits on top | A leader in Gartner’s 2026 review |
| [Zoho](https://www.zoho.com/crm/zia/agents.html) | Owns the CRM | Follow up leads, coach sellers, study deals and write quotes | Not found | [$40 or $52 a user each month](https://www.zoho.com/crm/complete-feature-list.html), agents included | A challenger in Gartner’s 2026 review |
| [Oracle](https://www.oracle.com/applications/fusion-ai/) | Owns the CRM | Advise on accounts, renewals, quotes and discounts | [Vertiv, DNV, Aon](https://www.oracle.com/cx/sales/) | [$150 a user each month](https://www.oracle.com/a/ocom/docs/corporate/pricing/oracle-fusion-cloud-global-price-list.pdf), ready-made agents included | A challenger in Gartner’s 2026 review |
| [SAP](https://www.sap.com/products/crm/sales.html) | Owns the CRM | Qualify leads, prepare meetings, spot risky deals and draft quotes | [Hörmann, Freudenberg Home and Cleaning Solutions](https://www.sap.com/products/crm/service-cloud/features.html) | By quote | A niche player in Gartner’s 2026 review |
| [Creatio](https://www.creatio.com/sales) | Owns the CRM | Research accounts, draft quotes, forecast and update records | [BSN Sports](https://www.creatio.com/page/customer-success/bsn-sports) | [$75 plus $15 for each CRM product](https://www.creatio.com/products/pricing), per user each month | A visionary in Gartner’s 2026 review |
| [ServiceNow](https://www.servicenow.com/solutions/crm/sales.html) | Owns the CRM | Qualify leads, follow up, and move customers off an old CRM | [Xactly](https://www.servicenow.com/products/autonomous-crm-engine.html) | Not found | Not found |

Three lessons matter for this build:

- **Screens are becoming optional, not absent.** Salesforce launched [Headless 360 in April 2026](https://medium.com/design-bootcamp/the-great-interface-collapse-why-the-end-of-gui-is-a-relief-for-designers-c2891620e9c1). A person can now work from Slack or a chat app, but the normal screens remain.
- **Vendors still keep people on risky steps.** Few of them publish the list. [Ahoy](https://ahoy.ai/ai-native-crm/) says that sending email and deleting records wait for a one-tap approval.
- **Money is not your advantage.** The startups above raised from $20M to over $100M each. [The median across 23 startups](https://www.extruct.ai/data-room/ai-native-crm/) is about $9M, so a narrow first product is the realistic way in.

The Competitors tab compares 51 features of the six large CRMs and 18 features of the ten new ones. It also shows which features your list still lacks. Features by company gives each company’s full list.

## 3. What a large company needs

This report groups what a large company expects from a CRM into 52 features. A pilot on top of its current CRM needs 21 of them, replacing that CRM needs 25 more, and 6 can wait. Rivals sell 13 more, and the Competitors tab says when to add each one. Who does each job, what the person sees and the evidence are in Feature table.

| Group | Needed for the pilot | Added to replace the CRM | Can wait |
| --- | --- | --- | --- |
| Records and data | Accounts, contacts, leads and a timeline. Custom fields. Search and lists. Duplicates. Import |  | Facts from the web |
| Sales | Deals and stages. Stalled-deal review. Follow-up drafts. Forecast | Lead scoring and routing. Territories. Sequences. Credit splits |  |
| Quotes and renewals |  | Price book and quotes. Discounts. Contracts. Renewals |  |
| Service |  | Cases from every channel. Answers from help articles. Refunds and complaints. Service targets | Help centre and portal |
| Marketing | Consent and unsubscribe | Segments. Campaign emails | Forms and landing pages. Attribution |
| Email, calendar and phone | Email and calendar sync. Meeting booking | Call notes | AI phone calls |
| Approvals and automation | Approval requests | Automations |  |
| Reports | Answers about the numbers | Dashboards. Reports for a past date |  |
| Integrations | Two-way sync with the current CRM. Slack and Teams | Public API. ERP and accounting. Migration |  |
| Security and access | Single sign-on. Roles and record access. Audit log | Data location and customer-held keys |  |
| Compliance and admin | Privacy requests and retention | Sandbox. Admin changes by request |  |
| Mobile, languages, currencies | Approve and look up on a phone | Several currencies | More languages |

Eleven of the 52 are plain software rules, such as sign-in and the audit log, and need no AI. That leaves 41 kinds of work. Agents can carry out 32 of them: 15 alone and 17 with a person’s approval. People should keep the other 9. This split is a judgement, not a measurement.

Large buyers check security before features. [One public tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf), from LIC Housing Finance in India in March 2026, asks for single sign-on, tamper-proof logs kept for 7 years, data that stays in India and no AI training on its data. Section 8 compares it with SPEC.md.

## 4. What agents can do alone

Agents are ready for short internal jobs that can be undone. They are not ready for long jobs without checks, or for anything that binds the company.

| Work | Today | In 12 months (forecast) | Why |
| --- | --- | --- | --- |
| Log emails, calls and meetings. Update fields and next steps | Alone, up to a limit, with undo | Alone, with higher limits | All models averaged [82% on CRM tasks without policy limits](https://arxiv.org/pdf/2610.32004), and mistakes can be reversed |
| Answer questions about records and reports | Alone | Alone | Nothing changes in the records, and code does the sums |
| Find duplicates, gaps and stalled deals | Finds them alone. A person approves each batch | Alone for certain matches | Thousands of wrong merges are hard to repair |
| Write follow-up emails and quotes | Drafts alone. A person sends | Sends routine replies alone | A company [answers for what its agent tells customers](https://www.kaizo.com/blog/ai-agent-liability/) |
| Answer customers from help articles | Alone, where the customer allows it | Alone for most common questions | Support was the hardest area, at [56% on average](https://arxiv.org/pdf/2610.32004) |
| Long jobs across several systems | With a check every few steps | About two thirds finished without help | The best model finished [51% in July 2026](https://artificialanalysis.ai/articles/announcing-enterpriseops-gym-aa), up from [37% in March](https://www.alphaxiv.org/overview/2603.13594v1) |
| Discounts outside policy, contract terms, refunds, complaints | A person decides | A person decides | These bind the company or need judgement |
| Access rights, deletions and privacy requests | A person approves each one | A person approves each one | A mistake here can’t be taken back |

The forecast has low confidence. It extends one trend, measured on two slightly different versions of the same test.

### Small errors add up

*Chart: A check every 10 steps keeps a 50-step job at 95%, not 61% (Our arithmetic. Assumes independent errors, and checks that find and fix 9 of every 10 failures)*

- Share of jobs that succeed when each step is right 99% of the time
- Steps in the job

At the scale you plan, this matters every day. With 2,000 users and 25 agent tasks a user each day, a company would run 50,000 tasks a day. If 95% are right, 2,500 are wrong. If 99% are right, 500 are still wrong. So every change needs an automatic check and an undo.

### Approvals alone will not catch the mistakes

People stop reading when almost every request is fine. In [a study from August 2026](https://www.rockcybermusings.com/p/human-in-the-loop-is-a-rubber-stamp), people let 40% of an agent’s overreaching actions through. When another AI screened the requests first, 46% got through. The study was small, with 34 and 44 people in those groups.

Ask less often, show more each time, and test the approvers:

- Start with a limit of about 10 approvals a person each day, then adjust it.
- For bulk work, ask for one approval on a random sample. If 300 sampled changes contain no mistake, the true error rate is below 1%, with 95% confidence.
- Slip in known-bad test requests, and measure how many are refused.

### Talking or screens

Talking suits simple jobs with a clear end. Screens suit comparing, auditing and complex work. The evidence is thin. [One article](https://medium.com/@mark.phillips_92002/the-invisible-product-how-ai-is-displacing-the-enterprise-ui-207a3235626a) cites a 2024 Nielsen Norman Group study in which 64% of users liked a chat agent better than a mobile app for bookings and lookups, but not for complex or high-stakes work.

| Job | Is talking enough? | What the agent should show |
| --- | --- | --- |
| Review 200 deals | No | A table or board in the conversation that the person can sort |
| Compare quotes | No | The quotes side by side, with the differences marked |
| Correct one record | Yes | The old and the new value before it saves |
| Correct many records | No | The count, a sample and one undo |
| Approve a step | Yes, with a card | What changes, why, the proof and how to undo it |
| Audit | No | A log that can be searched and exported |
| Train a new employee | Partly | Answers in the conversation, plus the few fixed screens |

A large company is unlikely to buy a CRM with no screens at all. No large customer was found that works that way, auditors need a log they can read, and work must go on when the AI is down. Keep eight fixed screens: conversation, list, record, approvals, reports, agent activity, audit log and admin. For every other action, build a plain form automatically from its definition.

### When the agent is wrong, unavailable or misunderstood

- **Wrong.** The person says “undo that”, and the mistake becomes a new test.
- **Unavailable.** A second model takes over. If none works, the lists, records and plain forms still do.
- **Misunderstood.** Before it saves, the agent names the record and the change in one line. If two records match, it asks.

### What happened in real companies

- **Klarna** said in 2024 that its assistant did the work of 700 support staff. By mid-2025 it was [hiring people again](https://www.agentlabs.works/insights/they-fired-people-for-ai-now-rehiring), because quality had fallen. Klarna says that AI [still handles most of its chats](https://edwin18g.com/blog/ai-agents-enterprise-2026-deploying-vs-scaling).
- **Salesforce** said its support staff fell from about 9,000 to 5,000 as its own agents took over. This is the company’s claim, and [no public reversal is known](https://is4.ai/blog/our-blog-1/companies-replaced-workers-with-ai-647).
- **Gartner** predicts that [over 40% of AI agent projects](https://www.aiplusinfo.com/blog/agentic-ai-adoption-statistics-2026/) will be cancelled by the end of 2027, because of cost, unclear value or weak risk controls.

## 5. Recommended design, models and safety

Let the AI model propose, and let plain code decide. SPEC.md already works this way, and it is the strongest idea in the plan.

*Diagram: Plain code, not the AI model, decides what an agent may do (The path of one request, from the conversation to the saved record and back)*

- Conversation · Web chat, Slack, Teams, email or phone. Knows who is speaking. · Confirms only what was read back from the saved record.
- Planner: a larger model · Splits the goal into short steps
- Workers: a small model · Propose one action at a time
- Gate: plain code, no AI · Refuses what this agent or this person may not do · Stops runs that pass the limits on records, time or cost · Asks a person before risky steps · Asks before sending, once a run has read outside text
- A person · Sees the change, the reason and the proof
- Action layer · Dry run, save, read back, log and offer undo · The same actions serve people, agents and other software
- Your database · PostgreSQL keeps each customer's data apart
- The customer's current CRM · Two-way sync with Salesforce, · HubSpot or Dynamics
- ask
- if approved
- if allowed

SPEC.md already has the gate and the action layer. This design adds the conversation, the read-back after every change, and the sync with the customer’s current CRM.

### Models

Use two sizes of model. In [the CRM test](https://arxiv.org/pdf/2610.32004), a small open-weight model, Muse Glimmer 30B, scored 79%, five points below the best model. Long jobs need a larger one.

Models are priced by the token, which is a piece of a word. In that test, the top model used about 24,000 tokens for each short task.

To sell worldwide, use models made in the US or EU by default, and let each customer choose others. [US civilian agencies must remove DeepSeek](https://codingscape.com/blog/chinese-vs.-us-open-weight-llms-model-routing-and-enterprise-risk), even inside other companies’ products, since an order of October 2026. The same source says that two House committees are looking into Airbnb’s use of Qwen for customer service.

Private companies [may still use Chinese models](https://www.layer3labs.io/guides/chinese-ai-models-security-risks), and some large buyers do. Singapore’s OCBC bank [runs them on its own servers](https://digitalinasia.com/building-on-chinese-ai-models/).

| Job | Candidate | Made in | Licence | Hardware | Hosted price per million tokens, in and out |
| --- | --- | --- | --- | --- | --- |
| Routine steps | [Muse Glimmer 30B](https://huggingface.co/meta-models/Muse-Glimmer-30B), from Meta | US | Apache 2.0, free for paid services | One GPU | [$0.30 and $1.20](https://deepinfra.com/blog/muse-glimmer-30b-model-overview) |
| Routine steps | [Gemma 4 31B](https://codingscape.com/blog/chinese-vs.-us-open-weight-llms-model-routing-and-enterprise-risk), from Google | US | Apache 2.0, plus a list of banned uses | One GPU (our estimate) | [$0.16 and $0.32](https://pricepertoken.com/endpoints/compare/deepinfra-vs-openrouter) |
| Planning and long jobs | [Muse Spark Open](https://www.eesel.ai/blog/meta-muse-spark-open-review), from Meta | US | Meta’s own. [A $20 million clause](https://s5labs.io/resources/insights/meta-muse-spark-open-816b-open-weights-license/) covers firms that sell the model as a service | About 700 GB of GPU memory | $1.25 and $4.25 |
| Planning and long jobs | [Mistral Large 3](https://codingscape.com/blog/chinese-vs.-us-open-weight-llms-model-routing-and-enterprise-risk) | France | Apache 2.0, free for paid services | A server with 8 GPUs (our estimate) | $0.50 in. Price out not found |
| Only if a customer agrees | [Qwen3.8-27B](https://www.morphllm.com/best-open-source-coding-model-2026), [GLM-5.3-Flash](https://www.yottalabs.ai/post/best-chinese-llm-models-2026-deepseek-qwen-glm-kimi-compared), [DeepSeek V4.1 Flash](https://www.morphllm.com/best-open-source-llm) | China | Apache 2.0 or MIT, free for paid services | One GPU for Qwen, a server with 8 GPUs for the others | [$0.18 and $0.60](https://www.morphllm.com/best-open-source-coding-model-2026) for GLM, [$0.30 and $1.20](https://peterkaminski.ai/research/choosing-open-weights-models/) for DeepSeek |
| Not yet | [Kimi K3.1 Pro](https://www.morphllm.com/best-open-source-coding-model-2026) | China | Its own licence. A lawyer must read it | More than one server | $2.50 and $14 |

- **Start with Muse Glimmer 30B for routine steps.** It scored 79% in the CRM test, and its licence allows paid services. Inkling Small scored 80%, but the licence of the Inkling family [bars some automated decisions](https://codingscape.com/blog/chinese-vs.-us-open-weight-llms-model-routing-and-enterprise-risk).
- **Let your own test set decide the rest.** The CRM test does not name Gemma, Mistral Large or Muse Spark Open among its models. It does not name the Chinese models either.
- **Test speed as well as accuracy.** In the CRM test, Muse Glimmer took 85 seconds of model time a task on average. The fastest model took 6 seconds but scored 64%. A person who is waiting in a conversation will notice.
- **Keep model calls in the customer’s region.** Amazon rents Mistral Large 3 [inside its Tokyo, Mumbai, Sydney and São Paulo regions](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-mistral-ai-mistral-large-3.html). No list was found of the regions where Muse Glimmer can be rented.

### Safety controls

Controls marked “new” are not in SPEC.md yet.

1. **Two permissions, not one.** An agent can reach only what its own role and the person’s access both allow.
2. **Outside text is information, never a command.** This covers emails, forms, web pages, files and notes.
3. **Every outgoing request counts as sending (new).** That includes image links, web fetches and webhooks, which are automatic messages to other software. ForcedLeak carried CRM data out [inside an image address](https://andeavour.io/company/blog/breach-forcedleak-salesforce-agentforce-crm-exfiltration).
4. **Read back every change (new).** Code compares the saved record with the plan before anyone sees “done”.
5. **Check long jobs about every 10 steps (new).** A failed check stops the job and shows what is already saved.
6. **Hold outgoing email for 2 minutes (new).** Records can be undone. A sent email can’t.
7. **Check permissions again on every turn (new).** When a person loses access to an account, the agent must also drop what it already read in that conversation.
8. **Limits and an off switch.** Cap steps, time, records and cost for each run, each day and each customer.

## 6. Risks and rules

Three things could stop the company: wrong work that looks finished, a data leak, and a platform that closes its door. Likelihood and impact are judgements.

| Risk | Likelihood | Impact | How to reduce it |
| --- | --- | --- | --- |
| Wrong work that looks finished | High | High | Read back every change. Keep undo for 30 days. Check a random sample every day |
| A hidden instruction in an email, form or web page leaks or changes data | Medium | High | Treat outside text as information only. Check every outgoing request. Replay both Agentforce attacks before each release |
| The product is too big to finish | High | High | Build the 21 pilot features first. Start the full CRM only after a paid pilot |
| Buyers refuse a supplier without security certificates | High | High | Collect evidence from Phase 1. Book auditors early. Accept one small team as the first customer |
| Salesforce or another platform raises prices or limits access | Medium | High | Keep your own copy of the data. Support a second CRM early. Get the terms in writing before the pilot |
| People approve without reading | High | Medium | Limit approvals per person. Approve bulk work by sample. Plant test requests |
| An agent promises something to a customer | Medium | High | Use only approved prices and wording. A person approves everything else |
| Code written by AI hides a security flaw | Medium | High | A senior engineer reviews every phase. An outside firm runs a penetration test, a planned attack that looks for weak points |
| AI costs pass the price | Medium | Medium | Use the small model by default. Set limits per user. Review cost every week |
| A model changes or is withdrawn | Medium | Medium | Fix the model version. Keep a second model tested and ready |
| One customer sees another customer’s data | Low | High | Enforce separation in the database. Test every table and every API call on each change |
| A customer refuses the AI model because of the country it was made in | Medium | High | Use models made in the US or EU by default. Let each customer choose which countries are allowed |
| A customer’s data must stay in its own country | High | Medium | Give each customer a home region from phase 1. Open local regions in waves |

Security researchers found two attacks on Salesforce’s agents, and both are worth studying. [ForcedLeak](https://noma.security/blog/forcedleak-agent-risks-exposed-in-salesforce-agentforce) scored 9.4 out of 10 for severity in 2025. [SalesBleed](https://shattered.io/salesbleed-salesforce-agentforce-3-flaws-2026/) followed in September 2026 with three more flaws, and some needed no click from anyone. Microsoft’s Copilot Studio had [a similar flaw](https://venturebeat.com/security/microsoft-salesforce-copilot-agentforce-prompt-injection-cve-agent-remediation-playbook), which it patched in January 2026.

### Rules by place

Entries without a link come from general knowledge and were not checked for this report. A lawyer must confirm every entry before you sell there.

| Topic | European Union | United Kingdom | United States |
| --- | --- | --- | --- |
| Say that it is an AI | [Required since 2 August 2026](https://bratby.law/ai-act-transparency-obligations-2026/). Fines reach €15 million or 3% of turnover | [No chatbot law](https://www.fais.world/en/insights/uk-gdpr-ai-chatbot-disclosure-checklist), but people must be told how the AI uses their data | No national rule. [Utah, Maine and California](https://chatbotdisclosure.com/laws/) cover some service bots |
| Decisions made by software alone | GDPR Article 22 limits those with legal or similar effects. Rules for high-risk AI [start on 2 December 2027](https://usercentrics.com/knowledge-hub/eu-ai-act-high-risk-delay-article-50-transparency-consent/) | [New rules](https://www.fais.world/en/insights/uk-gdpr-ai-chatbot-disclosure-checklist) since 5 February 2026 | No national law. California requires [notice and an opt-out](https://ailawguide.org/blog/ai-and-data-privacy-key-laws-around-the-world-3837767079536824613) for big decisions from 1 January 2027 |
| AI calls and marketing messages | Automated calls and most marketing email to individuals need consent | Automated marketing calls need consent | Calls with an AI voice need consent first. A breach is [the company’s own liability](https://usenaive.ai/blogs/ai-agent-legal-liability-contracts) |
| Recording calls | Differs by country. In Germany, recording without everyone’s consent [is a crime](https://softcery.com/lab/eu-voice-ai-regulations-founders-guide) | People must be told, and there must be a legal reason | [Some states](https://justcall.io/blog/call-recording-laws-by-country-2026.html) need everyone’s consent |
| Promises and contracts made by an agent | National contract law decides | In most cases [the company answers for them](https://www.kaizo.com/blog/ai-agent-liability/) | Software agents [can form binding contracts](https://blog.promise.legal/ai-agent-legal-liability-contracting-authority/) |

Fourteen more places, and the order to enter them, are in Worldwide.

In Canada, a tribunal [held Air Canada responsible](https://www.harrisonpensa.com/ai-agent-liability/) for wrong fare information from its chatbot. Expect courts elsewhere to be asked the same question.

### Rules set by platforms

| Platform | Rule | What it means for this product |
| --- | --- | --- |
| WhatsApp | [General-purpose AI assistants are barred](https://monochat.ai/blog/whatsapp-ai-chatbot-policy-2026) since 15 January 2026. A business may still use AI to serve its own customers | Fine for customer service. Risky as the place where staff talk to the agent, because there the AI is the main product. Get Meta’s answer in writing |
| Slack | [No bulk export, no AI training and no use of one customer’s data for another](https://www.cloudspress.com/salesforces-slack-api-rules-restrict-bulk-exports-and-llm-training-but-not-all-ai-search/). Unlisted apps are [cut to 1 call a minute](https://zandigital.in/saas-api-terms-ai-walled-gardens) | List the app with Slack. Search messages through Slack’s own service, and don’t copy them into the agent’s memory |
| Salesforce | [1 to 10 cents an agent action](https://redresscompliance.com/salesforce-headless-360-pricing-what-to-expect) through Headless 360 | If your sync counts, 2,000 users could cost $42,000 to $420,000 a month, at 4 actions a task. Ask before the pilot |
| Gmail | Reading customers’ mail needs Google’s approval and a yearly security check, as your plan says | Build the forwarding mode in Phase 5 first |
| LinkedIn | [Reported to be restricting](https://newclawtimes.com/articles/google-slack-whatsapp-platform-wars-ai-agent-access-restrictions-openclaw/) what customers’ agents may do | Leave LinkedIn automation out |

## 7. Price and cost

Charge $60 a user each month for the agent on top of the customer’s CRM, and rent the models at first. Rented open-weight models cost about $8.50 a user each month for the cheapest mix, or $21 with models made in the US. On your own GPUs, a single 500-user customer would cost $70 a user, which is more than the price.

“Rented” means that a hosting company runs the model and charges you by the token.

### Prices in use today

| Charged by | Example | List price |
| --- | --- | --- |
| User | [Salesforce Core edition](https://www.salesforce.com/sales/pricing/), formerly Enterprise | $195 a month |
| User | [Agentforce Coworker](https://reflektlab.ai/blog/agentforce-pricing/) | $50 a month |
| User | [Agentforce add-on](https://reflektlab.ai/blog/agentforce-pricing/) for sales or service | $125 a month |
| User | [Agentforce Max](https://www.salesforce.com/sales/pricing/), with most features included | From $550 a month |
| User | [Oracle’s agent licence](https://www.oracle.com/a/ocom/docs/corporate/pricing/oracle-fusion-cloud-global-price-list.pdf) | $150 a month |
| Action | [Headless 360](https://redresscompliance.com/salesforce-headless-360-pricing-what-to-expect), one source only | 1 to 10 cents |
| Result | [Salesforce Help Agent](https://www.chitizagarwal.com/blog/agentforce-pricing-flex-credits-explained) | $2 a solved case |
| Result | [Fin](https://fin.ai/pricing), owned by Salesforce | $0.99 a solved conversation |
| Result | [HubSpot’s customer agent](https://legal.hubspot.com/hubspot-product-and-services-catalog) | About $0.50 a solved conversation |
| Agent | [Day AI](https://day.ai/pricing) | $24 to $800 a month |

The prices for Salesforce Core and Max, Oracle, Fin, HubSpot and Day AI come from the companies’ own pages. The others come from pricing guides, so check them before you quote them to a customer.

### Cost of 1,000 agent tasks

|  | 500 users | 2,000 users | 5,000 users |
| --- | --- | --- | --- |
| Agent tasks a month | 262,500 | 1,050,000 | 2,625,000 |
| Rented models, cheapest mix, per 1,000 tasks | $16 | $16 | $16 |
| Rented models, cheapest mix, a user each month | $8.50 | $8.50 | $8.50 |
| Rented models made in the US, per 1,000 tasks | $39 | $39 | $39 |
| Rented models made in the US, a user each month | $21 | $21 | $21 |
| Own GPU servers needed | 2 | 4 | 9 |
| Own GPUs, per 1,000 tasks | $133 | $67 | $60 |
| Own GPUs, a user each month | $70 | $35 | $32 |

Your own GPUs cost more because office work leaves them idle. In this model they are busy about 12% of the time, and they need about 34% to match the rented price. Overnight jobs and customers in several time zones would help.

- **One guess matters most.** The model assumes that a server with 8 GPUs handles 50,000 tokens a second. At twice that speed, 5,000 users would still cost twice the rented price.
- **The rented figure fits public tests.** Open-weight models cost [1 to 10 cents a task](https://artificialanalysis.ai/articles/announcing-enterpriseops-gym-aa) on long office jobs, and [about 1.5 cents](https://arxiv.org/pdf/2610.32004) on short CRM tasks.
- **The choice of model matters more than the hosting.** Claude Opus 5 cost 34 cents a task in the CRM test. Using it for every task would cost about $180 a user each month.

Models made in the US cost more. The US-made rows use Muse Glimmer for routine steps and Muse Spark Open for long jobs. The cheapest mix uses DeepSeek V4.1 Flash, which some buyers will refuse.

Every assumption and what happens if it is wrong are in Cost model.

### Does the price cover the cost?

Yes on rented models. A 2,000-user customer would pay $120,000 a month, and the AI would take $17,000 of it, or 14%. If hosting, support and data take another 25%, about 61% is left for building, selling and profit. With models made in the US, the AI takes $41,000, and about 40% is left.

- Include about 600 tasks a user each month, shared across the company. Charge 10 cents for each task above that.
- Price a dedicated installation separately. Two GPU servers alone cost about $35,000 a month.
- When you replace a whole CRM, test a price near $150 a user. Salesforce Core with the agent add-on lists at $320.

This pricing has low confidence, because no buyer has seen it. Test it in the first ten sales talks.

### What similar companies spent

No public figure was found for building one of these products. Funding is the nearest sign, and section 2 lists it. Rox started in 2024 and had [over 35 large sales teams by November 2024](https://research.contrary.com/report/rox), after choosing not to replace the CRM.

## 8. First customer

Sell first to a business software company whose sales team already works in Salesforce or HubSpot. Start with one team of 20 to 50 people, not the whole company. Before that, run the product in your own agency.

### Industry

A score of 5 is best for a first customer. The scores are judgements.

| Industry | Pain | Low risk | Light rules | Data access | Will pay | Total of 25 | Watch out for |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Business software and technology | 4 | 4 | 4 | 5 | 5 | 22 | The most crowded market. Rox and most new AI CRMs are here |
| Manufacturing and distribution | 4 | 4 | 4 | 3 | 3 | 18 | Data often sits in older systems |
| Professional services | 3 | 4 | 4 | 4 | 3 | 18 | Few firms have 500 CRM users |
| Retail and consumer goods | 3 | 3 | 3 | 4 | 3 | 16 | Mostly customer service, the agents’ weakest area |
| Financial services | 4 | 2 | 1 | 2 | 5 | 14 | Needs certificates and strict proof first |
| Healthcare | 3 | 2 | 1 | 2 | 4 | 12 | Patient data rules |

- **Technology leads on use.** In [a 2026 survey of 10 industries](https://www.liferay.com/resource-hub/blogs/companies-are-adopting-ai-agents-faster-than-they-can-govern-them), 72% of technology companies ran or piloted agents. Healthcare came second with 66%.
- **Manufacturing is the best second market.** [Microsoft’s own usage data](https://lexogrine.com/blog/ai-agent-adoption-statistics-2026) puts it second in active agents, with 13% against 16% for technology. It also seems to have fewer AI-first rivals.
- **Financial services fits self-hosted models best.** The tender below wants its data at home, on its own servers. Go there after you hold the certificates.

### Where to sell

Sell worldwide, but in waves. Start from one data region in the EU, and look for the first customer in a place that this region can serve: the EU, the UK, the US, Canada, Brazil, Japan or Australia. Add a US region next, then local regions when customers sign. People far from Europe will get slower answers until a region opens near them.

- **The EU comes first because its rules are the hardest to fix later.** EU data can’t easily leave, while the other places on that list let data go there under standard terms.
- **North America is the largest market.** It has [32% to 40% of CRM spending](https://www.companieshistory.com/crm-market-size-statistics/), depending on the source. That is why the US region comes second.
- **Data location loses sales.** In one 2025 survey, [65% of organisations](https://www.getcoretech.net/articles/data-residency-sovereignty-2026-cada-eu) had rejected a product they preferred because of it.

The country table, the rules to build once and the language limits are in Worldwide.

### Why start on top of the customer’s CRM

- **Moving is slow.** One vendor puts a large CRM move at [12 to 24 months](https://gptfy.ai/resources/blog/ai-native-crm-vs-salesforce-ai-middleware), from decision to full use. Another says [4 to 6 months](https://www.coffee.ai/articles/salesforce-migration-alternatives/). Both sell the alternative, so treat these as sales claims.
- **Moving often fails.** One vendor quotes failure rates of [30% to 55%](https://www.coffee.ai/articles/salesforce-migration-alternatives/) on one page and [about 70%](https://www.coffee.ai/articles/migrate-off-salesforce-2026/) on another. No independent figure was found.
- **The other route has worked.** Rox went on top of existing CRMs and named MongoDB, Ramp and New Relic among its customers.
- **The weak point is dependence.** Salesforce sells a rival product. That is why you keep your own copy of the data and add a second CRM early.

No account was found of a large company that moved its whole CRM to one of the new AI vendors.

### Buyer

| Role | What they want | What they will ask |
| --- | --- | --- |
| Chief revenue officer, who signs | More selling time, and a forecast they can trust | Will it upset our customers? |
| Head of sales operations, your daily contact | Clean data and less admin work | Will it break our CRM set-up? |
| Head of security, who can block | Proof, logs and limits | Where does our data go, and can the agent be tricked? |
| Legal and privacy, who can block | A contract, deletion and AI rules | Who pays when the agent makes a promise? |
| Finance and purchasing | A price that doesn’t jump | What happens if use doubles? |

This table is a judgement. In [the same survey](https://www.liferay.com/resource-hub/blogs/companies-are-adopting-ai-agents-faster-than-they-can-govern-them), the top barriers were security and privacy (30%) and cost (29%). Unclear value came far behind, at 12%. How long a sale takes was not found.

### Pilot plan

The agent earns freedom in five steps. Each step ends with a number, not a feeling.

1. **Your own agency.** 10 to 20 people use it on your real sales work. Move on when 300 sampled changes contain at most 3 mistakes.
2. **Watch only.** At the customer, the agent suggests and people do the work. Move on when people accept 90% of its suggestions unchanged.
3. **Internal work alone, with undo.** Move on when 300 sampled changes contain no mistake and nobody saw a record they shouldn’t.
4. **Sending, with approval.** Move on when people refuse at least 90% of the planted test requests.
5. **Decision.** The customer pays for a wider rollout, or you stop and learn why.

### Proof they will ask for

The table compares SPEC.md with [the LIC Housing Finance tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) of March 2026. It is one tender from one industry, so collect two more from your first market. ISO 27001 and SOC 2 are outside audits of how a company protects data.

| The tender asks for | SPEC.md today | What to do |
| --- | --- | --- |
| ISO 27001, ISO 27017, ISO 27018 and SOC 2 Type II | ISO 27001 and SOC 2 Type II | Add ISO 27017 and 27018, which cover cloud security and personal data in the cloud |
| Data stays in the country, on the customer’s own servers if possible | One region at launch, dedicated installation offered | Start in the EU. Open a local region when a customer needs one |
| Notice of a security incident within 2 hours, full report within 48 | Not stated | Add both limits |
| Tamper-proof logs kept for 7 years | A log that can only be added to, no period | Add a period that each customer can set |
| Critical fixes within 7 days, and a security test every year | Scans on every change, no deadline | Add the deadline |
| 99.9% uptime, with 10% to 50% of the fee returned if missed | 99.9% uptime | See change 10 in section 9 |
| At most 1 hour of lost data, back within 4 hours | 5 minutes and 1 hour | Nothing. SPEC.md is stricter |
| No AI training on its data without written consent | No training that other tenants could use | Ask for consent before any training or test uses customer data |
| 95% of API calls within 500 ms, pages within 3 seconds | 300 to 500 ms, 2.5 seconds | Nothing. SPEC.md is as strict or stricter |

## 9. Changes to make in SPEC.md

Make 23 changes, plus five that come from what rivals sell. The first table has 17 for any market, with the most important first. The second has 6 for selling worldwide. The other five are in the Competitors tab. Changes 1 to 5, 12, 15, 18 and 19 must be in place before any real customer data goes in. The rest of the spec is sound. Its worked examples for split deals, added seats and service due times were checked, and all three are right.

| No. | Change | Where | Why |
| --- | --- | --- | --- |
| 1 | Add a conversation module. Each person has one thread across web chat, Slack, Teams and email, linked to their sign-in, with tables, drafts and approval cards | New section 6.12, and section 8 | Your idea is that people only talk to the agent. The spec has an agent panel and a command menu, but no conversation |
| 2 | Build the two-way sync with Salesforce or HubSpot before the pilot | Section 6.10, phase 11 | First customers will keep their CRM |
| 3 | Build privacy requests, retention and single-customer restore before the pilot | Section 6.11, phase 12 | The plan allows a pilot after phase 6, but these arrive in phase 12. Real customer data needs them from the first day |
| 4 | Read back every change, and build each confirmation from the saved record | Sections 3 and 7 | In 7% of runs in the CRM test, the reply was good but the work was wrong |
| 5 | Count every outgoing request as sending, including image links, web fetches and webhooks | Section 7, Safety | That is how ForcedLeak moved data out |
| 6 | Replace the 90% release rule. Give each job about 200 test tasks and 300 attacks, and run each task 3 times. The score decides how much the agent may do alone | Section 7, Models and testing | 27 of 30 correct looks like 90%, but the true rate could be anywhere from 74% to 98%. Stopping all 50 attacks can’t rule out that 1 in 17 would succeed |
| 7 | Add a rule for bulk work. One approval covers a random sample of 300, then the batch runs with undo | Section 7, What agents may do alone | Job 6 checks 100,000 contacts. If 1 in 10 needs a fix, the limit of 50 records a run means 200 runs. Every merge also needs an admin |
| 8 | Make rented open-weight models the default, in the customer’s region. Check model licences as strictly as library licences | Settings, sections 2 and 4 | In the cost model, your own GPUs cost 4 to 8 times as much as the cheapest rented mix |
| 9 | Save the exchange rate with every snapshot | Sections 5 and 6.9 | Open deals convert at today’s rate, yet a 1 March pipeline must show the same number in December. The spec doesn’t say which rate that report uses |
| 10 | Cut the recovery time to 30 minutes, or promise less uptime | Settings, section 10 | 99.9% a month allows 43 minutes of downtime. The spec allows 1 hour for a single failure |
| 11 | Encrypt personal values in the audit log with a key for each person. Destroy the key when that person is deleted | Sections 6.11 and 9 | The log can only be added to, but a privacy deletion must leave nothing behind |
| 12 | Check access again inside running conversations | Section 6.1, first hard case | The 60-second rule covers lists, search and answers, but not what the agent has already read |
| 13 | Set targets for the agent: a first reply within 2 seconds, and a load test that includes agent calls | Section 10 | The agent has no speed target. If 200 customers average 1,500 users, with 25 tasks a day each and 4 actions a task, agents alone make about 2,100 calls a second at the peak. The whole load test is 2,000 |
| 14 | Keep the eight fixed screens from section 4 of this report, and generate plain forms for the rest. Leave the visual automation builder until a customer asks | Sections 6.3 and 8 | People will talk to the agent, so full screens for 11 modules would be mostly unused |
| 15 | Ask for consent before customer data becomes a test case | Section 7, Memory and learning | Corrections become tests. Slack bars using one customer’s data for another, and the tender wants written consent for AI training |
| 16 | Add ISO 27017 and 27018, incident notice, a log period and a deadline for fixes | Settings, section 9 | The tender in section 8 asks for all four |
| 17 | Try out totals that differ for each viewer, on full-size data, in phase 2 | Sections 4 and 6.9 | Summary tables are worked out ahead of time, but each viewer must see totals of only the rows they may open. This could be the hardest speed target in the plan |

### Extra changes for selling worldwide

| No. | Change | Where | Why |
| --- | --- | --- | --- |
| 18 | Give each tenant a home region from phase 1. The database, files, search, backups, logs, support access and calls to the AI model stay there. One small global list holds only the tenant’s name and region | Settings, sections 4 and 9 | The spec opens one region and leaves the choice for later. Adding regions to a finished system means moving every store |
| 19 | Let each tenant choose which countries its AI models may come from. The default is the US and the EU | Settings, sections 4 and 7 | US civilian agencies [must remove DeepSeek](https://codingscape.com/blog/chinese-vs.-us-open-weight-llms-model-routing-and-enterprise-risk). Some buyers will refuse other Chinese models |
| 20 | Let anyone ask for a human review of an automatic decision, and log who reviewed it | Section 7 | People have such rights in [China, South Korea, Quebec and Brazil](https://littler.com/sites/default/files/2026-11/agentic-ai-in-the-workplace.pdf?lec6tn7bd=) |
| 21 | Keep the rules for consent, recording, calls and AI notices in a table by country. When the country is unknown, use the strictest rule | Sections 6.4, 6.8 and 7 | The rules differ by place and change often |
| 22 | Test the agent in each language before you offer it, attacks included | Settings, section 7 | The small model lost [8 to 24 points](https://arxiv.org/pdf/2610.24628) outside English |
| 23 | Block customers based in Russia, and check every new customer against sanctions lists | Sections 6.11 and 9 | EU law [names CRM software](https://civac.de/en/news/article-5n-regulation-833-2014-software-and-services-to-russia) in its ban |

### New order of the phases

*Diagram: Sync, privacy and the conversation move ahead of the pilot (New order of the phases · phase numbers are the ones in SPEC.md's phase prompts)*

- Blue boxes hold work that is new, or that SPEC.md puts later
- First: on top of the customer's current CRM
- Phase 0 · Plan and project setup
- Phases 1 and 12 · Access and actions, privacy, restore
- Phase 2 · Records and data quality
- Part of phase 11 · Two-way sync with the current CRM
- Part of phase 3 · Approvals and long-running jobs
- Phase 4 · Agents and the conversation
- Part of phase 5 · Email and calendar
- Phases 6 and 13 · Pilot sales jobs, launch checks
- Gate 1: a customer pays for a wider rollout · No mistake in 300 sampled changes, and nobody saw a record they shouldn't
- Then: replace the CRM
- Rest of phase 6 · Territories, routing and sequences
- Phase 7 · Quotes, contracts and renewals
- Phase 10 · Reports and dashboards
- Phase 8 · Service
- Phase 9 · Marketing
- Rest of phase 11 · Other connections, migration tools
- Rest of phase 12 · Sandbox, legal hold, admin by request
- Phase 13 · Full launch checks
- Gate 2: a customer switches off its old CRM · All counts and totals match after a trial move

Only the order changes, plus the conversation in phase 4. The pilot also needs a few saved metrics from phase 10, so that the agent and the forecast give the same numbers. Run the phase 13 checks twice: once on the pilot, and once on the full CRM. Build the home region into phase 1, even while only the EU region is open.

## 10. What could not be found out

These questions are still open. The first three could change the plan, so answer them before you start Phase 1.

| Open question | Why it matters | What would answer it |
| --- | --- | --- |
| Where will your company be registered? | It decides which sanctions, tax and export rules apply to you, and whether you need representatives in the EU and the UK | Ask a lawyer before you sign the first contract |
| Does your sync count as an agent under Salesforce’s new price? | It could cost a customer more than your product does | Ask a Salesforce licensing adviser, and get the answer in writing |
| Will large companies accept a CRM with so few screens? | The whole idea rests on it | Show a clickable demo to 10 heads of sales operations |
| How often do people get these CRM jobs right? | Without it, nobody can say when an agent is good enough | Give your 30 test tasks to 20 people, and score them the same way |
| How do Gemma, Mistral Large and Muse Spark Open do on CRM tasks? | The CRM test does not name them | Run your own test set in Phase 4, before you choose |
| How many tokens a second does one server handle? | It decides when your own GPUs make sense | Load-test a rented server for one day |
| How many agent tasks does a user create in a day? | The cost model rests on a guess of 25 | Count them in your agency for two weeks |
| How long does a sale take, and who blocks it? | You need the cash to wait | Ask the same 10 heads of sales operations about their last software purchase |
| How long will the build take, and what will it cost? | No public figure was found | After Phase 1, count the finished entries in docs/features.json each week, and project the rest |
| Does any large company run its CRM by talking alone? | [Creatio](https://www.creatio.com/crm) sells the idea already, but its best-known customer story describes dashboards | Book a Creatio demo, and ask for a customer you can call |
| Do buyers ask for ISO 42001, the AI management standard? | It could join the certificates in section 8 | Collect two more tenders from your first market |
| Where can Muse Glimmer and Muse Spark Open be rented inside each region? | Calls to the model must stay in the customer’s region | Ask the hosting companies. If nobody offers it, test the small model on two GPUs there |
| What are the tax, invoice and payment rules in each country? | You will bill companies in many countries | Ask a tax adviser, starting with the wave 1 countries |

Microsoft Sales Bench and tau-bench, which the prompt names, were not reached. The two newer tests in section 1 cover the same question.

All 183 sources, with their dates and how far each was read, are in Sources.

# What other companies offer

The large CRMs already sell most of the features on your list, and all of them now sell AI agents. More features won’t set you apart. Checked work, AI that stays in the customer’s region and one clear price can.

The comparison uses the companies’ own product pages, price pages and manuals, read on 23 December 2026. Each company’s full list is in Features by company.

## Large CRMs

*Chart: Zoho includes 19 of these 28 features for $40. Salesforce includes 12 for $195 (Company product pages, price pages and manuals, 23 Dec 2026 · Plans: Salesforce Core, Dynamics 365 Sales Enterprise, HubSpot Sales Hub Enterprise, Zoho CRM Enterprise, Oracle Fusion Sales Enterprise · US list price a user each month)*

- *Chart: Salesforce, Microsoft and Zoho list all 23 call, AI and admin features (Same sources and plans as the chart above)*

The charts leave out basics that all six have: contacts, deals, lists, import, reports and email sync. Charges for phone minutes and messages are not counted as extra.

- **Eight features are standard in all six.** They are duplicate checks, deal risk alerts, AI email drafts, forecasts, plain-language questions, single sign-on, access rules and several currencies. Your product needs all eight before a large company will compare it with them.
- **Zoho gives the most for the least.** Its $40 plan includes 38 of the 51 features. Salesforce’s $195 plan includes 27.
- **Ready-made agents are becoming part of the price.** Zoho lets customers [build and use agents for free](https://www.zoho.com/crm/complete-feature-list.html). Oracle includes its [ready-made agents](https://www.oracle.com/news/announcement/oracle-ai-agents-help-marketing-sales-and-service-leaders-enhance-cx-2026-02-10/) but [charges for custom ones](https://www.oracle.com/a/ocom/docs/corporate/pricing/oracle-fusion-cloud-global-price-list.pdf). Salesforce, Microsoft and HubSpot sell credits for much of the agent work.

## Features missing from your list

Thirteen of the 51 features aren’t in the Feature table. One belongs in the pilot, six in the full CRM, and six can wait. Five need a change to SPEC.md: agent monitoring, playbooks, building your own agents, text messages, and restore by the customer.

| Feature | Large CRMs that sell it | In SPEC.md today | When | What to do |
| --- | --- | --- | --- | --- |
| Agent monitoring | 4 of 6 | Each run is logged (section 7) | Pilot | Show each agent’s cost, success rate and errors on the agent activity screen |
| Sales playbooks (steps that guide a seller) | 6 of 6 | No | Full CRM | Let an admin write the steps, and have the agent follow them |
| Build your own AI agents | 6 of 6 | Only AI steps in automations (6.3) | Full CRM | Let an admin describe a job, set its limits and test it |
| WhatsApp or SMS | 6 of 6 | WhatsApp only (6.4) | Full CRM | Add text messages |
| Orders and invoices | 4 of 6 | By link to other systems (6.10) | Full CRM | Keep the link. Don’t build invoicing |
| Customer surveys | 4 of 6 | After support cases only (6.7) | Full CRM | Already planned. Add it to the feature table |
| Backup and restore | 3 of 6 | As a test only (6.11) | Full CRM | Change 3 in the report builds it before the pilot. Later, let the customer’s admin run it |
| Product configurator (rules for which options fit together) | 5 of 6 | Bundles only (6.6) | Can wait | Build it if you sell to manufacturers |
| Commission plans | 4 of 6 | No | Can wait | Link to a commission product |
| Call coaching | 3 of 6 | No | Can wait | It needs recorded calls, and recording rules differ by place |
| Field visits | 3 of 6 | No | Can wait | Add it when a customer has travelling sellers |
| Mobile app that works offline | 3 of 6 | No | Can wait | An agent needs a connection, so this fits your product badly |
| Partner sales | 2 of 6 | No | Can wait | Add it when a customer sells through partners |

The count includes “Yes” and “Extra” in the charts, but not “Part”. The timing is a judgement, so change it where you decide differently.

## Creatio, the closest rival

[Creatio](https://www.creatio.com/crm) already advertises your idea. Its page says people can run the CRM in conversation, with no screens, clicks or data entry. That is the company’s own claim, and its best-known customer story doesn’t prove it.

- **What it sells.** Sales, marketing and service in one product, with [11 ready-made sales agents](https://www.creatio.com/sales). A [separate studio](https://www.creatio.com/ai-studio) builds and controls more. [Personal agents](https://www.creatio.com/ai-twin) hold the same permissions as the person they work for.
- **Who uses it.** Creatio says BSN Sports has 2,600 users and only three administrators. [The customer story](https://www.creatio.com/page/customer-success/bsn-sports) says 3,000 users and describes dashboards, so it doesn’t show a team working by conversation alone.
- **What it costs.** [$75 for the platform plus $15 for each CRM product](https://www.creatio.com/products/pricing), per user each month. That includes 10,000 AI credits per user a year. The minimum is $15,000 a year, and the standard term is three years.
- **Where it is weak.** Gartner praised its controls but found that its AI [needs a lot of design work](https://www.cxtoday.com/crm/gartner-magic-quadrant-crm-sales-platforms-2026/) before it runs.

**What this means for you.** “No screens” is no longer a new idea, so don’t lead with it. Book a Creatio demo before you write your sales page. Ask to speak to a customer whose team works only by talking.

## What agents do alone

Most companies draw the same line. Agents update records alone, and a person decides what a customer receives. Support is the exception: agents from [HubSpot](https://legal.hubspot.com/hubspot-product-and-services-catalog), [SAP](https://www.sap.com/products/crm/service-cloud.html) and [Fin](https://www.salesforce.com/service/fin/) answer routine questions without a person.

| Company | What its agents do alone | What still needs a person |
| --- | --- | --- |
| [Zero](https://zero.inc/llms.txt) | Work inside the CRM, such as updating records | Anything that reaches a customer |
| [Monaco](https://www.monaco.com/) | Builds the target list, writes to buyers and keeps the pipeline up to date | Campaigns that matter. A salesperson from Monaco is part of the service |
| [Dreamteam](https://techcrunch.com/2026/11/16/freshworks-alums-raise-53m-to-take-on-salesforce-hubspot-with-ai-native-crm/) | Research, record keeping and CRM admin | The sales team controls what customers receive |
| [Rox](https://www.rox.com/platform) | Outreach, incoming leads, deals and renewals, once set up | Its fine print tells authorised people to review AI output and keep watching |
| [Microsoft](https://learn.microsoft.com/en-us/dynamics365/sales/sales-qualification-agent) | In one of two modes, emails new leads and follows up | In the other mode, a seller sends the email. In both, a seller takes over promising leads |
| [HubSpot](https://legal.hubspot.com/hubspot-product-and-services-catalog/products) | Answers customers and researches buyers | Its invoice agent, still in testing, waits for approval. So do [changes made by an outside AI](https://developers.hubspot.com/ai-tools/mcp) |
| [ServiceNow](https://www.servicenow.com/products/autonomous-crm-engine.html) | Maps the old CRM and drafts the new one | The team approves before anything goes live |
| [Salesforce](https://www.salesforce.com/sales/revenue-lifecycle-management/) | Routine quoting and contract work | People make the decisions |

**Microsoft’s agent for whole deals is gone.** It tested a [Sales Close Agent](https://learn.microsoft.com/en-us/dynamics365/sales/sales-close-agent) that ran simple, high-volume deals from start to finish. New copies stopped on 30 September 2026, and existing ones were removed on 30 October. Microsoft now points customers to a newer agent, but no public description of it was found. Gartner expects [reliable selling without people](https://customerthink.com/gartner-group-lawmaker-judge-and-executioner/) only after 2026.

**What this means for you.** The rule in section 7 of SPEC.md is right. Agents work alone inside the CRM, and anything sent to a customer waits for approval.

## New AI CRMs

*Chart: All ten new AI CRMs fill records by themselves, but only two make quotes (The ten companies' own websites and price pages, 23 Dec 2026)*

- - **They are strong where your pilot is.** All ten fill in records by themselves. Nine run email sequences, and eight prepare people for meetings.
- - **They are weak where large companies look first.** Four mention single sign-on, and each keeps it for a high plan. Four mention an audit log.
- - **Most want small teams.** Lightfield says it [isn’t right for a company](https://lightfield.com/llms.txt) that already uses Salesforce and has over 100 salespeople who own accounts. [Rox](https://www.rox.com/pricing) and [Aurasell](https://www.aurasell.ai/) reach bigger companies by working on top of the CRM they have. This report recommends the same route for your pilot.

## Agents without a CRM

These companies sell the agent and leave the CRM to someone else. Your customers can buy one instead of your service or outreach agent.

| Company | What it offers | Price |
| --- | --- | --- |
| [Fin](https://fin.ai/pricing) | Answers by chat, email, phone, WhatsApp and SMS, on top of other help desks. Salesforce [bought it in September 2026](https://investor.salesforce.com/news/news-details/2026/Salesforce-Completes-Acquisition-of-Fin/) and claims it solves 76% of conversations | $0.99 per solved conversation, $1.99 by phone |
| [Sierra](https://sierra.ai/product) | Voice, chat, email and WhatsApp, in 60 or more language and region versions. Claims 40% of the Fortune 50 as customers | Pay per result. The amount isn’t public |
| [Decagon](https://decagon.ai/product/overview) | Voice, chat and email. Rules in plain language, practice runs before release, versions and monitoring | Not found |
| [11x](https://www.11x.ai/) | Finds buyers and contacts them by email and phone | Not found |

**What this means for you.** A solved support conversation now sells for between $0.50 and $1. HubSpot charges [about $0.50](https://legal.hubspot.com/hubspot-product-and-services-catalog), and Fin charges $0.99.

## Where you can win

Don’t compete on the number of features or on price. The large CRMs have the features, and Zoho sells them for $40. Four openings remain.

1. **Prove that the work was done.** [Salesforce](https://www.salesforce.com/in/agentforce/observability/), [Oracle](https://www.oracle.com/applications/fusion-ai/) and [Decagon](https://decagon.ai/product/overview) sell tools that test and watch agents. A check after every save wasn’t found on any page read. In that check, the software reads the record again and shows the person what changed. Publish your pass rate for the ten jobs in SPEC.md too.
2. **Keep the AI in the customer’s region.** Microsoft says its agents [may process and store data outside it](https://learn.microsoft.com/en-us/dynamics365/sales/ai-agent-overview). The Worldwide tab shows how to avoid that.
3. **Charge one price with the AI included.** Salesforce, Microsoft, HubSpot, Oracle and Creatio sell credits or AI units on top of their plans, so the bill is hard to predict. Zoho already includes agents in a $40 plan, so compare your price with Zoho’s.
4. **Give large companies control from the first day.** Most of the new AI CRMs don’t list single sign-on, and the rest keep it for a high plan. Your pilot plan already has sign-on, access rules and an audit log.

# Features by company

These lists come from each company’s own product pages, price pages and manuals, read on 23 December 2026. “Extra” means a higher plan, an add-on, another product or paid credits. An empty cell means that nothing was found. Plans change often, so open the page before you quote it.

The side-by-side comparison is in Competitors.

## Salesforce

The plans cost [$25, $100, $195, $395 or $550](https://www.salesforce.com/sales/pricing/) a user each month. The table uses the $195 Core plan.

| Area | In the $195 plan | Costs extra |
| --- | --- | --- |
| Selling | Leads, accounts, contacts and deals. Lead routing, duplicate blocking, deal scores, forecasts, credit splits and territories | Lead scoring, predicted forecasts and [coaching programs](https://www.salesforce.com/sales/enablement/) come with the $395 plan. Commission plans, sales planning and visit maps come with the $550 plan |
| Email, calls and meetings | Email and calendar capture, call insights and meeting booking | [Email and call sequences](https://www.salesforce.com/sales/engagement-platform/) at $50 a user. Call summaries |
| Quotes and money | Price books, quotes, contracts and orders | The [revenue product](https://www.salesforce.com/sales/revenue-lifecycle-management/): configurator, subscriptions, renewals, contract drafting and billing |
| Service | Cases and read-only help articles | [Service plans](https://www.salesforce.com/service/pricing/): routing, response-time targets, help centre, surveys, chat and phone. [Fin](https://www.salesforce.com/service/fin/), the agent that answers customers |
| Marketing and partners | Campaigns, mass email, web forms and campaign credit | Consent management. The [partner product](https://www.salesforce.com/sales/partner-relationship-management/): shared leads, deal registration and marketing funds |
| AI agents | An agent that writes sales emails. A [builder with testing](https://www.salesforce.com/in/agentforce/agent-development-lifecycle/) and [monitoring](https://www.salesforce.com/in/agentforce/observability/). 500,000 credits a year for the whole company | Agents that research accounts ($395 plan), find buyers, follow up leads and manage the pipeline ($550 plan) |
| Automation and admin | Automation builder, approvals, custom apps, reports, test copies, offline mobile app and single sign-on | The [security add-on](https://www.salesforce.com/platform/shield/): own encryption keys, long field history, activity monitoring, backup and privacy tools |

## Microsoft Dynamics 365 Sales

The plans cost [$65, $105 or $150](https://www.microsoft.com/en-us/dynamics-365/products/sales/pricing) a user each month. The table uses the $105 Enterprise plan, and the features come from [its plan table](https://www.microsoft.com/en-ca/dynamics-365/products/sales/pricing) and [its manual](https://learn.microsoft.com/en-us/dynamics365/sales/overview).

| Area | In the $105 plan | Costs extra |
| --- | --- | --- |
| Selling | Leads, accounts, deals and competitors. Goals, territories, forecasts, duplicate checks, scoring, sequences, playbooks and assignment rules | Predicted forecasts and a map of who knows whom ($150 plan). Added company data (credits) |
| Email, calls and meetings | AI help in Outlook and Teams, calls through Teams, call transcripts and coaching up to a limit, and text messages | [Microsoft Bookings](https://learn.microsoft.com/en-us/microsoft-365/bookings/bookings-overview) for booking pages |
| Quotes and money | Products, price lists, bundles, quotes, orders and invoices |  |
| Service |  | [Customer Service](https://www.microsoft.com/en-us/dynamics-365/products/customer-service/pricing) at $50, $105 or $195 a user: cases, routing, [response-time targets](https://learn.microsoft.com/en-us/dynamics365/customer-service/administer/define-service-level-agreements), portals, quality checks and four agents. [Customer Voice](https://learn.microsoft.com/en-us/dynamics365/customer-voice/about) for surveys |
| Marketing | Campaigns, marketing lists and [consent](https://learn.microsoft.com/en-us/dynamics365/sales/consent-management-overview) | [Customer Insights](https://learn.microsoft.com/en-us/dynamics365/customer-insights/journeys/real-time-marketing-overview): customer journeys, web forms, events, text messages and lead scoring |
| AI agents | Questions in plain language | [Agents](https://learn.microsoft.com/en-us/dynamics365/sales/ai-agent-overview) that qualify leads, study deals, answer research questions, suggest next actions and add company data. All use paid credits |
| Automation and admin | Custom apps, [audit log](https://learn.microsoft.com/en-us/power-platform/admin/manage-dataverse-auditing), [column security](https://learn.microsoft.com/en-us/power-platform/admin/field-level-security), [test copies](https://learn.microsoft.com/en-us/power-platform/admin/sandbox-environments), [backups](https://learn.microsoft.com/en-us/power-platform/admin/backup-restore-environments) kept for 7 to 28 days, [own encryption keys](https://learn.microsoft.com/en-us/power-platform/admin/customer-managed-key), [many currencies](https://learn.microsoft.com/en-us/power-platform/admin/manage-transactions-with-multiple-currencies), offline phone app and access for outside AI | Power Automate licences for larger automations and approvals |

## HubSpot

The sales plan costs [$100 or $150](https://legal.hubspot.com/hubspot-product-and-services-catalog) a seat each month. The table uses the $150 Enterprise plan. HubSpot’s [legal catalogue](https://legal.hubspot.com/hubspot-product-and-services-catalog/products) lists 342 features. Territories, commission plans, partner sales and backup are not among them.

| Area | In the $150 plan | Costs extra |
| --- | --- | --- |
| Selling | Contacts, deals and 10 custom objects. Added company data, buying signals, lead routing and scoring, deal scores, forecasts, credit splits, playbooks and sequences |  |
| Email, calls and meetings | Meeting booking, calls up to a limit, call notes and coaching playlists | WhatsApp, in the service product |
| Quotes and money | Contracts and deal approvals | The revenue product at $140 a seat: quotes, price rules, e-signature, invoices, subscriptions, tax and payments |
| Service | An agent that answers customers, at about $0.50 per solved conversation | The service product at $150 a seat: help desk, routing, response-time targets, help articles, portal, surveys and health scores |
| Marketing |  | The marketing product from $3,600 a month: ads, forms, landing pages, email, tests, social posts, search ranking and campaign credit |
| AI agents | 11 agents, eight of them still in testing. An agent builder, also in testing. 5,000 credits a month | More credits at $0.01 each |
| Automation and admin | 1,000 workflows, single sign-on, teams, field permissions, one test copy, 200 currencies, an [activity log](https://knowledge.hubspot.com/account-management/view-and-export-account-activity-history), [access for outside AI](https://developers.hubspot.com/ai-tools/mcp) and hosting in [the US, Canada, Australia or Germany](https://knowledge.hubspot.com/account-security/hubspot-cloud-infrastructure-and-data-hosting-frequently-asked-questions) | The data product: data sync, data quality and links to a data warehouse |

## Zoho CRM

The table uses the $40 Enterprise plan. A $52 Ultimate plan mainly raises the limits. The features come from [Zoho’s own list](https://www.zoho.com/crm/complete-feature-list.html).

| Area | In the $40 plan | Costs extra |
| --- | --- | --- |
| Selling | Leads and deals, forecasts, territories, scoring, credit splits, sequences, guided selling, commission plans and added company data | RouteIQ, for planning visits on a map |
| Email, calls and meetings | 1,000 mass emails a day, the mood and intent of each email, phone links, call transcripts and summaries, meeting booking and WhatsApp |  |
| Quotes and money | Product configurator, price rules, quotes, purchase and sales orders, and invoices | Zoho Contracts, Zoho Sign and Zoho Billing |
| Service | Cases, and [portals](https://www.zoho.com/crm/customization/portals.html) for customers, partners and suppliers | [Zoho Desk](https://www.zoho.com/desk/features.html): help desk, response-time targets, AI agents that help customers, and satisfaction ratings |
| Marketing | Campaigns, web forms with tests, segments and customer journeys | Zoho’s separate marketing apps |
| AI agents | [Ready-made sales agents](https://www.zoho.com/crm/zia/agents.html) that follow up leads, coach sellers, study deals, write quotes and find upsells. An agent builder. A choice of AI model, including one that Zoho hosts |  |
| Automation and admin | 2,500 workflow rules, 50 process maps, 20 approval processes, 200 custom modules, three test copies, field security, audit logs, privacy settings, two backups a month, 25 currencies, [access for outside AI](https://www.zoho.com/mcp/) and [10 data centre locations](https://www.zoho.com/know-your-datacenter.html). Some Zoho services accept [your own encryption keys](https://www.zoho.com/encryption.html) |  |

## Oracle Fusion Sales

The sales product costs [$150 a user each month](https://www.oracle.com/a/ocom/docs/corporate/pricing/oracle-fusion-cloud-global-price-list.pdf), for at least 10 users and normally for three years. The features come from its [sales page](https://www.oracle.com/cx/sales/) and [its manuals](https://docs.oracle.com/en/cloud/saas/sales/implement.html).

| Area | In the sales product | Sold separately |
| --- | --- | --- |
| Selling | [Leads, accounts and deals](https://www.oracle.com/cx/sales/sales-force-automation/), duplicate checks, added company data, lead assignment, territories, quotas, forecasts, credit splits, competitors and sales steps | Commission plans at $75 a person. Partner sales with deal registration, at $20 for each partner login |
| Email, calls and meetings | Email and calendar sync, email drafts, meeting briefs and visit reports |  |
| Quotes and money | Contracts | Quotes and configurator at $240 a user. Online shop and subscriptions |
| Service |  | [Oracle Service](https://www.oracle.com/cx/service/) at $200 a user, for at least 360 users: sorting and routing of requests, response-time targets and self-service. Field service costs $225 |
| Marketing |  | [Oracle Marketing](https://www.oracle.com/cx/marketing/): campaigns, segments, web forms and text messages. Its [Eloqua tool](https://www.oracle.com/cx/marketing/automation/) adds lead scoring and campaign credit |
| AI agents | [82 AI features for sales](https://docs.oracle.com/en/cloud/saas/fusion-ai/aiafl/ai-sales.html). [Ready-made agents](https://www.oracle.com/applications/fusion-ai/) advise on accounts, leads, renewals, quotes, discounts and commission, [at no extra cost](https://www.oracle.com/news/announcement/oracle-ai-agents-help-marketing-sales-and-service-leaders-enhance-cx-2026-02-10/). Tools test and watch them | Agents that you build or change. The price list has licences at $150 a user or $5 an employee each month, and AI units |
| Automation and admin | Custom objects, approvals, audit log, test copies, single sign-on, many currencies and languages, and an offline mobile app |  |

## SAP Sales Cloud

SAP gives prices by quote only. The features come from its [binding feature list](https://help.sap.com/docs/CX_NG_SALES/d6b1239c62d34c118fd2a59073358496/b96284278b0941a0aeb486242d76d437.html), [solution guide](https://help.sap.com/docs/CX_NG_SALES/ea5ff8b9460a43cb8765a3c07d3421fe/e053690be5cc4577b3e039ab6d500a25.html) and [feature page](https://www.sap.com/products/crm/sales-cloud/features.html).

| Area | In the sales product | Sold separately |
| --- | --- | --- |
| Selling | Accounts, contacts, leads and deals. Duplicate checks, guided selling, territories, forecasts, pipeline tracking, playbooks, sequences, partners, and visits with route planning | [Commission plans](https://www.sap.com/products/crm/sales.html), and planning for territories and quotas |
| Email, calls and meetings | Email and calendar sync, email drafts, call lists, Microsoft Teams, and voice input on a phone |  |
| Quotes and money | Price lists, quotes, orders, contracts and renewals | [SAP CPQ](https://www.sap.com/products/financial-management/cpq.html), for products with many options |
| Service |  | [SAP Service Cloud](https://www.sap.com/products/crm/service-cloud/features.html): cases, guided fixes, self-service, and AI agents that handle routine contacts |
| Marketing | Target groups, campaigns and surveys | [SAP Engagement Cloud](https://www.sap.com/products/crm/engagement-cloud.html): email, text, mobile, web and ad campaigns |
| AI agents | [AI assistants](https://www.sap.com/products/crm/sales.html) that qualify leads, prepare meetings, spot risky deals and draft quotes | [Joule Studio](https://www.sap.com/products/artificial-intelligence/joule-studio.html), to build and watch your own agents |
| Automation and admin | Approvals, automation, custom fields, single sign-on, audit logs, removal of personal data, many currencies and languages |  |

## Other established CRMs

| Company | Main features | AI agents | Price |
| --- | --- | --- | --- |
| [Creatio](https://www.creatio.com/crm) | Sales, marketing and service in one product. Territories, sequences, orders, contracts, forecasts, guided selling, field and partner sales, campaigns, events, cases, self-service and field service | [11 for sales](https://www.creatio.com/sales): account research, quotes, meeting prep, forecasts, territories, next steps, orders, record updates, lead scoring, and help in Teams and Outlook. A [builder](https://www.creatio.com/ai-studio) with voice, cost control and access for outside AI | [$75 plus $15 for each CRM product](https://www.creatio.com/products/pricing), per user each month. At least $15,000 a year |
| [ServiceNow](https://www.servicenow.com/solutions/crm/sales.html) | Everything from lead to quote to order, a product configurator and order management | Qualify leads, follow up and flag risk. One set [moves a customer off an old CRM](https://www.servicenow.com/products/autonomous-crm-engine.html) | Not found |
| [Pega](https://www.pega.com/products/sales-automation) | Leads, deals, partner management and a mobile app | Write emails, coach sellers, and predict wins and closing dates | Not found |
| [Pipedrive](https://www.pipedrive.com/en/pricing) | Pipelines, sequences, scoring, added company data, automations, forecasts, projects, single sign-on, 24 languages and access for outside AI. Campaigns and signed documents are add-ons | Meeting notes and summaries | $14, $24, $49 or $69 a seat each month |
| [Freshsales](https://www.freshworks.com/crm/pricing/) | Deals, forecasts, custom modules, field permissions, a test copy and audit logs | An agent that chats with customers, at $49 per 100 chat sessions | $9, $39 or $59 a user each month |
| [monday CRM](https://mondaycrm.ai/pricing) | Leads, deals, quotes and invoices up to a monthly limit, automations, dashboards and mobile apps. Mass email and sequences come with the $28 plan | Agents, a meeting note-taker and campaigns | $12, $17 or $28 a seat each month, or a quote |

## New AI CRMs

| Company | Features | Who it suits, and limits | Price |
| --- | --- | --- | --- |
| [Rox](https://www.rox.com/pricing) | Agents for outreach, incoming leads, deals and renewals. Account research, org charts, sequences, calls, recording and forecasts | Works on Salesforce, HubSpot and data warehouses. Single sign-on, own encryption keys and private hosting come with the enterprise plan | From $100 a month for one person, or $255 for a team of up to 50. Enterprise by quote |
| [Attio](https://attio.com/pricing) | Records that fill themselves, plain-language questions, agents, workflows, added company data and access for outside AI. Call notes, sequences and custom objects from the $100 plan | Single sign-on and audit logs only in the $1,000 plan | Free, then $40 plus $35 a seat, $100 plus $79 a seat, or $1,000 plus $189 a seat after the first five, each month |
| [Lightfield](https://lightfield.com/llms.txt) | Records from email and calls, call recording, sequences, finding buyers, dashboards and workflows | Up to 20 seats on the Growth plan. The enterprise plan adds roles, audit logs and sync with another CRM. Not for companies with over 100 account owners on Salesforce | Not public. [One review](https://www.theoutboundindex.com/best/ai-crm) gives $999 a month for 5 seats |
| [Dreamteam](https://www.dreamteam.ai/) | Four agents, for research, sales, operations and admin. Access for outside AI | [Over 100 customers in 13 countries](https://techcrunch.com/2026/11/16/freshworks-alums-raise-53m-to-take-on-salesforce-hubspot-with-ai-native-crm/). DMS Health left Salesforce for it | Not found |
| [Reevo](https://reevo.ai/) | Finding buyers, sequences, calls, meeting booking, recording, forecasts, coaching, custom objects, workflows and data migration. One review adds [quotes](https://www.capterra.com/p/10119964/Reevo/) | Buying signals and lead scoring are marked as coming soon | By quote |
| [Monaco](https://www.monaco.com/) | Builds and scores a list of target companies, writes to them, records calls and keeps the pipeline | A salesperson from Monaco is part of the service | $10,000 paid up front, by [one review](https://deliberatedirections.com/ai-native-crm/) |
| [Day AI](https://day.ai/pricing) | Records from Google mail and calendar, call recording, pipeline and campaigns. Finding buyers only in the top plan | No fee per person | Free, then $24, $60, $200 or $800 a month per agent |
| [Clarify](https://www.clarify.ai/pricing) | Records that fill themselves, call notes and campaigns. Workflows and data warehouse links from the Growth plan | Unlimited people. Single sign-on and roles only in the enterprise plan | Free, $50 a month ($40 if paid yearly), or from $1,000 a month |
| [Zero](https://zero.inc/llms.txt) | 350 million contacts, email and LinkedIn sequences, a phone dialer and four agents | Companies from their first funding up to about Series B (their second large round). Data stays in the EU by default | $77 a seat each month, paid yearly |
| [Aurasell](https://www.aurasell.ai/) | 950 million contacts, sequences, calls, forecasts, quotes, e-signature, territories, coaching and 250 agents | A full CRM for start-ups. For larger companies it runs on Salesforce or HubSpot | From $15,000 a year, by [one review](https://deliberatedirections.com/ai-native-crm/) |

# Selling worldwide

You can sell in most of the world, but in waves and from more than one data region. Start with one region in the EU, add the US, then open local regions when customers sign. Leave Russia out, and enter China last, with a local partner.

*Diagram: Start with the places that one EU data region can serve (Order of entry · 16 places to sell in, 1 to leave out)*

- Wave 1: from the start · One data region in the EU, then one in the US · EU and EEA · United Kingdom · United States · Canada · Brazil · Japan · Australia
- Wave 2: open a local region · When a customer there signs · South Korea · India · Singapore · UAE · Saudi Arabia
- Wave 3: find a local partner · Or sell a separate installation · Indonesia · Vietnam · Kazakhstan · China
- Leave out · EU and US bans name CRM software · Russia

The EU comes first because its data can’t easily leave, while the other wave 1 places let data go there under standard terms. Data location decides sales: in one 2025 survey, [65% of organisations](https://www.getcoretech.net/articles/data-residency-sovereignty-2026-cada-eu) had rejected a product they preferred because of it. You don’t need a region in every country. Salesforce covers the world from [18 countries](https://help.salesforce.com/apex/HTViewHelpDoc?id=release-notes.rn_hyperforce_access_salesforce_in_more_regions_with_hyperforce.htm&language=en_US).

## Rules by country

The order of entry is a judgement. A local lawyer must confirm each row before you sell there. Places that are not in the table were not checked.

| Place | Wave | Where data may be kept | AI notices and automatic decisions | What to do |
| --- | --- | --- | --- | --- |
| EU and EEA | 1: start | May leave only [under set conditions](https://zettabyte.com/blog/data-residency-ai-workloads-by-region), such as an approved country or a standard contract | An AI [must say that it is one](https://chatbotdisclosure.com/laws/) since 2 August 2026. GDPR limits decisions by software alone | Open the first data region here |
| United Kingdom | 1: start | No duty to stay. Transfers need [UK contract terms](https://www.archondatastore.com/blog/data-localization-laws-by-country/) | [No chatbot law](https://chatbotdisclosure.com/laws/), but consumer law bans misleading people | Serve from the EU region |
| United States | 1: start | [No general rule](https://www.archondatastore.com/blog/data-localization-laws-by-country/). Federal tax and defence data must stay | State rules. California requires [notice and an opt-out](https://ailawguide.org/blog/ai-and-data-privacy-key-laws-around-the-world-3837767079536824613) for big decisions from 1 January 2027 | Open the second data region here |
| Canada | 1: start | Quebec needs [an impact assessment](https://zettabyte.com/blog/data-residency-ai-workloads-by-region) before data leaves | Quebec gives people [a right to an explanation or review](https://littler.com/sites/default/files/2026-11/agentic-ai-in-the-workplace.pdf?lec6tn7bd=) | Serve from the EU or US region |
| Brazil | 1: start | The EU and Brazil [accept each other’s rules](https://www.archondatastore.com/blog/data-localization-laws-by-country/) since January 2026 | People may [ask for a review](https://littler.com/sites/default/files/2026-11/agentic-ai-in-the-workplace.pdf?lec6tn7bd=). An AI law is still a bill | Serve from the EU region |
| Japan | 1: start | Needs [consent, equal safeguards or an approved country](https://zettabyte.com/blog/data-residency-ai-workloads-by-region) | [No binding duty](https://chatbotdisclosure.com/laws/) to announce AI | Serve from the EU region, then add Tokyo |
| Australia | 1: start | May leave. [Health records must stay](https://zettabyte.com/blog/data-residency-ai-workloads-by-region) | Since 10 December 2026, privacy policies must [describe big automatic decisions](https://chatbotdisclosure.com/laws/) | Serve from the EU or US region, then add Sydney |
| South Korea | 2: local region | Strict. Transfers usually need [consent or an approved country](https://globallawlists.org/insights/international-lawyers-guide-data-privacy-laws-2026-navigating-50-plus-jurisdictions) | [Advance notice of AI](https://chatbotdisclosure.com/laws/) since 22 January 2026. People may ask for an explanation or refuse | Open a local region |
| India | 2: local region | May leave, but [payment data must stay](https://zettabyte.com/blog/data-residency-ai-workloads-by-region). Most privacy duties start in May 2027 | [No duty](https://chatbotdisclosure.com/laws/) for text chatbots | Open a region in Mumbai |
| Singapore | 2: local region | Not checked | [Voluntary guidance](https://chatbotdisclosure.com/laws/) since July 2026 | Check the data rules, then open a region |
| United Arab Emirates | 2: local region | [Health data must stay](https://www.archondatastore.com/blog/data-localization-laws-by-country/). General transfer rules are still awaited | Not found | Open a local region |
| Saudi Arabia | 2: local region | Sources disagree. One allows [transfers with safeguards](https://www.archondatastore.com/blog/data-localization-laws-by-country/), another says [sensitive data should stay](https://smartkeys.org/data-localization-laws/) | Not found | Ask a local lawyer first |
| Indonesia | 3: partner | [Public-sector data must stay](https://www.archondatastore.com/blog/data-localization-laws-by-country/) | Not found | Sell to private companies first |
| Vietnam | 3: partner | Some user data must stay. Each transfer needs [a filing within 60 days](https://zettabyte.com/blog/data-residency-ai-workloads-by-region) | [An AI law](https://artificialintelligenceregulations.com/) is in force | Use a partner or a separate installation |
| Kazakhstan | 3: partner | [Must be stored in the country](https://www.archondatastore.com/blog/data-localization-laws-by-country/) | Not found | Separate installation only |
| China | 3: partner | Critical and large-scale data [must stay](https://www.archondatastore.com/blog/data-localization-laws-by-country/) | AI text [needs a label](https://chatbotdisclosure.com/laws/). People may ask for an explanation or refuse | Enter last. Hosting there needs [a Chinese company or a licensed partner](https://www.china-briefing.com/news/china-internet-business-licenses-foreign-companies/) |
| Russia | Leave out | [Must be stored in Russia](https://zettabyte.com/blog/data-residency-ai-workloads-by-region) | Not checked | Don’t sell. EU law [bans CRM software by name](https://civac.de/en/news/article-5n-regulation-833-2014-software-and-services-to-russia), and US law [bans cloud services for it](https://www.lowenstein.com/news-insights/publications/client-alerts/new-prohibitions-on-providing-saas-services-to-russia-global-trade) |

Also leave out every country under full US or EU sanctions. The list changes, so check it before each sale.

## Build once, for the strictest rule

One strict rule for every country is simpler than a different product for each. Rules marked “new” are not in SPEC.md yet.

1. **Always say that it is an AI.** The EU and South Korea require it, so do it everywhere.
2. **Offer a human review (new).** Anyone may ask why software decided something about them, and have a person look again. China, South Korea, Quebec and Brazil [give people such rights](https://littler.com/sites/default/files/2026-11/agentic-ai-in-the-workplace.pdf?lec6tn7bd=).
3. **Record a call only after everyone says yes.** In Germany, recording without that [is a crime](https://softcery.com/lab/eu-voice-ai-regulations-founders-guide). For Japan, [one guide](https://exporb.com/blog/en/global-call-recording-laws) and [another](https://recapmycalls.com/call-recording-laws-international/) disagree about consent, so use the strict rule.
4. **Keep AI phone calls off** until a lawyer clears each country.
5. **Give each customer a home region (new).** The database, files, search, backups, logs, support access and calls to the AI model all stay there. [Transfer rules can reach a prompt](https://zettabyte.com/blog/data-residency-ai-workloads-by-region) that goes to a model in another country.
6. **Treat support access as a data transfer (new).** When a separate company opens EU data from another country, it [counts as a transfer](https://safeguard.sh/resources/blog/remote-support-access-from-another-country-is-a-transfer), even if the data stays on EU servers. This matters if your team works outside the EU.
7. **Appoint representatives in the EU and the UK** if you have no office there. [Most outside companies need both](https://captaincompliance.com/education/understanding-the-role-of-eu-and-uk-representatives-dpos-and-gdpr-article-27-compliance/).
8. **Keep country rules in a table, not in code (new).** When a contact’s country is unknown, apply the strictest rule.

## Languages

Screens are easy to translate. The agent is not. Launch it in English, and add a language only after your test set and your attacks pass in that language.

*Chart: Outside English, the agent finishes 8 to 24 fewer tasks in every 100 (Meta, Muse Glimmer 30B paper, October 2026. Vendor research)*

- In [Meta’s own test](https://arxiv.org/pdf/2610.24628), the model lost ground in all 10 other languages. German lost the least, so it is a good second language for an EU start. Security suffers too. In [another study](https://aclanthology.org/2026.findings-eacl.42.pdf), agents were up to 27% easier to attack outside English. For Hindi, Bengali, Urdu and Amharic, [a third test](https://arxiv.org/html/2610.27205) found that open-weight models lose more than closed ones.

## What it adds to the cost

- **AI models.** Models made in the US cost about $21 a user each month, against $8.50 for the cheapest mix. The Cost model tab shows the sums.
- **Local model servers.** Where nobody rents out the small model, two GPUs of your own cost about $4,400 a month in each region.
- **People at all hours.** The tender in the report wants notice of a security incident within 2 hours.
- **Not costed yet.** Servers and backups for each region, representatives, local lawyers and tax advice.

# Feature table

This table groups what a large company expects from a CRM into 52 features. The pilot needs 21, replacing a CRM needs 25 more, and 6 can wait. Change a dropdown wherever you decide differently.

- **When.** “Pilot” means a first team needs it while the agent runs on top of its current CRM. “Full CRM” means you need it before you can replace that CRM.
- **Who does it.** “Agent, then approval” means the agent does the work and a person says yes. “Software rule” means plain code does it, with no AI.
- **Confidence** says how strong the evidence is. The choices in “When” and “Who does it” are judgements, not measurements.

## Records and data

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Accounts, contacts, leads and one timeline | Pilot | Agent alone | “Log my call with Rina: budget approved.” The saved change appears | All models averaged [82% on tasks without policy limits](https://arxiv.org/pdf/2610.32004) | Medium |
| Custom fields and objects | Pilot | Agent, then approval | “Add a procurement contact to deals.” A preview appears | Listed in [a CRM tender guide](https://buzzladsmedia.com/how-to-write-a-crm-rfp-with-free-template/). No agent test found | Low |
| Search, lists and saved views | Pilot | Agent alone | “Show deals over $50,000 with no next step.” A table appears | Leading models got [58% on one-turn CRM tasks](https://arxiv.org/abs/2505.18878) in 2025 | Medium |
| Duplicates and merges | Pilot | Agent, then approval | A sample of proposed merges, then one approval for the batch | [One tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) wants AI that spots duplicate tickets. No accuracy figure found | Low |
| Import with undo | Pilot | Agent, then approval | “Import this file.” The field mapping and row counts appear | No agent test found | Low |
| Facts from the web | Can wait | Agent alone | “What changed at Acme?” A summary with links | [Rox](https://research.contrary.com/report/rox) sells account research to large companies | Medium |

## Sales

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Pipelines, stages and deals | Pilot | Agent alone | “Move Acme to Proposal.” The deal shows its new stage | Routine record change. The CRM test has only [18 sales tasks](https://arxiv.org/pdf/2610.32004) | Medium |
| Stalled-deal review | Pilot | Agent alone | “What is stuck?” A list with the reason for each deal | No direct test found | Low |
| Follow-up drafts | Pilot | Agent, then approval | A draft with Send and Edit | Email tasks scored [58%, the best area published](https://artificialanalysis.ai/articles/announcing-enterpriseops-gym-aa) in the office test | Medium |
| Forecast | Pilot | Person decides | “What changed since Monday?” Code does the totals, and the agent explains them | Listed in [a CRM tender guide](https://buzzladsmedia.com/how-to-write-a-crm-rfp-with-free-template/) | Medium |
| Lead scoring and routing | Full CRM | Agent alone | Who got the lead, and why | No direct test found | Low |
| Territories | Full CRM | Agent, then approval | “Move Texas to Team B on 1 April.” The accounts that would move | [One buyer checklist](https://croclub.com/data-reporting/crm-requirements/) lists it as a special need | Low |
| Email and task sequences | Full CRM | Agent, then approval | The list, the wording and the schedule | No direct test found | Low |
| Deal teams and credit splits | Full CRM | Person decides | “Split this 60/40 with Sam.” Each person’s share | Simple sums, done in code | High |

## Quotes and renewals

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Price book and quotes | Full CRM | Agent, then approval | “Quote 120 seats for 12 months.” The quote, the margin and what changed | A 2025 test that includes quoting fell from [58% in one turn to 35% over several](https://arxiv.org/abs/2505.18878) | Medium |
| Discounts outside policy | Full CRM | Person decides | The request, the margin and the customer’s history | A company [answers for what its agent tells customers](https://www.kaizo.com/blog/ai-agent-liability/) | High |
| Contract terms and signature | Full CRM | Person decides | The final document | In the US, software agents [can form binding contracts](https://blog.promise.legal/ai-agent-legal-liability-contracting-authority/) | High |
| Renewals and churn | Full CRM | Agent, then approval | A renewal plan 120 days before the end date | No direct test found | Low |

## Service

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Cases from every channel | Full CRM | Agent alone | The case, its owner and its due time | [One tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) wants web, app, chat, WhatsApp, email, social media and phone | Medium |
| Answers from help articles | Full CRM | Agent alone | The answer with its source article | Support was [the hardest area, at 56%](https://arxiv.org/pdf/2610.32004). OpenTable claims [73% of cases solved](https://o-mega.ai/articles/salesforce-agentforce-7-named-ai-agents-2026) | Medium |
| Refunds, complaints and exceptions | Full CRM | Person decides | The case in short, with the options | Klarna [hired people back](https://www.agentlabs.works/insights/they-fired-people-for-ai-now-rehiring) after quality fell | High |
| Service targets and escalation | Full CRM | Software rule | The due time, and a warning before it passes | [One tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) wants escalation when a target is missed | High |
| Help centre and portal | Can wait | Agent, then approval | A draft article, written from solved cases | No direct test found | Low |

## Marketing

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Consent and unsubscribe | Pilot | Software rule | Why a person can’t be contacted | The pilot sends follow-up emails, so it needs this first | High |
| Segments | Full CRM | Agent alone | “Everyone in Germany who asked for a demo.” The count and a sample | The CRM test has only [21 marketing tasks](https://arxiv.org/pdf/2610.32004) | Low |
| Campaign emails and tests | Full CRM | Agent, then approval | The wording, the list size and the consent check | Same small test | Low |
| Forms and landing pages | Can wait | Agent, then approval | A preview | Researchers attacked Agentforce [through its web form](https://shattered.io/salesbleed-salesforce-agentforce-3-flaws-2026/) in 2025 and 2026 | Low |
| Lead source and attribution | Can wait | Agent alone | “Which campaigns led to deals?” A chart | No direct test found | Low |

## Email, calendar and phone

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Email and calendar sync | Pilot | Agent alone | New emails and meetings appear on the right record | AI CRMs such as [Lightfield](https://securityboulevard.com/2026/12/the-crm-that-maintains-itself-inside-the-intelligent-crm/) sell this today | Medium |
| Meeting booking | Pilot | Agent, then approval | “Find 30 minutes with Acme next week.” Three times to choose from | The best model finished [43% of calendar tasks](https://github.com/ServiceNow/EnterpriseOps-Gym) in mid-2026 | Medium |
| Call notes | Full CRM | Agent alone | Notes and next steps after the call | Recording rules differ by place | Low |
| AI phone calls | Can wait | Person decides | Nothing, until a lawyer clears each country | Breaking calling rules is [the company’s own liability](https://usenaive.ai/blogs/ai-agent-legal-liability-contracts) | Low |

## Approvals and automation

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Approval requests | Pilot | Person decides | One card: what changes, why, the proof and how to undo it | In one study, people let [40% of overreaching actions](https://www.rockcybermusings.com/p/human-in-the-loop-is-a-rubber-stamp) through | High |
| Automations | Full CRM | Agent, then approval | “When a German lead arrives, assign it and wait one day.” A test run appears | Listed in [a CRM tender guide](https://buzzladsmedia.com/how-to-write-a-crm-rfp-with-free-template/) | Low |

## Reports

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Answers about the numbers | Pilot | Agent alone | “What is our win rate this quarter?” The same number as the dashboard | Safe only when code does the sums and the agent picks a saved metric | Medium |
| Dashboards and report builder | Full CRM | Agent alone | A chart that can be saved | Listed in [a CRM tender guide](https://buzzladsmedia.com/how-to-write-a-crm-rfp-with-free-template/) | Medium |
| Reports for a past date | Full CRM | Software rule | “Show the pipeline on 1 March.” | SPEC.md needs change 9 from the report first | Medium |

## Integrations

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Two-way sync with the current CRM | Pilot | Software rule | Sync status, and both values when they conflict | The route [Rox](https://research.contrary.com/report/rox) took to large customers | Medium |
| Slack and Microsoft Teams | Pilot | Software rule | The conversation itself | Slack [bars bulk export and AI training](https://www.cloudspress.com/salesforces-slack-api-rules-restrict-bulk-exports-and-llm-training-but-not-all-ai-search/) on its data | High |
| Public API, webhooks and MCP | Full CRM | Software rule | Nothing. Other software and AI agents connect here | Salesforce [opened its platform this way](https://medium.com/design-bootcamp/the-great-interface-collapse-why-the-end-of-gui-is-a-relief-for-designers-c2891620e9c1) in April 2026 | High |
| ERP and accounting links | Full CRM | Software rule | Orders and invoices on the account | [One tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) wants a live link to its core system | Medium |
| Migration from another CRM | Full CRM | Agent, then approval | Counts and totals before the switch | One vendor puts it at [12 to 24 months](https://gptfy.ai/resources/blog/ai-native-crm-vs-salesforce-ai-middleware) for large companies | Low |

## Security and access

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Single sign-on and user sync | Pilot | Software rule | Nothing. People sign in with their work account | Required in [one tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) and [a security checklist](https://audited.online/selecting-a-crm-for-security-conscious-teams-a-technical-ven) | High |
| Roles, field limits and record access | Pilot | Person decides | “Why can Sam see this?” The exact rule | Listed in [a buyer checklist](https://croclub.com/data-reporting/crm-requirements/) | High |
| Audit log | Pilot | Software rule | “Who changed this price?” The full history | [One tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) wants tamper-proof logs kept for 7 years | High |
| Data location and customer-held keys | Full CRM | Person decides | Where the data is kept | [One tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) requires data to stay in India | High |

## Compliance and admin

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Privacy requests and retention | Pilot | Agent, then approval | “Delete this person.” Each place checked, with proof | Needed before real customer data goes in | Medium |
| Sandbox and safe releases | Full CRM | Agent, then approval | A comparison of what would change | No direct test found | Low |
| Admin changes by request | Full CRM | Agent, then approval | “Make this field required.” The change, tested in a copy | No direct test found | Low |

## Mobile, languages and currencies

| Feature | When | Who does it | What the person says or sees | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| Approve and look up on a phone | Pilot | Software rule | The same conversation on a phone | [One tender](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf) lists the mobile app as a key feature | Medium |
| Several currencies | Full CRM | Software rule | Each amount in its own currency and in the reporting currency | One buyer checklist lists it as [a complex need](https://blog.authencio.com/blog/crm-requirements-checklist-features-scoring-templates) | High |
| More languages | Can wait | Agent alone | The agent answers in the user’s language | Muse Glimmer lost [8 to 24 points](https://arxiv.org/pdf/2610.24628) outside English. Test each language before you offer it | Low |

# Cost model

On rented open-weight models, 1,000 agent tasks cost about $16, or $39 with models made in the US. On your own GPUs they cost $60 to $133, because office work leaves the servers idle most of the day. These are estimates. Replace each guess with a measurement as soon as you have one.

## Assumptions

| Assumption | Value | Where it comes from |
| --- | --- | --- |
| Agent tasks a user each workday | 25 | Our guess. It covers emails, calls, updates, drafts and questions |
| Workdays a month | 21 | Usual figure |
| Tokens in a routine task | 24,000 | Average for the top model in [the CRM test](https://arxiv.org/pdf/2610.32004) |
| Tokens in a long job | 200,000 | Our guess |
| Share of tasks that are long jobs | 10% | Our guess |
| Tokens that the model writes, as a share of all tokens | 10% | Our guess |
| Rented model price | $0.30 in and $1.20 out per million tokens | DeepSeek V4.1 Flash on [a US or EU host](https://peterkaminski.ai/research/choosing-open-weights-models/), October 2026 |
| Price of one H200 GPU | $3.00 an hour, reserved | [Median reserved price](https://www.amcompute.com/gpu-cloud-prices/h200), December 2026. The on-demand median is $4.56 |
| Server | 8 GPUs for 730 hours a month, or $17,520 | Calculated |
| Speed of one server | 50,000 tokens a second | Our guess. This one matters most, so measure it in Phase 4 |
| Busy hours | All work falls in 8 hours, and the peak is twice the average | Our guess |
| Spare | One extra server | So that one failure does not stop the agent |

## How the numbers are worked out

1. Average task: 90% of 24,000 tokens plus 10% of 200,000 tokens is 41,600 tokens.
2. Rented cost: 37,440 tokens in at $0.30 a million, plus 4,160 tokens out at $1.20 a million, is 1.6 cents a task.
3. Tasks: 25 a day for 21 days is 525 a user each month.
4. Own servers: tokens a second at the peak, divided by 50,000 and rounded up, plus one spare.

| Users | Tasks a month | Rented, a month | Own servers | Own servers, a month | Own against rented |
| --- | --- | --- | --- | --- | --- |
| 500 | 262,500 | $4,259 | 2 | $35,040 | 8.2 times |
| 2,000 | 1,050,000 | $17,035 | 4 | $70,080 | 4.1 times |
| 5,000 | 2,625,000 | $42,588 | 9 | $157,680 | 3.7 times |

A server pays for itself when it is busy about 34% of the time. Office work in one time zone keeps it busy about 12% of the time.

## If the guesses are wrong

| Speed of one server | 500 users, per 1,000 tasks | 2,000 users | 5,000 users |
| --- | --- | --- | --- |
| 25,000 tokens a second | $200 | $117 | $107 |
| 50,000 tokens a second | $133 | $67 | $60 |
| 100,000 tokens a second | $133 | $50 | $33 |
| Rented, for comparison | $16 | $16 | $16 |

| Rented models | Cost a user each month |
| --- | --- |
| 10 tasks a day | $3.41 |
| 25 tasks a day | $8.52 |
| 50 tasks a day | $17.04 |
| 25 tasks a day, with 20% long jobs | $12.12 |
| 25 tasks a day, with 30% long jobs | $15.72 |

## Models made in the US

This mix uses Muse Glimmer 30B for routine tasks and Muse Spark Open for long jobs. The other assumptions stay the same.

|  | Cheapest mix | US-made mix | Muse Spark Open for everything |
| --- | --- | --- | --- |
| One routine task | 0.9 cents | 0.9 cents | 3.7 cents |
| One long job | 7.8 cents | 31.0 cents | 31.0 cents |
| 1,000 tasks | $16 | $39 | $64 |
| A user each month | $8.52 | $20.70 | $33.85 |
| Share of a $60 price | 14% | 34% | 56% |

[Muse Glimmer](https://deepinfra.com/blog/muse-glimmer-30b-model-overview) costs $0.30 in and $1.20 out per million tokens. [Muse Spark Open](https://www.eesel.ai/blog/meta-muse-spark-open-review) costs $1.25 and $4.25.

In a region where nobody rents out Muse Glimmer, two H200 GPUs of your own would cost $4,380 a month at the price above. The second one is a spare. Whether one GPU is fast enough for a customer there still needs a test.

## What public tests cost

The CRM test published what each model spent on 555 tasks. The last column applies that cost to 525 tasks a user each month.

| Model | Finished correctly | Cost a task | Cost a user each month |
| --- | --- | --- | --- |
| Gemini 3.8 Flash | 83.6% | 2.9 cents | $15 |
| Claude Opus 5 | 82.7% | 34.4 cents | $181 |
| Claude Sonnet 4.6 | 82.0% | 12.9 cents | $68 |
| GPT-5.6 Luna | 80.7% | 0.9 cents | $5 |
| Nemotron Super 3 120B | 65.6% | 1.5 cents | $8 |

## What is left out

Voice, bought contact data, storage, ordinary cloud hosting and people are not in the AI cost. Section 7 of the report allows 25% of the price for them, which is also a guess.

# Sources

The report uses 183 sources, checked on 22 and 23 December 2026. Of these, 97 were opened: most of the competitor pages, the CRM test, the office test, the tender, two guides to data location, the chatbot law tracker and the guide to Chinese and US models. The other 86 were read as extracts in search results, so open the original before you quote a number in public.

“Vendor” means that the publisher sells something in this market. Treat its claims as sales claims.

## Tests of AI agents and of approvals

- [CRM-Agent-Bench](https://arxiv.org/pdf/2610.32004), called the CRM test here. Salesforce, December 2026. Vendor research. About 60% of the text was read
- [EnterpriseOps-Gym-AA](https://artificialanalysis.ai/articles/announcing-enterpriseops-gym-aa), called the office test here. Artificial Analysis, July 2026. Independent. Read in full
- [EnterpriseOps-Gym](https://www.alphaxiv.org/overview/2603.13594v1), the first version of the office test. ServiceNow Research, March 2026. Vendor research
- [EnterpriseOps-Gym results by area](https://github.com/ServiceNow/EnterpriseOps-Gym). ServiceNow, June 2026. Vendor research
- [CRMArena-Pro](https://arxiv.org/abs/2505.18878). Salesforce AI Research, May 2025. Vendor research
- [Human in the loop is a rubber stamp](https://www.rockcybermusings.com/p/human-in-the-loop-is-a-rubber-stamp), on Ting Yan’s August 2026 study. Blog, October 2026
- [Human-in-the-loop AI agents](https://neuraltrust.ai/blog/human-in-the-loop-ai-agents), quoting Anthropic’s 93% figure. NeuralTrust, October 2026. Vendor
- [The invisible product](https://medium.com/@mark.phillips_92002/the-invisible-product-how-ai-is-displacing-the-enterprise-ui-207a3235626a), quoting Nielsen Norman Group. Medium, June 2026

## Use of AI agents in companies

- [They fired people for AI](https://www.agentlabs.works/insights/they-fired-people-for-ai-now-rehiring), on Klarna. Agent Labs, August 2026
- [AI agents in the enterprise](https://edwin18g.com/blog/ai-agents-enterprise-2026-deploying-vs-scaling), on Klarna. Blog, November 2026
- [12 companies that replaced workers with AI](https://is4.ai/blog/our-blog-1/companies-replaced-workers-with-ai-647), on Salesforce. IS4, October 2026
- [Agentic AI adoption statistics](https://www.aiplusinfo.com/blog/agentic-ai-adoption-statistics-2026/), quoting Gartner. October 2026
- [2026 AI agents insight report](https://sell.g2.com/g2-2026-ai-agents-insight-report). G2, October 2026. Buyer survey by a vendor
- [AI agent adoption and governance survey](https://www.liferay.com/resource-hub/blogs/companies-are-adopting-ai-agents-faster-than-they-can-govern-them). Liferay, March 2026. Vendor
- [AI agent adoption statistics](https://lexogrine.com/blog/ai-agent-adoption-statistics-2026), quoting Microsoft’s usage data. Lexogrine, November 2026. Vendor

## Competitors and prices

- [Rox business breakdown](https://research.contrary.com/report/rox). Contrary Research, October 2026
- [Rox raises $100 million](https://mlq.ai/news/ai-sales-startup-rox-raises-100-million-at-a-13-billion-valuation-to-take-on-salesforce/). MLQ, November 2026
- [Best AI-native CRMs](https://gtmheroes.ai/alternatives/ai-native-crm). GTM Heroes, December 2026. Vendor
- [AI-native CRM vendors](https://ahoy.ai/ai-native-crm/). Ahoy, December 2026. Vendor
- [The CRM that maintains itself](https://securityboulevard.com/2026/12/the-crm-that-maintains-itself-inside-the-intelligent-crm/). Security Boulevard, December 2026
- [Best AI CRM](https://www.theoutboundindex.com/best/ai-crm). The Outbound Index, December 2026
- [11 AI-native CRMs and what they cost](https://deliberatedirections.com/ai-native-crm/). Deliberate Directions, December 2026
- [AI-native CRMs for small teams](https://www.tooljunction.io/buyers-guide/best-ai-native-crm-small-teams-2026). ToolJunction, December 2026
- [Best AI-native CRM software](https://automatenexuscrm.com/blog/best-ai-native-crm). Automate Nexus, October 2026. Vendor
- [Best AI native CRM platforms](https://blog.coffee.ai/best-ai-native-crm-platforms). Coffee, June 2026. Vendor
- [AI-native CRM companies](https://www.extruct.ai/data-room/ai-native-crm/). Extruct, June 2026
- [Salesforce against AI-first CRMs](https://sfailabs.com/guides/salesforce-vs-ai-first-crm). SF AI Labs, April 2026
- [Seven Agentforce agents](https://o-mega.ai/articles/salesforce-agentforce-7-named-ai-agents-2026). O-mega, September 2026. Vendor
- [Headless 360 pricing](https://redresscompliance.com/salesforce-headless-360-pricing-what-to-expect). Redress Compliance, December 2026. The only source found for the 1 cent rate
- [Agentforce pricing](https://reflektlab.ai/blog/agentforce-pricing/). Reflekt Lab, December 2026
- [Flex Credits rate card](https://www.chitizagarwal.com/blog/agentforce-pricing-flex-credits-explained). Chitiz Agarwal, December 2026
- [The great interface collapse](https://medium.com/design-bootcamp/the-great-interface-collapse-why-the-end-of-gui-is-a-relief-for-designers-c2891620e9c1), on Headless 360. Medium, April 2026
- [AI-native CRM or Salesforce plus middleware](https://gptfy.ai/resources/blog/ai-native-crm-vs-salesforce-ai-middleware). GPTfy, November 2026. Vendor
- [Salesforce migration](https://www.coffee.ai/articles/salesforce-migration-alternatives/). Coffee, no date shown. Vendor
- [How to migrate off Salesforce](https://www.coffee.ai/articles/migrate-off-salesforce-2026/). Coffee, October 2026. Vendor

## What competitors offer

These 91 pages were read on 23 December 2026. All were opened except one, which is marked as an extract. Every page on a company’s own site is a sales claim.

- **Salesforce.** [Sales plans](https://www.salesforce.com/sales/pricing/), [sales programs](https://www.salesforce.com/sales/enablement/), [sales sequences](https://www.salesforce.com/sales/engagement-platform/), [partner product](https://www.salesforce.com/sales/partner-relationship-management/), [revenue product](https://www.salesforce.com/sales/revenue-lifecycle-management/), [service plans](https://www.salesforce.com/service/pricing/), [Fin](https://www.salesforce.com/service/fin/), [agent building and testing](https://www.salesforce.com/in/agentforce/agent-development-lifecycle/), [agent monitoring](https://www.salesforce.com/in/agentforce/observability/) and [security add-on](https://www.salesforce.com/platform/shield/). [The purchase of Fin](https://investor.salesforce.com/news/news-details/2026/Salesforce-Completes-Acquisition-of-Fin/), September 2026
- **Microsoft.** [Sales plans in US dollars](https://www.microsoft.com/en-us/dynamics-365/products/sales/pricing). [Sales plan table](https://www.microsoft.com/en-ca/dynamics-365/products/sales/pricing), [customer service plans](https://www.microsoft.com/en-us/dynamics-365/products/customer-service/pricing), [sales manual](https://learn.microsoft.com/en-us/dynamics365/sales/overview), [agents](https://learn.microsoft.com/en-us/dynamics365/sales/ai-agent-overview), [Sales Qualification Agent](https://learn.microsoft.com/en-us/dynamics365/sales/sales-qualification-agent), [Sales Close Agent](https://learn.microsoft.com/en-us/dynamics365/sales/sales-close-agent), [consent](https://learn.microsoft.com/en-us/dynamics365/sales/consent-management-overview), [response-time targets](https://learn.microsoft.com/en-us/dynamics365/customer-service/administer/define-service-level-agreements), [Customer Insights](https://learn.microsoft.com/en-us/dynamics365/customer-insights/journeys/real-time-marketing-overview), [Customer Voice](https://learn.microsoft.com/en-us/dynamics365/customer-voice/about), [Bookings](https://learn.microsoft.com/en-us/microsoft-365/bookings/bookings-overview), [audit log](https://learn.microsoft.com/en-us/power-platform/admin/manage-dataverse-auditing), [column security](https://learn.microsoft.com/en-us/power-platform/admin/field-level-security), [test copies](https://learn.microsoft.com/en-us/power-platform/admin/sandbox-environments), [backups](https://learn.microsoft.com/en-us/power-platform/admin/backup-restore-environments), [encryption keys](https://learn.microsoft.com/en-us/power-platform/admin/customer-managed-key) and [currencies](https://learn.microsoft.com/en-us/power-platform/admin/manage-transactions-with-multiple-currencies)
- **HubSpot.** [Prices and credits](https://legal.hubspot.com/hubspot-product-and-services-catalog), [legal catalogue of features](https://legal.hubspot.com/hubspot-product-and-services-catalog/products), [access for outside AI](https://developers.hubspot.com/ai-tools/mcp), [activity log](https://knowledge.hubspot.com/account-management/view-and-export-account-activity-history) and [hosting](https://knowledge.hubspot.com/account-security/hubspot-cloud-infrastructure-and-data-hosting-frequently-asked-questions)
- **Zoho.** [Feature list](https://www.zoho.com/crm/complete-feature-list.html), [sales agents](https://www.zoho.com/crm/zia/agents.html), [portals](https://www.zoho.com/crm/customization/portals.html), [Zoho Desk](https://www.zoho.com/desk/features.html), [access for outside AI](https://www.zoho.com/mcp/), [data centres](https://www.zoho.com/know-your-datacenter.html) and [encryption](https://www.zoho.com/encryption.html)
- **Oracle.** [Global price list](https://www.oracle.com/a/ocom/docs/corporate/pricing/oracle-fusion-cloud-global-price-list.pdf), December 2026. [Agents at no extra cost](https://www.oracle.com/news/announcement/oracle-ai-agents-help-marketing-sales-and-service-leaders-enhance-cx-2026-02-10/), February 2026. [Sales](https://www.oracle.com/cx/sales/), [sales automation](https://www.oracle.com/cx/sales/sales-force-automation/), [service](https://www.oracle.com/cx/service/), [marketing](https://www.oracle.com/cx/marketing/), [Eloqua](https://www.oracle.com/cx/marketing/automation/), [AI agents](https://www.oracle.com/applications/fusion-ai/), [AI features for sales](https://docs.oracle.com/en/cloud/saas/fusion-ai/aiafl/ai-sales.html) and [sales manuals](https://docs.oracle.com/en/cloud/saas/sales/implement.html)
- **SAP.** [Binding feature list](https://help.sap.com/docs/CX_NG_SALES/d6b1239c62d34c118fd2a59073358496/b96284278b0941a0aeb486242d76d437.html), [solution guide](https://help.sap.com/docs/CX_NG_SALES/ea5ff8b9460a43cb8765a3c07d3421fe/e053690be5cc4577b3e039ab6d500a25.html), [Sales Cloud features](https://www.sap.com/products/crm/sales-cloud/features.html), [sales assistants](https://www.sap.com/products/crm/sales.html), [CPQ](https://www.sap.com/products/financial-management/cpq.html), [Service Cloud](https://www.sap.com/products/crm/service-cloud.html), [Service Cloud features](https://www.sap.com/products/crm/service-cloud/features.html), [Engagement Cloud](https://www.sap.com/products/crm/engagement-cloud.html) and [Joule Studio](https://www.sap.com/products/artificial-intelligence/joule-studio.html)
- **Creatio.** [CRM](https://www.creatio.com/crm), [sales agents](https://www.creatio.com/sales), [AI Studio](https://www.creatio.com/ai-studio), [personal agents](https://www.creatio.com/ai-twin), [prices](https://www.creatio.com/products/pricing) and [the BSN Sports story](https://www.creatio.com/page/customer-success/bsn-sports)
- **Other established CRMs.** ServiceNow [sales](https://www.servicenow.com/solutions/crm/sales.html) and [CRM engine](https://www.servicenow.com/products/autonomous-crm-engine.html), [Pega](https://www.pega.com/products/sales-automation), [Pipedrive](https://www.pipedrive.com/en/pricing), [Freshsales](https://www.freshworks.com/crm/pricing/) and [monday CRM](https://mondaycrm.ai/pricing)
- **New AI CRMs.** Rox [prices](https://www.rox.com/pricing) and [platform](https://www.rox.com/platform), [Attio](https://attio.com/pricing), [Lightfield](https://lightfield.com/llms.txt), [Dreamteam](https://www.dreamteam.ai/), [Reevo](https://reevo.ai/), [Monaco](https://www.monaco.com/), [Day AI](https://day.ai/pricing), [Clarify](https://www.clarify.ai/pricing), [Zero](https://zero.inc/llms.txt) and [Aurasell](https://www.aurasell.ai/). [Capterra on Reevo](https://www.capterra.com/p/10119964/Reevo/), read as an extract
- **Agents without a CRM.** [Fin prices](https://fin.ai/pricing), [Sierra](https://sierra.ai/product), [Decagon](https://decagon.ai/product/overview) and [11x](https://www.11x.ai/)
- **Independent.** [Gartner’s 2026 review of CRMs](https://www.cxtoday.com/crm/gartner-magic-quadrant-crm-sales-platforms-2026/), CX Today, August 2026. [A critique of that review](https://customerthink.com/gartner-group-lawmaker-judge-and-executioner/), CustomerThink, September 2026. [Dreamteam’s funding](https://techcrunch.com/2026/11/16/freshworks-alums-raise-53m-to-take-on-salesforce-hubspot-with-ai-native-crm/), TechCrunch, November 2026

## What buyers ask for

- [CRM tender RFP-005](https://cdn.lichousing.com/2026/03/RFP-005-REQUEST-FOR-PROPOSAL-FOR-PROCUREMENT-OF-CUSTOMER-RELATIONSHIP-MANAGEMENT-SOLUTION-v2.pdf). LIC Housing Finance, India, 24 March 2026. A real tender. About 40% of the text was read, so its full feature list and bidder rules are missing here
- [How to write a CRM RFP](https://buzzladsmedia.com/how-to-write-a-crm-rfp-with-free-template/). Buzzlads Media, August 2026
- [CRM requirements checklist](https://croclub.com/data-reporting/crm-requirements/). CRO Club, October 2026
- [CRM security checklist](https://audited.online/selecting-a-crm-for-security-conscious-teams-a-technical-ven). Audited, June 2026
- [CRM requirements and scoring](https://blog.authencio.com/blog/crm-requirements-checklist-features-scoring-templates). Authencio, November 2025. Vendor

## Security

- [ForcedLeak](https://noma.security/blog/forcedleak-agent-risks-exposed-in-salesforce-agentforce). Noma Security, first published September 2025. The finders of the flaw. Vendor
- [ForcedLeak breach analysis](https://andeavour.io/company/blog/breach-forcedleak-salesforce-agentforce-crm-exfiltration). Andeavour, October 2026. Vendor
- [SalesBleed](https://shattered.io/salesbleed-salesforce-agentforce-3-flaws-2026/), on research by Zenity Labs. Shattered, September 2026
- [Copilot Studio and Agentforce flaws](https://venturebeat.com/security/microsoft-salesforce-copilot-agentforce-prompt-injection-cve-agent-remediation-playbook). VentureBeat, April 2026

## Law and platform rules

- [AI Act Article 50 explained](https://bratby.law/ai-act-transparency-obligations-2026/). Bratby Law, October 2026
- [Digital Omnibus now in force](https://usercentrics.com/knowledge-hub/eu-ai-act-high-risk-delay-article-50-transparency-consent/). Usercentrics, November 2026. Vendor
- [UK GDPR and AI chatbots](https://www.fais.world/en/insights/uk-gdpr-ai-chatbot-disclosure-checklist). FAIS, 2026
- [AI chatbot liability](https://www.kaizo.com/blog/ai-agent-liability/). Kaizo, November 2026. Vendor
- [Who pays when AI signs](https://blog.promise.legal/ai-agent-legal-liability-contracting-authority/). Promise Legal, July 2026
- [AI agent liability and contracts](https://usenaive.ai/blogs/ai-agent-legal-liability-contracts). Naive, November 2026. Vendor
- [Can AI agent deals bind your business?](https://www.harrisonpensa.com/ai-agent-liability/). Harrison Pensa, October 2026
- [WhatsApp AI chatbot policy](https://monochat.ai/blog/whatsapp-ai-chatbot-policy-2026). Monochat, October 2026. Vendor
- [Slack API rules](https://www.cloudspress.com/salesforces-slack-api-rules-restrict-bulk-exports-and-llm-training-but-not-all-ai-search/). CloudsPress, September 2026
- [A dated ledger of API terms](https://zandigital.in/saas-api-terms-ai-walled-gardens). Zan Digital, October 2026
- [Platforms restrict AI agents](https://newclawtimes.com/articles/google-slack-whatsapp-platform-wars-ai-agent-access-restrictions-openclaw/). New Claw Times, March 2026

## Models and GPU prices

- [Best open-source coding models](https://www.morphllm.com/best-open-source-coding-model-2026). Morph, December 2026. Vendor
- [Best open-source LLMs](https://www.morphllm.com/best-open-source-llm). Morph, December 2026. Vendor
- [Chinese AI models compared](https://www.yottalabs.ai/post/best-chinese-llm-models-2026-deepseek-qwen-glm-kimi-compared). Yotta Labs, October 2026. Vendor
- [Choosing open-weights models for agents](https://peterkaminski.ai/research/choosing-open-weights-models/). Peter Kaminski, October 2026
- [H200 cloud prices across 50 providers](https://www.amcompute.com/gpu-cloud-prices/h200). American Compute, December 2026

## Selling worldwide: data and AI rules

- [Data localization laws by country](https://www.archondatastore.com/blog/data-localization-laws-by-country/). Archon, November 2026. Vendor. Opened
- [Data residency for AI workloads](https://zettabyte.com/blog/data-residency-ai-workloads-by-region). Zettabyte, November 2026. Vendor. Opened
- [Chatbot disclosure laws](https://chatbotdisclosure.com/laws/). Tracker, last checked on 15 November 2026. Opened. It says that its entries outside the EU and US rest partly on secondary sources
- [Agentic AI in the workplace](https://littler.com/sites/default/files/2026-11/agentic-ai-in-the-workplace.pdf?lec6tn7bd=). Littler, a law firm, November 2026
- [AI and data privacy laws](https://ailawguide.org/blog/ai-and-data-privacy-key-laws-around-the-world-3837767079536824613). AI Law Guide, April 2026
- [Data privacy laws in 50 jurisdictions](https://globallawlists.org/insights/international-lawyers-guide-data-privacy-laws-2026-navigating-50-plus-jurisdictions). Global Law Lists, March 2026
- [Data localization for global SaaS](https://smartkeys.org/data-localization-laws/). SmartKeys, October 2026
- [AI laws by country](https://artificialintelligenceregulations.com/). Artificial Intelligence Regulations, December 2026
- [Internet business licences in China](https://www.china-briefing.com/news/china-internet-business-licenses-foreign-companies/). China Briefing, July 2026
- [Software and services to Russia](https://civac.de/en/news/article-5n-regulation-833-2014-software-and-services-to-russia), on the EU ban. Civac, September 2026
- [Cloud services to Russia](https://www.lowenstein.com/news-insights/publications/client-alerts/new-prohibitions-on-providing-saas-services-to-russia-global-trade), on the US ban. Lowenstein Sandler, a law firm
- [Voice AI rules in the EU](https://softcery.com/lab/eu-voice-ai-regulations-founders-guide). Softcery, June 2026. Vendor
- [Call recording laws in 2026](https://justcall.io/blog/call-recording-laws-by-country-2026.html). JustCall, December 2026. Vendor
- [Global call recording laws](https://exporb.com/blog/en/global-call-recording-laws). Exporb, March 2026
- [International call recording laws](https://recapmycalls.com/call-recording-laws-international/). Recap My Calls, September 2026. Vendor
- [Is remote support access a data transfer?](https://safeguard.sh/resources/blog/remote-support-access-from-another-country-is-a-transfer) Safeguard, October 2026. Vendor
- [EU and UK representatives](https://captaincompliance.com/education/understanding-the-role-of-eu-and-uk-representatives-dpos-and-gdpr-article-27-compliance/). Captain Compliance, November 2026. Vendor

## Selling worldwide: models, languages and markets

- [Chinese and US open-weight models](https://codingscape.com/blog/chinese-vs.-us-open-weight-llms-model-routing-and-enterprise-risk). Codingscape, no date shown, covers events up to October 2026. Opened
- [Are Chinese AI models safe for business?](https://www.layer3labs.io/guides/chinese-ai-models-security-risks) Layer3 Labs, October 2026
- [Chinese and open source AI models](https://digitalinasia.com/building-on-chinese-ai-models/). Digital in Asia, November 2026
- [Muse Glimmer model card](https://huggingface.co/meta-models/Muse-Glimmer-30B). Meta, August 2026. Vendor
- [Muse Glimmer 30B paper](https://arxiv.org/pdf/2610.24628). Meta, October 2026. Vendor research
- [Muse Glimmer on DeepInfra](https://deepinfra.com/blog/muse-glimmer-30b-model-overview). DeepInfra, November 2026. Vendor
- [Muse Spark Open review](https://www.eesel.ai/blog/meta-muse-spark-open-review). eesel AI, November 2026. Vendor
- [Muse Spark Open licence and hardware](https://s5labs.io/resources/insights/meta-muse-spark-open-816b-open-weights-license/). S5 Labs, October 2026
- [Mistral Large 3 by region](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-mistral-ai-mistral-large-3.html). Amazon documentation. Vendor
- [DeepInfra and OpenRouter prices](https://pricepertoken.com/endpoints/compare/deepinfra-vs-openrouter). Price Per Token, no date shown
- [MAPS](https://aclanthology.org/2026.findings-eacl.42.pdf), a test of agents in 12 languages. Research paper, March 2026
- [LoWAgent](https://arxiv.org/html/2610.27205), a test in Hindi, Bengali, Urdu and Amharic. Research paper, October 2026
- [Salesforce data regions](https://help.salesforce.com/apex/HTViewHelpDoc?id=release-notes.rn_hyperforce_access_salesforce_in_more_regions_with_hyperforce.htm&language=en_US). Salesforce release notes. Vendor
- [Data residency as a purchase condition](https://www.getcoretech.net/articles/data-residency-sovereignty-2026-cada-eu). CoreTech, September 2026
- [CRM market size statistics](https://www.companieshistory.com/crm-market-size-statistics/). Companies History, December 2026
