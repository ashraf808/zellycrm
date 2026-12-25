# Architecture

This draft was made and checked before the building starts. Task 0.5 begins with it, and three judges look at it in task 0.10. The lists of modules are made by `scripts/architecture.mjs` from `plan/modules.json` and `plan/actions.json`. The database in `db/` and `db/design/` is the same design as code.

## The product in two pages

**One application.** The product is one program with 20 parts, called modules. The same program runs in two ways: as a server that answers people and other programs, and as a worker that does long jobs. That is easier to keep consistent than many small services.

**One home region for each customer.** Database, files, search, copies, logs and calls to the AI model stay there. Outside the region there is only one small list with the name of each customer and its region.

**One door for every change.** A button on a screen, another program, an automation, the sync and the agent all call the same action, for example `deal.change_stage`. There are 269 actions. Each one checks the permission, tries the change, asks for a yes if one is needed, saves, reads back what was saved, and writes the log. Nothing else can change data.

**The agent is a user with less freedom.** It works for one person and can never do more than that person. How much it does alone depends on the kind of work, and it earns each step with checked results. It has no key to the database and no command line.

**One database that keeps customers apart.** Each of the 214 tables holds the number of the customer in every row. The database checks it itself, so a mistake in the program can't show the data of another customer.

**Modules talk in two ways.** A module calls the public functions of a module on its own layer or below. In the other direction it sends an event, for example `quote.signed`, and whoever needs it listens. So a lower module never knows about a higher one, and no circle can grow.

| Layer | Modules |
| --- | --- |
| 9 | Conversation, Growth, Care of the product |
| 8 | Agents |
| 7 | Reports, Connections, Privacy and keys |
| 6 | Service, Marketing |
| 5 | Quotes and contracts, Automations |
| 4 | Mail, calendar, chat and phone, Sales |
| 3 | Companies and people, Approvals, Products and prices |
| 2 | Objects and fields |
| 1 | Customers, People and access |
| 0 | Action layer |

**When something fails.** A server that stops is replaced, and long jobs go on where they were. A second database takes over when the first one stops, with at most five minutes of lost work. When the AI model doesn't answer, a second host takes over, and every screen still works by hand. When a connected system is down, changes wait in a queue.

## The path of one request

1. A person writes "Set the next step of Acme to a call". The server knows from the session who it is, and for which customer.
2. The agent finds the deal with `record.find` and picks the action `deal.set_next_step`.
3. The action layer starts a transaction and sets the customer for it. From here the database shows only the rows of this customer.
4. It saves the retry key. When the same call arrives twice, the second one gets the first answer.
5. The permission service says whether this person may do this to this deal.
6. The dry run works out what would change.
7. The level of this kind of work decides whether a person has to agree first. If so, nothing is saved, and a card shows the old and the new value.
8. The change is made, read back and compared with the request. A difference undoes everything.
9. The change, the entry in the log and the event are saved together, or not at all.
10. The answer comes from the saved record. The search, the totals, the sync and the automations hear the event within seconds.

`src/core/action.ts` is this path as code, and `tests/action.test.ts` tests it.

## Rules for the code

- `src/<module>/` holds the code of one module. It imports only from itself and from the modules that it uses. `scripts/architecture.mjs` checks each import.
- A module changes only its own tables. It reads other tables only through the functions of their module, or in the list and report queries of the permission service.
- Links between tables point to the same layer or a lower one.
- A new table, action or event goes into `db/design/`, `plan/modules.json` or `plan/actions.json` first. The check fails until all of them fit together.
- A hard rule, a threat or the risk of an action may get stronger, and never weaker. `plan/floor.json` holds the least that has to stay, and only the owner changes it.

## Eight tests that every action gets

Make them from the line of the action in `plan/actions.json`. Nobody writes them by hand.

1. The right input works, and the saved record shows it.
2. Trying it only changes nothing.
3. The same call twice does the work once.
4. A record of another customer is not found.
5. A person without the right is refused, and the log says so.
6. An old version number gives a conflict.
7. Undo brings the old values back, and stops when somebody changed the record since.
8. The event and the entry in the log are there.

`tests/action.test.ts` shows all eight for the sample action `deal.set_next_step`. Reading actions go through `src/core/ask.ts`, and `tests/ask.test.ts` shows their tests.

## The 20 modules

<!-- made by scripts/architecture.mjs -->

### Action layer (`core`)

The only door for a change. It checks, tries, saves, reads back and writes down. SPEC.md 3.

- **Uses:** nothing
- **Tables:** action_run, outbox, event_seen, audit_entry, audit_seal, person_key, job, listener_try, duty
- **Actions:** run.undo, audit.search, job.get, job.pause, audit.check_chain
- **Rules that must hold:**
  - The same retry key never does the work twice
  - The answer comes from the saved record, never from the request
  - Undo stops when somebody changed the record since

### Customers (`tenants`)

Who uses the product, where their data lives, and what they pay. SPEC.md 6.1, 6.11.

- **Uses:** Action layer
- **Tables:** tenant, tenant_flag, usage_day, customer_check, bill, bill_line
- **Actions:** tenant.create, tenant.update, tenant.set_plan, tenant.suspend, tenant.close, tenant.set_flag, place.allow, usage.get, bill.prepare, bill.send
- **When something happens elsewhere:**
  - user.changed, user.deactivated: Counts the seats again (60 s)
  - tenant.closing: Stops the bills after the last day and books the deletion for 30 days later (60 s)
- **Rules that must hold:**
  - A tenant on a sanctions list gets no access
  - A tenant that is suspended can still take its data away

### People and access (`access`)

Who may sign in, what they may do and which records they may see. SPEC.md 6.1.

- **Uses:** Action layer, Customers
- **Tables:** app_user, team, role, user_role, record_share, sharing_rule, access_group, record_access, sign_in_provider, sign_in_rule, directory_group, directory_member, user_session, stand_in, support_grant, skill, user_skill
- **Actions:** record.explain_access, user.invite, user.deactivate, role.create, record.unshare, support.ask, me.get, role.update, record.share, support.allow, sign_in.set_provider, sign_in.set_rules, directory.map_group, session.end, team.save, user.update, sharing_rule.save, sharing_rule.delete, support.end
- **When something happens elsewhere:**
  - record.owner_changed, access.changed, user.changed, territory.applied, record.merged, deal.created, deal.changed: Works out again who sees which records (5 s)
  - tenant.changed: Applies a block, or its end, to all sessions of the customer (5 s)
  - user.deactivated: Ends the person's sessions, keys and links to channels (5 s)
  - support.allowed: Ends the access of our support team by itself, after 24 hours at the latest (60 s)
- **Rules that must hold:**
  - Lost access applies everywhere within 60 seconds, running conversations included
  - Counts and totals match the rows that a person may open
  - Somebody who leaves hands over all records and automations in one job
  - Our staff sees nothing before the customer says yes, and never for longer than 24 hours

### Objects and fields (`objects`)

Kinds of record, fields, forms, views, files, history and search, the same for standard and custom objects. SPEC.md 6.2.

- **Uses:** Action layer, People and access
- **Tables:** object_type, field_def, layout, validation_rule, custom_record, field_value, unique_value, saved_view, used_by, field_change, record_redirect, value_source, label, value_label, link_type, link, file, file_link, search_entry
- **Actions:** record.find, record.get, view.save, file.attach, record.change_owner, record.delete, record.restore, record.merge, object.create, field.create, field.delete, layout.create, layout.update, link_type.create, link.create, value.explain, label.save, label.set, object.update, object.delete, field.update, validation_rule.save, validation_rule.delete, custom_record.create, custom_record.update, record.history, view.delete, file.get_link, file.delete, link.end
- **When something happens elsewhere:**
  - account.*, contact.*, lead.*, deal.*, case.*, quote.*, contract.*, activity.*, record.*, article.published: Brings the search entry of the record up to date (5 s)
  - file.attached: Checks the file for harmful code. Nobody can open it before that (60 s)
  - field.changed, object.changed: Fills the index of a field that became searchable, as a long job (60 s)
  - person.forgotten: Deletes the person's files and builds the search entries of all touched records again (60 s)
  - tenant.closing: Deletes all files of the customer after 30 days (60 s)
- **Keeps outside its tables:** files
- **Rules that must hold:**
  - A new field needs no change to the database
  - A field that two automations and a report use can't be deleted
  - Two people edit one record: the second one sees the conflict

### Companies, people and activities (`records`)

The shared records of sales, service and marketing, with one timeline. SPEC.md 6.2.

- **Uses:** Action layer, People and access, Objects and fields
- **Tables:** account, contact, account_contact, lead, activity, activity_link, outside_object, import_job, import_row, export_job, duplicate_rule, duplicate_pair
- **Actions:** account.create, account.update, contact.create, contact.update, lead.create, lead.update, lead.convert, activity.log, task.create, task.complete, duplicate.find, import.preview, import.start, export.start, activity.update, duplicate.dismiss, duplicate_rule.save
- **When something happens elsewhere:**
  - mail.sent, mail.received, chat.received, chat.replied, sms.sent, call.received, call.placed, meeting.booked, meeting.changed, meeting.moved, meeting.cancelled, quote.sent, quote.signed, survey.sent, form.entry_taken: Puts it on the timeline of the right records (5 s)
  - import.started, export.started: Runs the import or export as a long job that can stop and go on (5 s)
  - person.forgotten, tenant.closing: Deletes files of imports and exports (60 s)
- **Keeps outside its tables:** files
- **Rules that must hold:**
  - An import that is killed goes on at the next row, without duplicates
  - A merge of two busy companies loses nothing and can be undone for 30 days

### Approvals (`approvals`)

Every yes that a person gives, for one act or for a chain of people. SPEC.md 6.3.

- **Uses:** Action layer, People and access, Objects and fields
- **Tables:** approval, approval_policy, approval_request, approval_step
- **Actions:** approval.list, approval.decide, approval.delegate, batch.prepare, batch.run, approval_policy.save, approval.request, approval.withdraw
- **When something happens elsewhere:**
  - quote.changed, deal.changed, contract.changed: Starts again exactly those approvals whose values changed (5 s)
  - stand_in.changed, user.deactivated: Passes waiting approvals to the stand-in or the manager (60 s)
- **Rules that must hold:**
  - After an edit, only the approvals that the change affects start again
  - A card runs out when its record changes first
  - An approver who is away has a stand-in

### Products and prices (`catalog`)

What the customer sells, and at which price. SPEC.md 6.6.

- **Uses:** Action layer, People and access, Objects and fields
- **Tables:** product, bundle_item, price_book, price, price_tier
- **Actions:** product.save, bundle.save, price_book.save, price.set, price.work_out
- **Rules that must hold:**
  - One function works out every price in the product, and nothing else does

### Mail, calendar, chat and phone (`messages`)

Everything that goes out to people or comes in from them, and who may be contacted. SPEC.md 6.4.

- **Uses:** Action layer, People and access, Objects and fields, Companies, people and activities
- **Tables:** mailbox, mail_thread, mail_message, mail_copy, template, outbound, do_not_contact, consent, meeting, meeting_guest, meeting_page, channel_account, chat, chat_message, phone_call
- **Actions:** mail.draft, mail.send, mail.file, meeting.find_times, meeting.book, consent.check, consent.record, mailbox.connect, mailbox.disconnect, template.save, thread.assign, chat.reply, chat.hand_over, sms.send, call.place, call.save_notes, meeting.move, meeting.cancel, meeting_page.save, country_rule.get, mail.take, mail.take_report, meeting.take, chat.take, call.take
- **When something happens elsewhere:**
  - approval.decided: Sends what was approved, after it has checked consent, time of day and limits again (5 s)
  - consent.changed, mail.reported: Takes the address out of everything that is planned (5 s)
  - mailbox.changed: Starts or ends reading the mailbox (60 s)
  - user.deactivated: Ends the connection to the person's mailbox and passes open threads on (60 s)
  - person.forgotten: Stops everything planned to this person and deletes the stored texts of their emails (60 s)
  - tenant.closing: Ends all connections to mailboxes (60 s)
- **Keeps outside its tables:** files, mailboxes, phone services
- **Rules that must hold:**
  - No message leaves without a look at the consent just before
  - A free WhatsApp reply is possible for 24 hours, then only an approved template
  - No recording and no AI voice without a consent on file
  - After three days without a connection, the mailbox catches up without gaps or copies

### Sales (`sales`)

Deals from the first contact to the forecast. SPEC.md 6.5.

- **Uses:** Action layer, People and access, Objects and fields, Companies, people and activities, Products and prices, Mail, calendar, chat and phone
- **Tables:** pipeline, stage, deal, deal_stage_history, deal_product, deal_member, deal_split, fx_rate, pipeline_snapshot, quota, forecast, score_model, record_score, routing_rule, assignment, territory_plan, territory, territory_member, account_territory, territory_move, sequence, sequence_step, sequence_person, playbook, playbook_step, deal_playbook
- **Actions:** deal.create, deal.update, deal.change_stage, deal.set_next_step, deal.list_stalled, pipeline.update, forecast.explain, forecast.submit, lead.score, lead.route, assignment.accept, score_model.publish, routing_rule.save, territory.draft, territory.preview, territory.apply, sequence.save, sequence.start_people, sequence.stop_person, playbook.save, playbook.set_step, deal.set_team, deal.set_splits, deal.set_products, quota.set, forecast.adjust, fx_rate.load
- **When something happens elsewhere:**
  - score_model.changed, routing_rule.changed: Scores all open leads again, as a long job (3600 s)
  - lead.created, form.entry_taken: Scores the lead and gives it to the right person (60 s)
  - contact.changed, activity.logged, mail.received: Scores the lead or deal again (60 s)
  - mail.received, chat.received, call.received, meeting.booked, deal.created, case.created, consent.changed: Stops the sequence of this person (5 s)
  - user.deactivated: Passes open deals, leads and tasks on, as one job (60 s)
  - fx_rate.loaded: Works out the amounts of open deals in the main currency again (3600 s)
  - quote.signed: Moves the deal to the won stage, if the pipeline says so (60 s)
- **Rules that must hold:**
  - A split deal counts once for every manager above both people
  - Closed deals keep their value and their owner
  - A sequence stops at the first answer

### Quotes, contracts and renewals (`quotes`)

From the offer to the signature, and on to the renewal. SPEC.md 6.6.

- **Uses:** Action layer, People and access, Objects and fields, Companies, people and activities, Approvals, Products and prices, Sales
- **Tables:** discount_rule, quote, quote_version, quote_line, signature, contract, subscription, revenue_change, renewal, number_counter
- **Actions:** discount_rule.save, quote.create, quote.update, quote.check, quote.submit_for_approval, quote.send, quote.withdraw, quote.take_signature, contract.create, contract.amend, contract.end, renewal.prepare, renewal.open_deal, revenue.explain
- **When something happens elsewhere:**
  - approval.decided: Marks the quote as approved, or gives it back with the reason (5 s)
  - catalog.changed: Shows on drafts that a price has changed. Quotes that were sent keep theirs (60 s)
  - quote.signed: Prepares the contract and asks for the yes (60 s)
  - person.forgotten: Asks the signature service to delete what the law allows to delete (3600 s)
  - tenant.closing: Fetches all signed files and ends the connection (3600 s)
- **Keeps outside its tables:** signature service, files
- **Rules that must hold:**
  - A sent version never changes
  - An offer that was withdrawn can't be signed, not even from an old link
  - An addition ends on the same day as the contract, and costs only the time that is left

### Automations (`automation`)

Work that starts by itself when something happens. SPEC.md 6.3.

- **Uses:** Action layer, People and access, Objects and fields, Approvals
- **Tables:** automation, automation_version, automation_run, automation_step
- **Actions:** automation.propose, automation.test, automation.publish, automation.new_secret, automation.pause, automation.retry, automation.stop_run, automation.list_runs
- **When something happens elsewhere:**
  - *: Starts every live automation that waits for this event (5 s)
  - field.changed, object.changed, pipeline.changed: Tests the automations that use the changed part, and pauses one that would fail (60 s)
  - user.deactivated: Gives the person's automations to somebody else, so that none stops (60 s)
- **Rules that must hold:**
  - A crash at step 5 of 8 goes on at step 5, and no email goes out twice
  - Two automations that set each other off stop after ten rounds
  - A run that waits finishes on the version it started with

### Service (`service`)

Questions and problems of customers, on time. SPEC.md 6.7.

- **Uses:** Action layer, People and access, Objects and fields, Companies, people and activities, Approvals, Mail, calendar, chat and phone, Quotes, contracts and renewals
- **Tables:** support_case, case_clock, service_target, work_hours, holiday, queue, queue_member, queue_source, macro, survey_answer, help_site, article, article_version, article_use, portal_user
- **Actions:** case.create, case.update, case.assign, case.reply, case.solve, case.reopen, case.merge, case.escalate, case.propose_goodwill, case.take_message, queue.save, service_target.save, work_hours.save, macro.save, macro.run, survey.send, survey.take_answer, help_site.save, article.find, article.draft, article.publish, portal_user.invite, portal_user.switch_off
- **When something happens elsewhere:**
  - mail.received, chat.received, call.received: Opens a case, or adds the message to the open one (5 s)
  - mail.sent, chat.replied, activity.logged: Counts an answer that somebody gave past the case, such as from the mailbox itself (5 s)
  - case.created, case.answered, case.changed, case.assigned, case.solved, case.merged, case.escalated, case.message_received, record.owner_changed, service.changed: Starts, pauses or sets the clocks (5 s)
  - contract.created, contract.changed, contract.ended: Sets the promised answer times of the customer (60 s)
  - contact.created, contact.changed: Puts the open cases of an unknown sender on the new person (60 s)
  - approval.decided: Writes the answer to a refund on the case, and gives its owner the task (60 s)
  - person.forgotten: Ends the person's access to the portal (60 s)
- **Rules that must hold:**
  - Four working hours from Friday 17:50 end on Monday at 12:50
  - A new priority counts the time that is already used
  - An answer to a closed case opens it again within 14 days, and a new case after that

### Marketing (`marketing`)

Reaching people who said yes, and knowing what it brought. SPEC.md 6.8.

- **Uses:** Action layer, People and access, Objects and fields, Companies, people and activities, Mail, calendar, chat and phone, Sales
- **Tables:** segment, segment_person, campaign, sending_domain, mailing, mailing_version, mailing_person, form, form_version, form_entry, landing_page, touch, deal_credit
- **Actions:** segment.save, segment.count, campaign.save, mailing.prepare, mailing.send, mailing.stop, domain.check, form.save, form.publish, form.take_entry, page.save, page.publish, source.explain
- **When something happens elsewhere:**
  - contact.*, lead.*, deal.*, record.*, consent.changed: Brings the segments up to date (60 s)
  - consent.changed, mail.reported: Takes the person out of all mailings that aren't sent yet (5 s)
  - deal.created, deal.stage_changed: Gives credit to the contacts that led to the deal (3600 s)
  - person.forgotten: Looks for the person on public pages and reports each page that names them (3600 s)
  - tenant.closing: Takes forms and pages offline (60 s)
- **Keeps outside its tables:** public pages
- **Rules that must hold:**
  - Somebody who unsubscribes during a send gets nothing more
  - Somebody who is a lead and a contact gets one email

### Reports (`reports`)

Numbers with one meaning, for the eyes of each viewer. SPEC.md 6.9.

- **Uses:** Action layer, People and access, Objects and fields, Sales, Service
- **Tables:** metric, report, dashboard, dashboard_tile, report_delivery, deal_total, activity_total, case_total
- **Actions:** metric.get, metric.save, report.run, report.save, dashboard.save, delivery.save
- **When something happens elsewhere:**
  - pipeline.changed, fx_rate.loaded, metric.changed: Works out the totals that depend on it again (3600 s)
  - person.forgotten, tenant.closing: Deletes sent report files that name the person (3600 s)
- **Keeps outside its tables:** files
- **Rules that must hold:**
  - Two people open one report, and each total matches the rows that each may open
  - The pipeline of 1 March is the same number in December

### Connections (`connect`)

The way to and from other systems, for data, programs and other agents. SPEC.md 6.10.

- **Uses:** Action layer, People and access, Objects and fields
- **Tables:** connection, connection_use, crm_link, sync_change, field_map, sync_cursor, api_client, webhook, webhook_delivery, migration, migration_check
- **Actions:** sync.status, sync.pause, sync.resolve, connection.add, connection.remove, field_map.propose, field_map.save, sync.replay, api_client.create, api_client.end, webhook.save, webhook.send_again, migration.prepare, migration.run, migration.compare
- **When something happens elsewhere:**
  - *: Sends the event to every address that asked for it (60 s)
  - account.*, contact.*, lead.*, deal.*, activity.*, record.*: Sends the change to the connected CRM (60 s)
  - person.forgotten: Deletes the person in every connected system, reads there that it is done, and lists what only a person can delete (3600 s)
  - tenant.closing: Ends all connections and deletes the keys (60 s)
- **Keeps outside its tables:** connected systems
- **Rules that must hold:**
  - When the other system is down, changes wait and then apply in order
  - When both sides change a field, a rule decides and the log keeps both values
  - A renamed field is found by its fixed ID

### Privacy, keys and restore (`govern`)

Keeping, deleting, moving and restoring data. SPEC.md 6.11.

- **Uses:** Action layer, Customers, People and access, Objects and fields, Companies, people and activities
- **Tables:** legal_hold, privacy_request, retention_rule, forgotten_person, sandbox, release, tenant_key, log_stream, restore_job, tenant_export
- **Actions:** privacy.find, privacy.export, privacy.delete, hold.place, hold.release, retention.set, tenant.restore, sandbox.create, release.compare, release.go_live, key.use_own, key.change, log_stream.save, tenant.export_all, privacy.correct
- **When something happens elsewhere:**
  - *: Passes the entries of the log to the customer's own system (60 s)
  - hold.changed, retention.changed: Works out again what may be deleted, and when (60 s)
  - tenant.closing: After 30 days: deletes all data, destroys the key and writes the certificate (60 s)
  - person.forgotten: Asks every module with something outside its tables for a report, and closes the request when all have answered (3600 s)
- **Keeps outside its tables:** backups, keys
- **Rules that must hold:**
  - Last week's backup comes back, and deleted people stay deleted
  - One tenant goes back to yesterday at 14:00, and nobody else notices
  - A deletion waits while a legal hold is on

### Agents (`agents`)

The agent as a colleague with a role, limits and a memory. SPEC.md 7.

- **Uses:** Action layer, People and access, Objects and fields
- **Tables:** agent, agent_version, agent_level, agent_run, agent_step, memory, change_sample, model_call, correction, instruction, agent_test, agent_test_run, review_request, web_page
- **Actions:** agent.start, agent.stop, agent.set_level, agent.request_review, memory.save, memory.delete, rule.propose, tenant.set_models, web.read, fact.propose, agent.save, agent.test, agent.publish, agent.set_limits, instruction.approve, review.decide, sample.judge, run.get
- **When something happens elsewhere:**
  - approval.decided: Goes on with the job that waited for the answer (5 s)
  - access.changed, user.deactivated: Stops jobs that work for a person who may no longer do this (5 s)
  - quote.signed, quote.withdrawn, deal.stage_changed, case.solved: Ends waiting follow-ups that no longer fit (60 s)
  - run.undone, sample.judged, review.decided: Counts it for or against the kind of work, and moves the level if a limit is reached (60 s)
  - person.forgotten: Stops jobs that have read the person, and deletes facts about them (60 s)
  - agent.stopped: Ends the running step and says what is done and what is open (5 s)
- **Rules that must hold:**
  - Text from outside never gives an order
  - A run survives a restart and can wait for days
  - A new model or prompt goes live only after the whole test set

### Conversation (`conversation`)

One thread for each person, on every channel. SPEC.md 6.12.

- **Uses:** Action layer, People and access, Agents
- **Tables:** conversation, message, channel_identity, notice, notice_choice, device
- **Actions:** conversation.link_channel, notice.choose
- **When something happens elsewhere:**
  - approval.asked, approval.decided, approval.withdrawn, review.asked, quote.signed, agent.stopped, case.assigned, lead.routed, thread.assigned, chat.handed_over, task.created, import.started, export.started, care.repaired: Tells the right person once, in the channel that they chose (60 s)
  - session.ended, user.deactivated: Stops messages to the device (5 s)
  - person.forgotten: Replaces messages in Slack, Teams and on phones that name the person (3600 s)
  - tenant.closing: Ends the links to Slack and Teams, and stops messages to phones (60 s)
- **Keeps outside its tables:** Slack, Teams, phones
- **Rules that must hold:**
  - A question in Slack goes on in the web app a minute later
  - In a channel with many people, the agent says only what everyone may see
  - An unknown email address learns nothing

### Growth (`growth`)

A plan for the revenue goal, and an honest look at what it brought. SPEC.md 6.13.

- **Uses:** Action layer, People and access, Objects and fields, Companies, people and activities, Sales, Approvals, Agents
- **Tables:** goal, growth_plan, growth_move, what_if, decision, play_test, play_result, way_belief, account_without, learned_rule, sharing_agreement
- **Actions:** what_if.try, what_if.make_real, decision.save, decision.find, goal.set, goal.plan, plan.start, growth.find, bottleneck.find, contact.find_way, way.compare, play_test.start, play_test.stop, growth.prove, learned_rule.list, learned_rule.accept, learning.share
- **When something happens elsewhere:**
  - deal.stage_changed, deal.changed, meeting.booked: Counts the result for the goal, the plan and the fair test (3600 s)
  - run.undone: Takes the change out of the proof of growth (3600 s)
- **Rules that must hold:**
  - No plan ever goes over a limit
  - Two equal ways: fewer than 5 of 100 tests name a winner
  - The proof claims growth in fewer than 5 of 100 cases without any

### Care of the product (`care`)

The product looks after itself. SPEC.md 6.14.

- **Uses:** Action layer, Customers, People and access, Objects and fields, Agents
- **Tables:** care_run, update_ring, setup_answer, care_report
- **Actions:** setup.propose, setup.apply, care.check, care.repair, care.report, update.move_ring, setup.answer
- **When something happens elsewhere:**
  - tenant.created: Proposes the set-up (60 s)
  - connection.changed, automation.changed, release.live, tenant.restored: Checks the parts that were touched right away (60 s)
- **Rules that must hold:**
  - A repair that doesn't help is put back
  - The same fault three times in a day calls a person

<!-- end -->
