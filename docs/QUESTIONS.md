# Open questions for the owner

Five questions change the tables, the security or the cost. Each one has a suggested answer, and the plan is already built on it. Without an answer, the agents go on with the suggestion.

## 1. May one person work for several customers with one sign-in?

- **Suggested:** Yes, but only for one customer at a time. The staff of an agency can then switch between its clients, and never see two of them on one screen.
- **Another answer changes:** With a no, one small list of sign-ins and the switch in the top bar fall away (task 1.9). A view across all clients would need a new layer in the permission service, and we advise against it.

## 2. Which emails does the product keep?

- **Suggested:** Only emails with people who are in the CRM. The text goes into the file storage of the home region. The rest of a mailbox is never copied.
- **Another answer changes:** Whole mailboxes would need far more storage and bring private mail into the product, and security teams of customers would ask more questions. With no texts at all, the agent loses its best source for next steps (tasks 6.1 to 6.3).

## 3. Do we write down who looked at which record?

- **Suggested:** Only for exports, for records with a label such as "confidential", for our support staff and for agents. A customer can switch on more.
- **Another answer changes:** Writing down every look would add about 60 million rows a day at full size. That is a guess: 300,000 people who open 200 records a day. In some countries, employees also have a say in such a log (tasks 1.8 and 15.6).

## 4. Who wins when the old CRM and our product change the same field within a minute?

- **Suggested:** A person wins against an agent. Otherwise the later change wins. The log keeps both values, and one click puts the other one back.
- **Another answer changes:** If the old CRM always wins, the sync gets simpler, but changes by the agent can disappear again (tasks 3.4 and 3.5).

## 5. How long do we keep the log and the steps of the agent?

- **Suggested:** The log of all changes for seven years, the steps of the agent for one year, and the texts that went to the model for 30 days. A customer can choose other periods.
- **Another answer changes:** At full size, the proof of all changes fills about 19 GB a day, by the estimate in `scripts/capacity.mjs`. So everything older than three months moves out of the database into sealed files. Longer periods cost storage, and shorter ones make it harder to explain an old change (tasks 1.8, 1.14 and 15.6).
