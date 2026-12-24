-- The only data kept outside a customer's home region: its name, and where its data lives.
-- This runs in a separate small database. The app of a region can't list it. It can only ask where one tenant lives.
create schema global;
create table global.tenant_directory (
  id uuid primary key,
  name text not null,
  home_region text not null check (home_region ~ '^[a-z]{2}(-[a-z0-9]+)*$'),
  created_at timestamptz not null default now()
);
create function global.region_of(tenant uuid) returns text language sql stable security definer set search_path = global
  as $$ select home_region from global.tenant_directory where id = tenant $$;
revoke all on function global.region_of(uuid) from public;
