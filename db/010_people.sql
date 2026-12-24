-- The complete database of the product, on top of 001_core.sql and 002_model.sql. Tested, but not live yet:
-- when a module is built, its tables move from db/design/ into a numbered file in db/.
-- Same rules as before: tenant_id in the table, in the primary key and in every foreign key. 090_finish.sql locks every table.
-- Modules here: tenants, access.

-- Every record that people edit has these columns: SPEC.md section 5.
create function app.as_record(t text) returns void language plpgsql as $$
begin
  execute format('alter table app.%I add column custom jsonb not null default ''{}'', add column version integer not null default 1, add column created_at timestamptz not null default now(), add column created_by uuid, add column changed_at timestamptz not null default now(), add column changed_by uuid, add column deleted_at timestamptz', t);
end $$;

-- The role that copies one tenant for a restore, a move, a sandbox or a full export. It is held by the same lock as the app.
-- Rules such as "a sent offer can't change" don't stop it, because it puts back rows that were right before.
do $$ begin create role crm_mover nologin nosuperuser nobypassrls; exception when duplicate_object then null; end $$;   -- a role belongs to the whole server, so a second database finds it there
grant usage on schema app to crm_mover;
create function app.is_copying() returns boolean language sql stable as $$ select current_user = 'crm_mover' $$;

-- ---------- tenants ----------
create table app.tenant_flag (tenant_id uuid not null, flag text not null, is_on boolean not null, set_by text not null, set_at timestamptz not null default now(), primary key (tenant_id, flag));
create table app.usage_day (
  tenant_id uuid not null, day date not null, meter text not null check (meter in ('agent tasks', 'model cost', 'storage', 'emails', 'api calls', 'seats')),
  amount numeric(20, 6) not null default 0, primary key (tenant_id, day, meter)
);
create table app.support_grant (                       -- our own staff sees nothing without this
  tenant_id uuid not null, id uuid not null default uuidv7(), asked_by text not null, why text not null, may text[] not null default '{read}',
  approved_by uuid, approved_at timestamptz, ends_at timestamptz, ended_at timestamptz,
  primary key (tenant_id, id), check ((approved_by is null) = (approved_at is null)), check ((approved_at is null) = (ends_at is null)),
  check (ends_at <= approved_at + interval '24 hours'),
  foreign key (tenant_id, approved_by) references app.app_user (tenant_id, id)
);
create table app.customer_check (                      -- sanctions lists, before a tenant gets access and every night after
  tenant_id uuid not null, id uuid not null default uuidv7(), list text not null, list_day date not null,
  result text not null check (result in ('clear', 'possible match', 'blocked')), decided_by text, note text, checked_at timestamptz not null default now(),
  primary key (tenant_id, id)
);
create table app.bill (
  tenant_id uuid not null, id uuid not null default uuidv7(), number text not null, from_day date not null, to_day date not null, currency char(3) not null, net numeric(18, 4) not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'late', 'cancelled')), outside_id text, sent_at timestamptz, paid_at timestamptz,
  primary key (tenant_id, id), unique (tenant_id, number), check (to_day >= from_day)
);
create table app.bill_line (
  tenant_id uuid not null, bill_id uuid not null, n integer not null, what text not null, quantity numeric(20, 6) not null, unit_price numeric(18, 6) not null, net numeric(18, 4) not null,
  primary key (tenant_id, bill_id, n), foreign key (tenant_id, bill_id) references app.bill (tenant_id, id)
);

-- ---------- access: how people sign in ----------
create table app.sign_in_provider (                    -- the identity server does the work, this row says which provider a tenant uses
  tenant_id uuid not null, id uuid not null default uuidv7(), kind text not null check (kind in ('saml', 'oidc')), name text not null, domains text[] not null default '{}',
  settings jsonb not null default '{}', is_on boolean not null default false, is_the_only_way boolean not null default false, primary key (tenant_id, id)
);
create table app.sign_in_rule (tenant_id uuid primary key, session_minutes integer not null default 720 check (session_minutes > 0), idle_minutes integer not null default 60 check (idle_minutes > 0), networks cidr[] not null default '{}', needs_passkey boolean not null default false);
create table app.directory_group (                     -- a group of the customer's own directory, kept up to date over SCIM
  tenant_id uuid not null, id uuid not null default uuidv7(), provider_id uuid not null, outside_id text not null, name text not null, role_id uuid, team_id uuid,
  primary key (tenant_id, id), unique (tenant_id, provider_id, outside_id),
  foreign key (tenant_id, provider_id) references app.sign_in_provider (tenant_id, id), foreign key (tenant_id, role_id) references app.role (tenant_id, id), foreign key (tenant_id, team_id) references app.team (tenant_id, id)
);
create table app.directory_member (
  tenant_id uuid not null, group_id uuid not null, user_id uuid not null, primary key (tenant_id, group_id, user_id),
  foreign key (tenant_id, group_id) references app.directory_group (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.user_session (
  tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid not null, device text not null, network inet, started_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), ends_at timestamptz not null, ended_at timestamptz,
  primary key (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.stand_in (                            -- while somebody is away, approvals and cases go to this person
  tenant_id uuid not null, user_id uuid not null, stand_in_id uuid not null, from_day date not null, to_day date not null,
  primary key (tenant_id, user_id, from_day), check (to_day >= from_day), check (user_id <> stand_in_id),
  foreign key (tenant_id, user_id) references app.app_user (tenant_id, id), foreign key (tenant_id, stand_in_id) references app.app_user (tenant_id, id)
);

-- ---------- access: which records a person may reach ----------
create table app.sharing_rule (
  tenant_id uuid not null, id uuid not null default uuidv7(), record_type text not null, name text not null, when_true jsonb not null, share_with_kind text not null check (share_with_kind in ('user', 'team', 'role', 'territory')), share_with uuid not null,
  access text not null check (access in ('read', 'write')), is_on boolean not null default true, primary key (tenant_id, id)
);
-- Worked out ahead by a worker, so that a list needs no rules at reading time. A test rebuilds both from scratch and compares.
create table app.access_group (                        -- every group a person counts for: themselves, their teams, roles and territories, and everybody below them
  tenant_id uuid not null, user_id uuid not null, group_id uuid not null, why text not null check (why in ('self', 'below', 'team', 'role', 'territory')),
  primary key (tenant_id, user_id, group_id, why), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create index on app.access_group (tenant_id, group_id);
create table app.record_access (                       -- records that a group reaches for another reason than being the owner
  tenant_id uuid not null, record_type text not null, record_id uuid not null, group_id uuid not null, access text not null check (access in ('read', 'write')), why text not null,
  primary key (tenant_id, record_type, record_id, group_id, why)
);
create index on app.record_access (tenant_id, group_id, record_type, record_id);
