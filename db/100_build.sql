-- What the running product needs on top of the design. The files with lower numbers are the design itself, and this one came while it was built.
-- Modules here: core (long jobs, listeners that try again), access (the secret of a session).

-- ---------- core ----------
-- One row for each long job. The cursor is saved in the same transaction as the work of one part, so a worker that is killed goes on exactly where it was.
create table app.job (
  tenant_id uuid not null, id uuid not null default uuidv7(), kind text not null, for_user_id uuid, action_run_id uuid, record_type text, record_id uuid,
  input jsonb not null default '{}', cursor jsonb not null default '{}', state text not null default 'waiting' check (state in ('waiting', 'running', 'paused', 'done', 'failed')),
  done bigint not null default 0, total bigint, problems jsonb not null default '[]', result jsonb, file_id uuid, error text,
  tries smallint not null default 0, next_at timestamptz not null default now(), locked_until timestamptz, made_at timestamptz not null default now(), started_at timestamptz, ended_at timestamptz,
  primary key (tenant_id, id), check ((state in ('done', 'failed')) = (ended_at is not null)),
  foreign key (tenant_id, action_run_id) references app.action_run (tenant_id, id)       -- for_user_id has no key, because people belong to a module above
);
create index on app.job (tenant_id, next_at) where state in ('waiting', 'running');
-- A listener that failed. A row disappears when the event got through. After three days it stays with gave_up_at, and an admin sees it.
create table app.listener_try (
  tenant_id uuid not null, consumer text not null, event_id uuid not null, topic text not null, record_id uuid, tries smallint not null default 1, next_at timestamptz not null, error text not null, first_at timestamptz not null default now(), gave_up_at timestamptz,
  primary key (tenant_id, consumer, event_id), foreign key (tenant_id, event_id) references app.outbox (tenant_id, id)
);
create index on app.listener_try (tenant_id, next_at) where gave_up_at is null;
-- Work that comes back by the clock, such as looking at service targets. The row is also the lock: whoever holds it until locked_until does the work.
create table app.duty (
  tenant_id uuid not null, name text not null, next_at timestamptz not null default now(), locked_until timestamptz, done_at timestamptz, tries smallint not null default 0, error text,
  primary key (tenant_id, name)
);

-- ---------- access ----------
-- The browser holds the number of the session and a secret. Only the fingerprint of the secret is stored here.
alter table app.user_session add column secret_hash text, add column via text not null default 'web' check (via in ('web', 'phone', 'portal')), add column has_passkey boolean not null default false;

-- ---------- the same protection as for every other table ----------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'app' and tablename not in (select tablename from pg_policies where schemaname = 'app') loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy own_tenant on app.%I using (tenant_id = app.tenant()) with check (tenant_id = app.tenant())', t);
    execute format('grant select, insert, update, delete on app.%I to crm_app, crm_mover', t);
  end loop;
end $$;
do $$
declare k record; l record;
begin
  for k in select c.conrelid::regclass as t, c.conname from pg_constraint c join pg_class r on r.oid = c.conrelid where c.contype = 'f' and c.connamespace = 'app'::regnamespace and c.conparentid = 0 and not c.condeferrable loop
    execute format('alter table %s alter constraint %I deferrable initially immediate', k.t, k.conname);
  end loop;
  for l in select distinct * from app.links_without_index() loop
    execute format('create index on %s (%s)', l.table_name, (select string_agg(quote_ident(c), ', ') from unnest(l.columns) c));
  end loop;
end $$;

-- ---------- for the people who run the product ----------
-- A worker has to know which customers this database holds, because without a customer every table looks empty to it. The list holds numbers and nothing else.
create schema ops;
grant usage on schema ops to crm_app, crm_mover;
create table ops.tenant_here (tenant_id uuid primary key, since timestamptz not null default now(), gone_at timestamptz);
grant select, insert, update on ops.tenant_here to crm_app, crm_mover;
