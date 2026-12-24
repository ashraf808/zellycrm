-- The live model of the customer's business, the what-if copies, the decisions and the growth work.
-- Same rules as 001_core.sql. app.unsafe_tables() checks these tables too.

-- ---------- links that an admin can add in one sentence ----------
create table app.link_type (
  tenant_id uuid not null, name text not null, from_type text not null, to_type text not null, words text not null, words_back text not null,   -- "pays for" and "is paid by"
  made_by uuid, made_at timestamptz not null default now(),
  primary key (tenant_id, name)
);
create table app.link (
  tenant_id uuid not null, id uuid not null default uuidv7(), link_type text not null, from_id uuid not null, to_id uuid not null,
  source text not null, source_id text, started_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id), unique (tenant_id, link_type, from_id, to_id),
  foreign key (tenant_id, link_type) references app.link_type (tenant_id, name)
);
create index on app.link (tenant_id, from_id) where ended_at is null;
create index on app.link (tenant_id, to_id) where ended_at is null;

-- ---------- invoices, support cases and product use, read-only, from other systems ----------
create table app.outside_object (
  tenant_id uuid not null, id uuid not null default uuidv7(), kind text not null, source text not null, source_id text not null, account_id uuid,
  name text not null, details jsonb not null default '{}', seen_at timestamptz not null default now(),
  primary key (tenant_id, id), unique (tenant_id, source, kind, source_id),
  foreign key (tenant_id, account_id) references app.account (tenant_id, id)
);

-- ---------- where every value comes from, and which label it carries ----------
create table app.value_source (
  tenant_id uuid not null, record_type text not null, record_id uuid not null, field text not null,
  source text not null, source_id text, seen_at timestamptz not null default now(), action_run_id uuid,
  primary key (tenant_id, record_type, record_id, field)
);
create table app.label (tenant_id uuid not null, name text not null, roles uuid[] not null default '{}', primary key (tenant_id, name));   -- only these roles see values with this label
create table app.value_label (
  tenant_id uuid not null, record_type text not null, record_id uuid not null, field text not null default '*', label text not null,          -- * is the whole record
  primary key (tenant_id, record_type, record_id, field, label),
  foreign key (tenant_id, label) references app.label (tenant_id, name)
);

-- ---------- what-if copies and decisions ----------
create table app.what_if (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, owner_id uuid not null,
  steps jsonb not null, changes jsonb not null, before jsonb not null, after jsonb not null,
  status text not null default 'open' check (status in ('open', 'asked', 'real', 'dropped')), created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '30 days',
  primary key (tenant_id, id),
  foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.decision (                            -- the memory of the company: what was decided, why, and what came of it
  tenant_id uuid not null, id uuid not null default uuidv7(), question text not null, options jsonb not null default '[]', chosen text not null, reason text,
  evidence jsonb not null default '[]', data_from timestamptz not null default now(), decided_by uuid, made_by_agent boolean not null default false,
  about_type text, about_id uuid, approval_id uuid, what_if_id uuid, decided_at timestamptz not null default now(),
  look_again_on date, result text, result_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, decided_by) references app.app_user (tenant_id, id)
);

-- ---------- growth: goals, fair tests, and the accounts that stay without ----------
create table app.goal (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, amount numeric(18, 4) not null check (amount > 0), currency char(3) not null,
  from_day date not null, to_day date not null, limits jsonb not null, set_by uuid not null, set_at timestamptz not null default now(), ended_at timestamptz,
  check (to_day > from_day), primary key (tenant_id, id),
  foreign key (tenant_id, set_by) references app.app_user (tenant_id, id)
);
create table app.play_test (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, old_way text not null, new_way text not null, ends_when text not null,
  status text not null default 'running' check (status in ('running', 'new way wins', 'old way wins', 'stopped')), lowest_doubt double precision not null default 1, started_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id)
);
create table app.play_result (                         -- the way is drawn by code when the deal enters the test, and never changes
  tenant_id uuid not null, test_id uuid not null, account_id uuid not null, way text not null, drawn_at timestamptz not null default now(), won boolean,
  primary key (tenant_id, test_id, account_id),
  foreign key (tenant_id, test_id) references app.play_test (tenant_id, id),
  foreign key (tenant_id, account_id) references app.account (tenant_id, id)
);

-- ---------- the agent that looks after the product ----------
create table app.care_run (
  tenant_id uuid not null, id uuid not null default uuidv7(), job text not null, found jsonb not null, did text not null check (did in ('repaired', 'asked', 'put back', 'called a person')),
  before double precision not null, after double precision, action_run_id uuid, at timestamptz not null default now(),
  primary key (tenant_id, id)
);

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'app' and tablename not in (select tablename from pg_policies where schemaname = 'app') loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy own_tenant on app.%I using (tenant_id = app.tenant()) with check (tenant_id = app.tenant())', t);
    execute format('grant select, insert, update, delete on app.%I to crm_app', t);
  end loop;
end $$;
-- Nobody moves an account to the other group later, because that would make any idea look good.
revoke update, delete on app.play_result from crm_app;
grant update (won) on app.play_result to crm_app;
