# All 214 tables

Text of the technical plan of 24 December 2026. Drawings are described in words. `db/design/`, the lists in `plan/` and `SPEC.md` win when they say something else.

Every table belongs to one module, and only that module changes it. In the code, a company that uses the product is called a tenant, so that nobody mixes it up with its own customers. The last column says what a table can hold about a person. That decides what happens when somebody asks to be deleted. The columns, checks and links stand in `db/design/`.

## Action layer

| Table | What it holds | About a person |
| --- | --- | --- |
| `action_run` | Every change, with its old and new values, for undo and for a safe retry | Free text that may name somebody |
| `outbox` | Events, saved together with the change that caused them | A person’s ID |
| `event_seen` | Which consumer has handled which event | None |
| `audit_entry` | The log that can only grow | Locked, or a fingerprint |
| `audit_seal` | The chain that shows a missing entry | None |
| `person_key` | One key for each person, so that deleting the key makes their log values unreadable | Locked, or a fingerprint |

## Customers

| Table | What it holds | About a person |
| --- | --- | --- |
| `tenant` | One customer company with its region, plan and seats | None |
| `tenant_flag` | A feature that is on or off for one tenant | None |
| `usage_day` | What a tenant used on one day | None |
| `customer_check` | Results of the check against sanctions lists | None |
| `bill` | Our bill to the tenant | None |
| `bill_line` | One line of a bill | None |

## People and access

| Table | What it holds | About a person |
| --- | --- | --- |
| `app_user` | A person with a sign-in, their manager and team | Names, addresses, numbers |
| `team` | A group of people | None |
| `role` | The actions, hidden fields and reach of a role | None |
| `user_role` | Which person has which role | A person’s ID |
| `record_share` | One record, shared with one person | A person’s ID |
| `sharing_rule` | Records that a group sees because of a rule | None |
| `access_group` | Every group a person counts for, worked out ahead | A person’s ID |
| `record_access` | Records a group reaches for another reason than owning them, worked out ahead | None |
| `sign_in_provider` | The customer’s own sign-in system | None |
| `sign_in_rule` | Session length, allowed networks and passkeys | None |
| `directory_group` | A group from the customer’s directory | None |
| `directory_member` | Who is in that group | A person’s ID |
| `user_session` | Where a person is signed in | Names, addresses, numbers |
| `stand_in` | Who decides while somebody is away | A person’s ID |
| `support_grant` | The customer’s yes that lets our staff in, for at most 24 hours | A person’s ID |

## Objects and fields

| Table | What it holds | About a person |
| --- | --- | --- |
| `object_type` | A kind of record | None |
| `field_def` | One field with its kind and rules | None |
| `layout` | The form of a kind of record | None |
| `validation_rule` | A rule that must hold before a record is saved | None |
| `custom_record` | Records of the kinds that a customer added | Free text that may name somebody |
| `field_value` | Values of filterable fields, ready for searching | Free text that may name somebody |
| `unique_value` | Values that may exist only once | Free text that may name somebody |
| `saved_view` | A list with its filter and columns | A person’s ID |
| `used_by` | What uses a field, so that nobody deletes it by mistake | None |
| `field_change` | Old and new values of the marked fields | Free text that may name somebody |
| `record_redirect` | Where a merged record went, with what undo needs | Free text that may name somebody |
| `value_source` | Which system a value came from, and when | None |
| `label` | A label such as confidential, and who may see it | None |
| `value_label` | Which value carries which label | None |
| `link_type` | A kind of link that an admin added | None |
| `link` | Two records that belong together | A person’s ID |
| `file` | A file with its virus scan, stored in the tenant’s region | Free text that may name somebody |
| `file_link` | Which records a file belongs to | None |
| `search_entry` | What can be found, for each record | Free text that may name somebody |

## Companies, people and activities

| Table | What it holds | About a person |
| --- | --- | --- |
| `account` | A company, with a parent if it has one | Free text that may name somebody |
| `contact` | A person at a company | Names, addresses, numbers |
| `account_contact` | Which person works for which company | A person’s ID |
| `lead` | Somebody who may become a customer | Names, addresses, numbers |
| `activity` | An email, call, meeting, message, task or note | Free text that may name somebody |
| `activity_link` | Every record that an activity belongs to | A person’s ID |
| `outside_object` | An invoice, a support case or product use from another system, read-only | Free text that may name somebody |
| `import_job` | One import with its place in the file | None |
| `import_row` | What each row did, for undo | Free text that may name somebody |
| `export_job` | One export and where its file is | None |
| `duplicate_rule` | When two records count as the same | None |
| `duplicate_pair` | Two records that may be the same | A person’s ID |

## Approvals

| Table | What it holds | About a person |
| --- | --- | --- |
| `approval` | A card that asks for a yes to one exact act | Free text that may name somebody |
| `approval_policy` | Who has to agree to what | None |
| `approval_request` | One record on its way through a policy | A person’s ID |
| `approval_step` | One person’s yes, and the state of the fields they looked at | A person’s ID |

## Products and prices

| Table | What it holds | About a person |
| --- | --- | --- |
| `product` | One thing to sell | None |
| `bundle_item` | What a bundle contains | None |
| `price_book` | Prices for one currency and period | None |
| `price` | The price and cost of one product | None |
| `price_tier` | A price that depends on the quantity | None |

## Mail, calendar, chat and phone

| Table | What it holds | About a person |
| --- | --- | --- |
| `mailbox` | A connected mailbox or a shared inbox | Names, addresses, numbers |
| `mail_thread` | Messages that belong together | Free text that may name somebody |
| `mail_message` | One email with its addresses | Names, addresses, numbers |
| `mail_copy` | The same email in several mailboxes | None |
| `template` | A text with places for names and numbers | None |
| `outbound` | Every message that leaves, with the last look at the consent | Names, addresses, numbers |
| `do_not_contact` | Addresses that must not get a message, kept as a fingerprint | Locked, or a fingerprint |
| `consent` | A yes or no with its wording, place and time | A person’s ID |
| `meeting` | Time and place of a meeting | None |
| `meeting_guest` | Who is invited and what they answered | Names, addresses, numbers |
| `meeting_page` | A page where others book a time | A person’s ID |
| `channel_account` | A WhatsApp number, an SMS sender, a web chat or a phone line | None |
| `chat` | One chat with somebody outside | Names, addresses, numbers |
| `chat_message` | One message in a chat | Free text that may name somebody |
| `phone_call` | One call with its recording and transcript | Names, addresses, numbers |

## Sales

| Table | What it holds | About a person |
| --- | --- | --- |
| `pipeline` | A way from first talk to signature | None |
| `stage` | One step of a pipeline and its rules | None |
| `deal` | One possible sale | Free text that may name somebody |
| `deal_stage_history` | When a deal moved | None |
| `deal_product` | What a deal is about | None |
| `deal_member` | Who works on a deal | A person’s ID |
| `deal_split` | Who gets which share of a deal | A person’s ID |
| `fx_rate` | Exchange rates by day | None |
| `pipeline_snapshot` | The pipeline as it was on one day, with its rate | None |
| `quota` | The target of a person | A person’s ID |
| `forecast` | What a person expects to sell, saved each time | A person’s ID |
| `score_model` | How leads are scored | None |
| `record_score` | The score of a record with its reasons | None |
| `routing_rule` | Who gets which new lead | None |
| `assignment` | Who has to answer by when | A person’s ID |
| `territory_plan` | A set of territories, as a draft or live | None |
| `territory` | A part of the market | None |
| `territory_member` | Who works in a territory | A person’s ID |
| `account_territory` | Which company belongs to which territory | None |
| `territory_move` | The preview of a new plan | None |
| `sequence` | A series of messages and calls | None |
| `sequence_step` | One step of a sequence | None |
| `sequence_person` | Where one person is in a sequence | A person’s ID |
| `playbook` | Steps for a type of deal | None |
| `playbook_step` | One step with the sign that it is done | None |
| `deal_playbook` | Which step a deal is on | None |

## Quotes, contracts and renewals

| Table | What it holds | About a person |
| --- | --- | --- |
| `discount_rule` | The highest discount and the lowest margin without a yes | None |
| `quote` | One offer to a customer | None |
| `quote_version` | One version of an offer, closed when it is sent | None |
| `quote_line` | One line of a version | None |
| `signature` | One request for a signature | Names, addresses, numbers |
| `contract` | What both sides signed | None |
| `subscription` | What runs and for how long. A change adds a row | None |
| `revenue_change` | How recurring revenue moved | None |
| `renewal` | The next signature, its risk and its plan | None |

## Automations

| Table | What it holds | About a person |
| --- | --- | --- |
| `automation` | What an admin asked for in words | None |
| `automation_version` | Its steps. A version never changes | None |
| `automation_run` | One run on one record | None |
| `automation_step` | What each step did | Free text that may name somebody |

## Service

| Table | What it holds | About a person |
| --- | --- | --- |
| `support_case` | One question or problem | Free text that may name somebody |
| `case_clock` | How much working time a case has used, and when it is due | None |
| `service_target` | How fast an answer has to come | None |
| `work_hours` | Working hours in a time zone | None |
| `holiday` | Days without work | None |
| `queue` | Cases that wait for somebody | None |
| `queue_member` | Who takes cases from a queue | A person’s ID |
| `skill` | Something a person can do | None |
| `user_skill` | How well they can do it | A person’s ID |
| `macro` | Several steps in one click | None |
| `survey_answer` | What the customer thought | Free text that may name somebody |
| `help_site` | A help centre | None |
| `article` | A help article | None |
| `article_version` | Its text in one language | None |
| `article_use` | Whether an article helped | None |
| `portal_user` | A customer’s sign-in to the portal | Names, addresses, numbers |

## Marketing

| Table | What it holds | About a person |
| --- | --- | --- |
| `segment` | A group of people by a rule or by hand | None |
| `segment_person` | Who is in a fixed group | A person’s ID |
| `campaign` | One effort with its budget | None |
| `sending_domain` | A domain that may send, with its checks | None |
| `mailing` | One email to many people | None |
| `mailing_version` | The A and the B of a test | None |
| `mailing_person` | One address and what happened to it | A person’s ID |
| `form` | A form on a page | None |
| `form_version` | Its fields and the words of the consent | None |
| `form_entry` | What somebody filled in | Names, addresses, numbers |
| `landing_page` | A page for visitors | None |
| `touch` | One contact before the sale | A person’s ID |
| `deal_credit` | Which contact gets which share of a deal | None |

## Reports

| Table | What it holds | About a person |
| --- | --- | --- |
| `metric` | One number with its definition | None |
| `report` | A saved question with its chart | None |
| `dashboard` | Several reports on one page | None |
| `dashboard_tile` | One report on that page | None |
| `report_delivery` | When a report is sent to whom | A person’s ID |
| `deal_total` | Deals added up by owner, stage and month | None |
| `activity_total` | Activities added up by person and day | None |
| `case_total` | Cases added up by person and day | None |

## Connections

| Table | What it holds | About a person |
| --- | --- | --- |
| `connection` | A link to one other system | None |
| `connection_use` | How many calls it used today | None |
| `crm_link` | Which record there is which record here | None |
| `sync_change` | One change on its way in or out | Free text that may name somebody |
| `field_map` | Which field there is which field here | None |
| `sync_cursor` | How far the sync has read | None |
| `api_client` | Another program with its own key | None |
| `webhook` | An address that wants to hear about events | None |
| `webhook_delivery` | What was sent and what came back | None |
| `migration` | A move from another CRM | None |
| `migration_check` | Counts and sums on both sides | None |

## Privacy, keys and restore

| Table | What it holds | About a person |
| --- | --- | --- |
| `legal_hold` | Who must not be deleted now | A person’s ID |
| `privacy_request` | A person who wants their data shown, corrected or deleted | A person’s ID |
| `retention_rule` | How long a kind of record is kept | None |
| `forgotten_person` | Who was deleted, so that a restore doesn’t bring them back | Locked, or a fingerprint |
| `sandbox` | A copy with masked data | None |
| `release` | Settings on their way from the sandbox to live | None |
| `tenant_key` | The key that locks a tenant’s data | None |
| `log_stream` | Where the customer wants to see the log | None |
| `restore_job` | One tenant on its way back to a chosen time | None |
| `tenant_export` | Everything a tenant has, to take away | None |

## Agents

| Table | What it holds | About a person |
| --- | --- | --- |
| `agent` | One agent with its owner and role | None |
| `agent_version` | What it was told to do, tested before it goes live | None |
| `agent_level` | How free it is, for each kind of work | None |
| `agent_run` | One job from goal to result | Free text that may name somebody |
| `agent_step` | What it did, step by step | Free text that may name somebody |
| `memory` | A fact about a record, with its source and end | Free text that may name somebody |
| `change_sample` | Changes that a person checks | None |
| `model_call` | Every call to a model with its cost | None |
| `correction` | What a person said would have been right | Free text that may name somebody |
| `instruction` | A rule that a person approved | None |
| `agent_test` | One test task | None |
| `agent_test_run` | The score of a whole test set | None |
| `review_request` | Somebody wants a person to look again | Free text that may name somebody |
| `web_page` | A page that the agent read, kept as proof | Free text that may name somebody |

## Conversation

| Table | What it holds | About a person |
| --- | --- | --- |
| `conversation` | The one thread of a person | A person’s ID |
| `message` | What was said, and which records were read for it | Free text that may name somebody |
| `channel_identity` | Which Slack or Teams user is which person | Names, addresses, numbers |
| `notice` | Something a person should know | Free text that may name somebody |
| `notice_choice` | How each person wants to hear about it | None |
| `device` | A phone or browser that gets notices | Names, addresses, numbers |

## Growth

| Table | What it holds | About a person |
| --- | --- | --- |
| `goal` | A revenue goal and the limits of the team | None |
| `growth_plan` | The best moves inside those limits | None |
| `growth_move` | One move and what it needs | None |
| `what_if` | A copy in which up to 50 actions were tried | Free text that may name somebody |
| `decision` | What was decided, why, and what came of it | Free text that may name somebody |
| `play_test` | A fair test of two ways of selling | None |
| `play_result` | Which way each account was given | None |
| `way_belief` | How often each way of selling works | None |
| `account_without` | One account in ten that stays without growth work | None |
| `learned_rule` | A habit that was found in past decisions | None |
| `sharing_agreement` | The customer’s yes to shared learning | A person’s ID |

## Care of the product

| Table | What it holds | About a person |
| --- | --- | --- |
| `care_run` | One fault and what was done | None |
| `update_ring` | Which version a tenant has, and the one before | None |
| `setup_answer` | At most ten questions to a new customer | None |
| `care_report` | What was checked and repaired in a month | None |
