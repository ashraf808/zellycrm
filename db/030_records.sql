-- Modules: records (import, export, duplicates), approvals, catalog, automation.

-- ---------- records ----------
create table app.import_job (                          -- next_row is saved with every batch, so a killed import goes on where it was
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, file_id uuid not null, mapping jsonb not null, match_on text[] not null default '{}',
  status text not null default 'trying' check (status in ('trying', 'ready', 'running', 'paused', 'done', 'undone', 'failed')),
  rows_total integer, next_row integer not null default 1, rows_failed integer not null default 0, started_by uuid not null, started_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id), foreign key (tenant_id, file_id) references app.file (tenant_id, id), foreign key (tenant_id, started_by) references app.app_user (tenant_id, id)
);
create table app.import_row (                          -- what each row did, and the old values for undo
  tenant_id uuid not null, job_id uuid not null, row_no integer not null, result text not null check (result in ('added', 'changed', 'skipped', 'failed')), record_id uuid, was jsonb, error text,
  primary key (tenant_id, job_id, row_no), check ((result = 'failed') = (error is not null)), foreign key (tenant_id, job_id) references app.import_job (tenant_id, id)
);
create table app.export_job (
  tenant_id uuid not null, id uuid not null default uuidv7(), what jsonb not null, status text not null default 'waiting' check (status in ('waiting', 'running', 'done', 'failed')), rows_out integer, file_id uuid, asked_by uuid not null, approval_id uuid, asked_at timestamptz not null default now(), ends_at timestamptz not null default now() + interval '7 days',
  primary key (tenant_id, id), foreign key (tenant_id, file_id) references app.file (tenant_id, id), foreign key (tenant_id, asked_by) references app.app_user (tenant_id, id)
);
create table app.duplicate_rule (
  tenant_id uuid not null, id uuid not null default uuidv7(), record_type text not null, compare jsonb not null, sure_from numeric(5, 4) not null, maybe_from numeric(5, 4) not null, which_wins jsonb not null, is_on boolean not null default true,
  primary key (tenant_id, id), check (maybe_from <= sure_from)
);
create table app.duplicate_pair (
  tenant_id uuid not null, id uuid not null default uuidv7(), record_type text not null, a_id uuid not null, b_id uuid not null, score numeric(5, 4) not null, reasons jsonb not null, status text not null default 'open' check (status in ('open', 'merged', 'different')), decided_by uuid, decided_at timestamptz,
  primary key (tenant_id, id), unique (tenant_id, record_type, a_id, b_id), check (a_id < b_id), foreign key (tenant_id, decided_by) references app.app_user (tenant_id, id)
);

-- ---------- approvals: a chain of people who say yes to a record, such as a quote ----------
create table app.approval_policy (
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, name text not null, version_no integer not null default 1, when_true jsonb not null, steps jsonb not null, is_on boolean not null default true, primary key (tenant_id, id)
);
create table app.approval_request (
  tenant_id uuid not null, id uuid not null default uuidv7(), policy_id uuid not null, policy_version integer not null, record_type text not null, record_id uuid not null, status text not null default 'running' check (status in ('running', 'approved', 'refused', 'withdrawn')),
  asked_by uuid not null, asked_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id), foreign key (tenant_id, policy_id) references app.approval_policy (tenant_id, id), foreign key (tenant_id, asked_by) references app.app_user (tenant_id, id)
);
create unique index one_running_request on app.approval_request (tenant_id, record_type, record_id) where status = 'running';
create table app.approval_step (                       -- seen_hash is the state of the fields in looks_at. When it changes, only this step starts again
  tenant_id uuid not null, request_id uuid not null, n smallint not null, branch smallint not null default 1, round smallint not null default 1, approver_id uuid not null, looks_at text[] not null, seen_hash text,
  status text not null default 'later' check (status in ('later', 'waiting', 'approved', 'refused', 'starts again')), decided_by uuid, decided_at timestamptz, note text, remind_at timestamptz, escalate_at timestamptz,
  primary key (tenant_id, request_id, n, branch, round), check (status not in ('approved', 'refused') or (decided_by is not null and seen_hash is not null)),
  foreign key (tenant_id, request_id) references app.approval_request (tenant_id, id), foreign key (tenant_id, approver_id) references app.app_user (tenant_id, id), foreign key (tenant_id, decided_by) references app.app_user (tenant_id, id)
);

-- ---------- catalog: what the customer sells ----------
create table app.product (
  tenant_id uuid not null, id uuid not null default uuidv7(), code text not null, name text not null, kind text not null check (kind in ('once', 'recurring', 'usage')), unit text not null default 'piece', description text, is_active boolean not null default true,
  primary key (tenant_id, id), unique (tenant_id, code)
);
select app.as_record('product');
create table app.bundle_item (
  tenant_id uuid not null, bundle_id uuid not null, product_id uuid not null, quantity numeric(18, 4) not null default 1 check (quantity > 0), is_optional boolean not null default false,
  primary key (tenant_id, bundle_id, product_id), check (bundle_id <> product_id), foreign key (tenant_id, bundle_id) references app.product (tenant_id, id), foreign key (tenant_id, product_id) references app.product (tenant_id, id)
);
create table app.price_book (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, currency char(3) not null, from_day date not null, to_day date, is_active boolean not null default true, primary key (tenant_id, id), check (to_day >= from_day));
create table app.price (
  tenant_id uuid not null, id uuid not null default uuidv7(), price_book_id uuid not null, product_id uuid not null, per text not null check (per in ('once', 'month', 'year', 'unit')), amount numeric(18, 4) not null check (amount >= 0), cost numeric(18, 4) check (cost >= 0),
  tiers text not null default 'none' check (tiers in ('none', 'volume', 'graduated')),
  primary key (tenant_id, id), unique (tenant_id, price_book_id, product_id, per), foreign key (tenant_id, price_book_id) references app.price_book (tenant_id, id), foreign key (tenant_id, product_id) references app.product (tenant_id, id)
);
create table app.price_tier (tenant_id uuid not null, price_id uuid not null, from_quantity numeric(18, 4) not null check (from_quantity > 0), amount numeric(18, 4) not null check (amount >= 0), primary key (tenant_id, price_id, from_quantity), foreign key (tenant_id, price_id) references app.price (tenant_id, id));

-- ---------- automation ----------
create table app.automation (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, words text not null, owner_id uuid not null, is_on boolean not null default false, live_version integer,
  primary key (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.automation_version (                  -- never changes. A waiting run finishes on the version it started with
  tenant_id uuid not null, automation_id uuid not null, version_no integer not null, starts_on jsonb not null, steps jsonb not null, made_by uuid, made_by_agent boolean not null default false, tested_at timestamptz, made_at timestamptz not null default now(),
  primary key (tenant_id, automation_id, version_no), foreign key (tenant_id, automation_id) references app.automation (tenant_id, id)
);
create table app.automation_run (                      -- round counts how often automations have set each other off. The eleventh round is refused
  tenant_id uuid not null, id uuid not null default uuidv7(), automation_id uuid not null, version_no integer not null, record_type text, record_id uuid, status text not null default 'running' check (status in ('running', 'waiting', 'done', 'failed', 'stopped')),
  is_test boolean not null default false, round smallint not null default 1 check (round between 1 and 10), caused_by uuid, error text, started_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id), foreign key (tenant_id, automation_id, version_no) references app.automation_version (tenant_id, automation_id, version_no)
);
create table app.automation_step (
  tenant_id uuid not null, run_id uuid not null, n integer not null, step text not null, status text not null check (status in ('running', 'done', 'failed', 'skipped')), input jsonb, output jsonb, action_run_id uuid, at timestamptz not null default now(),
  primary key (tenant_id, run_id, n), foreign key (tenant_id, run_id) references app.automation_run (tenant_id, id)
);
