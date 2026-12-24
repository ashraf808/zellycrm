-- Module: objects. Kinds of record, fields, forms, views, files, history and search. Standard and custom objects share all of it.
create extension if not exists pg_trgm;

create table app.object_type (
  tenant_id uuid not null, name text not null check (name ~ '^[a-z][a-z0-9_]{1,40}$'), label text not null, label_many text not null, is_standard boolean not null default false, number_format text,
  made_by uuid, made_at timestamptz not null default now(), primary key (tenant_id, name)
);
create table app.field_def (
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, name text not null check (name ~ '^[a-z][a-z0-9_]{0,40}$'), label text not null,
  kind text not null check (kind in ('text', 'long text', 'number', 'money', 'date', 'time', 'yes or no', 'choice', 'choices', 'link', 'email', 'phone', 'web address', 'formula', 'roll-up')),
  settings jsonb not null default '{}', is_needed boolean not null default false, is_unique boolean not null default false, can_filter boolean not null default false, keeps_history boolean not null default false, holds_personal_data boolean not null default false,
  help text, place integer not null default 0, deleted_at timestamptz,
  primary key (tenant_id, id), unique (tenant_id, object_type, name), foreign key (tenant_id, object_type) references app.object_type (tenant_id, name)
);
create table app.layout (
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, name text not null, for_roles uuid[] not null default '{}', sections jsonb not null,
  primary key (tenant_id, id), foreign key (tenant_id, object_type) references app.object_type (tenant_id, name)
);
create table app.validation_rule (
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, name text not null, must_be_true jsonb not null, message text not null, is_on boolean not null default true,
  primary key (tenant_id, id), foreign key (tenant_id, object_type) references app.object_type (tenant_id, name)
);
create table app.custom_record (                       -- all custom objects of all tenants, split over 16 parts by tenant
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, name text not null, owner_id uuid,
  custom jsonb not null default '{}', version integer not null default 1,
  created_at timestamptz not null default now(), created_by uuid, changed_at timestamptz not null default now(), changed_by uuid, deleted_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, object_type) references app.object_type (tenant_id, name), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
) partition by hash (tenant_id);
do $$ begin for i in 0..15 loop execute format('create table app.custom_record_%s partition of app.custom_record for values with (modulus 16, remainder %s)', i, i); end loop; end $$;
create index on app.custom_record (tenant_id, object_type, changed_at desc);
-- The values of fields that are marked filterable, one row for each. A new field needs no new index.
-- float8 and not numeric: under row-level security PostgreSQL uses an index only for comparisons that are marked leakproof.
create table app.field_value (
  tenant_id uuid not null, field_id uuid not null, record_id uuid not null, as_text text, as_number double precision, as_time timestamptz,
  primary key (tenant_id, field_id, record_id), check (num_nonnulls(as_text, as_number, as_time) = 1), foreign key (tenant_id, field_id) references app.field_def (tenant_id, id)
);
create index on app.field_value (tenant_id, field_id, as_text, record_id) where as_text is not null;
create index on app.field_value (tenant_id, field_id, as_number, record_id) where as_number is not null;
create index on app.field_value (tenant_id, field_id, as_time, record_id) where as_time is not null;
create table app.unique_value (tenant_id uuid not null, field_id uuid not null, value text not null, record_id uuid not null, primary key (tenant_id, field_id, value), unique (tenant_id, field_id, record_id), foreign key (tenant_id, field_id) references app.field_def (tenant_id, id));
create table app.saved_view (
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, name text not null, owner_id uuid not null, shared_with uuid[] not null default '{}', filter jsonb not null default '{}', columns text[] not null, sort jsonb not null default '[]',
  primary key (tenant_id, id), foreign key (tenant_id, object_type) references app.object_type (tenant_id, name), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.used_by (                             -- "this report uses that field". A field with a row here can't be deleted
  tenant_id uuid not null, used_kind text not null, used_id text not null, by_kind text not null, by_id uuid not null, by_name text not null,
  primary key (tenant_id, used_kind, used_id, by_kind, by_id)
);
create table app.field_change (                        -- history of the fields that an admin marked
  tenant_id uuid not null, id uuid not null default uuidv7(), record_type text not null, record_id uuid not null, field text not null, was jsonb, is_now jsonb,
  by_kind text not null check (by_kind in ('person', 'agent', 'system')), by_id uuid, action_run_id uuid, primary key (tenant_id, id)
);
create index on app.field_change (tenant_id, record_type, record_id, id desc);
create table app.file (                                -- the bytes are in the file store of the tenant's region
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, media_type text not null, bytes bigint not null check (bytes >= 0), sha256 text not null, store_key text not null,
  scan text not null default 'waiting' check (scan in ('waiting', 'clean', 'infected')), made_by uuid, made_at timestamptz not null default now(), deleted_at timestamptz, primary key (tenant_id, id)
);
create table app.file_link (tenant_id uuid not null, file_id uuid not null, record_type text not null, record_id uuid not null, primary key (tenant_id, file_id, record_type, record_id), foreign key (tenant_id, file_id) references app.file (tenant_id, id));
create table app.search_entry (                        -- one row for each record that can be found
  tenant_id uuid not null, record_type text not null, record_id uuid not null, owner_id uuid, title text not null, words tsvector not null, changed_at timestamptz not null, primary key (tenant_id, record_type, record_id)
);
create index on app.search_entry using gin (words);
create index on app.search_entry using gin (title gin_trgm_ops);
