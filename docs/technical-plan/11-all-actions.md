# All 269 actions

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Every button, every call of the API and every step of the agent is one of these actions. The four risks are explained in the tab Interfaces. The input and the answer of each action stand in `plan/actions.json` and in the description of the API.

“For people only” means that an agent never runs the action, whatever its level. “From outside only” means that one of our own connections runs it when something comes in.

## Action layer

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `run.undo` | Put back everything that one run changed | Internal | No: run the change again |
| `audit.search` | Search the audit log | Read | Nothing to undo |
| `job.get` | Show how far a long job is | Read | Nothing to undo |
| `job.pause` | Pause a long job, or let it go on | Internal | Yes |
| `audit.check_chain` | Check that no entry is missing from the log | Read | Nothing to undo |

## Customers

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `tenant.create` | Add a customer | Restricted | Yes |
| `tenant.set_plan` | Change the plan, the seats or a limit | Restricted | Yes |
| `tenant.suspend` | Block a customer, or open it again | Restricted | Yes |
| `tenant.close` | End a customer. The data is deleted 30 days later | Restricted | Yes |
| `tenant.set_flag` | Switch a feature on or off for a customer | Restricted | Yes |
| `usage.get` | Show what a customer used | Read | Nothing to undo |
| `bill.prepare` | Work out a bill from the use | Internal | Yes |
| `bill.send` | Send a bill | External | No: a bill that went out needs a correction |

## People and access

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `record.explain_access` | Say why a person can see a record | Read | Nothing to undo |
| `user.invite` | Invite a person | Restricted | Yes |
| `user.deactivate` | Switch a person off and hand over their records | Restricted | Yes |
| `role.update` | Change what a role may do | Restricted | Yes |
| `record.share` | Share one record with one person | Internal | Yes |
| `support.allow` | Let our support team in for a limited time. For people only | Restricted | Yes |
| `sign_in.set_provider` | Connect the customer’s own sign-in system | Restricted | Yes |
| `sign_in.set_rules` | Set session length, allowed networks and passkeys | Restricted | Yes |
| `directory.map_group` | Give a group of the directory a role and a team | Restricted | Yes |
| `session.end` | End a session on one device | Internal | No: the person signs in again |
| `team.save` | Add or change a team | Restricted | Yes |
| `user.update` | Change manager, team or roles of a person | Restricted | Yes |
| `sharing_rule.save` | Share records that fit a rule | Restricted | Yes |
| `sharing_rule.delete` | Remove a sharing rule | Restricted | Yes |
| `support.end` | End the access of our support team | Internal | No: the customer can allow it again |

## Objects and fields

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `record.find` | Find records in words or with filters | Read | Nothing to undo |
| `record.get` | Open one record with its timeline | Read | Nothing to undo |
| `view.save` | Save a list view | Internal | Yes |
| `file.attach` | Attach a file to a record | Internal | Yes |
| `record.change_owner` | Give a record to another person | Internal | Yes |
| `record.delete` | Move a record to the recycle bin | Restricted | Yes |
| `record.restore` | Take a record out of the recycle bin | Internal | Yes |
| `record.merge` | Merge two records into one | Restricted | Yes |
| `object.create` | Add a kind of record | Restricted | Yes |
| `field.create` | Add a field | Restricted | Yes |
| `field.delete` | Remove a field that nothing uses | Restricted | Yes |
| `layout.update` | Change a form | Restricted | Yes |
| `link_type.create` | Add a kind of link between two kinds of record | Restricted | Yes |
| `link.create` | Link two records | Internal | Yes |
| `value.explain` | Show where a value comes from | Read | Nothing to undo |
| `label.set` | Put a label on a value or a record, or take it off | Restricted | Yes |
| `object.update` | Change the name or the number format of a kind of record | Restricted | Yes |
| `object.delete` | Remove a kind of record that nothing uses | Restricted | Yes |
| `field.update` | Change the rules of a field | Restricted | Yes |
| `validation_rule.save` | Add or change a rule that must hold before saving | Restricted | Yes |
| `validation_rule.delete` | Remove such a rule | Restricted | Yes |
| `custom_record.create` | Add a record of a custom kind | Internal | Yes |
| `custom_record.update` | Change a record of a custom kind | Internal | Yes |
| `record.history` | Show what changed on a record, and who did it | Read | Nothing to undo |
| `view.delete` | Delete a list view | Internal | Yes |
| `file.get_link` | Give a link to a file that works for five minutes | Read | Nothing to undo |
| `file.delete` | Delete a file | Restricted | Yes |
| `link.end` | End a link between two records | Internal | Yes |

## Companies, people and activities

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `account.create` | Add a company | Internal | Yes |
| `account.update` | Change fields of a company | Internal | Yes |
| `contact.create` | Add a person | Internal | Yes |
| `contact.update` | Change fields of a person | Internal | Yes |
| `lead.create` | Add a lead | Internal | Yes |
| `lead.convert` | Turn a lead into a contact, a company and a deal | Internal | Yes |
| `activity.log` | Log an email, call, meeting or note | Internal | Yes |
| `task.create` | Add a task with a due date | Internal | Yes |
| `task.complete` | Close a task | Internal | Yes |
| `duplicate.find` | Find records that look the same | Read | Nothing to undo |
| `import.preview` | Map the columns and try an import | Read | Nothing to undo |
| `import.start` | Run an import | Restricted | Yes |
| `export.start` | Export records to a file | Restricted | No: a file that left can’t be called back |
| `activity.update` | Change a logged activity or its records | Internal | Yes |
| `duplicate.dismiss` | Say that two records are different | Internal | Yes |
| `duplicate_rule.save` | Set when two records count as the same | Restricted | Yes |

## Approvals

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `approval.list` | Show what waits for a person | Read | Nothing to undo |
| `approval.decide` | Say yes or no. Only a person can do this. For people only | Restricted | No: the change behind it has its own undo |
| `approval.delegate` | Name a stand-in while away. For people only | Internal | Yes |
| `batch.prepare` | Fix a batch and draw its sample | Internal | Yes |
| `batch.run` | Run an approved batch | Restricted | Yes |
| `approval_policy.save` | Set who has to agree to what | Restricted | Yes |
| `approval.request` | Send a record through its approval policy | Internal | Yes |
| `approval.withdraw` | Take a request back | Internal | No: it can be asked again |

## Products and prices

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `product.save` | Add or change a product | Restricted | Yes |
| `bundle.save` | Set what a bundle contains | Restricted | Yes |
| `price_book.save` | Add or change a price book | Restricted | Yes |
| `price.set` | Set the price, the cost and the tiers of a product | Restricted | Yes |
| `price.work_out` | Work out a price with tiers, discount and dates | Read | Nothing to undo |

## Mail, calendar, chat and phone

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `mail.draft` | Write a draft | Internal | Yes |
| `mail.send` | Send an email | External | No: a sent email can’t be called back |
| `mail.file` | Put a message on the right record | Internal | Yes |
| `meeting.find_times` | Find free times on both sides | Read | Nothing to undo |
| `meeting.book` | Send an invitation | External | No: the other side was told, so it sends a cancellation |
| `consent.check` | Say whether a person may be contacted, and why | Read | Nothing to undo |
| `consent.record` | Save a yes or a no, with its proof | Internal | Yes |
| `mailbox.connect` | Connect a mailbox and a calendar | Restricted | Yes |
| `mailbox.disconnect` | Disconnect a mailbox | Restricted | Yes |
| `template.save` | Add or change a template | Internal | Yes |
| `thread.assign` | Give a thread of the shared inbox to a person | Internal | Yes |
| `chat.reply` | Answer in a chat | External | No: the other side has read it |
| `chat.hand_over` | Hand a chat to a person, with a summary | Internal | Yes |
| `sms.send` | Send a text message | External | No: a sent message can’t be called back |
| `call.place` | Call somebody with an AI voice | External | No: the call took place |
| `call.save_notes` | Save the notes and next steps of a call | Internal | Yes |
| `meeting.move` | Move a meeting | External | No: the guests were told, so move it again |
| `meeting.cancel` | Cancel a meeting | External | No: the guests were told, so book a new one |
| `meeting_page.save` | Set up a page where others book a time | Internal | Yes |
| `country_rule.get` | Show what a country allows | Read | Nothing to undo |
| `mail.take` | Save an email that came in. From outside only | Internal | No: the email stays in the mailbox |
| `mail.take_report` | Save what a mail server reports about an email. From outside only | Internal | No: the report is a fact |
| `meeting.take` | Save a change that was made in the calendar. From outside only | Internal | No: the calendar decides |
| `chat.take` | Save a chat or text message that came in. From outside only | Internal | No: the message was written |
| `call.take` | Save that a call began or ended. From outside only | Internal | No: the call took place |

## Sales

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `deal.create` | Add a deal | Internal | Yes |
| `deal.update` | Change fields of a deal | Internal | Yes |
| `deal.change_stage` | Move a deal to another stage | Internal | Yes |
| `deal.set_next_step` | Set the next step of a deal | Internal | Yes |
| `deal.list_stalled` | List deals without activity, with the reason | Read | Nothing to undo |
| `pipeline.update` | Change stages and their rules | Restricted | Yes |
| `forecast.explain` | Show what changed since last week | Read | Nothing to undo |
| `forecast.submit` | Save a person’s forecast | Internal | Yes |
| `lead.score` | Score a lead and show the reasons | Internal | Yes |
| `lead.route` | Give a lead to the right person | Internal | Yes |
| `assignment.accept` | Take over a new lead | Internal | Yes |
| `score_model.publish` | Put a new way of scoring live | Restricted | Yes |
| `routing_rule.save` | Set who gets which new lead | Restricted | Yes |
| `territory.draft` | Draft a new set of territories | Internal | Yes |
| `territory.preview` | Show every account that would move | Read | Nothing to undo |
| `territory.apply` | Put new territories live on their date | Restricted | Yes |
| `sequence.save` | Add or change a sequence | Internal | Yes |
| `sequence.start_people` | Start a sequence for people | External | No: what went out stays out, and the rest can be stopped |
| `sequence.stop_person` | Stop a sequence for one person | Internal | Yes |
| `playbook.save` | Write the steps for a type of deal | Restricted | Yes |
| `playbook.set_step` | Set the step that a deal is on | Internal | Yes |
| `deal.set_team` | Set who works on a deal | Internal | Yes |
| `deal.set_splits` | Set who gets which share | Internal | Yes |
| `deal.set_products` | Set the products of a deal | Internal | Yes |
| `quota.set` | Set the target of a person | Restricted | Yes |
| `forecast.adjust` | Change the forecast of somebody below, with a reason | Internal | Yes |
| `fx_rate.load` | Load the exchange rates of a day. From outside only | Internal | Yes |

## Quotes, contracts and renewals

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `discount_rule.save` | Set the highest discount and the lowest margin | Restricted | Yes |
| `quote.create` | Start a quote for a deal | Internal | Yes |
| `quote.update` | Change the lines or the terms of a quote | Internal | Yes |
| `quote.check` | Check prices, margin and rules of a quote | Read | Nothing to undo |
| `quote.submit_for_approval` | Ask for the approvals that a quote needs | Internal | Yes |
| `quote.send` | Send a quote for signature | External | No: the other side has it, so withdraw it |
| `quote.withdraw` | Withdraw a quote, so that nobody can sign it | Internal | No: make a new version instead |
| `quote.take_signature` | Save what the signature service reports. From outside only | Internal | No: a signature stays |
| `contract.create` | Make a contract from a signed quote | Restricted | Yes |
| `contract.amend` | Add to a running contract, or reduce it | Restricted | Yes |
| `contract.end` | End a contract | Restricted | Yes |
| `renewal.prepare` | Weigh the risk and write the renewal plan | Internal | Yes |
| `renewal.open_deal` | Open the renewal deal | Internal | Yes |
| `revenue.explain` | Show recurring revenue and churn, with each change | Read | Nothing to undo |

## Automations

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `automation.propose` | Build an automation from words | Internal | Yes |
| `automation.test` | Try an automation on real records, without any effect | Read | Nothing to undo |
| `automation.publish` | Put a tested version live | Restricted | Yes |
| `automation.pause` | Pause an automation, or let it go on | Internal | Yes |
| `automation.retry` | Try a failed run again from the step that failed | Internal | No: each step has its own undo |
| `automation.list_runs` | Show the runs of an automation | Read | Nothing to undo |

## Service

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `case.create` | Open a case | Internal | Yes |
| `case.update` | Change a case | Internal | Yes |
| `case.assign` | Give a case to a person or a queue | Internal | Yes |
| `case.reply` | Answer a customer | External | No: a sent answer can’t be called back |
| `case.solve` | Mark a case as solved | Internal | Yes |
| `case.reopen` | Open a case again | Internal | Yes |
| `case.merge` | Merge two cases | Restricted | Yes |
| `case.escalate` | Move a case up, with the reason | Internal | Yes |
| `case.propose_goodwill` | Propose a refund or a credit | Internal | Yes |
| `queue.save` | Set up a queue and its people | Restricted | Yes |
| `service_target.save` | Set how fast an answer has to come | Restricted | Yes |
| `work_hours.save` | Set working hours and holidays | Restricted | Yes |
| `macro.save` | Save several steps as one click | Internal | Yes |
| `macro.run` | Run saved steps on a case | Internal | Yes |
| `survey.send` | Ask a customer how it went | External | No: a sent question can’t be called back |
| `article.find` | Find help articles | Read | Nothing to undo |
| `article.draft` | Write or change a help article | Internal | Yes |
| `article.publish` | Put an article live | Restricted | Yes |
| `portal_user.invite` | Invite a customer to the portal | External | No: the invitation is out, so switch the sign-in off |

## Marketing

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `segment.save` | Add or change a segment | Internal | Yes |
| `segment.count` | Count the people in a segment, and how many may be contacted | Read | Nothing to undo |
| `campaign.save` | Add or change a campaign | Internal | Yes |
| `mailing.prepare` | Prepare a mailing and show who gets it | Internal | Yes |
| `mailing.send` | Send a mailing | External | No: what went out stays out, and the rest can be stopped |
| `mailing.stop` | Stop a mailing that is running | Internal | Yes |
| `domain.check` | Check whether a domain may send | Read | Nothing to undo |
| `form.save` | Add or change a form | Internal | Yes |
| `form.publish` | Put a form live | Restricted | Yes |
| `form.take_entry` | Save what a visitor sent. From outside only | Internal | Yes |
| `page.save` | Add or change a landing page | Internal | Yes |
| `page.publish` | Put a page live | Restricted | Yes |
| `source.explain` | Show which contacts led to a deal | Read | Nothing to undo |

## Reports

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `metric.get` | Give a saved number with its link | Read | Nothing to undo |
| `metric.save` | Define a number once for everybody | Restricted | Yes |
| `report.run` | Run a report for today or for a past day | Read | Nothing to undo |
| `report.save` | Save a report | Internal | Yes |
| `dashboard.save` | Save a dashboard | Internal | Yes |
| `delivery.save` | Send a report at fixed times | Internal | Yes |

## Connections

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `sync.status` | Show the last sync and what waits | Read | Nothing to undo |
| `sync.pause` | Pause or start the sync | Restricted | Yes |
| `sync.resolve` | Choose the value that wins in a conflict | Internal | Yes |
| `connection.add` | Connect another system | Restricted | Yes |
| `connection.remove` | Disconnect a system | Restricted | Yes |
| `field_map.propose` | Propose which field there is which field here | Read | Nothing to undo |
| `field_map.save` | Save the field mapping | Restricted | Yes |
| `sync.replay` | Try failed changes again, in order | Internal | No: each change has its own undo |
| `api_client.create` | Give another program a key | Restricted | Yes |
| `api_client.end` | Take a key back | Restricted | No: a key that ended stays ended |
| `webhook.save` | Tell another address about events | Restricted | Yes |
| `webhook.send_again` | Send events again | Internal | No: the other side knows each event by its number |
| `migration.prepare` | Read the old CRM and propose the mapping | Read | Nothing to undo |
| `migration.run` | Move the data, first as a trial | Restricted | Yes |
| `migration.compare` | Compare counts and sums on both sides | Read | Nothing to undo |

## Privacy, keys and restore

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `privacy.find` | Find every trace of a person | Read | Nothing to undo |
| `privacy.export` | Export a person’s data | Restricted | No: a file that left can’t be called back |
| `privacy.delete` | Delete a person everywhere | Restricted | No: a deletion is meant to last |
| `hold.place` | Put a person under legal hold | Restricted | Yes |
| `hold.release` | End a legal hold | Restricted | Yes |
| `retention.set` | Set how long data is kept | Restricted | Yes |
| `tenant.restore` | Take one customer back to a chosen time | Restricted | Yes |
| `sandbox.create` | Make a masked copy to try things in | Internal | Yes |
| `release.compare` | Show what differs between sandbox and live | Read | Nothing to undo |
| `release.go_live` | Move tested settings to live | Restricted | Yes |
| `key.use_own` | Use a key that the customer holds | Restricted | Yes |
| `key.change` | Change the key of a tenant | Restricted | No: old data keeps its key until it is locked again |
| `log_stream.save` | Send the log to the customer’s own system | Restricted | Yes |
| `tenant.export_all` | Export everything that a customer has | Restricted | No: a file that left can’t be called back |
| `privacy.correct` | Correct a person’s data everywhere | Internal | Yes |

## Agents

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `agent.start` | Start a job | Internal | Yes |
| `agent.stop` | Stop one job, one agent or all of them | Internal | Yes |
| `agent.set_level` | Move a kind of work up or down. For people only | Restricted | Yes |
| `agent.request_review` | Ask a person to review an automatic decision | Internal | Yes |
| `memory.save` | Remember a fact about a record | Internal | Yes |
| `memory.delete` | Forget a fact | Internal | No: forgetting is meant to last |
| `rule.propose` | Propose a new test and rule from a correction | Internal | Yes |
| `tenant.set_models` | Choose the countries and models | Restricted | Yes |
| `web.read` | Read one page of an allowed site | Read | Nothing to undo |
| `fact.propose` | Propose a value from the web, with its source | Internal | Yes |
| `agent.save` | Describe an agent’s job and limits | Restricted | Yes |
| `agent.test` | Run an agent’s test set | Read | Nothing to undo |
| `agent.publish` | Put a tested agent live | Restricted | Yes |
| `agent.set_limits` | Change the limits of an agent | Restricted | Yes |
| `instruction.approve` | Say yes or no to a new rule for the agent. For people only | Restricted | Yes |
| `review.decide` | Decide after a second look by a person. For people only | Restricted | No: the change behind it has its own undo |
| `sample.judge` | Say whether a sampled change was right. For people only | Restricted | Yes |
| `run.get` | Show what a job did, step by step | Read | Nothing to undo |

## Conversation

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `conversation.link_channel` | Link a Slack or Teams user to a sign-in | Internal | Yes |
| `notice.choose` | Choose how to hear about something | Internal | Yes |

## Growth

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `what_if.try` | Try up to 50 actions in a copy | Read | Nothing to undo |
| `what_if.make_real` | Make a copy real, exactly as it was shown | Restricted | Yes |
| `decision.save` | Save a decision with its options and evidence | Internal | No: a decision stays on record, and a newer one can replace it |
| `decision.find` | Find past decisions and their results | Read | Nothing to undo |
| `goal.set` | Set a goal and the limits of the team | Internal | Yes |
| `goal.plan` | Find the best plan for a goal | Read | Nothing to undo |
| `plan.start` | Start the moves of a plan, each at the level of its own kind of work | Internal | Yes |
| `growth.find` | Find what similar customers use and this one doesn’t | Read | Nothing to undo |
| `bottleneck.find` | Find where deals wait, and what that costs | Read | Nothing to undo |
| `contact.find_way` | Find the strongest way to a person | Read | Nothing to undo |
| `way.compare` | Show what each way of selling adds, with its range | Read | Nothing to undo |
| `play_test.start` | Start a fair test of two ways | Internal | Yes |
| `play_test.stop` | Stop a fair test | Internal | Yes |
| `growth.prove` | Show what the agent added, as a range | Read | Nothing to undo |
| `learned_rule.list` | Show the rules that were found in past decisions | Read | Nothing to undo |
| `learned_rule.accept` | Turn a found rule into a real one. For people only | Restricted | Yes |
| `learning.share` | Allow or stop shared learning. For people only | Restricted | No: numbers that were passed on are already part of an average |

## Care of the product

| Action | What it does | Risk | Undo |
| --- | --- | --- | --- |
| `setup.propose` | Propose the fields, roles and first jobs of a new customer | Read | Nothing to undo |
| `setup.apply` | Set up a new customer as shown in the copy | Restricted | Yes |
| `care.check` | Check the parts of the product | Read | Nothing to undo |
| `care.repair` | Repair a fault that has a way back | Internal | Yes |
| `care.report` | Show what was checked and repaired in a month | Read | Nothing to undo |
| `update.move_ring` | Move a customer to another update group | Restricted | Yes |
| `setup.answer` | Answer a question of the set-up | Restricted | Yes |
