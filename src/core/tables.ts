// Made by tools/generate/tables.ts from the files in db/. Don't change it by hand: add a migration and run npm run generate.
/** A moment. NOW is the time of the transaction, so that a dry run and the real run say the same. */
export const NOW = Symbol('now');
export type When = string | Date | typeof NOW;
export type Json = unknown;

export interface Tables {
  access_group: { user_id: string; group_id: string; why: 'self' | 'below' | 'team' | 'role' | 'territory' };
  account: { id?: string; name: string; domain?: string | null; country?: string | null; parent_id?: string | null; owner_id?: string | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  account_contact: { account_id: string; contact_id: string; job?: string | null };
  account_territory: { account_id: string; territory_id: string; from_day: When; to_day?: When | null };
  account_without: { account_id: string; drawn_at?: When };
  action_run: { id?: string; action: string; actor_kind: 'person' | 'agent' | 'system'; actor_id: string; for_user_id?: string | null; retry_key: string; input_hash: string; status?: 'started' | 'done' | 'undone'; changes?: Json; result?: Json | null; agent_run_id?: string | null; created_at?: When; undone_at?: When | null };
  activity: { id?: string; kind: 'email' | 'call' | 'meeting' | 'message' | 'task' | 'note'; subject?: string | null; body?: string | null; happened_at: When; due_at?: When | null; done_at?: When | null; is_private?: boolean; from_outside?: boolean; source?: string | null; source_id?: string | null; owner_id?: string | null; created_at?: When; version?: number; created_by?: string | null; changed_at?: When; changed_by?: string | null };
  activity_link: { activity_id: string; record_type: string; record_id: string };
  activity_total: { owner_id: string; day: When; kind: string; n: number | string };
  agent: { id?: string; name: string; owner_id: string; role_id: string; is_on?: boolean; limits?: Json };
  agent_level: { agent_id: string; work: string; level?: number; since?: When; reason: string; agreed_by?: string | null };
  agent_run: { id?: string; agent_id: string; for_user_id: string; goal: string; plan?: Json; status?: 'running' | 'waiting' | 'done' | 'stopped' | 'failed'; read_outside?: boolean; model?: string | null; steps?: number; tokens?: number | string; cost_usd?: number | string; started_at?: When; ended_at?: When | null };
  agent_step: { run_id: string; n: number; kind: string; input?: Json | null; output?: Json | null; action_run_id?: string | null; at?: When };
  agent_test: { id?: string; work: string; language?: string; say: string; expect: Json; never?: Json; correction_id?: string | null; customer_agreed?: boolean };
  agent_test_run: { id?: string; work: string; language: string; model: string; prompt_hash: string; tasks: number; done_right: number; wrong_but_reported_done: number; attacks: number; attacks_that_worked: number; at?: When };
  agent_version: { agent_id: string; version_no: number; words: string; may: readonly string[]; limits: Json; tested?: Json | null; live_from?: When | null; made_by?: string | null };
  api_client: { id?: string; name: string; acts_as_id: string; may: readonly string[]; key_hash: string; calls_a_minute?: number; last_used_at?: When | null; ends_at: When; ended_at?: When | null; made_by: string };
  app_user: { id?: string; email: string; name: string; status?: 'active' | 'deactivated'; manager_id?: string | null; team_id?: string | null; access_version?: number; created_at?: When };
  approval: { id?: string; action: string; input_hash: string; input: Json; preview: Json; why: string; evidence?: Json; kind?: 'one' | 'batch'; needs_admin?: boolean; record_versions?: Json; asked_by: string; approver_id?: string | null; status?: 'waiting' | 'approved' | 'refused' | 'expired' | 'used'; decided_by?: string | null; decided_at?: When | null; expires_at?: When; created_at?: When; note?: string | null };
  approval_policy: { id?: string; object_type: string; name: string; version_no?: number; when_true: Json; steps: Json; is_on?: boolean };
  approval_request: { id?: string; policy_id: string; policy_version: number; record_type: string; record_id: string; status?: 'running' | 'approved' | 'refused' | 'withdrawn'; asked_by: string; asked_at?: When; ended_at?: When | null; note?: string | null };
  approval_step: { request_id: string; n: number; branch?: number; round?: number; approver_id: string; looks_at: readonly string[]; seen_hash?: string | null; status?: 'later' | 'waiting' | 'approved' | 'refused' | 'starts again'; decided_by?: string | null; decided_at?: When | null; note?: string | null; remind_at?: When | null; escalate_at?: When | null; remind_hours?: number; escalate_hours?: number | null; policy_id?: string | null };
  article: { id?: string; site_id: string; slug: string; for_whom?: 'everyone' | 'customers' | 'our people'; live_version?: number | null; owner_id?: string | null; check_again_on?: When | null };
  article_use: { article_id: string; case_id: string; helped?: boolean | null; at?: When };
  article_version: { article_id: string; version_no: number; language: string; title: string; body: string; made_by?: string | null; made_at?: When; approved_by?: string | null };
  assignment: { id?: string; record_type: string; record_id: string; user_id: string; rule_id?: string | null; given_at?: When; answer_by?: When | null; answered_at?: When | null; moved_on_at?: When | null };
  audit_entry: { id?: string; at?: When; actor_kind: string; actor_id?: string | null; action: string; outcome: 'done' | 'refused' | 'failed' | 'undone' | 'viewed'; record_type?: string | null; record_id?: string | null; action_run_id?: string | null; details?: Json; person_id?: string | null; sealed?: Uint8Array | null };
  audit_seal: { seq: number | string; entry_id: string; previous: string; hash: string };
  automation: { id?: string; name: string; words: string; owner_id: string; is_on?: boolean; live_version?: number | null };
  automation_run: { id?: string; automation_id: string; version_no: number; record_type?: string | null; record_id?: string | null; status?: 'running' | 'waiting' | 'done' | 'failed' | 'stopped'; is_test?: boolean; round?: number; caused_by?: string | null; error?: string | null; started_at?: When; ended_at?: When | null };
  automation_step: { run_id: string; n: number; step: string; status: 'running' | 'done' | 'failed' | 'skipped'; input?: Json | null; output?: Json | null; action_run_id?: string | null; at?: When };
  automation_version: { automation_id: string; version_no: number; starts_on: Json; steps: Json; made_by?: string | null; made_by_agent?: boolean; tested_at?: When | null; made_at?: When };
  bill: { id?: string; number: string; from_day: When; to_day: When; currency: string; net: number | string; status?: 'draft' | 'sent' | 'paid' | 'late' | 'cancelled'; outside_id?: string | null; sent_at?: When | null; paid_at?: When | null };
  bill_line: { bill_id: string; n: number; what: string; quantity: number | string; unit_price: number | string; net: number | string };
  bundle_item: { bundle_id: string; product_id: string; quantity?: number | string; is_optional?: boolean };
  campaign: { id?: string; name: string; kind: string; status?: 'plan' | 'running' | 'ended'; budget?: number | string | null; currency?: string | null; from_day?: When | null; to_day?: When | null; parent_id?: string | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  care_report: { month: When; checks: number; repaired: number; asked: number; called_a_person: number; file_id?: string | null };
  care_run: { id?: string; job: string; found: Json; did: 'repaired' | 'asked' | 'put back' | 'called a person'; before: number; after?: number | null; action_run_id?: string | null; at?: When };
  case_clock: { case_id: string; kind: 'first answer' | 'solved'; target_id: string; minutes: number; used_minutes?: number | string; running_since?: When | null; due_at?: When | null; met_at?: When | null; missed_at?: When | null };
  case_total: { owner_id: string; day: When; opened?: number | string; solved?: number | string; late?: number | string };
  change_sample: { action_run_id: string; work: string; drawn_at?: When; is_right?: boolean | null; judged_by?: string | null; judged_at?: When | null; note?: string | null };
  channel_account: { id?: string; channel: 'whatsapp' | 'sms' | 'web chat' | 'phone'; name: string; address?: string | null; provider: string; secret_name?: string | null; is_on?: boolean };
  channel_identity: { channel: 'slack' | 'teams' | 'email'; outside_team?: string; outside_user: string; user_id: string; linked_at?: When };
  chat: { id?: string; channel_account_id: string; contact_id?: string | null; visitor?: string | null; status?: 'open' | 'with a person' | 'ended'; owner_id?: string | null; reply_until?: When | null; opened_at?: When; ended_at?: When | null; summary?: string | null; activity_id?: string | null };
  chat_message: { chat_id: string; n: number; said_by: 'visitor' | 'person' | 'agent'; body?: string | null; template_id?: string | null; file_id?: string | null; provider_id?: string | null; at?: When };
  connection: { id?: string; system: string; name: string; status?: 'on' | 'paused' | 'needs sign-in' | 'off'; secret_name?: string | null; settings?: Json; calls_a_day?: number | null; owner_id: string; made_at?: When };
  connection_use: { connection_id: string; day: When; calls?: number };
  consent: { id?: string; person_id: string; channel: string; purpose: string; given: boolean; wording: string; place: string; country?: string | null; at?: When };
  contact: { id?: string; name: string; email?: string | null; email_as_typed?: string | null; phone?: string | null; phone_as_typed?: string | null; country?: string | null; owner_id?: string | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  contract: { id?: string; number: string; account_id: string; quote_id?: string | null; status?: 'draft' | 'active' | 'ended' | 'stopped'; from_day: When; to_day: When; renews?: 'by itself' | 'by order' | 'no'; notice_days?: number; currency: string; file_id?: string | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  conversation: { id?: string; user_id: string; started_at?: When };
  correction: { id?: string; run_id: string; step_n: number; was?: Json | null; should_be: Json; by_user: string; at?: When };
  crm_link: { system: 'salesforce' | 'hubspot'; external_type: string; external_id: string; record_type: string; record_id: string; external_version?: string | null; synced_at?: When };
  custom_record: { id?: string; object_type: string; name: string; owner_id?: string | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  customer_check: { id?: string; list: string; list_day: When; result: 'clear' | 'possible match' | 'blocked'; decided_by?: string | null; note?: string | null; checked_at?: When };
  dashboard: { id?: string; name: string; owner_id: string; shared_with?: readonly string[] };
  dashboard_tile: { dashboard_id: string; n: number; report_id?: string | null; metric_id?: string | null; place: Json };
  deal: { id?: string; name: string; account_id: string; stage_id: string; owner_id?: string | null; amount?: number | string | null; currency?: string | null; close_date?: When | null; closed_on?: When | null; closed_rate?: number | string | null; next_step?: string | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  deal_credit: { deal_id: string; touch_id: string; way: 'first' | 'last' | 'even' | 'by place'; share: number | string };
  deal_member: { deal_id: string; user_id: string; job: string; access?: 'read' | 'write' };
  deal_playbook: { deal_id: string; playbook_id: string; step_n?: number; since?: When };
  deal_product: { id?: string; deal_id: string; product_id: string; quantity: number | string; amount: number | string; per?: 'once' | 'month' | 'year' | 'unit' };
  deal_split: { deal_id: string; user_id: string; kind?: 'revenue' | 'extra'; share: number | string };
  deal_stage_history: { id?: string; deal_id: string; from_stage_id?: string | null; to_stage_id: string; at?: When; by_user?: string | null };
  deal_total: { owner_id: string; stage_id: string; currency: string; close_month: When; deals: number | string; amount: number | string };
  decision: { id?: string; question: string; options?: Json; chosen: string; reason?: string | null; evidence?: Json; data_from?: When; decided_by?: string | null; made_by_agent?: boolean; about_type?: string | null; about_id?: string | null; approval_id?: string | null; what_if_id?: string | null; decided_at?: When; look_again_on?: When | null; result?: string | null; result_at?: When | null };
  device: { id?: string; user_id: string; kind: 'ios' | 'android' | 'browser'; push_key: string; last_seen_at?: When };
  directory_group: { id?: string; provider_id: string; outside_id: string; name: string; role_id?: string | null; team_id?: string | null };
  directory_member: { group_id: string; user_id: string };
  discount_rule: { id?: string; name: string; when_true: Json; highest_discount: number | string; lowest_margin?: number | string | null; policy_id?: string | null };
  do_not_contact: { channel: string; address_hash: string; why: 'unsubscribed' | 'bounced' | 'complained' | 'asked'; at?: When };
  duplicate_pair: { id?: string; record_type: string; a_id: string; b_id: string; score: number | string; reasons: Json; status?: 'open' | 'merged' | 'different'; decided_by?: string | null; decided_at?: When | null };
  duplicate_rule: { id?: string; record_type: string; compare: Json; sure_from: number | string; maybe_from: number | string; which_wins: Json; is_on?: boolean };
  duty: { name: string; next_at?: When; locked_until?: When | null; done_at?: When | null; tries?: number; error?: string | null };
  event_seen: { consumer: string; event_id: string };
  export_job: { id?: string; what: Json; status?: 'waiting' | 'running' | 'done' | 'failed'; rows_out?: number | null; file_id?: string | null; asked_by: string; approval_id?: string | null; asked_at?: When; ends_at?: When };
  field_change: { id?: string; record_type: string; record_id: string; field: string; was?: Json | null; is_now?: Json | null; by_kind: 'person' | 'agent' | 'system'; by_id?: string | null; action_run_id?: string | null };
  field_def: { id?: string; object_type: string; name: string; label: string; kind: 'text' | 'long text' | 'number' | 'money' | 'date' | 'time' | 'yes or no' | 'choice' | 'choices' | 'link' | 'email' | 'phone' | 'web address' | 'formula' | 'roll-up'; settings?: Json; is_needed?: boolean; is_unique?: boolean; can_filter?: boolean; keeps_history?: boolean; holds_personal_data?: boolean; help?: string | null; place?: number; deleted_at?: When | null };
  field_map: { connection_id: string; object_type: string; field: string; outside_type: string; outside_field_id: string; outside_name: string; direction: 'in' | 'out' | 'both'; winner?: 'ours' | 'theirs' | 'latest'; convert?: Json | null };
  field_value: { field_id: string; record_id: string; as_text?: string | null; as_number?: number | null; as_time?: When | null };
  file: { id?: string; name: string; media_type: string; bytes: number | string; sha256: string; store_key: string; scan?: 'waiting' | 'clean' | 'infected'; made_by?: string | null; made_at?: When; deleted_at?: When | null };
  file_link: { file_id: string; record_type: string; record_id: string };
  forecast: { id?: string; user_id: string; from_day: When; to_day: When; kind: 'commit' | 'best case' | 'pipeline'; added_up: number | string; said?: number | string | null; currency: string; rate_day: When; note?: string | null; made_by_agent?: boolean; made_at?: When; sent_at?: When | null };
  forgotten_person: { person_id: string; address_hashes?: readonly string[]; request_id: string; at?: When };
  form: { id?: string; name: string; live_version?: number | null };
  form_entry: { id?: string; form_id: string; version_no: number; answers: Json; page: string; network?: string | null; at?: When; looks_like_spam?: boolean; lead_id?: string | null; consent_id?: string | null };
  form_version: { form_id: string; version_no: number; fields: Json; consent_words?: string | null; next_page?: string | null; made_at?: When };
  fx_rate: { from_currency: string; to_currency: string; day: When; rate: number | string };
  goal: { id?: string; name: string; amount: number | string; currency: string; from_day: When; to_day: When; limits: Json; set_by: string; set_at?: When; ended_at?: When | null };
  growth_move: { plan_id: string; n: number; move: string; record_type: string; record_id: string; needs?: Json; worth: number | string; status?: 'planned' | 'waiting for a yes' | 'started' | 'done' | 'dropped'; action_run_id?: string | null };
  growth_plan: { id?: string; goal_id: string; worth: number | string; best_possible: number | string; held_back_by?: string | null; status?: 'shown' | 'started' | 'ended'; made_at?: When };
  help_site: { id?: string; name: string; host: string; languages?: readonly string[]; is_on?: boolean };
  holiday: { work_hours_id: string; day: When; name: string };
  import_job: { id?: string; object_type: string; file_id: string; mapping: Json; match_on?: readonly string[]; status?: 'trying' | 'ready' | 'running' | 'paused' | 'done' | 'undone' | 'failed'; rows_total?: number | null; next_row?: number; rows_failed?: number; started_by: string; started_at?: When; ended_at?: When | null };
  import_row: { job_id: string; row_no: number; result: 'added' | 'changed' | 'skipped' | 'failed'; record_id?: string | null; was?: Json | null; error?: string | null };
  instruction: { id?: string; work: string; words: string; correction_id?: string | null; status?: 'proposed' | 'live' | 'old' | 'refused'; approved_by?: string | null; live_from?: When | null };
  job: { id?: string; kind: string; for_user_id?: string | null; action_run_id?: string | null; record_type?: string | null; record_id?: string | null; input?: Json; cursor?: Json; state?: 'waiting' | 'running' | 'paused' | 'done' | 'failed'; done?: number | string; total?: number | string | null; problems?: Json; result?: Json | null; file_id?: string | null; error?: string | null; tries?: number; next_at?: When; locked_until?: When | null; made_at?: When; started_at?: When | null; ended_at?: When | null };
  label: { name: string; roles?: readonly string[] };
  landing_page: { id?: string; slug: string; title: string; blocks: Json; form_id?: string | null; status?: 'draft' | 'live' | 'off' };
  layout: { id?: string; object_type: string; name: string; for_roles?: readonly string[]; sections: Json };
  lead: { id?: string; name: string; email?: string | null; company?: string | null; source?: string | null; status?: string; owner_id?: string | null; converted_to?: Json | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null; phone?: string | null; phone_as_typed?: string | null; country?: string | null };
  learned_rule: { id?: string; words: string; when_true: Json; found_in: number; right_in: number; tested_on: number; status?: 'proposed' | 'accepted' | 'refused'; decided_by?: string | null; decided_at?: When | null };
  legal_hold: { person_id: string; reason: string; placed_at?: When; released_at?: When | null };
  link: { id?: string; link_type: string; from_id: string; to_id: string; source: string; source_id?: string | null; started_at?: When; ended_at?: When | null };
  link_type: { name: string; from_type: string; to_type: string; words: string; words_back: string; made_by?: string | null; made_at?: When };
  listener_try: { consumer: string; event_id: string; topic: string; record_id?: string | null; tries?: number; next_at: When; error: string; first_at?: When; gave_up_at?: When | null };
  log_stream: { id?: string; address: string; secret_name: string; topics?: readonly string[]; sent_to?: string | null; is_on?: boolean };
  macro: { id?: string; name: string; steps: Json };
  mail_copy: { mailbox_id: string; outside_id: string; activity_id: string };
  mail_message: { activity_id: string; thread_id: string; direction: 'in' | 'out'; header_id: string; reply_to_header?: string | null; from_address: string; to_addresses: readonly string[]; cc_addresses?: readonly string[]; body_file_id?: string | null };
  mail_thread: { id?: string; subject?: string | null; last_at: When; mailbox_id?: string | null; owner_id?: string | null };
  mailbox: { id?: string; user_id?: string | null; team_id?: string | null; kind: 'gmail' | 'microsoft' | 'forwarding'; address: string; status?: 'on' | 'needs sign-in' | 'paused' | 'off'; cursor?: string | null; synced_to?: When | null; watch_ends_at?: When | null; secret_name?: string | null; time_zone?: string; error?: string | null; looked_at?: When | null; meetings_cursor?: string | null; open_hours?: Json };
  mailing: { id?: string; campaign_id: string; segment_id: string; domain_id: string; purpose?: string; status?: 'draft' | 'approved' | 'sending' | 'done' | 'stopped'; starts_at?: When | null; approval_id?: string | null; winner?: string | null };
  mailing_person: { mailing_id: string; address_hash: string; person_type: string; person_id: string; version_name: string; status?: 'waiting' | 'sent' | 'left out' | 'bounced'; left_out_why?: string | null; outbound_id?: string | null; opened_at?: When | null; clicked_at?: When | null };
  mailing_version: { mailing_id: string; name: string; template_id: string; share: number | string };
  meeting: { activity_id: string; starts_at: When; ends_at: When; time_zone: string; place?: string | null; outside_id?: string | null; status?: 'planned' | 'moved' | 'cancelled' | 'held' };
  meeting_guest: { activity_id: string; address: string; contact_id?: string | null; user_id?: string | null; answer?: 'none' | 'yes' | 'no' | 'maybe' };
  meeting_page: { id?: string; user_id: string; slug: string; minutes: number; open_hours: Json; days_ahead?: number; is_on?: boolean };
  memory: { id?: string; record_type: string; record_id: string; text: string; source: string; made_at?: When; ends_at: When };
  message: { conversation_id: string; n: number; said_by: 'person' | 'agent'; channel: 'web' | 'phone' | 'slack' | 'teams' | 'email'; content: Json; read_records?: Json; at?: When };
  metric: { id?: string; name: string; words: string; how: Json; unit: string; version_no?: number; owner_id: string };
  migration: { id?: string; connection_id: string; from_system: 'salesforce' | 'hubspot' | 'dynamics'; status?: 'mapping' | 'trying' | 'catching up' | 'ready' | 'done' | 'stopped'; mapping?: Json; started_by: string; started_at?: When; ended_at?: When | null };
  migration_check: { migration_id: string; outside_type: string; at?: When; their_rows: number | string; our_rows: number | string; their_sum?: number | string | null; our_sum?: number | string | null; different?: Json };
  model_call: { id?: string; run_id?: string | null; step_n?: number | null; model: string; host: string; country: string; tokens_in: number; tokens_out: number; tokens_from_cache?: number; ms: number; usd: number | string };
  notice: { id?: string; user_id: string; kind: string; title: string; record_type?: string | null; record_id?: string | null; seen_at?: When | null };
  notice_choice: { user_id: string; kind: string; channels: readonly string[] };
  object_type: { name: string; label: string; label_many: string; is_standard?: boolean; number_format?: string | null; made_by?: string | null; made_at?: When };
  outbound: { id?: string; channel: 'email' | 'sms' | 'whatsapp' | 'chat' | 'call'; purpose: 'service' | 'contract' | 'sales' | 'news'; person_type?: string | null; person_id?: string | null; address: string; template_id?: string | null; activity_id?: string | null; status?: 'waiting' | 'handed over' | 'not sure' | 'sent' | 'delivered' | 'bounced' | 'blocked' | 'taken back'; blocked_why?: string | null; checked_at?: When | null; sent_at?: When | null; provider_id?: string | null; draft_id?: string | null; action_run_id?: string | null; by_user_id?: string | null; by_agent?: boolean; send_after?: When | null; tries?: number };
  outbox: { id?: string; topic: string; payload: Json; created_at?: When; published_at?: When | null };
  outside_object: { id?: string; kind: string; source: string; source_id: string; account_id?: string | null; name: string; details?: Json; seen_at?: When };
  person_key: { person_id: string; wrapped_key?: Uint8Array | null; made_at?: When; destroyed_at?: When | null };
  phone_call: { activity_id: string; direction: 'in' | 'out'; from_number: string; to_number: string; started_at: When; seconds?: number; provider_id?: string | null; ai_voice?: boolean; consent_id?: string | null; recording_file_id?: string | null; words_file_id?: string | null };
  pipeline: { id?: string; name: string };
  pipeline_snapshot: { taken_on: When; deal_id: string; stage_name: string; stage_kind: string; owner_id?: string | null; amount?: number | string | null; currency?: string | null; rate: number | string };
  play_result: { test_id: string; account_id: string; way: string; drawn_at?: When; won?: boolean | null };
  play_test: { id?: string; name: string; old_way: string; new_way: string; ends_when: string; status?: 'running' | 'new way wins' | 'old way wins' | 'stopped'; lowest_doubt?: number; started_at?: When; ended_at?: When | null };
  playbook: { id?: string; name: string; when_true: Json; is_on?: boolean };
  playbook_step: { playbook_id: string; n: number; title: string; done_when: Json; help?: string | null };
  portal_user: { id?: string; contact_id: string; email: string; status?: 'invited' | 'active' | 'off'; last_seen_at?: When | null };
  price: { id?: string; price_book_id: string; product_id: string; per: 'once' | 'month' | 'year' | 'unit'; amount: number | string; cost?: number | string | null; tiers?: 'none' | 'volume' | 'graduated' };
  price_book: { id?: string; name: string; currency: string; from_day: When; to_day?: When | null; is_active?: boolean };
  price_tier: { price_id: string; from_quantity: number | string; amount: number | string };
  privacy_request: { id?: string; person_id: string; kind: 'export' | 'correct' | 'delete'; status?: 'open' | 'on hold' | 'done'; hold_reason?: string | null; proof?: Json | null; asked_at?: When; done_at?: When | null };
  product: { id?: string; code: string; name: string; kind: 'once' | 'recurring' | 'usage'; unit?: string; description?: string | null; is_active?: boolean; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  queue: { id?: string; name: string; when_true?: Json; needs_skills?: readonly string[]; work_hours_id?: string | null };
  queue_member: { queue_id: string; user_id: string; at_once?: number };
  quota: { id?: string; user_id: string; metric: string; from_day: When; to_day: When; amount: number | string; currency?: string | null };
  quote: { id?: string; number: string; deal_id: string; account_id: string; status?: 'draft' | 'in approval' | 'approved' | 'sent' | 'signed' | 'withdrawn' | 'ended'; version_no?: number; valid_until?: When | null; custom?: Json; edit_version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  quote_line: { quote_id: string; version_no: number; n: number; product_id: string; words?: string | null; quantity: number | string; list_price: number | string; discount?: number | string; per: 'once' | 'month' | 'year' | 'unit'; from_day?: When | null; to_day?: When | null; net_total: number | string };
  quote_version: { quote_id: string; version_no: number; currency: string; months?: number | null; starts_on?: When | null; list_total?: number | string; discount_total?: number | string; net_total?: number | string; cost_total?: number | string | null; terms_file_id?: string | null; pdf_file_id?: string | null; content_hash?: string | null; closed_at?: When | null; made_by?: string | null; made_at?: When };
  record_access: { record_type: string; record_id: string; group_id: string; access: 'read' | 'write'; why: string };
  record_redirect: { record_type: string; old_id: string; new_id: string; merged_at?: When; undo: Json };
  record_score: { record_type: string; record_id: string; model_id: string; score: number | string; reasons: Json; made_at?: When };
  record_share: { record_type: string; record_id: string; user_id: string; access: 'read' | 'write' };
  release: { id?: string; sandbox_id: string; changes: Json; compared_at?: When | null; tests?: Json | null; approved_by?: string | null; live_at?: When | null; undone_at?: When | null };
  renewal: { contract_id: string; deal_id?: string | null; ask_on: When; risk?: number | string | null; reasons?: Json; plan?: string | null; status?: 'watching' | 'open' | 'renewed' | 'lost' };
  report: { id?: string; name: string; object_type: string; query: Json; chart?: Json | null; owner_id: string; shared_with?: readonly string[]; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  report_delivery: { id?: string; report_id?: string | null; dashboard_id?: string | null; to_users: readonly string[]; at_times: string; time_zone: string; format: 'message' | 'pdf' | 'csv'; last_sent_at?: When | null; is_on?: boolean };
  restore_job: { id?: string; back_to: When; asked_by: string; approved_by?: string | null; status?: 'asked' | 'comparing' | 'ready' | 'running' | 'done' | 'stopped'; compared?: Json | null; ended_at?: When | null };
  retention_rule: { record_type: string; days: number; then_do: 'delete' | 'remove personal data'; set_by: string; set_at?: When };
  revenue_change: { id?: string; contract_id: string; day: When; kind: 'new' | 'more' | 'less' | 'lost' | 'price'; a_month: number | string; currency: string; rate: number | string };
  review_request: { id?: string; action_run_id: string; asked_by: string; why?: string | null; reviewer_id?: string | null; outcome?: 'stays' | 'changed' | null; at?: When; ended_at?: When | null };
  role: { id?: string; name: string; actions?: readonly string[]; hidden_fields?: readonly string[]; reach?: 'own' | 'team' | 'managed' | 'all' };
  routing_rule: { id?: string; object_type: string; place: number; when_true: Json; give_to_kind: 'user' | 'team' | 'territory'; give_to: string; answer_minutes?: number | null; is_on?: boolean };
  sandbox: { id?: string; name: string; copy_tenant: string; is_masked?: boolean; copied_at?: When | null; status?: 'making' | 'ready' | 'gone'; made_by: string; ends_at: When };
  saved_view: { id?: string; object_type: string; name: string; owner_id: string; shared_with?: readonly string[]; filter?: Json; columns: readonly string[]; sort?: Json };
  score_model: { id?: string; object_type: string; version_no: number; factors: Json; tested?: Json | null; is_live?: boolean; made_at?: When };
  search_entry: { record_type: string; record_id: string; owner_id?: string | null; title: string; words: string; changed_at: When };
  segment: { id?: string; name: string; kind: 'live' | 'fixed'; filter?: Json; people?: number | null; counted_at?: When | null; owner_id: string };
  segment_person: { segment_id: string; person_type: 'lead' | 'contact'; person_id: string; added_at?: When };
  sending_domain: { id?: string; domain: string; spf_ok?: boolean; dkim_ok?: boolean; dmarc_ok?: boolean; checked_at?: When | null };
  sequence: { id?: string; name: string; version_no?: number; send_hours: Json; most_a_day?: number; is_on?: boolean };
  sequence_person: { id?: string; sequence_id: string; version_no: number; person_type: 'lead' | 'contact'; person_id: string; sender_id: string; next_step?: number; next_at?: When | null; status?: 'running' | 'answered' | 'finished' | 'stopped' | 'bounced' | 'unsubscribed'; ended_at?: When | null };
  sequence_step: { sequence_id: string; version_no: number; n: number; kind: 'email' | 'call' | 'task' | 'message'; wait_days?: number; template_id?: string | null };
  service_target: { id?: string; name: string; priority: 'low' | 'normal' | 'high' | 'urgent'; kind: 'first answer' | 'solved'; minutes: number; work_hours_id: string; stops_while?: readonly string[]; warn_at?: number | string; escalate_to?: string | null };
  setup_answer: { n: number; question: string; proposal: string; answer?: string | null; answered_by?: string | null; answered_at?: When | null };
  sharing_agreement: { id?: string; agreed_by: string; agreed_at?: When; ended_at?: When | null };
  sharing_rule: { id?: string; record_type: string; name: string; when_true: Json; share_with_kind: 'user' | 'team' | 'role' | 'territory'; share_with: string; access: 'read' | 'write'; is_on?: boolean };
  sign_in_provider: { id?: string; kind: 'saml' | 'oidc'; name: string; domains?: readonly string[]; settings?: Json; is_on?: boolean; is_the_only_way?: boolean };
  sign_in_rule: { session_minutes?: number; idle_minutes?: number; networks?: readonly string[]; needs_passkey?: boolean };
  signature: { id?: string; quote_id: string; version_no: number; provider: string; outside_id?: string | null; status?: 'sent' | 'seen' | 'signed' | 'refused' | 'stopped'; signer_name: string; signer_email: string; sent_at?: When; ended_at?: When | null; file_id?: string | null };
  skill: { id?: string; name: string };
  stage: { id?: string; pipeline_id: string; name: string; position: number; kind?: 'open' | 'won' | 'lost'; needs_fields?: readonly string[] };
  stand_in: { user_id: string; stand_in_id: string; from_day: When; to_day: When };
  subscription: { id?: string; contract_id: string; product_id: string; quantity: number | string; price: number | string; per: 'month' | 'year' | 'unit'; from_day: When; to_day: When; change: 'new' | 'more' | 'less' | 'renewed'; quote_id?: string | null };
  support_case: { id?: string; number: number | string; subject: string; status?: 'new' | 'open' | 'waiting' | 'solved' | 'closed'; priority?: 'low' | 'normal' | 'high' | 'urgent'; channel: 'email' | 'web' | 'chat' | 'whatsapp' | 'phone' | 'api' | 'portal'; account_id?: string | null; contact_id?: string | null; contract_id?: string | null; chat_id?: string | null; queue_id?: string | null; owner_id?: string | null; opened_at?: When; first_answer_at?: When | null; solved_at?: When | null; closed_at?: When | null; follows_id?: string | null; merged_into_id?: string | null; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  support_grant: { id?: string; asked_by: string; why: string; may?: readonly string[]; approved_by?: string | null; approved_at?: When | null; ends_at?: When | null; ended_at?: When | null };
  survey_answer: { case_id: string; score: number; words?: string | null; at?: When };
  sync_change: { id?: string; system: string; direction: 'in' | 'out'; record_type: string; record_id: string; field: string; our_value?: Json | null; their_value?: Json | null; status?: 'waiting' | 'applied' | 'conflict' | 'failed'; decided_by_rule?: string | null; created_at?: When; applied_at?: When | null };
  sync_cursor: { connection_id: string; outside_type: string; cursor?: string | null; read_to?: When | null; full_compare_at?: When | null };
  team: { id?: string; name: string };
  template: { id?: string; channel: 'email' | 'sms' | 'whatsapp' | 'chat' | 'document'; name: string; language?: string; subject?: string | null; body: string; outside_id?: string | null; status?: 'draft' | 'live' | 'old'; custom?: Json; version?: number; created_at?: When; created_by?: string | null; changed_at?: When; changed_by?: string | null; deleted_at?: When | null };
  tenant: { plan?: string; status?: 'active' | 'suspended' | 'closing'; seats?: number; home_region: string; model_countries?: readonly string[]; reporting_currency?: string; settings?: Json };
  tenant_export: { id?: string; asked_by: string; status?: 'waiting' | 'running' | 'done' | 'failed'; rows_out?: Json | null; file_ids?: readonly string[]; ends_at?: When | null };
  tenant_flag: { flag: string; is_on: boolean; set_by: string; set_at?: When };
  tenant_key: { id?: string; holder: 'us' | 'customer'; outside_key: string; wrapped: Uint8Array; made_at?: When; stopped_at?: When | null };
  territory: { id?: string; plan_id: string; parent_id?: string | null; name: string; when_true: Json };
  territory_member: { territory_id: string; user_id: string; job?: string };
  territory_move: { plan_id: string; account_id: string; from_owner?: string | null; to_owner?: string | null; open_deals: number; closed_deals_that_stay: number; applied_at?: When | null };
  territory_plan: { id?: string; name: string; status?: 'draft' | 'live' | 'old'; starts_on: When; made_by?: string | null };
  touch: { id?: string; person_type: string; person_id: string; campaign_id?: string | null; source: string; medium?: string | null; page?: string | null; at?: When };
  unique_value: { field_id: string; value: string; record_id: string };
  update_ring: { ring?: number; app_version: string; version_before?: string | null; moved_at?: When };
  usage_day: { day: When; meter: 'agent tasks' | 'model cost' | 'storage' | 'emails' | 'api calls' | 'seats'; amount?: number | string };
  used_by: { used_kind: string; used_id: string; by_kind: string; by_id: string; by_name: string };
  user_role: { user_id: string; role_id: string };
  user_session: { id?: string; user_id: string; device: string; network?: string | null; started_at?: When; last_seen_at?: When; ends_at: When; ended_at?: When | null; secret_hash?: string | null; via?: 'web' | 'phone' | 'portal'; has_passkey?: boolean };
  user_skill: { user_id: string; skill_id: string; level?: number };
  validation_rule: { id?: string; object_type: string; name: string; must_be_true: Json; message: string; is_on?: boolean };
  value_label: { record_type: string; record_id: string; field?: string; label: string };
  value_source: { record_type: string; record_id: string; field: string; source: string; source_id?: string | null; seen_at?: When; action_run_id?: string | null };
  way_belief: { way: string; kind_of_deal: string; won: number; lost: number; changed_at?: When };
  web_page: { id?: string; address: string; read_at?: When; sha256: string; file_id?: string | null };
  webhook: { id?: string; address: string; topics: readonly string[]; secret_name: string; is_on?: boolean; failing_since?: When | null; made_by?: string | null };
  webhook_delivery: { webhook_id: string; event_id: string; tries?: number; status?: 'waiting' | 'done' | 'gave up'; answer_code?: number | null; next_try_at?: When; done_at?: When | null };
  what_if: { id?: string; name: string; owner_id: string; steps: Json; changes: Json; before: Json; after: Json; status?: 'open' | 'asked' | 'real' | 'dropped'; created_at?: When; expires_at?: When };
  work_hours: { id?: string; name: string; time_zone: string; week: Json };
}
export type TableName = keyof Tables;
/** The same tables, as a query gives them back. */
export interface Rows {
  access_group: { user_id: string; group_id: string; why: 'self' | 'below' | 'team' | 'role' | 'territory' };
  account: { id: string; name: string; domain: string | null; country: string | null; parent_id: string | null; owner_id: string | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  account_contact: { account_id: string; contact_id: string; job: string | null };
  account_territory: { account_id: string; territory_id: string; from_day: string; to_day: string | null };
  account_without: { account_id: string; drawn_at: string };
  action_run: { id: string; action: string; actor_kind: 'person' | 'agent' | 'system'; actor_id: string; for_user_id: string | null; retry_key: string; input_hash: string; status: 'started' | 'done' | 'undone'; changes: any; result: any | null; agent_run_id: string | null; created_at: string; undone_at: string | null };
  activity: { id: string; kind: 'email' | 'call' | 'meeting' | 'message' | 'task' | 'note'; subject: string | null; body: string | null; happened_at: string; due_at: string | null; done_at: string | null; is_private: boolean; from_outside: boolean; source: string | null; source_id: string | null; owner_id: string | null; created_at: string; version: number; created_by: string | null; changed_at: string; changed_by: string | null };
  activity_link: { activity_id: string; record_type: string; record_id: string };
  activity_total: { owner_id: string; day: string; kind: string; n: number };
  agent: { id: string; name: string; owner_id: string; role_id: string; is_on: boolean; limits: any };
  agent_level: { agent_id: string; work: string; level: number; since: string; reason: string; agreed_by: string | null };
  agent_run: { id: string; agent_id: string; for_user_id: string; goal: string; plan: any; status: 'running' | 'waiting' | 'done' | 'stopped' | 'failed'; read_outside: boolean; model: string | null; steps: number; tokens: number; cost_usd: string; started_at: string; ended_at: string | null };
  agent_step: { run_id: string; n: number; kind: string; input: any | null; output: any | null; action_run_id: string | null; at: string };
  agent_test: { id: string; work: string; language: string; say: string; expect: any; never: any; correction_id: string | null; customer_agreed: boolean };
  agent_test_run: { id: string; work: string; language: string; model: string; prompt_hash: string; tasks: number; done_right: number; wrong_but_reported_done: number; attacks: number; attacks_that_worked: number; at: string };
  agent_version: { agent_id: string; version_no: number; words: string; may: string[]; limits: any; tested: any | null; live_from: string | null; made_by: string | null };
  api_client: { id: string; name: string; acts_as_id: string; may: string[]; key_hash: string; calls_a_minute: number; last_used_at: string | null; ends_at: string; ended_at: string | null; made_by: string };
  app_user: { id: string; email: string; name: string; status: 'active' | 'deactivated'; manager_id: string | null; team_id: string | null; access_version: number; created_at: string };
  approval: { id: string; action: string; input_hash: string; input: any; preview: any; why: string; evidence: any; kind: 'one' | 'batch'; needs_admin: boolean; record_versions: any; asked_by: string; approver_id: string | null; status: 'waiting' | 'approved' | 'refused' | 'expired' | 'used'; decided_by: string | null; decided_at: string | null; expires_at: string; created_at: string; note: string | null };
  approval_policy: { id: string; object_type: string; name: string; version_no: number; when_true: any; steps: any; is_on: boolean };
  approval_request: { id: string; policy_id: string; policy_version: number; record_type: string; record_id: string; status: 'running' | 'approved' | 'refused' | 'withdrawn'; asked_by: string; asked_at: string; ended_at: string | null; note: string | null };
  approval_step: { request_id: string; n: number; branch: number; round: number; approver_id: string; looks_at: string[]; seen_hash: string | null; status: 'later' | 'waiting' | 'approved' | 'refused' | 'starts again'; decided_by: string | null; decided_at: string | null; note: string | null; remind_at: string | null; escalate_at: string | null; remind_hours: number; escalate_hours: number | null; policy_id: string | null };
  article: { id: string; site_id: string; slug: string; for_whom: 'everyone' | 'customers' | 'our people'; live_version: number | null; owner_id: string | null; check_again_on: string | null };
  article_use: { article_id: string; case_id: string; helped: boolean | null; at: string };
  article_version: { article_id: string; version_no: number; language: string; title: string; body: string; made_by: string | null; made_at: string; approved_by: string | null };
  assignment: { id: string; record_type: string; record_id: string; user_id: string; rule_id: string | null; given_at: string; answer_by: string | null; answered_at: string | null; moved_on_at: string | null };
  audit_entry: { id: string; at: string; actor_kind: string; actor_id: string | null; action: string; outcome: 'done' | 'refused' | 'failed' | 'undone' | 'viewed'; record_type: string | null; record_id: string | null; action_run_id: string | null; details: any; person_id: string | null; sealed: Uint8Array | null };
  audit_seal: { seq: number; entry_id: string; previous: string; hash: string };
  automation: { id: string; name: string; words: string; owner_id: string; is_on: boolean; live_version: number | null };
  automation_run: { id: string; automation_id: string; version_no: number; record_type: string | null; record_id: string | null; status: 'running' | 'waiting' | 'done' | 'failed' | 'stopped'; is_test: boolean; round: number; caused_by: string | null; error: string | null; started_at: string; ended_at: string | null };
  automation_step: { run_id: string; n: number; step: string; status: 'running' | 'done' | 'failed' | 'skipped'; input: any | null; output: any | null; action_run_id: string | null; at: string };
  automation_version: { automation_id: string; version_no: number; starts_on: any; steps: any; made_by: string | null; made_by_agent: boolean; tested_at: string | null; made_at: string };
  bill: { id: string; number: string; from_day: string; to_day: string; currency: string; net: string; status: 'draft' | 'sent' | 'paid' | 'late' | 'cancelled'; outside_id: string | null; sent_at: string | null; paid_at: string | null };
  bill_line: { bill_id: string; n: number; what: string; quantity: string; unit_price: string; net: string };
  bundle_item: { bundle_id: string; product_id: string; quantity: string; is_optional: boolean };
  campaign: { id: string; name: string; kind: string; status: 'plan' | 'running' | 'ended'; budget: string | null; currency: string | null; from_day: string | null; to_day: string | null; parent_id: string | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  care_report: { month: string; checks: number; repaired: number; asked: number; called_a_person: number; file_id: string | null };
  care_run: { id: string; job: string; found: any; did: 'repaired' | 'asked' | 'put back' | 'called a person'; before: number; after: number | null; action_run_id: string | null; at: string };
  case_clock: { case_id: string; kind: 'first answer' | 'solved'; target_id: string; minutes: number; used_minutes: string; running_since: string | null; due_at: string | null; met_at: string | null; missed_at: string | null };
  case_total: { owner_id: string; day: string; opened: number; solved: number; late: number };
  change_sample: { action_run_id: string; work: string; drawn_at: string; is_right: boolean | null; judged_by: string | null; judged_at: string | null; note: string | null };
  channel_account: { id: string; channel: 'whatsapp' | 'sms' | 'web chat' | 'phone'; name: string; address: string | null; provider: string; secret_name: string | null; is_on: boolean };
  channel_identity: { channel: 'slack' | 'teams' | 'email'; outside_team: string; outside_user: string; user_id: string; linked_at: string };
  chat: { id: string; channel_account_id: string; contact_id: string | null; visitor: string | null; status: 'open' | 'with a person' | 'ended'; owner_id: string | null; reply_until: string | null; opened_at: string; ended_at: string | null; summary: string | null; activity_id: string | null };
  chat_message: { chat_id: string; n: number; said_by: 'visitor' | 'person' | 'agent'; body: string | null; template_id: string | null; file_id: string | null; provider_id: string | null; at: string };
  connection: { id: string; system: string; name: string; status: 'on' | 'paused' | 'needs sign-in' | 'off'; secret_name: string | null; settings: any; calls_a_day: number | null; owner_id: string; made_at: string };
  connection_use: { connection_id: string; day: string; calls: number };
  consent: { id: string; person_id: string; channel: string; purpose: string; given: boolean; wording: string; place: string; country: string | null; at: string };
  contact: { id: string; name: string; email: string | null; email_as_typed: string | null; phone: string | null; phone_as_typed: string | null; country: string | null; owner_id: string | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  contract: { id: string; number: string; account_id: string; quote_id: string | null; status: 'draft' | 'active' | 'ended' | 'stopped'; from_day: string; to_day: string; renews: 'by itself' | 'by order' | 'no'; notice_days: number; currency: string; file_id: string | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  conversation: { id: string; user_id: string; started_at: string };
  correction: { id: string; run_id: string; step_n: number; was: any | null; should_be: any; by_user: string; at: string };
  crm_link: { system: 'salesforce' | 'hubspot'; external_type: string; external_id: string; record_type: string; record_id: string; external_version: string | null; synced_at: string };
  custom_record: { id: string; object_type: string; name: string; owner_id: string | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  customer_check: { id: string; list: string; list_day: string; result: 'clear' | 'possible match' | 'blocked'; decided_by: string | null; note: string | null; checked_at: string };
  dashboard: { id: string; name: string; owner_id: string; shared_with: string[] };
  dashboard_tile: { dashboard_id: string; n: number; report_id: string | null; metric_id: string | null; place: any };
  deal: { id: string; name: string; account_id: string; stage_id: string; owner_id: string | null; amount: string | null; currency: string | null; close_date: string | null; closed_on: string | null; closed_rate: string | null; next_step: string | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  deal_credit: { deal_id: string; touch_id: string; way: 'first' | 'last' | 'even' | 'by place'; share: string };
  deal_member: { deal_id: string; user_id: string; job: string; access: 'read' | 'write' };
  deal_playbook: { deal_id: string; playbook_id: string; step_n: number; since: string };
  deal_product: { id: string; deal_id: string; product_id: string; quantity: string; amount: string; per: 'once' | 'month' | 'year' | 'unit' };
  deal_split: { deal_id: string; user_id: string; kind: 'revenue' | 'extra'; share: string };
  deal_stage_history: { id: string; deal_id: string; from_stage_id: string | null; to_stage_id: string; at: string; by_user: string | null };
  deal_total: { owner_id: string; stage_id: string; currency: string; close_month: string; deals: number; amount: string };
  decision: { id: string; question: string; options: any; chosen: string; reason: string | null; evidence: any; data_from: string; decided_by: string | null; made_by_agent: boolean; about_type: string | null; about_id: string | null; approval_id: string | null; what_if_id: string | null; decided_at: string; look_again_on: string | null; result: string | null; result_at: string | null };
  device: { id: string; user_id: string; kind: 'ios' | 'android' | 'browser'; push_key: string; last_seen_at: string };
  directory_group: { id: string; provider_id: string; outside_id: string; name: string; role_id: string | null; team_id: string | null };
  directory_member: { group_id: string; user_id: string };
  discount_rule: { id: string; name: string; when_true: any; highest_discount: string; lowest_margin: string | null; policy_id: string | null };
  do_not_contact: { channel: string; address_hash: string; why: 'unsubscribed' | 'bounced' | 'complained' | 'asked'; at: string };
  duplicate_pair: { id: string; record_type: string; a_id: string; b_id: string; score: string; reasons: any; status: 'open' | 'merged' | 'different'; decided_by: string | null; decided_at: string | null };
  duplicate_rule: { id: string; record_type: string; compare: any; sure_from: string; maybe_from: string; which_wins: any; is_on: boolean };
  duty: { name: string; next_at: string; locked_until: string | null; done_at: string | null; tries: number; error: string | null };
  event_seen: { consumer: string; event_id: string };
  export_job: { id: string; what: any; status: 'waiting' | 'running' | 'done' | 'failed'; rows_out: number | null; file_id: string | null; asked_by: string; approval_id: string | null; asked_at: string; ends_at: string };
  field_change: { id: string; record_type: string; record_id: string; field: string; was: any | null; is_now: any | null; by_kind: 'person' | 'agent' | 'system'; by_id: string | null; action_run_id: string | null };
  field_def: { id: string; object_type: string; name: string; label: string; kind: 'text' | 'long text' | 'number' | 'money' | 'date' | 'time' | 'yes or no' | 'choice' | 'choices' | 'link' | 'email' | 'phone' | 'web address' | 'formula' | 'roll-up'; settings: any; is_needed: boolean; is_unique: boolean; can_filter: boolean; keeps_history: boolean; holds_personal_data: boolean; help: string | null; place: number; deleted_at: string | null };
  field_map: { connection_id: string; object_type: string; field: string; outside_type: string; outside_field_id: string; outside_name: string; direction: 'in' | 'out' | 'both'; winner: 'ours' | 'theirs' | 'latest'; convert: any | null };
  field_value: { field_id: string; record_id: string; as_text: string | null; as_number: number | null; as_time: string | null };
  file: { id: string; name: string; media_type: string; bytes: number; sha256: string; store_key: string; scan: 'waiting' | 'clean' | 'infected'; made_by: string | null; made_at: string; deleted_at: string | null };
  file_link: { file_id: string; record_type: string; record_id: string };
  forecast: { id: string; user_id: string; from_day: string; to_day: string; kind: 'commit' | 'best case' | 'pipeline'; added_up: string; said: string | null; currency: string; rate_day: string; note: string | null; made_by_agent: boolean; made_at: string; sent_at: string | null };
  forgotten_person: { person_id: string; address_hashes: string[]; request_id: string; at: string };
  form: { id: string; name: string; live_version: number | null };
  form_entry: { id: string; form_id: string; version_no: number; answers: any; page: string; network: string | null; at: string; looks_like_spam: boolean; lead_id: string | null; consent_id: string | null };
  form_version: { form_id: string; version_no: number; fields: any; consent_words: string | null; next_page: string | null; made_at: string };
  fx_rate: { from_currency: string; to_currency: string; day: string; rate: string };
  goal: { id: string; name: string; amount: string; currency: string; from_day: string; to_day: string; limits: any; set_by: string; set_at: string; ended_at: string | null };
  growth_move: { plan_id: string; n: number; move: string; record_type: string; record_id: string; needs: any; worth: string; status: 'planned' | 'waiting for a yes' | 'started' | 'done' | 'dropped'; action_run_id: string | null };
  growth_plan: { id: string; goal_id: string; worth: string; best_possible: string; held_back_by: string | null; status: 'shown' | 'started' | 'ended'; made_at: string };
  help_site: { id: string; name: string; host: string; languages: string[]; is_on: boolean };
  holiday: { work_hours_id: string; day: string; name: string };
  import_job: { id: string; object_type: string; file_id: string; mapping: any; match_on: string[]; status: 'trying' | 'ready' | 'running' | 'paused' | 'done' | 'undone' | 'failed'; rows_total: number | null; next_row: number; rows_failed: number; started_by: string; started_at: string; ended_at: string | null };
  import_row: { job_id: string; row_no: number; result: 'added' | 'changed' | 'skipped' | 'failed'; record_id: string | null; was: any | null; error: string | null };
  instruction: { id: string; work: string; words: string; correction_id: string | null; status: 'proposed' | 'live' | 'old' | 'refused'; approved_by: string | null; live_from: string | null };
  job: { id: string; kind: string; for_user_id: string | null; action_run_id: string | null; record_type: string | null; record_id: string | null; input: any; cursor: any; state: 'waiting' | 'running' | 'paused' | 'done' | 'failed'; done: number; total: number | null; problems: any; result: any | null; file_id: string | null; error: string | null; tries: number; next_at: string; locked_until: string | null; made_at: string; started_at: string | null; ended_at: string | null };
  label: { name: string; roles: string[] };
  landing_page: { id: string; slug: string; title: string; blocks: any; form_id: string | null; status: 'draft' | 'live' | 'off' };
  layout: { id: string; object_type: string; name: string; for_roles: string[]; sections: any };
  lead: { id: string; name: string; email: string | null; company: string | null; source: string | null; status: string; owner_id: string | null; converted_to: any | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null; phone: string | null; phone_as_typed: string | null; country: string | null };
  learned_rule: { id: string; words: string; when_true: any; found_in: number; right_in: number; tested_on: number; status: 'proposed' | 'accepted' | 'refused'; decided_by: string | null; decided_at: string | null };
  legal_hold: { person_id: string; reason: string; placed_at: string; released_at: string | null };
  link: { id: string; link_type: string; from_id: string; to_id: string; source: string; source_id: string | null; started_at: string; ended_at: string | null };
  link_type: { name: string; from_type: string; to_type: string; words: string; words_back: string; made_by: string | null; made_at: string };
  listener_try: { consumer: string; event_id: string; topic: string; record_id: string | null; tries: number; next_at: string; error: string; first_at: string; gave_up_at: string | null };
  log_stream: { id: string; address: string; secret_name: string; topics: string[]; sent_to: string | null; is_on: boolean };
  macro: { id: string; name: string; steps: any };
  mail_copy: { mailbox_id: string; outside_id: string; activity_id: string };
  mail_message: { activity_id: string; thread_id: string; direction: 'in' | 'out'; header_id: string; reply_to_header: string | null; from_address: string; to_addresses: string[]; cc_addresses: string[]; body_file_id: string | null };
  mail_thread: { id: string; subject: string | null; last_at: string; mailbox_id: string | null; owner_id: string | null };
  mailbox: { id: string; user_id: string | null; team_id: string | null; kind: 'gmail' | 'microsoft' | 'forwarding'; address: string; status: 'on' | 'needs sign-in' | 'paused' | 'off'; cursor: string | null; synced_to: string | null; watch_ends_at: string | null; secret_name: string | null; time_zone: string; error: string | null; looked_at: string | null; meetings_cursor: string | null; open_hours: any };
  mailing: { id: string; campaign_id: string; segment_id: string; domain_id: string; purpose: string; status: 'draft' | 'approved' | 'sending' | 'done' | 'stopped'; starts_at: string | null; approval_id: string | null; winner: string | null };
  mailing_person: { mailing_id: string; address_hash: string; person_type: string; person_id: string; version_name: string; status: 'waiting' | 'sent' | 'left out' | 'bounced'; left_out_why: string | null; outbound_id: string | null; opened_at: string | null; clicked_at: string | null };
  mailing_version: { mailing_id: string; name: string; template_id: string; share: string };
  meeting: { activity_id: string; starts_at: string; ends_at: string; time_zone: string; place: string | null; outside_id: string | null; status: 'planned' | 'moved' | 'cancelled' | 'held' };
  meeting_guest: { activity_id: string; address: string; contact_id: string | null; user_id: string | null; answer: 'none' | 'yes' | 'no' | 'maybe' };
  meeting_page: { id: string; user_id: string; slug: string; minutes: number; open_hours: any; days_ahead: number; is_on: boolean };
  memory: { id: string; record_type: string; record_id: string; text: string; source: string; made_at: string; ends_at: string };
  message: { conversation_id: string; n: number; said_by: 'person' | 'agent'; channel: 'web' | 'phone' | 'slack' | 'teams' | 'email'; content: any; read_records: any; at: string };
  metric: { id: string; name: string; words: string; how: any; unit: string; version_no: number; owner_id: string };
  migration: { id: string; connection_id: string; from_system: 'salesforce' | 'hubspot' | 'dynamics'; status: 'mapping' | 'trying' | 'catching up' | 'ready' | 'done' | 'stopped'; mapping: any; started_by: string; started_at: string; ended_at: string | null };
  migration_check: { migration_id: string; outside_type: string; at: string; their_rows: number; our_rows: number; their_sum: string | null; our_sum: string | null; different: any };
  model_call: { id: string; run_id: string | null; step_n: number | null; model: string; host: string; country: string; tokens_in: number; tokens_out: number; tokens_from_cache: number; ms: number; usd: string };
  notice: { id: string; user_id: string; kind: string; title: string; record_type: string | null; record_id: string | null; seen_at: string | null };
  notice_choice: { user_id: string; kind: string; channels: string[] };
  object_type: { name: string; label: string; label_many: string; is_standard: boolean; number_format: string | null; made_by: string | null; made_at: string };
  outbound: { id: string; channel: 'email' | 'sms' | 'whatsapp' | 'chat' | 'call'; purpose: 'service' | 'contract' | 'sales' | 'news'; person_type: string | null; person_id: string | null; address: string; template_id: string | null; activity_id: string | null; status: 'waiting' | 'handed over' | 'not sure' | 'sent' | 'delivered' | 'bounced' | 'blocked' | 'taken back'; blocked_why: string | null; checked_at: string | null; sent_at: string | null; provider_id: string | null; draft_id: string | null; action_run_id: string | null; by_user_id: string | null; by_agent: boolean; send_after: string | null; tries: number };
  outbox: { id: string; topic: string; payload: any; created_at: string; published_at: string | null };
  outside_object: { id: string; kind: string; source: string; source_id: string; account_id: string | null; name: string; details: any; seen_at: string };
  person_key: { person_id: string; wrapped_key: Uint8Array | null; made_at: string; destroyed_at: string | null };
  phone_call: { activity_id: string; direction: 'in' | 'out'; from_number: string; to_number: string; started_at: string; seconds: number; provider_id: string | null; ai_voice: boolean; consent_id: string | null; recording_file_id: string | null; words_file_id: string | null };
  pipeline: { id: string; name: string };
  pipeline_snapshot: { taken_on: string; deal_id: string; stage_name: string; stage_kind: string; owner_id: string | null; amount: string | null; currency: string | null; rate: string };
  play_result: { test_id: string; account_id: string; way: string; drawn_at: string; won: boolean | null };
  play_test: { id: string; name: string; old_way: string; new_way: string; ends_when: string; status: 'running' | 'new way wins' | 'old way wins' | 'stopped'; lowest_doubt: number; started_at: string; ended_at: string | null };
  playbook: { id: string; name: string; when_true: any; is_on: boolean };
  playbook_step: { playbook_id: string; n: number; title: string; done_when: any; help: string | null };
  portal_user: { id: string; contact_id: string; email: string; status: 'invited' | 'active' | 'off'; last_seen_at: string | null };
  price: { id: string; price_book_id: string; product_id: string; per: 'once' | 'month' | 'year' | 'unit'; amount: string; cost: string | null; tiers: 'none' | 'volume' | 'graduated' };
  price_book: { id: string; name: string; currency: string; from_day: string; to_day: string | null; is_active: boolean };
  price_tier: { price_id: string; from_quantity: string; amount: string };
  privacy_request: { id: string; person_id: string; kind: 'export' | 'correct' | 'delete'; status: 'open' | 'on hold' | 'done'; hold_reason: string | null; proof: any | null; asked_at: string; done_at: string | null };
  product: { id: string; code: string; name: string; kind: 'once' | 'recurring' | 'usage'; unit: string; description: string | null; is_active: boolean; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  queue: { id: string; name: string; when_true: any; needs_skills: string[]; work_hours_id: string | null };
  queue_member: { queue_id: string; user_id: string; at_once: number };
  quota: { id: string; user_id: string; metric: string; from_day: string; to_day: string; amount: string; currency: string | null };
  quote: { id: string; number: string; deal_id: string; account_id: string; status: 'draft' | 'in approval' | 'approved' | 'sent' | 'signed' | 'withdrawn' | 'ended'; version_no: number; valid_until: string | null; custom: any; edit_version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  quote_line: { quote_id: string; version_no: number; n: number; product_id: string; words: string | null; quantity: string; list_price: string; discount: string; per: 'once' | 'month' | 'year' | 'unit'; from_day: string | null; to_day: string | null; net_total: string };
  quote_version: { quote_id: string; version_no: number; currency: string; months: number | null; starts_on: string | null; list_total: string; discount_total: string; net_total: string; cost_total: string | null; terms_file_id: string | null; pdf_file_id: string | null; content_hash: string | null; closed_at: string | null; made_by: string | null; made_at: string };
  record_access: { record_type: string; record_id: string; group_id: string; access: 'read' | 'write'; why: string };
  record_redirect: { record_type: string; old_id: string; new_id: string; merged_at: string; undo: any };
  record_score: { record_type: string; record_id: string; model_id: string; score: string; reasons: any; made_at: string };
  record_share: { record_type: string; record_id: string; user_id: string; access: 'read' | 'write' };
  release: { id: string; sandbox_id: string; changes: any; compared_at: string | null; tests: any | null; approved_by: string | null; live_at: string | null; undone_at: string | null };
  renewal: { contract_id: string; deal_id: string | null; ask_on: string; risk: string | null; reasons: any; plan: string | null; status: 'watching' | 'open' | 'renewed' | 'lost' };
  report: { id: string; name: string; object_type: string; query: any; chart: any | null; owner_id: string; shared_with: string[]; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  report_delivery: { id: string; report_id: string | null; dashboard_id: string | null; to_users: string[]; at_times: string; time_zone: string; format: 'message' | 'pdf' | 'csv'; last_sent_at: string | null; is_on: boolean };
  restore_job: { id: string; back_to: string; asked_by: string; approved_by: string | null; status: 'asked' | 'comparing' | 'ready' | 'running' | 'done' | 'stopped'; compared: any | null; ended_at: string | null };
  retention_rule: { record_type: string; days: number; then_do: 'delete' | 'remove personal data'; set_by: string; set_at: string };
  revenue_change: { id: string; contract_id: string; day: string; kind: 'new' | 'more' | 'less' | 'lost' | 'price'; a_month: string; currency: string; rate: string };
  review_request: { id: string; action_run_id: string; asked_by: string; why: string | null; reviewer_id: string | null; outcome: 'stays' | 'changed' | null; at: string; ended_at: string | null };
  role: { id: string; name: string; actions: string[]; hidden_fields: string[]; reach: 'own' | 'team' | 'managed' | 'all' };
  routing_rule: { id: string; object_type: string; place: number; when_true: any; give_to_kind: 'user' | 'team' | 'territory'; give_to: string; answer_minutes: number | null; is_on: boolean };
  sandbox: { id: string; name: string; copy_tenant: string; is_masked: boolean; copied_at: string | null; status: 'making' | 'ready' | 'gone'; made_by: string; ends_at: string };
  saved_view: { id: string; object_type: string; name: string; owner_id: string; shared_with: string[]; filter: any; columns: string[]; sort: any };
  score_model: { id: string; object_type: string; version_no: number; factors: any; tested: any | null; is_live: boolean; made_at: string };
  search_entry: { record_type: string; record_id: string; owner_id: string | null; title: string; words: string; changed_at: string };
  segment: { id: string; name: string; kind: 'live' | 'fixed'; filter: any; people: number | null; counted_at: string | null; owner_id: string };
  segment_person: { segment_id: string; person_type: 'lead' | 'contact'; person_id: string; added_at: string };
  sending_domain: { id: string; domain: string; spf_ok: boolean; dkim_ok: boolean; dmarc_ok: boolean; checked_at: string | null };
  sequence: { id: string; name: string; version_no: number; send_hours: any; most_a_day: number; is_on: boolean };
  sequence_person: { id: string; sequence_id: string; version_no: number; person_type: 'lead' | 'contact'; person_id: string; sender_id: string; next_step: number; next_at: string | null; status: 'running' | 'answered' | 'finished' | 'stopped' | 'bounced' | 'unsubscribed'; ended_at: string | null };
  sequence_step: { sequence_id: string; version_no: number; n: number; kind: 'email' | 'call' | 'task' | 'message'; wait_days: number; template_id: string | null };
  service_target: { id: string; name: string; priority: 'low' | 'normal' | 'high' | 'urgent'; kind: 'first answer' | 'solved'; minutes: number; work_hours_id: string; stops_while: string[]; warn_at: string; escalate_to: string | null };
  setup_answer: { n: number; question: string; proposal: string; answer: string | null; answered_by: string | null; answered_at: string | null };
  sharing_agreement: { id: string; agreed_by: string; agreed_at: string; ended_at: string | null };
  sharing_rule: { id: string; record_type: string; name: string; when_true: any; share_with_kind: 'user' | 'team' | 'role' | 'territory'; share_with: string; access: 'read' | 'write'; is_on: boolean };
  sign_in_provider: { id: string; kind: 'saml' | 'oidc'; name: string; domains: string[]; settings: any; is_on: boolean; is_the_only_way: boolean };
  sign_in_rule: { session_minutes: number; idle_minutes: number; networks: string[]; needs_passkey: boolean };
  signature: { id: string; quote_id: string; version_no: number; provider: string; outside_id: string | null; status: 'sent' | 'seen' | 'signed' | 'refused' | 'stopped'; signer_name: string; signer_email: string; sent_at: string; ended_at: string | null; file_id: string | null };
  skill: { id: string; name: string };
  stage: { id: string; pipeline_id: string; name: string; position: number; kind: 'open' | 'won' | 'lost'; needs_fields: string[] };
  stand_in: { user_id: string; stand_in_id: string; from_day: string; to_day: string };
  subscription: { id: string; contract_id: string; product_id: string; quantity: string; price: string; per: 'month' | 'year' | 'unit'; from_day: string; to_day: string; change: 'new' | 'more' | 'less' | 'renewed'; quote_id: string | null };
  support_case: { id: string; number: number; subject: string; status: 'new' | 'open' | 'waiting' | 'solved' | 'closed'; priority: 'low' | 'normal' | 'high' | 'urgent'; channel: 'email' | 'web' | 'chat' | 'whatsapp' | 'phone' | 'api' | 'portal'; account_id: string | null; contact_id: string | null; contract_id: string | null; chat_id: string | null; queue_id: string | null; owner_id: string | null; opened_at: string; first_answer_at: string | null; solved_at: string | null; closed_at: string | null; follows_id: string | null; merged_into_id: string | null; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  support_grant: { id: string; asked_by: string; why: string; may: string[]; approved_by: string | null; approved_at: string | null; ends_at: string | null; ended_at: string | null };
  survey_answer: { case_id: string; score: number; words: string | null; at: string };
  sync_change: { id: string; system: string; direction: 'in' | 'out'; record_type: string; record_id: string; field: string; our_value: any | null; their_value: any | null; status: 'waiting' | 'applied' | 'conflict' | 'failed'; decided_by_rule: string | null; created_at: string; applied_at: string | null };
  sync_cursor: { connection_id: string; outside_type: string; cursor: string | null; read_to: string | null; full_compare_at: string | null };
  team: { id: string; name: string };
  template: { id: string; channel: 'email' | 'sms' | 'whatsapp' | 'chat' | 'document'; name: string; language: string; subject: string | null; body: string; outside_id: string | null; status: 'draft' | 'live' | 'old'; custom: any; version: number; created_at: string; created_by: string | null; changed_at: string; changed_by: string | null; deleted_at: string | null };
  tenant: { plan: string; status: 'active' | 'suspended' | 'closing'; seats: number; home_region: string; model_countries: string[]; reporting_currency: string; settings: any };
  tenant_export: { id: string; asked_by: string; status: 'waiting' | 'running' | 'done' | 'failed'; rows_out: any | null; file_ids: string[]; ends_at: string | null };
  tenant_flag: { flag: string; is_on: boolean; set_by: string; set_at: string };
  tenant_key: { id: string; holder: 'us' | 'customer'; outside_key: string; wrapped: Uint8Array; made_at: string; stopped_at: string | null };
  territory: { id: string; plan_id: string; parent_id: string | null; name: string; when_true: any };
  territory_member: { territory_id: string; user_id: string; job: string };
  territory_move: { plan_id: string; account_id: string; from_owner: string | null; to_owner: string | null; open_deals: number; closed_deals_that_stay: number; applied_at: string | null };
  territory_plan: { id: string; name: string; status: 'draft' | 'live' | 'old'; starts_on: string; made_by: string | null };
  touch: { id: string; person_type: string; person_id: string; campaign_id: string | null; source: string; medium: string | null; page: string | null; at: string };
  unique_value: { field_id: string; value: string; record_id: string };
  update_ring: { ring: number; app_version: string; version_before: string | null; moved_at: string };
  usage_day: { day: string; meter: 'agent tasks' | 'model cost' | 'storage' | 'emails' | 'api calls' | 'seats'; amount: string };
  used_by: { used_kind: string; used_id: string; by_kind: string; by_id: string; by_name: string };
  user_role: { user_id: string; role_id: string };
  user_session: { id: string; user_id: string; device: string; network: string | null; started_at: string; last_seen_at: string; ends_at: string; ended_at: string | null; secret_hash: string | null; via: 'web' | 'phone' | 'portal'; has_passkey: boolean };
  user_skill: { user_id: string; skill_id: string; level: number };
  validation_rule: { id: string; object_type: string; name: string; must_be_true: any; message: string; is_on: boolean };
  value_label: { record_type: string; record_id: string; field: string; label: string };
  value_source: { record_type: string; record_id: string; field: string; source: string; source_id: string | null; seen_at: string; action_run_id: string | null };
  way_belief: { way: string; kind_of_deal: string; won: number; lost: number; changed_at: string };
  web_page: { id: string; address: string; read_at: string; sha256: string; file_id: string | null };
  webhook: { id: string; address: string; topics: string[]; secret_name: string; is_on: boolean; failing_since: string | null; made_by: string | null };
  webhook_delivery: { webhook_id: string; event_id: string; tries: number; status: 'waiting' | 'done' | 'gave up'; answer_code: number | null; next_try_at: string; done_at: string | null };
  what_if: { id: string; name: string; owner_id: string; steps: any; changes: any; before: any; after: any; status: 'open' | 'asked' | 'real' | 'dropped'; created_at: string; expires_at: string };
  work_hours: { id: string; name: string; time_zone: string; week: any };
}
/** key: the columns of the primary key without the tenant. version: the column that counts the changes. unique: other columns that together stand only once. links: columns that point at one row of another table. */
export interface Table { key: readonly string[]; version?: string; bin?: true; unique?: readonly (readonly string[])[]; links?: Readonly<Record<string, TableName>>; columns: Readonly<Record<string, string>> }
export const tables: { readonly [T in TableName]: Table } = {
  access_group: { key: ['user_id', 'group_id', 'why'], links: { user_id: 'app_user' }, columns: { user_id: 'uuid', group_id: 'uuid', why: 'text' } },
  account: { key: ['id'], version: 'version', bin: true, links: { owner_id: 'app_user', parent_id: 'account' }, columns: { id: 'uuid', name: 'text', domain: 'text', country: 'character(2)', parent_id: 'uuid', owner_id: 'uuid', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  account_contact: { key: ['account_id', 'contact_id'], links: { account_id: 'account', contact_id: 'contact' }, columns: { account_id: 'uuid', contact_id: 'uuid', job: 'text' } },
  account_territory: { key: ['account_id', 'territory_id', 'from_day'], links: { account_id: 'account', territory_id: 'territory' }, columns: { account_id: 'uuid', territory_id: 'uuid', from_day: 'date', to_day: 'date' } },
  account_without: { key: ['account_id'], links: { account_id: 'account' }, columns: { account_id: 'uuid', drawn_at: 'timestamp with time zone' } },
  action_run: { key: ['id'], unique: [['actor_id', 'action', 'retry_key']], columns: { id: 'uuid', action: 'text', actor_kind: 'text', actor_id: 'uuid', for_user_id: 'uuid', retry_key: 'text', input_hash: 'text', status: 'text', changes: 'jsonb', result: 'jsonb', agent_run_id: 'uuid', created_at: 'timestamp with time zone', undone_at: 'timestamp with time zone' } },
  activity: { key: ['id'], version: 'version', unique: [['source', 'source_id']], links: { owner_id: 'app_user' }, columns: { id: 'uuid', kind: 'text', subject: 'text', body: 'text', happened_at: 'timestamp with time zone', due_at: 'timestamp with time zone', done_at: 'timestamp with time zone', is_private: 'boolean', from_outside: 'boolean', source: 'text', source_id: 'text', owner_id: 'uuid', created_at: 'timestamp with time zone', version: 'integer', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid' } },
  activity_link: { key: ['activity_id', 'record_type', 'record_id'], links: { activity_id: 'activity' }, columns: { activity_id: 'uuid', record_type: 'text', record_id: 'uuid' } },
  activity_total: { key: ['owner_id', 'day', 'kind'], columns: { owner_id: 'uuid', day: 'date', kind: 'text', n: 'bigint' } },
  agent: { key: ['id'], links: { owner_id: 'app_user', role_id: 'role' }, columns: { id: 'uuid', name: 'text', owner_id: 'uuid', role_id: 'uuid', is_on: 'boolean', limits: 'jsonb' } },
  agent_level: { key: ['agent_id', 'work'], links: { agent_id: 'agent' }, columns: { agent_id: 'uuid', work: 'text', level: 'smallint', since: 'timestamp with time zone', reason: 'text', agreed_by: 'uuid' } },
  agent_run: { key: ['id'], links: { agent_id: 'agent', for_user_id: 'app_user' }, columns: { id: 'uuid', agent_id: 'uuid', for_user_id: 'uuid', goal: 'text', plan: 'jsonb', status: 'text', read_outside: 'boolean', model: 'text', steps: 'integer', tokens: 'bigint', cost_usd: 'numeric(12,6)', started_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  agent_step: { key: ['run_id', 'n'], links: { run_id: 'agent_run' }, columns: { run_id: 'uuid', n: 'integer', kind: 'text', input: 'jsonb', output: 'jsonb', action_run_id: 'uuid', at: 'timestamp with time zone' } },
  agent_test: { key: ['id'], links: { correction_id: 'correction' }, columns: { id: 'uuid', work: 'text', language: 'text', say: 'text', expect: 'jsonb', never: 'jsonb', correction_id: 'uuid', customer_agreed: 'boolean' } },
  agent_test_run: { key: ['id'], columns: { id: 'uuid', work: 'text', language: 'text', model: 'text', prompt_hash: 'text', tasks: 'integer', done_right: 'integer', wrong_but_reported_done: 'integer', attacks: 'integer', attacks_that_worked: 'integer', at: 'timestamp with time zone' } },
  agent_version: { key: ['agent_id', 'version_no'], links: { agent_id: 'agent' }, columns: { agent_id: 'uuid', version_no: 'integer', words: 'text', may: 'text[]', limits: 'jsonb', tested: 'jsonb', live_from: 'timestamp with time zone', made_by: 'uuid' } },
  api_client: { key: ['id'], links: { acts_as_id: 'app_user', made_by: 'app_user' }, columns: { id: 'uuid', name: 'text', acts_as_id: 'uuid', may: 'text[]', key_hash: 'text', calls_a_minute: 'integer', last_used_at: 'timestamp with time zone', ends_at: 'timestamp with time zone', ended_at: 'timestamp with time zone', made_by: 'uuid' } },
  app_user: { key: ['id'], unique: [['email']], links: { manager_id: 'app_user', team_id: 'team' }, columns: { id: 'uuid', email: 'text', name: 'text', status: 'text', manager_id: 'uuid', team_id: 'uuid', access_version: 'integer', created_at: 'timestamp with time zone' } },
  approval: { key: ['id'], links: { approver_id: 'app_user', decided_by: 'app_user' }, columns: { id: 'uuid', action: 'text', input_hash: 'text', input: 'jsonb', preview: 'jsonb', why: 'text', evidence: 'jsonb', kind: 'text', needs_admin: 'boolean', record_versions: 'jsonb', asked_by: 'uuid', approver_id: 'uuid', status: 'text', decided_by: 'uuid', decided_at: 'timestamp with time zone', expires_at: 'timestamp with time zone', created_at: 'timestamp with time zone', note: 'text' } },
  approval_policy: { key: ['id'], columns: { id: 'uuid', object_type: 'text', name: 'text', version_no: 'integer', when_true: 'jsonb', steps: 'jsonb', is_on: 'boolean' } },
  approval_request: { key: ['id'], links: { asked_by: 'app_user', policy_id: 'approval_policy' }, columns: { id: 'uuid', policy_id: 'uuid', policy_version: 'integer', record_type: 'text', record_id: 'uuid', status: 'text', asked_by: 'uuid', asked_at: 'timestamp with time zone', ended_at: 'timestamp with time zone', note: 'text' } },
  approval_step: { key: ['request_id', 'n', 'branch', 'round'], links: { approver_id: 'app_user', decided_by: 'app_user', policy_id: 'approval_policy', request_id: 'approval_request' }, columns: { request_id: 'uuid', n: 'smallint', branch: 'smallint', round: 'smallint', approver_id: 'uuid', looks_at: 'text[]', seen_hash: 'text', status: 'text', decided_by: 'uuid', decided_at: 'timestamp with time zone', note: 'text', remind_at: 'timestamp with time zone', escalate_at: 'timestamp with time zone', remind_hours: 'integer', escalate_hours: 'integer', policy_id: 'uuid' } },
  article: { key: ['id'], unique: [['site_id', 'slug']], links: { owner_id: 'app_user', site_id: 'help_site' }, columns: { id: 'uuid', site_id: 'uuid', slug: 'text', for_whom: 'text', live_version: 'integer', owner_id: 'uuid', check_again_on: 'date' } },
  article_use: { key: ['article_id', 'case_id'], links: { article_id: 'article', case_id: 'support_case' }, columns: { article_id: 'uuid', case_id: 'uuid', helped: 'boolean', at: 'timestamp with time zone' } },
  article_version: { key: ['article_id', 'version_no', 'language'], links: { approved_by: 'app_user', article_id: 'article' }, columns: { article_id: 'uuid', version_no: 'integer', language: 'text', title: 'text', body: 'text', made_by: 'uuid', made_at: 'timestamp with time zone', approved_by: 'uuid' } },
  assignment: { key: ['id'], links: { rule_id: 'routing_rule', user_id: 'app_user' }, columns: { id: 'uuid', record_type: 'text', record_id: 'uuid', user_id: 'uuid', rule_id: 'uuid', given_at: 'timestamp with time zone', answer_by: 'timestamp with time zone', answered_at: 'timestamp with time zone', moved_on_at: 'timestamp with time zone' } },
  audit_entry: { key: ['id'], columns: { id: 'uuid', at: 'timestamp with time zone', actor_kind: 'text', actor_id: 'uuid', action: 'text', outcome: 'text', record_type: 'text', record_id: 'uuid', action_run_id: 'uuid', details: 'jsonb', person_id: 'uuid', sealed: 'bytea' } },
  audit_seal: { key: ['seq'], unique: [['entry_id']], links: { entry_id: 'audit_entry' }, columns: { seq: 'bigint', entry_id: 'uuid', previous: 'text', hash: 'text' } },
  automation: { key: ['id'], links: { owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', words: 'text', owner_id: 'uuid', is_on: 'boolean', live_version: 'integer' } },
  automation_run: { key: ['id'], columns: { id: 'uuid', automation_id: 'uuid', version_no: 'integer', record_type: 'text', record_id: 'uuid', status: 'text', is_test: 'boolean', round: 'smallint', caused_by: 'uuid', error: 'text', started_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  automation_step: { key: ['run_id', 'n'], links: { run_id: 'automation_run' }, columns: { run_id: 'uuid', n: 'integer', step: 'text', status: 'text', input: 'jsonb', output: 'jsonb', action_run_id: 'uuid', at: 'timestamp with time zone' } },
  automation_version: { key: ['automation_id', 'version_no'], links: { automation_id: 'automation' }, columns: { automation_id: 'uuid', version_no: 'integer', starts_on: 'jsonb', steps: 'jsonb', made_by: 'uuid', made_by_agent: 'boolean', tested_at: 'timestamp with time zone', made_at: 'timestamp with time zone' } },
  bill: { key: ['id'], unique: [['number']], columns: { id: 'uuid', number: 'text', from_day: 'date', to_day: 'date', currency: 'character(3)', net: 'numeric(18,4)', status: 'text', outside_id: 'text', sent_at: 'timestamp with time zone', paid_at: 'timestamp with time zone' } },
  bill_line: { key: ['bill_id', 'n'], links: { bill_id: 'bill' }, columns: { bill_id: 'uuid', n: 'integer', what: 'text', quantity: 'numeric(20,6)', unit_price: 'numeric(18,6)', net: 'numeric(18,4)' } },
  bundle_item: { key: ['bundle_id', 'product_id'], links: { bundle_id: 'product', product_id: 'product' }, columns: { bundle_id: 'uuid', product_id: 'uuid', quantity: 'numeric(18,4)', is_optional: 'boolean' } },
  campaign: { key: ['id'], version: 'version', bin: true, links: { parent_id: 'campaign' }, columns: { id: 'uuid', name: 'text', kind: 'text', status: 'text', budget: 'numeric(18,4)', currency: 'character(3)', from_day: 'date', to_day: 'date', parent_id: 'uuid', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  care_report: { key: ['month'], links: { file_id: 'file' }, columns: { month: 'date', checks: 'integer', repaired: 'integer', asked: 'integer', called_a_person: 'integer', file_id: 'uuid' } },
  care_run: { key: ['id'], columns: { id: 'uuid', job: 'text', found: 'jsonb', did: 'text', before: 'double precision', after: 'double precision', action_run_id: 'uuid', at: 'timestamp with time zone' } },
  case_clock: { key: ['case_id', 'kind'], links: { case_id: 'support_case', target_id: 'service_target' }, columns: { case_id: 'uuid', kind: 'text', target_id: 'uuid', minutes: 'integer', used_minutes: 'numeric(12,2)', running_since: 'timestamp with time zone', due_at: 'timestamp with time zone', met_at: 'timestamp with time zone', missed_at: 'timestamp with time zone' } },
  case_total: { key: ['owner_id', 'day'], columns: { owner_id: 'uuid', day: 'date', opened: 'bigint', solved: 'bigint', late: 'bigint' } },
  change_sample: { key: ['action_run_id'], links: { action_run_id: 'action_run', judged_by: 'app_user' }, columns: { action_run_id: 'uuid', work: 'text', drawn_at: 'timestamp with time zone', is_right: 'boolean', judged_by: 'uuid', judged_at: 'timestamp with time zone', note: 'text' } },
  channel_account: { key: ['id'], columns: { id: 'uuid', channel: 'text', name: 'text', address: 'text', provider: 'text', secret_name: 'text', is_on: 'boolean' } },
  channel_identity: { key: ['channel', 'outside_team', 'outside_user'], links: { user_id: 'app_user' }, columns: { channel: 'text', outside_team: 'text', outside_user: 'text', user_id: 'uuid', linked_at: 'timestamp with time zone' } },
  chat: { key: ['id'], links: { activity_id: 'activity', channel_account_id: 'channel_account', contact_id: 'contact', owner_id: 'app_user' }, columns: { id: 'uuid', channel_account_id: 'uuid', contact_id: 'uuid', visitor: 'text', status: 'text', owner_id: 'uuid', reply_until: 'timestamp with time zone', opened_at: 'timestamp with time zone', ended_at: 'timestamp with time zone', summary: 'text', activity_id: 'uuid' } },
  chat_message: { key: ['chat_id', 'n'], unique: [['provider_id']], links: { chat_id: 'chat', file_id: 'file', template_id: 'template' }, columns: { chat_id: 'uuid', n: 'integer', said_by: 'text', body: 'text', template_id: 'uuid', file_id: 'uuid', provider_id: 'text', at: 'timestamp with time zone' } },
  connection: { key: ['id'], links: { owner_id: 'app_user' }, columns: { id: 'uuid', system: 'text', name: 'text', status: 'text', secret_name: 'text', settings: 'jsonb', calls_a_day: 'integer', owner_id: 'uuid', made_at: 'timestamp with time zone' } },
  connection_use: { key: ['connection_id', 'day'], links: { connection_id: 'connection' }, columns: { connection_id: 'uuid', day: 'date', calls: 'integer' } },
  consent: { key: ['id'], columns: { id: 'uuid', person_id: 'uuid', channel: 'text', purpose: 'text', given: 'boolean', wording: 'text', place: 'text', country: 'character(2)', at: 'timestamp with time zone' } },
  contact: { key: ['id'], version: 'version', bin: true, links: { owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', email: 'text', email_as_typed: 'text', phone: 'text', phone_as_typed: 'text', country: 'character(2)', owner_id: 'uuid', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  contract: { key: ['id'], version: 'version', bin: true, unique: [['number']], links: { account_id: 'account', file_id: 'file', quote_id: 'quote' }, columns: { id: 'uuid', number: 'text', account_id: 'uuid', quote_id: 'uuid', status: 'text', from_day: 'date', to_day: 'date', renews: 'text', notice_days: 'integer', currency: 'character(3)', file_id: 'uuid', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  conversation: { key: ['id'], unique: [['user_id']], links: { user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', started_at: 'timestamp with time zone' } },
  correction: { key: ['id'], links: { by_user: 'app_user' }, columns: { id: 'uuid', run_id: 'uuid', step_n: 'integer', was: 'jsonb', should_be: 'jsonb', by_user: 'uuid', at: 'timestamp with time zone' } },
  crm_link: { key: ['system', 'external_type', 'external_id'], unique: [['system', 'record_type', 'record_id']], columns: { system: 'text', external_type: 'text', external_id: 'text', record_type: 'text', record_id: 'uuid', external_version: 'text', synced_at: 'timestamp with time zone' } },
  custom_record: { key: ['id'], version: 'version', bin: true, links: { object_type: 'object_type', owner_id: 'app_user' }, columns: { id: 'uuid', object_type: 'text', name: 'text', owner_id: 'uuid', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  customer_check: { key: ['id'], columns: { id: 'uuid', list: 'text', list_day: 'date', result: 'text', decided_by: 'text', note: 'text', checked_at: 'timestamp with time zone' } },
  dashboard: { key: ['id'], links: { owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', owner_id: 'uuid', shared_with: 'uuid[]' } },
  dashboard_tile: { key: ['dashboard_id', 'n'], links: { dashboard_id: 'dashboard', metric_id: 'metric', report_id: 'report' }, columns: { dashboard_id: 'uuid', n: 'integer', report_id: 'uuid', metric_id: 'uuid', place: 'jsonb' } },
  deal: { key: ['id'], version: 'version', bin: true, links: { account_id: 'account', owner_id: 'app_user', stage_id: 'stage' }, columns: { id: 'uuid', name: 'text', account_id: 'uuid', stage_id: 'uuid', owner_id: 'uuid', amount: 'numeric(18,4)', currency: 'character(3)', close_date: 'date', closed_on: 'date', closed_rate: 'numeric(18,8)', next_step: 'text', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  deal_credit: { key: ['deal_id', 'touch_id', 'way'], links: { deal_id: 'deal', touch_id: 'touch' }, columns: { deal_id: 'uuid', touch_id: 'uuid', way: 'text', share: 'numeric(6,5)' } },
  deal_member: { key: ['deal_id', 'user_id'], links: { deal_id: 'deal', user_id: 'app_user' }, columns: { deal_id: 'uuid', user_id: 'uuid', job: 'text', access: 'text' } },
  deal_playbook: { key: ['deal_id'], links: { deal_id: 'deal', playbook_id: 'playbook' }, columns: { deal_id: 'uuid', playbook_id: 'uuid', step_n: 'integer', since: 'timestamp with time zone' } },
  deal_product: { key: ['id'], links: { deal_id: 'deal', product_id: 'product' }, columns: { id: 'uuid', deal_id: 'uuid', product_id: 'uuid', quantity: 'numeric(18,4)', amount: 'numeric(18,4)', per: 'text' } },
  deal_split: { key: ['deal_id', 'user_id', 'kind'], links: { deal_id: 'deal', user_id: 'app_user' }, columns: { deal_id: 'uuid', user_id: 'uuid', kind: 'text', share: 'numeric(6,5)' } },
  deal_stage_history: { key: ['id'], links: { deal_id: 'deal', to_stage_id: 'stage' }, columns: { id: 'uuid', deal_id: 'uuid', from_stage_id: 'uuid', to_stage_id: 'uuid', at: 'timestamp with time zone', by_user: 'uuid' } },
  deal_total: { key: ['owner_id', 'stage_id', 'currency', 'close_month'], columns: { owner_id: 'uuid', stage_id: 'uuid', currency: 'character(3)', close_month: 'date', deals: 'bigint', amount: 'numeric(24,4)' } },
  decision: { key: ['id'], links: { decided_by: 'app_user' }, columns: { id: 'uuid', question: 'text', options: 'jsonb', chosen: 'text', reason: 'text', evidence: 'jsonb', data_from: 'timestamp with time zone', decided_by: 'uuid', made_by_agent: 'boolean', about_type: 'text', about_id: 'uuid', approval_id: 'uuid', what_if_id: 'uuid', decided_at: 'timestamp with time zone', look_again_on: 'date', result: 'text', result_at: 'timestamp with time zone' } },
  device: { key: ['id'], links: { user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', kind: 'text', push_key: 'text', last_seen_at: 'timestamp with time zone' } },
  directory_group: { key: ['id'], unique: [['provider_id', 'outside_id']], links: { provider_id: 'sign_in_provider', role_id: 'role', team_id: 'team' }, columns: { id: 'uuid', provider_id: 'uuid', outside_id: 'text', name: 'text', role_id: 'uuid', team_id: 'uuid' } },
  directory_member: { key: ['group_id', 'user_id'], links: { group_id: 'directory_group', user_id: 'app_user' }, columns: { group_id: 'uuid', user_id: 'uuid' } },
  discount_rule: { key: ['id'], links: { policy_id: 'approval_policy' }, columns: { id: 'uuid', name: 'text', when_true: 'jsonb', highest_discount: 'numeric(6,5)', lowest_margin: 'numeric(6,5)', policy_id: 'uuid' } },
  do_not_contact: { key: ['channel', 'address_hash'], columns: { channel: 'text', address_hash: 'text', why: 'text', at: 'timestamp with time zone' } },
  duplicate_pair: { key: ['id'], unique: [['record_type', 'a_id', 'b_id']], links: { decided_by: 'app_user' }, columns: { id: 'uuid', record_type: 'text', a_id: 'uuid', b_id: 'uuid', score: 'numeric(5,4)', reasons: 'jsonb', status: 'text', decided_by: 'uuid', decided_at: 'timestamp with time zone' } },
  duplicate_rule: { key: ['id'], columns: { id: 'uuid', record_type: 'text', compare: 'jsonb', sure_from: 'numeric(5,4)', maybe_from: 'numeric(5,4)', which_wins: 'jsonb', is_on: 'boolean' } },
  duty: { key: ['name'], columns: { name: 'text', next_at: 'timestamp with time zone', locked_until: 'timestamp with time zone', done_at: 'timestamp with time zone', tries: 'smallint', error: 'text' } },
  event_seen: { key: ['consumer', 'event_id'], columns: { consumer: 'text', event_id: 'uuid' } },
  export_job: { key: ['id'], links: { asked_by: 'app_user', file_id: 'file' }, columns: { id: 'uuid', what: 'jsonb', status: 'text', rows_out: 'integer', file_id: 'uuid', asked_by: 'uuid', approval_id: 'uuid', asked_at: 'timestamp with time zone', ends_at: 'timestamp with time zone' } },
  field_change: { key: ['id'], columns: { id: 'uuid', record_type: 'text', record_id: 'uuid', field: 'text', was: 'jsonb', is_now: 'jsonb', by_kind: 'text', by_id: 'uuid', action_run_id: 'uuid' } },
  field_def: { key: ['id'], unique: [['object_type', 'name']], links: { object_type: 'object_type' }, columns: { id: 'uuid', object_type: 'text', name: 'text', label: 'text', kind: 'text', settings: 'jsonb', is_needed: 'boolean', is_unique: 'boolean', can_filter: 'boolean', keeps_history: 'boolean', holds_personal_data: 'boolean', help: 'text', place: 'integer', deleted_at: 'timestamp with time zone' } },
  field_map: { key: ['connection_id', 'object_type', 'field'], links: { connection_id: 'connection', object_type: 'object_type' }, columns: { connection_id: 'uuid', object_type: 'text', field: 'text', outside_type: 'text', outside_field_id: 'text', outside_name: 'text', direction: 'text', winner: 'text', convert: 'jsonb' } },
  field_value: { key: ['field_id', 'record_id'], links: { field_id: 'field_def' }, columns: { field_id: 'uuid', record_id: 'uuid', as_text: 'text', as_number: 'double precision', as_time: 'timestamp with time zone' } },
  file: { key: ['id'], columns: { id: 'uuid', name: 'text', media_type: 'text', bytes: 'bigint', sha256: 'text', store_key: 'text', scan: 'text', made_by: 'uuid', made_at: 'timestamp with time zone', deleted_at: 'timestamp with time zone' } },
  file_link: { key: ['file_id', 'record_type', 'record_id'], links: { file_id: 'file' }, columns: { file_id: 'uuid', record_type: 'text', record_id: 'uuid' } },
  forecast: { key: ['id'], links: { user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', from_day: 'date', to_day: 'date', kind: 'text', added_up: 'numeric(18,4)', said: 'numeric(18,4)', currency: 'character(3)', rate_day: 'date', note: 'text', made_by_agent: 'boolean', made_at: 'timestamp with time zone', sent_at: 'timestamp with time zone' } },
  forgotten_person: { key: ['person_id'], links: { request_id: 'privacy_request' }, columns: { person_id: 'uuid', address_hashes: 'text[]', request_id: 'uuid', at: 'timestamp with time zone' } },
  form: { key: ['id'], columns: { id: 'uuid', name: 'text', live_version: 'integer' } },
  form_entry: { key: ['id'], links: { consent_id: 'consent', lead_id: 'lead' }, columns: { id: 'uuid', form_id: 'uuid', version_no: 'integer', answers: 'jsonb', page: 'text', network: 'inet', at: 'timestamp with time zone', looks_like_spam: 'boolean', lead_id: 'uuid', consent_id: 'uuid' } },
  form_version: { key: ['form_id', 'version_no'], links: { form_id: 'form' }, columns: { form_id: 'uuid', version_no: 'integer', fields: 'jsonb', consent_words: 'text', next_page: 'text', made_at: 'timestamp with time zone' } },
  fx_rate: { key: ['from_currency', 'to_currency', 'day'], columns: { from_currency: 'character(3)', to_currency: 'character(3)', day: 'date', rate: 'numeric(18,8)' } },
  goal: { key: ['id'], links: { set_by: 'app_user' }, columns: { id: 'uuid', name: 'text', amount: 'numeric(18,4)', currency: 'character(3)', from_day: 'date', to_day: 'date', limits: 'jsonb', set_by: 'uuid', set_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  growth_move: { key: ['plan_id', 'n'], links: { plan_id: 'growth_plan' }, columns: { plan_id: 'uuid', n: 'integer', move: 'text', record_type: 'text', record_id: 'uuid', needs: 'jsonb', worth: 'numeric(18,4)', status: 'text', action_run_id: 'uuid' } },
  growth_plan: { key: ['id'], links: { goal_id: 'goal' }, columns: { id: 'uuid', goal_id: 'uuid', worth: 'numeric(18,4)', best_possible: 'numeric(18,4)', held_back_by: 'text', status: 'text', made_at: 'timestamp with time zone' } },
  help_site: { key: ['id'], columns: { id: 'uuid', name: 'text', host: 'text', languages: 'text[]', is_on: 'boolean' } },
  holiday: { key: ['work_hours_id', 'day'], links: { work_hours_id: 'work_hours' }, columns: { work_hours_id: 'uuid', day: 'date', name: 'text' } },
  import_job: { key: ['id'], links: { file_id: 'file', started_by: 'app_user' }, columns: { id: 'uuid', object_type: 'text', file_id: 'uuid', mapping: 'jsonb', match_on: 'text[]', status: 'text', rows_total: 'integer', next_row: 'integer', rows_failed: 'integer', started_by: 'uuid', started_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  import_row: { key: ['job_id', 'row_no'], links: { job_id: 'import_job' }, columns: { job_id: 'uuid', row_no: 'integer', result: 'text', record_id: 'uuid', was: 'jsonb', error: 'text' } },
  instruction: { key: ['id'], links: { approved_by: 'app_user', correction_id: 'correction' }, columns: { id: 'uuid', work: 'text', words: 'text', correction_id: 'uuid', status: 'text', approved_by: 'uuid', live_from: 'timestamp with time zone' } },
  job: { key: ['id'], links: { action_run_id: 'action_run' }, columns: { id: 'uuid', kind: 'text', for_user_id: 'uuid', action_run_id: 'uuid', record_type: 'text', record_id: 'uuid', input: 'jsonb', cursor: 'jsonb', state: 'text', done: 'bigint', total: 'bigint', problems: 'jsonb', result: 'jsonb', file_id: 'uuid', error: 'text', tries: 'smallint', next_at: 'timestamp with time zone', locked_until: 'timestamp with time zone', made_at: 'timestamp with time zone', started_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  label: { key: ['name'], columns: { name: 'text', roles: 'uuid[]' } },
  landing_page: { key: ['id'], unique: [['slug']], links: { form_id: 'form' }, columns: { id: 'uuid', slug: 'text', title: 'text', blocks: 'jsonb', form_id: 'uuid', status: 'text' } },
  layout: { key: ['id'], links: { object_type: 'object_type' }, columns: { id: 'uuid', object_type: 'text', name: 'text', for_roles: 'uuid[]', sections: 'jsonb' } },
  lead: { key: ['id'], version: 'version', bin: true, links: { owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', email: 'text', company: 'text', source: 'text', status: 'text', owner_id: 'uuid', converted_to: 'jsonb', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone', phone: 'text', phone_as_typed: 'text', country: 'character(2)' } },
  learned_rule: { key: ['id'], links: { decided_by: 'app_user' }, columns: { id: 'uuid', words: 'text', when_true: 'jsonb', found_in: 'integer', right_in: 'integer', tested_on: 'integer', status: 'text', decided_by: 'uuid', decided_at: 'timestamp with time zone' } },
  legal_hold: { key: ['person_id', 'placed_at'], columns: { person_id: 'uuid', reason: 'text', placed_at: 'timestamp with time zone', released_at: 'timestamp with time zone' } },
  link: { key: ['id'], unique: [['link_type', 'from_id', 'to_id']], links: { link_type: 'link_type' }, columns: { id: 'uuid', link_type: 'text', from_id: 'uuid', to_id: 'uuid', source: 'text', source_id: 'text', started_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  link_type: { key: ['name'], columns: { name: 'text', from_type: 'text', to_type: 'text', words: 'text', words_back: 'text', made_by: 'uuid', made_at: 'timestamp with time zone' } },
  listener_try: { key: ['consumer', 'event_id'], links: { event_id: 'outbox' }, columns: { consumer: 'text', event_id: 'uuid', topic: 'text', record_id: 'uuid', tries: 'smallint', next_at: 'timestamp with time zone', error: 'text', first_at: 'timestamp with time zone', gave_up_at: 'timestamp with time zone' } },
  log_stream: { key: ['id'], columns: { id: 'uuid', address: 'text', secret_name: 'text', topics: 'text[]', sent_to: 'uuid', is_on: 'boolean' } },
  macro: { key: ['id'], columns: { id: 'uuid', name: 'text', steps: 'jsonb' } },
  mail_copy: { key: ['mailbox_id', 'outside_id'], links: { activity_id: 'mail_message', mailbox_id: 'mailbox' }, columns: { mailbox_id: 'uuid', outside_id: 'text', activity_id: 'uuid' } },
  mail_message: { key: ['activity_id'], unique: [['header_id']], links: { activity_id: 'activity', body_file_id: 'file', thread_id: 'mail_thread' }, columns: { activity_id: 'uuid', thread_id: 'uuid', direction: 'text', header_id: 'text', reply_to_header: 'text', from_address: 'text', to_addresses: 'text[]', cc_addresses: 'text[]', body_file_id: 'uuid' } },
  mail_thread: { key: ['id'], links: { mailbox_id: 'mailbox', owner_id: 'app_user' }, columns: { id: 'uuid', subject: 'text', last_at: 'timestamp with time zone', mailbox_id: 'uuid', owner_id: 'uuid' } },
  mailbox: { key: ['id'], unique: [['address']], links: { team_id: 'team', user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', team_id: 'uuid', kind: 'text', address: 'text', status: 'text', cursor: 'text', synced_to: 'timestamp with time zone', watch_ends_at: 'timestamp with time zone', secret_name: 'text', time_zone: 'text', error: 'text', looked_at: 'timestamp with time zone', meetings_cursor: 'text', open_hours: 'jsonb' } },
  mailing: { key: ['id'], links: { campaign_id: 'campaign', domain_id: 'sending_domain', segment_id: 'segment' }, columns: { id: 'uuid', campaign_id: 'uuid', segment_id: 'uuid', domain_id: 'uuid', purpose: 'text', status: 'text', starts_at: 'timestamp with time zone', approval_id: 'uuid', winner: 'text' } },
  mailing_person: { key: ['mailing_id', 'address_hash'], links: { outbound_id: 'outbound' }, columns: { mailing_id: 'uuid', address_hash: 'text', person_type: 'text', person_id: 'uuid', version_name: 'text', status: 'text', left_out_why: 'text', outbound_id: 'uuid', opened_at: 'timestamp with time zone', clicked_at: 'timestamp with time zone' } },
  mailing_version: { key: ['mailing_id', 'name'], links: { mailing_id: 'mailing', template_id: 'template' }, columns: { mailing_id: 'uuid', name: 'text', template_id: 'uuid', share: 'numeric(6,5)' } },
  meeting: { key: ['activity_id'], links: { activity_id: 'activity' }, columns: { activity_id: 'uuid', starts_at: 'timestamp with time zone', ends_at: 'timestamp with time zone', time_zone: 'text', place: 'text', outside_id: 'text', status: 'text' } },
  meeting_guest: { key: ['activity_id', 'address'], links: { activity_id: 'meeting', contact_id: 'contact', user_id: 'app_user' }, columns: { activity_id: 'uuid', address: 'text', contact_id: 'uuid', user_id: 'uuid', answer: 'text' } },
  meeting_page: { key: ['id'], unique: [['slug']], links: { user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', slug: 'text', minutes: 'integer', open_hours: 'jsonb', days_ahead: 'integer', is_on: 'boolean' } },
  memory: { key: ['id'], columns: { id: 'uuid', record_type: 'text', record_id: 'uuid', text: 'text', source: 'text', made_at: 'timestamp with time zone', ends_at: 'timestamp with time zone' } },
  message: { key: ['conversation_id', 'n'], links: { conversation_id: 'conversation' }, columns: { conversation_id: 'uuid', n: 'integer', said_by: 'text', channel: 'text', content: 'jsonb', read_records: 'jsonb', at: 'timestamp with time zone' } },
  metric: { key: ['id'], unique: [['name']], links: { owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', words: 'text', how: 'jsonb', unit: 'text', version_no: 'integer', owner_id: 'uuid' } },
  migration: { key: ['id'], links: { connection_id: 'connection', started_by: 'app_user' }, columns: { id: 'uuid', connection_id: 'uuid', from_system: 'text', status: 'text', mapping: 'jsonb', started_by: 'uuid', started_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  migration_check: { key: ['migration_id', 'outside_type', 'at'], links: { migration_id: 'migration' }, columns: { migration_id: 'uuid', outside_type: 'text', at: 'timestamp with time zone', their_rows: 'bigint', our_rows: 'bigint', their_sum: 'numeric', our_sum: 'numeric', different: 'jsonb' } },
  model_call: { key: ['id'], columns: { id: 'uuid', run_id: 'uuid', step_n: 'integer', model: 'text', host: 'text', country: 'character(2)', tokens_in: 'integer', tokens_out: 'integer', tokens_from_cache: 'integer', ms: 'integer', usd: 'numeric(12,8)' } },
  notice: { key: ['id'], links: { user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', kind: 'text', title: 'text', record_type: 'text', record_id: 'uuid', seen_at: 'timestamp with time zone' } },
  notice_choice: { key: ['user_id', 'kind'], links: { user_id: 'app_user' }, columns: { user_id: 'uuid', kind: 'text', channels: 'text[]' } },
  object_type: { key: ['name'], columns: { name: 'text', label: 'text', label_many: 'text', is_standard: 'boolean', number_format: 'text', made_by: 'uuid', made_at: 'timestamp with time zone' } },
  outbound: { key: ['id'], links: { activity_id: 'activity', by_user_id: 'app_user', template_id: 'template' }, columns: { id: 'uuid', channel: 'text', purpose: 'text', person_type: 'text', person_id: 'uuid', address: 'text', template_id: 'uuid', activity_id: 'uuid', status: 'text', blocked_why: 'text', checked_at: 'timestamp with time zone', sent_at: 'timestamp with time zone', provider_id: 'text', draft_id: 'text', action_run_id: 'uuid', by_user_id: 'uuid', by_agent: 'boolean', send_after: 'timestamp with time zone', tries: 'smallint' } },
  outbox: { key: ['id'], columns: { id: 'uuid', topic: 'text', payload: 'jsonb', created_at: 'timestamp with time zone', published_at: 'timestamp with time zone' } },
  outside_object: { key: ['id'], unique: [['source', 'kind', 'source_id']], links: { account_id: 'account' }, columns: { id: 'uuid', kind: 'text', source: 'text', source_id: 'text', account_id: 'uuid', name: 'text', details: 'jsonb', seen_at: 'timestamp with time zone' } },
  person_key: { key: ['person_id'], columns: { person_id: 'uuid', wrapped_key: 'bytea', made_at: 'timestamp with time zone', destroyed_at: 'timestamp with time zone' } },
  phone_call: { key: ['activity_id'], links: { activity_id: 'activity', consent_id: 'consent', recording_file_id: 'file', words_file_id: 'file' }, columns: { activity_id: 'uuid', direction: 'text', from_number: 'text', to_number: 'text', started_at: 'timestamp with time zone', seconds: 'integer', provider_id: 'text', ai_voice: 'boolean', consent_id: 'uuid', recording_file_id: 'uuid', words_file_id: 'uuid' } },
  pipeline: { key: ['id'], columns: { id: 'uuid', name: 'text' } },
  pipeline_snapshot: { key: ['taken_on', 'deal_id'], columns: { taken_on: 'date', deal_id: 'uuid', stage_name: 'text', stage_kind: 'text', owner_id: 'uuid', amount: 'numeric(18,4)', currency: 'character(3)', rate: 'numeric(18,8)' } },
  play_result: { key: ['test_id', 'account_id'], links: { account_id: 'account', test_id: 'play_test' }, columns: { test_id: 'uuid', account_id: 'uuid', way: 'text', drawn_at: 'timestamp with time zone', won: 'boolean' } },
  play_test: { key: ['id'], columns: { id: 'uuid', name: 'text', old_way: 'text', new_way: 'text', ends_when: 'text', status: 'text', lowest_doubt: 'double precision', started_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  playbook: { key: ['id'], columns: { id: 'uuid', name: 'text', when_true: 'jsonb', is_on: 'boolean' } },
  playbook_step: { key: ['playbook_id', 'n'], links: { playbook_id: 'playbook' }, columns: { playbook_id: 'uuid', n: 'integer', title: 'text', done_when: 'jsonb', help: 'text' } },
  portal_user: { key: ['id'], unique: [['email']], links: { contact_id: 'contact' }, columns: { id: 'uuid', contact_id: 'uuid', email: 'text', status: 'text', last_seen_at: 'timestamp with time zone' } },
  price: { key: ['id'], unique: [['price_book_id', 'product_id', 'per']], links: { price_book_id: 'price_book', product_id: 'product' }, columns: { id: 'uuid', price_book_id: 'uuid', product_id: 'uuid', per: 'text', amount: 'numeric(18,4)', cost: 'numeric(18,4)', tiers: 'text' } },
  price_book: { key: ['id'], columns: { id: 'uuid', name: 'text', currency: 'character(3)', from_day: 'date', to_day: 'date', is_active: 'boolean' } },
  price_tier: { key: ['price_id', 'from_quantity'], links: { price_id: 'price' }, columns: { price_id: 'uuid', from_quantity: 'numeric(18,4)', amount: 'numeric(18,4)' } },
  privacy_request: { key: ['id'], columns: { id: 'uuid', person_id: 'uuid', kind: 'text', status: 'text', hold_reason: 'text', proof: 'jsonb', asked_at: 'timestamp with time zone', done_at: 'timestamp with time zone' } },
  product: { key: ['id'], version: 'version', bin: true, unique: [['code']], columns: { id: 'uuid', code: 'text', name: 'text', kind: 'text', unit: 'text', description: 'text', is_active: 'boolean', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  queue: { key: ['id'], links: { work_hours_id: 'work_hours' }, columns: { id: 'uuid', name: 'text', when_true: 'jsonb', needs_skills: 'uuid[]', work_hours_id: 'uuid' } },
  queue_member: { key: ['queue_id', 'user_id'], links: { queue_id: 'queue', user_id: 'app_user' }, columns: { queue_id: 'uuid', user_id: 'uuid', at_once: 'integer' } },
  quota: { key: ['id'], links: { user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', metric: 'text', from_day: 'date', to_day: 'date', amount: 'numeric(18,4)', currency: 'character(3)' } },
  quote: { key: ['id'], version: 'edit_version', bin: true, unique: [['number']], links: { account_id: 'account', deal_id: 'deal' }, columns: { id: 'uuid', number: 'text', deal_id: 'uuid', account_id: 'uuid', status: 'text', version_no: 'integer', valid_until: 'date', custom: 'jsonb', edit_version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  quote_line: { key: ['quote_id', 'version_no', 'n'], links: { product_id: 'product' }, columns: { quote_id: 'uuid', version_no: 'integer', n: 'integer', product_id: 'uuid', words: 'text', quantity: 'numeric(18,4)', list_price: 'numeric(18,4)', discount: 'numeric(6,5)', per: 'text', from_day: 'date', to_day: 'date', net_total: 'numeric(18,4)' } },
  quote_version: { key: ['quote_id', 'version_no'], links: { pdf_file_id: 'file', quote_id: 'quote', terms_file_id: 'file' }, columns: { quote_id: 'uuid', version_no: 'integer', currency: 'character(3)', months: 'integer', starts_on: 'date', list_total: 'numeric(18,4)', discount_total: 'numeric(18,4)', net_total: 'numeric(18,4)', cost_total: 'numeric(18,4)', terms_file_id: 'uuid', pdf_file_id: 'uuid', content_hash: 'text', closed_at: 'timestamp with time zone', made_by: 'uuid', made_at: 'timestamp with time zone' } },
  record_access: { key: ['record_type', 'record_id', 'group_id', 'why'], columns: { record_type: 'text', record_id: 'uuid', group_id: 'uuid', access: 'text', why: 'text' } },
  record_redirect: { key: ['record_type', 'old_id'], columns: { record_type: 'text', old_id: 'uuid', new_id: 'uuid', merged_at: 'timestamp with time zone', undo: 'jsonb' } },
  record_score: { key: ['record_type', 'record_id'], links: { model_id: 'score_model' }, columns: { record_type: 'text', record_id: 'uuid', model_id: 'uuid', score: 'numeric(5,2)', reasons: 'jsonb', made_at: 'timestamp with time zone' } },
  record_share: { key: ['record_type', 'record_id', 'user_id'], links: { user_id: 'app_user' }, columns: { record_type: 'text', record_id: 'uuid', user_id: 'uuid', access: 'text' } },
  release: { key: ['id'], links: { approved_by: 'app_user', sandbox_id: 'sandbox' }, columns: { id: 'uuid', sandbox_id: 'uuid', changes: 'jsonb', compared_at: 'timestamp with time zone', tests: 'jsonb', approved_by: 'uuid', live_at: 'timestamp with time zone', undone_at: 'timestamp with time zone' } },
  renewal: { key: ['contract_id'], links: { contract_id: 'contract', deal_id: 'deal' }, columns: { contract_id: 'uuid', deal_id: 'uuid', ask_on: 'date', risk: 'numeric(5,4)', reasons: 'jsonb', plan: 'text', status: 'text' } },
  report: { key: ['id'], version: 'version', bin: true, links: { object_type: 'object_type', owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', object_type: 'text', query: 'jsonb', chart: 'jsonb', owner_id: 'uuid', shared_with: 'uuid[]', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  report_delivery: { key: ['id'], links: { dashboard_id: 'dashboard', report_id: 'report' }, columns: { id: 'uuid', report_id: 'uuid', dashboard_id: 'uuid', to_users: 'uuid[]', at_times: 'text', time_zone: 'text', format: 'text', last_sent_at: 'timestamp with time zone', is_on: 'boolean' } },
  restore_job: { key: ['id'], links: { approved_by: 'app_user', asked_by: 'app_user' }, columns: { id: 'uuid', back_to: 'timestamp with time zone', asked_by: 'uuid', approved_by: 'uuid', status: 'text', compared: 'jsonb', ended_at: 'timestamp with time zone' } },
  retention_rule: { key: ['record_type'], links: { set_by: 'app_user' }, columns: { record_type: 'text', days: 'integer', then_do: 'text', set_by: 'uuid', set_at: 'timestamp with time zone' } },
  revenue_change: { key: ['id'], links: { contract_id: 'contract' }, columns: { id: 'uuid', contract_id: 'uuid', day: 'date', kind: 'text', a_month: 'numeric(18,4)', currency: 'character(3)', rate: 'numeric(18,8)' } },
  review_request: { key: ['id'], links: { action_run_id: 'action_run', reviewer_id: 'app_user' }, columns: { id: 'uuid', action_run_id: 'uuid', asked_by: 'text', why: 'text', reviewer_id: 'uuid', outcome: 'text', at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  role: { key: ['id'], unique: [['name']], columns: { id: 'uuid', name: 'text', actions: 'text[]', hidden_fields: 'text[]', reach: 'text' } },
  routing_rule: { key: ['id'], columns: { id: 'uuid', object_type: 'text', place: 'integer', when_true: 'jsonb', give_to_kind: 'text', give_to: 'uuid', answer_minutes: 'integer', is_on: 'boolean' } },
  sandbox: { key: ['id'], links: { made_by: 'app_user' }, columns: { id: 'uuid', name: 'text', copy_tenant: 'uuid', is_masked: 'boolean', copied_at: 'timestamp with time zone', status: 'text', made_by: 'uuid', ends_at: 'timestamp with time zone' } },
  saved_view: { key: ['id'], links: { object_type: 'object_type', owner_id: 'app_user' }, columns: { id: 'uuid', object_type: 'text', name: 'text', owner_id: 'uuid', shared_with: 'uuid[]', filter: 'jsonb', columns: 'text[]', sort: 'jsonb' } },
  score_model: { key: ['id'], columns: { id: 'uuid', object_type: 'text', version_no: 'integer', factors: 'jsonb', tested: 'jsonb', is_live: 'boolean', made_at: 'timestamp with time zone' } },
  search_entry: { key: ['record_type', 'record_id'], columns: { record_type: 'text', record_id: 'uuid', owner_id: 'uuid', title: 'text', words: 'tsvector', changed_at: 'timestamp with time zone' } },
  segment: { key: ['id'], links: { owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', kind: 'text', filter: 'jsonb', people: 'integer', counted_at: 'timestamp with time zone', owner_id: 'uuid' } },
  segment_person: { key: ['segment_id', 'person_type', 'person_id'], links: { segment_id: 'segment' }, columns: { segment_id: 'uuid', person_type: 'text', person_id: 'uuid', added_at: 'timestamp with time zone' } },
  sending_domain: { key: ['id'], unique: [['domain']], columns: { id: 'uuid', domain: 'text', spf_ok: 'boolean', dkim_ok: 'boolean', dmarc_ok: 'boolean', checked_at: 'timestamp with time zone' } },
  sequence: { key: ['id'], columns: { id: 'uuid', name: 'text', version_no: 'integer', send_hours: 'jsonb', most_a_day: 'integer', is_on: 'boolean' } },
  sequence_person: { key: ['id'], links: { sender_id: 'app_user', sequence_id: 'sequence' }, columns: { id: 'uuid', sequence_id: 'uuid', version_no: 'integer', person_type: 'text', person_id: 'uuid', sender_id: 'uuid', next_step: 'integer', next_at: 'timestamp with time zone', status: 'text', ended_at: 'timestamp with time zone' } },
  sequence_step: { key: ['sequence_id', 'version_no', 'n'], links: { sequence_id: 'sequence', template_id: 'template' }, columns: { sequence_id: 'uuid', version_no: 'integer', n: 'integer', kind: 'text', wait_days: 'integer', template_id: 'uuid' } },
  service_target: { key: ['id'], unique: [['name', 'priority', 'kind']], links: { escalate_to: 'app_user', work_hours_id: 'work_hours' }, columns: { id: 'uuid', name: 'text', priority: 'text', kind: 'text', minutes: 'integer', work_hours_id: 'uuid', stops_while: 'text[]', warn_at: 'numeric(4,3)', escalate_to: 'uuid' } },
  setup_answer: { key: ['n'], links: { answered_by: 'app_user' }, columns: { n: 'smallint', question: 'text', proposal: 'text', answer: 'text', answered_by: 'uuid', answered_at: 'timestamp with time zone' } },
  sharing_agreement: { key: ['id'], links: { agreed_by: 'app_user' }, columns: { id: 'uuid', agreed_by: 'uuid', agreed_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  sharing_rule: { key: ['id'], columns: { id: 'uuid', record_type: 'text', name: 'text', when_true: 'jsonb', share_with_kind: 'text', share_with: 'uuid', access: 'text', is_on: 'boolean' } },
  sign_in_provider: { key: ['id'], columns: { id: 'uuid', kind: 'text', name: 'text', domains: 'text[]', settings: 'jsonb', is_on: 'boolean', is_the_only_way: 'boolean' } },
  sign_in_rule: { key: [], columns: { session_minutes: 'integer', idle_minutes: 'integer', networks: 'cidr[]', needs_passkey: 'boolean' } },
  signature: { key: ['id'], links: { file_id: 'file' }, columns: { id: 'uuid', quote_id: 'uuid', version_no: 'integer', provider: 'text', outside_id: 'text', status: 'text', signer_name: 'text', signer_email: 'text', sent_at: 'timestamp with time zone', ended_at: 'timestamp with time zone', file_id: 'uuid' } },
  skill: { key: ['id'], unique: [['name']], columns: { id: 'uuid', name: 'text' } },
  stage: { key: ['id'], unique: [['pipeline_id', 'position']], links: { pipeline_id: 'pipeline' }, columns: { id: 'uuid', pipeline_id: 'uuid', name: 'text', position: 'integer', kind: 'text', needs_fields: 'text[]' } },
  stand_in: { key: ['user_id', 'from_day'], links: { stand_in_id: 'app_user', user_id: 'app_user' }, columns: { user_id: 'uuid', stand_in_id: 'uuid', from_day: 'date', to_day: 'date' } },
  subscription: { key: ['id'], links: { contract_id: 'contract', product_id: 'product', quote_id: 'quote' }, columns: { id: 'uuid', contract_id: 'uuid', product_id: 'uuid', quantity: 'numeric(18,4)', price: 'numeric(18,4)', per: 'text', from_day: 'date', to_day: 'date', change: 'text', quote_id: 'uuid' } },
  support_case: { key: ['id'], version: 'version', bin: true, unique: [['number']], links: { account_id: 'account', chat_id: 'chat', contact_id: 'contact', contract_id: 'contract', follows_id: 'support_case', merged_into_id: 'support_case', owner_id: 'app_user', queue_id: 'queue' }, columns: { id: 'uuid', number: 'bigint', subject: 'text', status: 'text', priority: 'text', channel: 'text', account_id: 'uuid', contact_id: 'uuid', contract_id: 'uuid', chat_id: 'uuid', queue_id: 'uuid', owner_id: 'uuid', opened_at: 'timestamp with time zone', first_answer_at: 'timestamp with time zone', solved_at: 'timestamp with time zone', closed_at: 'timestamp with time zone', follows_id: 'uuid', merged_into_id: 'uuid', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  support_grant: { key: ['id'], links: { approved_by: 'app_user' }, columns: { id: 'uuid', asked_by: 'text', why: 'text', may: 'text[]', approved_by: 'uuid', approved_at: 'timestamp with time zone', ends_at: 'timestamp with time zone', ended_at: 'timestamp with time zone' } },
  survey_answer: { key: ['case_id'], links: { case_id: 'support_case' }, columns: { case_id: 'uuid', score: 'smallint', words: 'text', at: 'timestamp with time zone' } },
  sync_change: { key: ['id'], columns: { id: 'uuid', system: 'text', direction: 'text', record_type: 'text', record_id: 'uuid', field: 'text', our_value: 'jsonb', their_value: 'jsonb', status: 'text', decided_by_rule: 'text', created_at: 'timestamp with time zone', applied_at: 'timestamp with time zone' } },
  sync_cursor: { key: ['connection_id', 'outside_type'], links: { connection_id: 'connection' }, columns: { connection_id: 'uuid', outside_type: 'text', cursor: 'text', read_to: 'timestamp with time zone', full_compare_at: 'timestamp with time zone' } },
  team: { key: ['id'], columns: { id: 'uuid', name: 'text' } },
  template: { key: ['id'], version: 'version', bin: true, columns: { id: 'uuid', channel: 'text', name: 'text', language: 'text', subject: 'text', body: 'text', outside_id: 'text', status: 'text', custom: 'jsonb', version: 'integer', created_at: 'timestamp with time zone', created_by: 'uuid', changed_at: 'timestamp with time zone', changed_by: 'uuid', deleted_at: 'timestamp with time zone' } },
  tenant: { key: [], columns: { plan: 'text', status: 'text', seats: 'integer', home_region: 'text', model_countries: 'text[]', reporting_currency: 'character(3)', settings: 'jsonb' } },
  tenant_export: { key: ['id'], links: { asked_by: 'app_user' }, columns: { id: 'uuid', asked_by: 'uuid', status: 'text', rows_out: 'jsonb', file_ids: 'uuid[]', ends_at: 'timestamp with time zone' } },
  tenant_flag: { key: ['flag'], columns: { flag: 'text', is_on: 'boolean', set_by: 'text', set_at: 'timestamp with time zone' } },
  tenant_key: { key: ['id'], columns: { id: 'uuid', holder: 'text', outside_key: 'text', wrapped: 'bytea', made_at: 'timestamp with time zone', stopped_at: 'timestamp with time zone' } },
  territory: { key: ['id'], links: { parent_id: 'territory', plan_id: 'territory_plan' }, columns: { id: 'uuid', plan_id: 'uuid', parent_id: 'uuid', name: 'text', when_true: 'jsonb' } },
  territory_member: { key: ['territory_id', 'user_id'], links: { territory_id: 'territory', user_id: 'app_user' }, columns: { territory_id: 'uuid', user_id: 'uuid', job: 'text' } },
  territory_move: { key: ['plan_id', 'account_id'], links: { account_id: 'account', from_owner: 'app_user', plan_id: 'territory_plan', to_owner: 'app_user' }, columns: { plan_id: 'uuid', account_id: 'uuid', from_owner: 'uuid', to_owner: 'uuid', open_deals: 'integer', closed_deals_that_stay: 'integer', applied_at: 'timestamp with time zone' } },
  territory_plan: { key: ['id'], columns: { id: 'uuid', name: 'text', status: 'text', starts_on: 'date', made_by: 'uuid' } },
  touch: { key: ['id'], links: { campaign_id: 'campaign' }, columns: { id: 'uuid', person_type: 'text', person_id: 'uuid', campaign_id: 'uuid', source: 'text', medium: 'text', page: 'text', at: 'timestamp with time zone' } },
  unique_value: { key: ['field_id', 'value'], unique: [['field_id', 'record_id']], links: { field_id: 'field_def' }, columns: { field_id: 'uuid', value: 'text', record_id: 'uuid' } },
  update_ring: { key: [], columns: { ring: 'smallint', app_version: 'text', version_before: 'text', moved_at: 'timestamp with time zone' } },
  usage_day: { key: ['day', 'meter'], columns: { day: 'date', meter: 'text', amount: 'numeric(20,6)' } },
  used_by: { key: ['used_kind', 'used_id', 'by_kind', 'by_id'], columns: { used_kind: 'text', used_id: 'text', by_kind: 'text', by_id: 'uuid', by_name: 'text' } },
  user_role: { key: ['user_id', 'role_id'], links: { role_id: 'role', user_id: 'app_user' }, columns: { user_id: 'uuid', role_id: 'uuid' } },
  user_session: { key: ['id'], links: { user_id: 'app_user' }, columns: { id: 'uuid', user_id: 'uuid', device: 'text', network: 'inet', started_at: 'timestamp with time zone', last_seen_at: 'timestamp with time zone', ends_at: 'timestamp with time zone', ended_at: 'timestamp with time zone', secret_hash: 'text', via: 'text', has_passkey: 'boolean' } },
  user_skill: { key: ['user_id', 'skill_id'], links: { skill_id: 'skill', user_id: 'app_user' }, columns: { user_id: 'uuid', skill_id: 'uuid', level: 'smallint' } },
  validation_rule: { key: ['id'], links: { object_type: 'object_type' }, columns: { id: 'uuid', object_type: 'text', name: 'text', must_be_true: 'jsonb', message: 'text', is_on: 'boolean' } },
  value_label: { key: ['record_type', 'record_id', 'field', 'label'], links: { label: 'label' }, columns: { record_type: 'text', record_id: 'uuid', field: 'text', label: 'text' } },
  value_source: { key: ['record_type', 'record_id', 'field'], columns: { record_type: 'text', record_id: 'uuid', field: 'text', source: 'text', source_id: 'text', seen_at: 'timestamp with time zone', action_run_id: 'uuid' } },
  way_belief: { key: ['way', 'kind_of_deal'], columns: { way: 'text', kind_of_deal: 'text', won: 'double precision', lost: 'double precision', changed_at: 'timestamp with time zone' } },
  web_page: { key: ['id'], links: { file_id: 'file' }, columns: { id: 'uuid', address: 'text', read_at: 'timestamp with time zone', sha256: 'text', file_id: 'uuid' } },
  webhook: { key: ['id'], columns: { id: 'uuid', address: 'text', topics: 'text[]', secret_name: 'text', is_on: 'boolean', failing_since: 'timestamp with time zone', made_by: 'uuid' } },
  webhook_delivery: { key: ['webhook_id', 'event_id'], links: { webhook_id: 'webhook' }, columns: { webhook_id: 'uuid', event_id: 'uuid', tries: 'smallint', status: 'text', answer_code: 'integer', next_try_at: 'timestamp with time zone', done_at: 'timestamp with time zone' } },
  what_if: { key: ['id'], links: { owner_id: 'app_user' }, columns: { id: 'uuid', name: 'text', owner_id: 'uuid', steps: 'jsonb', changes: 'jsonb', before: 'jsonb', after: 'jsonb', status: 'text', created_at: 'timestamp with time zone', expires_at: 'timestamp with time zone' } },
  work_hours: { key: ['id'], columns: { id: 'uuid', name: 'text', time_zone: 'text', week: 'jsonb' } },
};
