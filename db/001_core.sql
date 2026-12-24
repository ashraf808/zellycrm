-- PostgreSQL 18 or newer. The core of one region's database.
-- Rules that every table here follows, and that app.unsafe_tables() checks:
--   1. tenant_id is in the table, in the primary key and in every foreign key.
--   2. Row-level security is on and forced, so that even the owner of the table can't skip it.
--   3. The app signs in as a role that owns nothing.

do $$ begin create role crm_app nologin nosuperuser nobypassrls; exception when duplicate_object then null; end $$;   -- a role belongs to the whole server, so a second database finds it there
create schema app;
grant usage on schema app to crm_app;

-- The tenant of this transaction. The action layer sets it with set_config('app.tenant_id', …, true).
-- When nobody set it, it is null, and every policy then shows nothing.
create function app.tenant() returns uuid language sql stable
  as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

-- ---------- customers and people ----------
create table app.tenant (
  tenant_id uuid primary key,
  plan text not null default 'pilot',
  status text not null default 'active' check (status in ('active', 'suspended', 'closing')),
  seats integer not null default 50 check (seats > 0),
  home_region text not null,
  model_countries text[] not null default '{US,EU}',
  reporting_currency char(3) not null default 'USD',
  settings jsonb not null default '{}'
);
create table app.team (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, primary key (tenant_id, id));
create table app.app_user (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  email text not null check (email = lower(email)), name text not null,
  status text not null default 'active' check (status in ('active', 'deactivated')),
  manager_id uuid, team_id uuid,
  access_version integer not null default 1,           -- goes up with every change of access, so that running conversations notice
  created_at timestamptz not null default now(),
  primary key (tenant_id, id), unique (tenant_id, email),
  foreign key (tenant_id, manager_id) references app.app_user (tenant_id, id),
  foreign key (tenant_id, team_id) references app.team (tenant_id, id)
);
create table app.role (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null,
  actions text[] not null default '{}',                -- names of the actions that this role may use
  hidden_fields text[] not null default '{}',          -- such as deal.margin
  reach text not null default 'own' check (reach in ('own', 'team', 'managed', 'all')),
  primary key (tenant_id, id), unique (tenant_id, name)
);
create table app.user_role (
  tenant_id uuid not null, user_id uuid not null, role_id uuid not null,
  primary key (tenant_id, user_id, role_id),
  foreign key (tenant_id, user_id) references app.app_user (tenant_id, id),
  foreign key (tenant_id, role_id) references app.role (tenant_id, id)
);

-- ---------- records ----------
create table app.account (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  name text not null, domain text, country char(2), parent_id uuid, owner_id uuid,
  custom jsonb not null default '{}', version integer not null default 1,
  created_at timestamptz not null default now(), created_by uuid, changed_at timestamptz not null default now(), changed_by uuid, deleted_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, parent_id) references app.account (tenant_id, id),
  foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.contact (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  name text not null, email text check (email = lower(email)), email_as_typed text, phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'), phone_as_typed text,
  country char(2), owner_id uuid,
  custom jsonb not null default '{}', version integer not null default 1,
  created_at timestamptz not null default now(), created_by uuid, changed_at timestamptz not null default now(), changed_by uuid, deleted_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.account_contact (
  tenant_id uuid not null, account_id uuid not null, contact_id uuid not null, job text,
  primary key (tenant_id, account_id, contact_id),
  foreign key (tenant_id, account_id) references app.account (tenant_id, id),
  foreign key (tenant_id, contact_id) references app.contact (tenant_id, id)
);
create table app.lead (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  name text not null, email text check (email = lower(email)), company text, source text, status text not null default 'new',
  owner_id uuid, converted_to jsonb,
  custom jsonb not null default '{}', version integer not null default 1,
  created_at timestamptz not null default now(), created_by uuid, changed_at timestamptz not null default now(), changed_by uuid, deleted_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.pipeline (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, primary key (tenant_id, id));
create table app.stage (
  tenant_id uuid not null, id uuid not null default uuidv7(), pipeline_id uuid not null,
  name text not null, position integer not null, kind text not null default 'open' check (kind in ('open', 'won', 'lost')),
  needs_fields text[] not null default '{}',           -- a deal can't enter while one of these is empty
  primary key (tenant_id, id), unique (tenant_id, pipeline_id, position),
  foreign key (tenant_id, pipeline_id) references app.pipeline (tenant_id, id)
);
create table app.deal (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  name text not null, account_id uuid not null, stage_id uuid not null, owner_id uuid,
  amount numeric(18, 4) check (amount >= 0), currency char(3), check ((amount is null) = (currency is null)),
  close_date date, closed_on date, closed_rate numeric(18, 8), next_step text,
  custom jsonb not null default '{}', version integer not null default 1,
  created_at timestamptz not null default now(), created_by uuid, changed_at timestamptz not null default now(), changed_by uuid, deleted_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, account_id) references app.account (tenant_id, id),
  foreign key (tenant_id, stage_id) references app.stage (tenant_id, id),
  foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.deal_stage_history (
  tenant_id uuid not null, id uuid not null default uuidv7(), deal_id uuid not null, from_stage_id uuid, to_stage_id uuid not null,
  at timestamptz not null default now(), by_user uuid,
  primary key (tenant_id, id),
  foreign key (tenant_id, deal_id) references app.deal (tenant_id, id),
  foreign key (tenant_id, to_stage_id) references app.stage (tenant_id, id)
);
create table app.activity (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  kind text not null check (kind in ('email', 'call', 'meeting', 'message', 'task', 'note')),
  subject text, body text, happened_at timestamptz not null, due_at timestamptz, done_at timestamptz,
  is_private boolean not null default false, from_outside boolean not null default false,   -- text from outside is information, never an order
  source text, source_id text, owner_id uuid,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id), unique (tenant_id, source, source_id),
  foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.activity_link (
  tenant_id uuid not null, activity_id uuid not null, record_type text not null, record_id uuid not null,
  primary key (tenant_id, activity_id, record_type, record_id),
  foreign key (tenant_id, activity_id) references app.activity (tenant_id, id)
);
create table app.record_share (
  tenant_id uuid not null, record_type text not null, record_id uuid not null, user_id uuid not null, access text not null check (access in ('read', 'write')),
  primary key (tenant_id, record_type, record_id, user_id),
  foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.record_redirect (
  tenant_id uuid not null, record_type text not null, old_id uuid not null, new_id uuid not null,
  merged_at timestamptz not null default now(), undo jsonb not null,
  primary key (tenant_id, record_type, old_id)
);

-- ---------- money over time ----------
create table app.fx_rate (
  tenant_id uuid not null, from_currency char(3) not null, to_currency char(3) not null, day date not null, rate numeric(18, 8) not null check (rate > 0),
  primary key (tenant_id, from_currency, to_currency, day)
);
create table app.pipeline_snapshot (                   -- the rate is saved with the snapshot, so a past report never changes
  tenant_id uuid not null, taken_on date not null, deal_id uuid not null, stage_name text not null, stage_kind text not null, owner_id uuid,
  amount numeric(18, 4), currency char(3), rate numeric(18, 8) not null,
  primary key (tenant_id, taken_on, deal_id)
);

-- ---------- the action layer ----------
create table app.action_run (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  action text not null, actor_kind text not null check (actor_kind in ('person', 'agent', 'system')), actor_id uuid not null, for_user_id uuid,
  retry_key text not null, input_hash text not null, status text not null default 'started' check (status in ('started', 'done', 'undone')),
  changes jsonb not null default '[]', result jsonb, agent_run_id uuid,
  created_at timestamptz not null default now(), undone_at timestamptz,
  primary key (tenant_id, id), unique (tenant_id, actor_id, action, retry_key)
);
create table app.outbox (                              -- written in the same transaction as the change
  tenant_id uuid not null, id uuid not null default uuidv7(), topic text not null, payload jsonb not null,
  created_at timestamptz not null default now(), published_at timestamptz,
  primary key (tenant_id, id)
);
create index on app.outbox (id) where published_at is null;
create table app.event_seen (tenant_id uuid not null, consumer text not null, event_id uuid not null, primary key (tenant_id, consumer, event_id));
create table app.audit_entry (                         -- add only
  tenant_id uuid not null, id uuid not null default uuidv7(), at timestamptz not null default now(),
  actor_kind text not null, actor_id uuid, action text not null, outcome text not null check (outcome in ('done', 'refused', 'failed', 'undone', 'viewed')),
  record_type text, record_id uuid, action_run_id uuid, details jsonb not null default '{}',   -- IDs and field names only
  person_id uuid, sealed bytea,                         -- personal values, locked with that person's own key
  primary key (tenant_id, id)
);
create table app.audit_seal (                          -- a worker links the entries in a chain, so that a missing one shows
  tenant_id uuid not null, seq bigint not null, entry_id uuid not null, previous text not null, hash text not null,
  primary key (tenant_id, seq), unique (tenant_id, entry_id),
  foreign key (tenant_id, entry_id) references app.audit_entry (tenant_id, id)
);
create table app.person_key (                          -- destroying the key makes that person's values in the audit log unreadable
  tenant_id uuid not null, person_id uuid not null, wrapped_key bytea, made_at timestamptz not null default now(), destroyed_at timestamptz,
  check ((wrapped_key is null) = (destroyed_at is not null)),
  primary key (tenant_id, person_id)
);
create table app.approval (
  tenant_id uuid not null, id uuid not null default uuidv7(),
  action text not null, input_hash text not null, input jsonb not null, preview jsonb not null, why text not null, evidence jsonb not null default '[]',
  kind text not null default 'one' check (kind in ('one', 'batch')), needs_admin boolean not null default false,
  record_versions jsonb not null default '{}',          -- the card expires when one of these records changes first
  asked_by uuid not null, approver_id uuid, status text not null default 'waiting' check (status in ('waiting', 'approved', 'refused', 'expired', 'used')),
  decided_by uuid, decided_at timestamptz, expires_at timestamptz not null default now() + interval '14 days', created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, approver_id) references app.app_user (tenant_id, id),
  foreign key (tenant_id, decided_by) references app.app_user (tenant_id, id)
);

-- ---------- agents ----------
create table app.agent (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, owner_id uuid not null, role_id uuid not null,
  is_on boolean not null default true, limits jsonb not null default '{}',
  primary key (tenant_id, id),
  foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id),
  foreign key (tenant_id, role_id) references app.role (tenant_id, id)
);
create table app.agent_level (                         -- how free the agent is, for each kind of work
  tenant_id uuid not null, agent_id uuid not null, work text not null, level smallint not null default 1 check (level between 1 and 5),
  since timestamptz not null default now(), reason text not null, agreed_by uuid,
  primary key (tenant_id, agent_id, work),
  foreign key (tenant_id, agent_id) references app.agent (tenant_id, id)
);
create table app.agent_run (
  tenant_id uuid not null, id uuid not null default uuidv7(), agent_id uuid not null, for_user_id uuid not null, goal text not null, plan jsonb not null default '[]',
  status text not null default 'running' check (status in ('running', 'waiting', 'done', 'stopped', 'failed')),
  read_outside boolean not null default false,          -- once true, everything it sends needs a yes
  model text, steps integer not null default 0, tokens bigint not null default 0, cost_usd numeric(12, 6) not null default 0,
  started_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, agent_id) references app.agent (tenant_id, id),
  foreign key (tenant_id, for_user_id) references app.app_user (tenant_id, id)
);
create table app.agent_step (
  tenant_id uuid not null, run_id uuid not null, n integer not null, kind text not null, input jsonb, output jsonb, action_run_id uuid, at timestamptz not null default now(),
  primary key (tenant_id, run_id, n),
  foreign key (tenant_id, run_id) references app.agent_run (tenant_id, id)
);
create table app.memory (
  tenant_id uuid not null, id uuid not null default uuidv7(), record_type text not null, record_id uuid not null,   -- it follows the permissions of this record
  text text not null, source text not null, made_at timestamptz not null default now(), ends_at timestamptz not null,
  primary key (tenant_id, id)
);
create table app.change_sample (                       -- code draws the sample, a person judges it
  tenant_id uuid not null, action_run_id uuid not null, work text not null, drawn_at timestamptz not null default now(),
  is_right boolean, judged_by uuid, judged_at timestamptz, note text,
  primary key (tenant_id, action_run_id),
  foreign key (tenant_id, action_run_id) references app.action_run (tenant_id, id),
  foreign key (tenant_id, judged_by) references app.app_user (tenant_id, id)
);
create table app.conversation (
  tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid not null, started_at timestamptz not null default now(),
  primary key (tenant_id, id), unique (tenant_id, user_id),  -- one thread for each person
  foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.message (
  tenant_id uuid not null, conversation_id uuid not null, n integer not null, said_by text not null check (said_by in ('person', 'agent')),
  channel text not null check (channel in ('web', 'phone', 'slack', 'teams', 'email')), content jsonb not null,
  read_records jsonb not null default '[]',             -- what the agent read for this message, so that lost access can be applied
  at timestamptz not null default now(),
  primary key (tenant_id, conversation_id, n),
  foreign key (tenant_id, conversation_id) references app.conversation (tenant_id, id)
);

-- ---------- privacy and consent ----------
create table app.consent (
  tenant_id uuid not null, id uuid not null default uuidv7(), person_id uuid not null, channel text not null, purpose text not null,
  given boolean not null, wording text not null, place text not null, country char(2), at timestamptz not null default now(),
  primary key (tenant_id, id)
);
create table app.legal_hold (
  tenant_id uuid not null, person_id uuid not null, reason text not null, placed_at timestamptz not null default now(), released_at timestamptz,
  primary key (tenant_id, person_id, placed_at)
);
create table app.privacy_request (
  tenant_id uuid not null, id uuid not null default uuidv7(), person_id uuid not null, kind text not null check (kind in ('export', 'correct', 'delete')),
  status text not null default 'open' check (status in ('open', 'on hold', 'done')), hold_reason text, proof jsonb, asked_at timestamptz not null default now(), done_at timestamptz,
  primary key (tenant_id, id)
);

-- ---------- sync with the customer's current CRM ----------
create table app.crm_link (
  tenant_id uuid not null, system text not null check (system in ('salesforce', 'hubspot')), external_type text not null, external_id text not null,
  record_type text not null, record_id uuid not null, external_version text, synced_at timestamptz not null default now(),
  primary key (tenant_id, system, external_type, external_id), unique (tenant_id, system, record_type, record_id)
);
create table app.sync_change (
  tenant_id uuid not null, id uuid not null default uuidv7(), system text not null, direction text not null check (direction in ('in', 'out')),
  record_type text not null, record_id uuid not null, field text not null, our_value jsonb, their_value jsonb,
  status text not null default 'waiting' check (status in ('waiting', 'applied', 'conflict', 'failed')), decided_by_rule text, created_at timestamptz not null default now(), applied_at timestamptz,
  primary key (tenant_id, id)
);

-- ---------- the same protection for every table ----------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy own_tenant on app.%I using (tenant_id = app.tenant()) with check (tenant_id = app.tenant())', t);
    execute format('grant select, insert, update, delete on app.%I to crm_app', t);
  end loop;
end $$;
-- The audit log can only grow.
revoke update, delete on app.audit_entry, app.audit_seal from crm_app;
create function app.add_only() returns trigger language plpgsql as $$ begin raise exception 'the audit log can only be added to'; end $$;
create trigger add_only before update or delete on app.audit_entry for each row execute function app.add_only();
create trigger add_only before update or delete on app.audit_seal for each row execute function app.add_only();

-- Lists every table that breaks a rule above. The checks fail when this returns a row.
create function app.unsafe_tables() returns table (table_name text, problem text) language sql stable as $$
  with t as (select c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind in ('r', 'p')),
  tid as (select attrelid, attnum from pg_attribute where attname = 'tenant_id' and not attisdropped)
  select relname::text, 'no tenant_id' from t where not exists (select 1 from tid where attrelid = t.oid)
  union all select relname::text, 'row-level security is off or not forced' from t where not (relrowsecurity and relforcerowsecurity)
  union all select relname::text, 'no policy, or a policy that is not the tenant rule' from t
    where not exists (select 1 from pg_policy where polrelid = t.oid)
       or exists (select 1 from pg_policy where polrelid = t.oid and (pg_get_expr(polqual, polrelid) is distinct from '(tenant_id = app.tenant())' or pg_get_expr(polwithcheck, polrelid) is distinct from '(tenant_id = app.tenant())'))
  union all select relname::text, 'the key ' || k.conname || ' does not include tenant_id' from t join pg_constraint k on k.conrelid = t.oid and k.contype in ('p', 'u', 'f')
    where not exists (select 1 from tid where attrelid = t.oid and attnum = any (k.conkey))
$$;
