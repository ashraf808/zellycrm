-- Modules: reports, connect, govern, conversation, agents, growth, care.

-- ---------- reports ----------
create table app.metric (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, words text not null, how jsonb not null, unit text not null, version_no integer not null default 1, owner_id uuid not null,
  primary key (tenant_id, id), unique (tenant_id, name), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.report (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, object_type text not null, query jsonb not null, chart jsonb, owner_id uuid not null, shared_with uuid[] not null default '{}',
  primary key (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id), foreign key (tenant_id, object_type) references app.object_type (tenant_id, name)
);
select app.as_record('report');
create table app.dashboard (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, owner_id uuid not null, shared_with uuid[] not null default '{}', primary key (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id));
create table app.dashboard_tile (
  tenant_id uuid not null, dashboard_id uuid not null, n integer not null, report_id uuid, metric_id uuid, place jsonb not null, primary key (tenant_id, dashboard_id, n), check (num_nonnulls(report_id, metric_id) = 1),
  foreign key (tenant_id, dashboard_id) references app.dashboard (tenant_id, id), foreign key (tenant_id, report_id) references app.report (tenant_id, id), foreign key (tenant_id, metric_id) references app.metric (tenant_id, id)
);
create table app.report_delivery (
  tenant_id uuid not null, id uuid not null default uuidv7(), report_id uuid, dashboard_id uuid, to_users uuid[] not null, at_times text not null, time_zone text not null, format text not null check (format in ('message', 'pdf', 'csv')), last_sent_at timestamptz, is_on boolean not null default true,
  primary key (tenant_id, id), check (num_nonnulls(report_id, dashboard_id) = 1), foreign key (tenant_id, report_id) references app.report (tenant_id, id), foreign key (tenant_id, dashboard_id) references app.dashboard (tenant_id, id)
);
-- Totals worked out ahead, one row for each owner. A viewer's total is the sum over the owners they may see, plus the single records that were shared with them.
create table app.deal_total (tenant_id uuid not null, owner_id uuid not null, stage_id uuid not null, currency char(3) not null, close_month date not null, deals bigint not null, amount numeric(24, 4) not null, primary key (tenant_id, owner_id, stage_id, currency, close_month));
-- A trigger keeps the totals right in the same transaction, so a list and its total never disagree. A deal without owner, amount or date counts too.
-- A deal whose amount carries a label is left out here, and is added as a single row for those who may see it.
create function app.add_to_deal_total(d app.deal, sign integer) returns void language sql as $$
  insert into app.deal_total as t (tenant_id, owner_id, stage_id, currency, close_month, deals, amount)
  values (d.tenant_id, coalesce(d.owner_id, '00000000-0000-0000-0000-000000000000'), d.stage_id, coalesce(d.currency, '---'), coalesce(date_trunc('month', d.close_date)::date, date '9999-12-01'), sign, sign * coalesce(d.amount, 0))
  on conflict (tenant_id, owner_id, stage_id, currency, close_month) do update set deals = t.deals + excluded.deals, amount = t.amount + excluded.amount
$$;
create function app.amount_has_label(t uuid, deal uuid) returns boolean language sql stable as $$ select exists (select 1 from app.value_label l where l.tenant_id = t and l.record_type = 'deal' and l.record_id = deal and l.field in ('amount', '*')) $$;
create function app.keep_deal_total() returns trigger language plpgsql as $$
begin
  if app.is_copying() then return null; end if;
  if tg_op <> 'INSERT' and old.deleted_at is null and not app.amount_has_label(old.tenant_id, old.id) then perform app.add_to_deal_total(old, -1); end if;
  if tg_op <> 'DELETE' and new.deleted_at is null and not app.amount_has_label(new.tenant_id, new.id) then perform app.add_to_deal_total(new, 1); end if;
  return null;
end $$;
create trigger keep_deal_total after insert or delete or update of owner_id, stage_id, currency, amount, close_date, deleted_at on app.deal for each row execute function app.keep_deal_total();
create function app.keep_deal_total_for_labels() returns trigger language plpgsql as $$
declare l app.value_label := coalesce(new, old); d app.deal; others boolean;
begin
  if app.is_copying() or l.record_type <> 'deal' or l.field not in ('amount', '*') then return null; end if;
  select * into d from app.deal x where x.tenant_id = l.tenant_id and x.id = l.record_id and x.deleted_at is null;
  if not found then return null; end if;
  select count(*) > (case tg_op when 'INSERT' then 1 else 0 end) into others from app.value_label v where v.tenant_id = l.tenant_id and v.record_type = 'deal' and v.record_id = l.record_id and v.field in ('amount', '*');
  if not others then perform app.add_to_deal_total(d, case tg_op when 'INSERT' then -1 else 1 end); end if;
  return null;
end $$;
create trigger keep_deal_total after insert or delete on app.value_label for each row execute function app.keep_deal_total_for_labels();
create table app.activity_total (tenant_id uuid not null, owner_id uuid not null, day date not null, kind text not null, n bigint not null, primary key (tenant_id, owner_id, day, kind));
create table app.case_total (tenant_id uuid not null, owner_id uuid not null, day date not null, opened bigint not null default 0, solved bigint not null default 0, late bigint not null default 0, primary key (tenant_id, owner_id, day));

-- ---------- connect ----------
create table app.connection (
  tenant_id uuid not null, id uuid not null default uuidv7(), system text not null, name text not null, status text not null default 'on' check (status in ('on', 'paused', 'needs sign-in', 'off')), secret_name text, settings jsonb not null default '{}', calls_a_day integer check (calls_a_day > 0), owner_id uuid not null, made_at timestamptz not null default now(),
  primary key (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.connection_use (tenant_id uuid not null, connection_id uuid not null, day date not null, calls integer not null default 0, primary key (tenant_id, connection_id, day), foreign key (tenant_id, connection_id) references app.connection (tenant_id, id));
create table app.field_map (                           -- outside_field_id never changes when somebody renames the field over there
  tenant_id uuid not null, connection_id uuid not null, object_type text not null, field text not null, outside_type text not null, outside_field_id text not null, outside_name text not null, direction text not null check (direction in ('in', 'out', 'both')), winner text not null default 'theirs' check (winner in ('ours', 'theirs', 'latest')), convert jsonb,
  primary key (tenant_id, connection_id, object_type, field), foreign key (tenant_id, connection_id) references app.connection (tenant_id, id), foreign key (tenant_id, object_type) references app.object_type (tenant_id, name)
);
create table app.sync_cursor (tenant_id uuid not null, connection_id uuid not null, outside_type text not null, cursor text, read_to timestamptz, full_compare_at timestamptz, primary key (tenant_id, connection_id, outside_type), foreign key (tenant_id, connection_id) references app.connection (tenant_id, id));
create table app.api_client (                          -- another program. It acts as a person or a service user, and never gets more access
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, acts_as_id uuid not null, may text[] not null, key_hash text not null, calls_a_minute integer not null default 600 check (calls_a_minute > 0), last_used_at timestamptz, ends_at timestamptz not null, ended_at timestamptz, made_by uuid not null,
  primary key (tenant_id, id), foreign key (tenant_id, acts_as_id) references app.app_user (tenant_id, id), foreign key (tenant_id, made_by) references app.app_user (tenant_id, id)
);
create table app.webhook (tenant_id uuid not null, id uuid not null default uuidv7(), address text not null check (address like 'https://%'), topics text[] not null, secret_name text not null, is_on boolean not null default true, failing_since timestamptz, made_by uuid, primary key (tenant_id, id));
create table app.webhook_delivery (
  tenant_id uuid not null, webhook_id uuid not null, event_id uuid not null, tries smallint not null default 0, status text not null default 'waiting' check (status in ('waiting', 'done', 'gave up')), answer_code integer, next_try_at timestamptz not null default now(), done_at timestamptz,
  primary key (tenant_id, webhook_id, event_id), foreign key (tenant_id, webhook_id) references app.webhook (tenant_id, id)
);
create index on app.webhook_delivery (next_try_at) where status = 'waiting';
create table app.migration (
  tenant_id uuid not null, id uuid not null default uuidv7(), connection_id uuid not null, from_system text not null check (from_system in ('salesforce', 'hubspot', 'dynamics')), status text not null default 'mapping' check (status in ('mapping', 'trying', 'catching up', 'ready', 'done', 'stopped')), mapping jsonb not null default '{}', started_by uuid not null, started_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id), foreign key (tenant_id, connection_id) references app.connection (tenant_id, id), foreign key (tenant_id, started_by) references app.app_user (tenant_id, id)
);
create table app.migration_check (tenant_id uuid not null, migration_id uuid not null, outside_type text not null, at timestamptz not null default now(), their_rows bigint not null, our_rows bigint not null, their_sum numeric, our_sum numeric, different jsonb not null default '[]', primary key (tenant_id, migration_id, outside_type, at), foreign key (tenant_id, migration_id) references app.migration (tenant_id, id));

-- ---------- govern ----------
create table app.retention_rule (tenant_id uuid not null, record_type text not null, days integer not null check (days > 0), then_do text not null check (then_do in ('delete', 'remove personal data')), set_by uuid not null, set_at timestamptz not null default now(), primary key (tenant_id, record_type), foreign key (tenant_id, set_by) references app.app_user (tenant_id, id));
create table app.forgotten_person (                    -- run again after every restore, so that deleted people stay deleted
  tenant_id uuid not null, person_id uuid not null, address_hashes text[] not null default '{}', request_id uuid not null, at timestamptz not null default now(), primary key (tenant_id, person_id), foreign key (tenant_id, request_id) references app.privacy_request (tenant_id, id)
);
create table app.sandbox (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, copy_tenant uuid not null, is_masked boolean not null default true check (is_masked), copied_at timestamptz, status text not null default 'making' check (status in ('making', 'ready', 'gone')), made_by uuid not null, ends_at timestamptz not null,
  primary key (tenant_id, id), foreign key (tenant_id, made_by) references app.app_user (tenant_id, id)
);
create table app.release (
  tenant_id uuid not null, id uuid not null default uuidv7(), sandbox_id uuid not null, changes jsonb not null, compared_at timestamptz, tests jsonb, approved_by uuid, live_at timestamptz, undone_at timestamptz,
  primary key (tenant_id, id), check (live_at is null or (approved_by is not null and tests is not null)), foreign key (tenant_id, sandbox_id) references app.sandbox (tenant_id, id), foreign key (tenant_id, approved_by) references app.app_user (tenant_id, id)
);
create table app.tenant_key (tenant_id uuid not null, id uuid not null default uuidv7(), holder text not null check (holder in ('us', 'customer')), outside_key text not null, wrapped bytea not null, made_at timestamptz not null default now(), stopped_at timestamptz, primary key (tenant_id, id));
create unique index one_key_in_use on app.tenant_key (tenant_id) where stopped_at is null;
create table app.log_stream (tenant_id uuid not null, id uuid not null default uuidv7(), address text not null, secret_name text not null, topics text[] not null default '{}', sent_to uuid, is_on boolean not null default true, primary key (tenant_id, id));
create table app.restore_job (                         -- one person asks and another one says yes
  tenant_id uuid not null, id uuid not null default uuidv7(), back_to timestamptz not null, asked_by uuid not null, approved_by uuid, status text not null default 'asked' check (status in ('asked', 'comparing', 'ready', 'running', 'done', 'stopped')), compared jsonb, ended_at timestamptz,
  primary key (tenant_id, id), check (approved_by is null or approved_by <> asked_by), check (status not in ('running', 'done') or approved_by is not null),
  foreign key (tenant_id, asked_by) references app.app_user (tenant_id, id), foreign key (tenant_id, approved_by) references app.app_user (tenant_id, id)
);
create table app.tenant_export (tenant_id uuid not null, id uuid not null default uuidv7(), asked_by uuid not null, status text not null default 'waiting' check (status in ('waiting', 'running', 'done', 'failed')), rows_out jsonb, file_ids uuid[] not null default '{}', ends_at timestamptz, primary key (tenant_id, id), foreign key (tenant_id, asked_by) references app.app_user (tenant_id, id));

-- ---------- conversation ----------
create table app.channel_identity (tenant_id uuid not null, channel text not null check (channel in ('slack', 'teams', 'email')), outside_team text not null default '', outside_user text not null, user_id uuid not null, linked_at timestamptz not null default now(), primary key (tenant_id, channel, outside_team, outside_user), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id));
create table app.notice (tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid not null, kind text not null, title text not null, record_type text, record_id uuid, seen_at timestamptz, primary key (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id));
create index on app.notice (tenant_id, user_id, id desc) where seen_at is null;
create table app.notice_choice (tenant_id uuid not null, user_id uuid not null, kind text not null, channels text[] not null, primary key (tenant_id, user_id, kind), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id));
create table app.device (tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid not null, kind text not null check (kind in ('ios', 'android', 'browser')), push_key text not null, last_seen_at timestamptz not null default now(), primary key (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id));

-- ---------- agents ----------
create table app.agent_version (tenant_id uuid not null, agent_id uuid not null, version_no integer not null, words text not null, may text[] not null, limits jsonb not null, tested jsonb, live_from timestamptz, made_by uuid, primary key (tenant_id, agent_id, version_no), check (live_from is null or tested is not null), foreign key (tenant_id, agent_id) references app.agent (tenant_id, id));
create table app.correction (                          -- a person says what would have been right
  tenant_id uuid not null, id uuid not null default uuidv7(), run_id uuid not null, step_n integer not null, was jsonb, should_be jsonb not null, by_user uuid not null, at timestamptz not null default now(),
  primary key (tenant_id, id), foreign key (tenant_id, run_id, step_n) references app.agent_step (tenant_id, run_id, n), foreign key (tenant_id, by_user) references app.app_user (tenant_id, id)
);
create table app.instruction (                         -- the agent proposes, a person approves, and the whole test set runs before it goes live
  tenant_id uuid not null, id uuid not null default uuidv7(), work text not null, words text not null, correction_id uuid, status text not null default 'proposed' check (status in ('proposed', 'live', 'old', 'refused')), approved_by uuid, live_from timestamptz,
  primary key (tenant_id, id), check (status <> 'live' or approved_by is not null), foreign key (tenant_id, correction_id) references app.correction (tenant_id, id), foreign key (tenant_id, approved_by) references app.app_user (tenant_id, id)
);
create table app.agent_test (
  tenant_id uuid not null, id uuid not null default uuidv7(), work text not null, language text not null default 'en', say text not null, expect jsonb not null, never jsonb not null default '[]', correction_id uuid, customer_agreed boolean not null default false,
  primary key (tenant_id, id), check (correction_id is null or customer_agreed), foreign key (tenant_id, correction_id) references app.correction (tenant_id, id)
);
create table app.agent_test_run (
  tenant_id uuid not null, id uuid not null default uuidv7(), work text not null, language text not null, model text not null, prompt_hash text not null, tasks integer not null check (tasks > 0), done_right integer not null, wrong_but_reported_done integer not null, attacks integer not null, attacks_that_worked integer not null, at timestamptz not null default now(),
  primary key (tenant_id, id), check (done_right + wrong_but_reported_done <= tasks), check (attacks_that_worked <= attacks)
);
create table app.model_call (tenant_id uuid not null, id uuid not null default uuidv7(), run_id uuid, step_n integer, model text not null, host text not null, country char(2) not null, tokens_in integer not null, tokens_out integer not null, tokens_from_cache integer not null default 0, ms integer not null, usd numeric(12, 8) not null, primary key (tenant_id, id));
create table app.review_request (
  tenant_id uuid not null, id uuid not null default uuidv7(), action_run_id uuid not null, asked_by text not null, why text, reviewer_id uuid, outcome text check (outcome in ('stays', 'changed')), at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id), check ((outcome is null) = (ended_at is null)), foreign key (tenant_id, action_run_id) references app.action_run (tenant_id, id), foreign key (tenant_id, reviewer_id) references app.app_user (tenant_id, id)
);
create table app.web_page (tenant_id uuid not null, id uuid not null default uuidv7(), address text not null, read_at timestamptz not null default now(), sha256 text not null, file_id uuid, primary key (tenant_id, id), foreign key (tenant_id, file_id) references app.file (tenant_id, id));

-- ---------- growth ----------
create table app.growth_plan (tenant_id uuid not null, id uuid not null default uuidv7(), goal_id uuid not null, worth numeric(18, 4) not null, best_possible numeric(18, 4) not null, held_back_by text, status text not null default 'shown' check (status in ('shown', 'started', 'ended')), made_at timestamptz not null default now(), primary key (tenant_id, id), check (worth <= best_possible), foreign key (tenant_id, goal_id) references app.goal (tenant_id, id));
create table app.growth_move (
  tenant_id uuid not null, plan_id uuid not null, n integer not null, move text not null, record_type text not null, record_id uuid not null, needs jsonb not null default '{}', worth numeric(18, 4) not null, status text not null default 'planned' check (status in ('planned', 'waiting for a yes', 'started', 'done', 'dropped')), action_run_id uuid,
  primary key (tenant_id, plan_id, n), foreign key (tenant_id, plan_id) references app.growth_plan (tenant_id, id)
);
create table app.way_belief (tenant_id uuid not null, way text not null, kind_of_deal text not null, won double precision not null check (won >= 0), lost double precision not null check (lost >= 0), changed_at timestamptz not null default now(), primary key (tenant_id, way, kind_of_deal));
create table app.account_without (tenant_id uuid not null, account_id uuid not null, drawn_at timestamptz not null default now(), primary key (tenant_id, account_id), foreign key (tenant_id, account_id) references app.account (tenant_id, id));   -- one in ten, drawn by code
create table app.learned_rule (
  tenant_id uuid not null, id uuid not null default uuidv7(), words text not null, when_true jsonb not null, found_in integer not null, right_in integer not null, tested_on integer not null, status text not null default 'proposed' check (status in ('proposed', 'accepted', 'refused')), decided_by uuid, decided_at timestamptz,
  primary key (tenant_id, id), check (right_in <= found_in), check ((status = 'proposed') = (decided_by is null)), foreign key (tenant_id, decided_by) references app.app_user (tenant_id, id)
);
create table app.sharing_agreement (tenant_id uuid not null, id uuid not null default uuidv7(), agreed_by uuid not null, agreed_at timestamptz not null default now(), ended_at timestamptz, primary key (tenant_id, id), foreign key (tenant_id, agreed_by) references app.app_user (tenant_id, id));
create schema shared;                                  -- numbers from at least five customers. No name, no tenant, no text
grant usage on schema shared to crm_app;
create table shared.way_number (way text not null, kind_of_deal text not null, customers integer not null check (customers >= 5), won double precision not null, lost double precision not null, made_at timestamptz not null default now(), primary key (way, kind_of_deal));
grant select on shared.way_number to crm_app;

-- ---------- care ----------
create table app.update_ring (tenant_id uuid primary key, ring smallint not null default 3 check (ring between 0 and 3), app_version text not null, version_before text, moved_at timestamptz not null default now());
create table app.setup_answer (tenant_id uuid not null, n smallint not null check (n between 1 and 10), question text not null, proposal text not null, answer text, answered_by uuid, answered_at timestamptz, primary key (tenant_id, n), foreign key (tenant_id, answered_by) references app.app_user (tenant_id, id));
create table app.care_report (tenant_id uuid not null, month date not null, checks integer not null, repaired integer not null, asked integer not null, called_a_person integer not null, file_id uuid, primary key (tenant_id, month), foreign key (tenant_id, file_id) references app.file (tenant_id, id));
