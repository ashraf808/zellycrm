-- Runs last. It gives every table the same protection, and lists what still breaks a rule.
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
-- History can only grow, and nobody moves an account out of the group that stays without.
revoke update, delete on app.field_change, app.forgotten_person, app.agent_test_run, app.migration_check, app.account_without from crm_app;
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'app' loop execute format('grant select, insert, update, delete on app.%I to crm_mover', t); end loop; end $$;
revoke update, delete on app.audit_entry, app.audit_seal from crm_mover;

-- One tenant is copied out and in for a restore, a move to its own database, a sandbox and a full export.
-- Links are checked at the end of that transaction, so the order of the tables doesn't matter.
do $$
declare k record;
begin
  for k in select c.conrelid::regclass as t, c.conname from pg_constraint c join pg_class r on r.oid = c.conrelid where c.contype = 'f' and c.connamespace = 'app'::regnamespace and c.conparentid = 0 and not c.condeferrable loop
    execute format('alter table %s alter constraint %I deferrable initially immediate', k.t, k.conname);
  end loop;
end $$;

-- An index for every link that has none, because deleting a record looks for the rows that point at it.
create function app.links_without_index() returns table (table_name text, columns text[]) language sql stable as $$
  select c.conrelid::regclass::text, array(select a.attname::text from unnest(c.conkey) with ordinality x(n, i) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = x.n order by x.i)
  from pg_constraint c where c.contype = 'f' and c.connamespace = 'app'::regnamespace and c.conparentid = 0
    and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indpred is null and (select array_agg(k order by k) from unnest((i.indkey::int2[])[0:cardinality(c.conkey) - 1]) k) = (select array_agg(k order by k) from unnest(c.conkey) k))
$$;
do $$
declare l record;
begin
  for l in select distinct * from app.links_without_index() loop
    execute format('create index on %s (%s)', l.table_name, (select string_agg(quote_ident(c), ', ') from unnest(l.columns) c));
  end loop;
end $$;

-- ---------- lists ----------
-- Measured with 10 million contacts of one tenant, see docs/reports/database.md. A viewer with few owners starts from the owners, a viewer with many starts from the order.
do $$
declare t text;
begin
  foreach t in array array['account', 'contact', 'lead', 'deal', 'support_case', 'quote', 'contract'] loop
    if exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = t and column_name = 'owner_id') then
      execute format('drop index if exists app.%I', t || '_tenant_id_owner_id_idx');
      execute format('create index %I on app.%I (tenant_id, owner_id, changed_at desc, id) include (deleted_at)', t || '_by_owner', t);
    end if;
    execute format('create index %I on app.%I (tenant_id, changed_at desc, id) where deleted_at is null', t || '_newest', t);
  end loop;
end $$;
create index account_by_name on app.account (tenant_id, name, id) where deleted_at is null;
create index contact_by_name on app.contact (tenant_id, name, id) where deleted_at is null;
create index on app.activity_link (tenant_id, record_type, record_id, activity_id);

-- ---------- search ----------
-- With the lock on, PostgreSQL uses an index only for comparisons that are marked leakproof. Text search is not, so a plain search reads every title.
-- This function is the only code that runs as crm_search. That role has its own policy on two tables, and the tenant is checked inside.
do $$ begin create role crm_search nologin nosuperuser nobypassrls; exception when duplicate_object then null; end $$;   -- a role belongs to the whole server, so a second database finds it there
grant usage on schema app to crm_search;
grant select on app.search_entry, app.record_access to crm_search;
create policy search_reads on app.search_entry for select to crm_search using (true);
create policy search_reads on app.record_access for select to crm_search using (true);
create index search_by_owner on app.search_entry (tenant_id, owner_id) include (title, record_type, record_id);
create index search_by_start on app.search_entry (tenant_id, lower(title) text_pattern_ops);
create function app.search(find text, owners uuid[], sees_all boolean, most integer) returns table (record_type text, record_id uuid, title text)
  language plpgsql stable security definer set search_path = pg_catalog, public, app as $$
declare n integer := 0; pattern text := replace(replace(replace(find, '\', '\\'), '%', '\%'), '_', '\_');
begin
  if not sees_all and cardinality(owners) <= 100 then                          -- few owners: start from their records
    return query select s.record_type, s.record_id, s.title from app.search_entry s where s.tenant_id = app.tenant() and s.owner_id = any (owners) and s.title ilike '%' || pattern || '%'
      union select s.record_type, s.record_id, s.title from app.record_access a join app.search_entry s on s.tenant_id = a.tenant_id and s.record_type = a.record_type and s.record_id = a.record_id
        where a.tenant_id = app.tenant() and a.group_id = any (owners) and s.title ilike '%' || pattern || '%' limit most;
    return;
  end if;
  return query select s.record_type, s.record_id, s.title from app.search_entry s where s.tenant_id = app.tenant() and lower(s.title) like lower(pattern) || '%'      -- titles that begin with it
    and (sees_all or s.owner_id = any (owners) or exists (select 1 from app.record_access a where a.tenant_id = s.tenant_id and a.record_type = s.record_type and a.record_id = s.record_id and a.group_id = any (owners))) limit most;
  get diagnostics n = row_count;
  if n >= most then return; end if;
  return query select s.record_type, s.record_id, s.title from app.search_entry s where s.tenant_id = app.tenant() and s.title ilike '%' || pattern || '%' and lower(s.title) not like lower(pattern) || '%'
    and (sees_all or s.owner_id = any (owners) or exists (select 1 from app.record_access a where a.tenant_id = s.tenant_id and a.record_type = s.record_type and a.record_id = s.record_id and a.group_id = any (owners))) limit most - n;
end $$;
revoke all on function app.search from public;
grant create on schema app to crm_search;
alter function app.search owner to crm_search;
revoke create on schema app from crm_search;
grant execute on function app.search to crm_app;

-- The list of what breaks a rule, now with the one exception above and with a look at every function that runs with another role's rights.
create or replace function app.unsafe_tables() returns table (table_name text, problem text) language sql stable as $$
  with t as (select c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind in ('r', 'p')),
  tid as (select attrelid, attnum from pg_attribute where attname = 'tenant_id' and not attisdropped),
  extra as (select p.polrelid, p.polname from pg_policy p join t on t.oid = p.polrelid where t.relname in ('search_entry', 'record_access') and p.polname = 'search_reads' and p.polcmd = 'r' and p.polroles = array['crm_search'::regrole::oid])
  select relname::text, 'no tenant_id' from t where not exists (select 1 from tid where attrelid = t.oid)
  union all select relname::text, 'row-level security is off or not forced' from t where not (relrowsecurity and relforcerowsecurity)
  union all select relname::text, 'no policy, or a policy that is not the tenant rule' from t
    where not exists (select 1 from pg_policy where polrelid = t.oid and polname = 'own_tenant')
       or exists (select 1 from pg_policy p where polrelid = t.oid and not exists (select 1 from extra e where e.polrelid = p.polrelid and e.polname = p.polname)
                  and (pg_get_expr(polqual, polrelid) is distinct from '(tenant_id = app.tenant())' or pg_get_expr(polwithcheck, polrelid) is distinct from '(tenant_id = app.tenant())'))
  union all select relname::text, 'the key ' || k.conname || ' does not include tenant_id' from t join pg_constraint k on k.conrelid = t.oid and k.contype in ('p', 'u', 'f')
    where not exists (select 1 from tid where attrelid = t.oid and attnum = any (k.conkey))
  union all select p.proname::text, 'runs with the rights of ' || r.rolname || ', and is not on the list or never asks for the tenant' from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_roles r on r.oid = p.proowner
    where n.nspname = 'app' and p.prosecdef and not (p.proname = 'search' and r.rolname = 'crm_search' and p.prosrc like '%app.tenant()%')
$$;
