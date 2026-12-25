-- What the design of the service module left open. The tables themselves stand in 070_service.sql.

-- ---------- tenants: the name in the address of a customer's public pages ----------
-- A help centre, a form or a booking page stands at /brightwell/... One name belongs to one customer in this region. The app can ask for one name, and it can't read the list.
create table ops.public_name (name text primary key check (name ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'), tenant_id uuid not null, claimed_at timestamptz not null default clock_timestamp());
create index on ops.public_name (tenant_id, claimed_at);
create function ops.claim_name(wanted text) returns boolean language plpgsql security definer set search_path = pg_catalog, ops, app as $$
begin
  insert into ops.public_name (name, tenant_id) values (wanted, app.tenant()) on conflict (name) do nothing;
  return exists (select 1 from ops.public_name n where n.name = wanted and n.tenant_id = app.tenant());
end $$;
create function ops.drop_names() returns void language sql security definer set search_path = pg_catalog, ops, app as $$ delete from ops.public_name where tenant_id = app.tenant() $$;
create function ops.my_name() returns text language sql stable security definer set search_path = pg_catalog, ops, app as $$ select n.name from ops.public_name n where n.tenant_id = app.tenant() order by n.claimed_at, n.name limit 1 $$;
create function ops.whose_name(asked text) returns uuid language sql stable security definer set search_path = pg_catalog, ops as $$ select n.tenant_id from ops.public_name n join ops.tenant_here t on t.tenant_id = n.tenant_id and t.gone_at is null where n.name = lower(asked) $$;
revoke all on function ops.claim_name(text), ops.drop_names(), ops.my_name(), ops.whose_name(text) from public;
grant execute on function ops.claim_name(text), ops.drop_names(), ops.my_name(), ops.whose_name(text) to crm_app;

-- Who may sign in to a portal, as fingerprints like those in ops.person_here. When the last customer lets go of an address, its account at the identity server goes as well.
create table ops.portal_here (tenant_id uuid not null, portal_user_id uuid not null, address_hash bytea not null, primary key (tenant_id, portal_user_id));
create index on ops.portal_here (address_hash);
create function ops.keep_portal_here() returns trigger language plpgsql security definer set search_path = pg_catalog, ops as $$
begin
  if tg_op = 'DELETE' then delete from ops.portal_here where tenant_id = old.tenant_id and portal_user_id = old.id; return null; end if;
  insert into ops.portal_here (tenant_id, portal_user_id, address_hash) values (new.tenant_id, new.id, sha256(convert_to(lower(new.email), 'UTF8'))) on conflict (tenant_id, portal_user_id) do update set address_hash = excluded.address_hash;
  return null;
end $$;
create trigger keep_portal_here after insert or delete or update of email on app.portal_user for each row execute function ops.keep_portal_here();
create function ops.is_known(address text) returns boolean language sql stable security definer set search_path = pg_catalog, ops
  as $$ select exists (select 1 from ops.person_here p where p.address_hash = sha256(convert_to(lower(address), 'UTF8'))) or exists (select 1 from ops.portal_here p where p.address_hash = sha256(convert_to(lower(address), 'UTF8'))) $$;
revoke all on function ops.keep_portal_here(), ops.is_known(text) from public;
grant execute on function ops.keep_portal_here() to crm_app, crm_mover;
grant execute on function ops.is_known(text) to crm_app;

-- ---------- cases ----------
-- Nothing of the set-up is deleted while old cases still point at it. It is switched off.
alter table app.service_target add column is_on boolean not null default true;
alter table app.queue add column is_on boolean not null default true;
alter table app.macro add column is_on boolean not null default true;
-- Whatever comes in here opens a case in this queue. since: older messages, which a new connection reads as well, open none.
create table app.queue_source (
  tenant_id uuid not null, source_type text not null check (source_type in ('mailbox', 'channel_account')), source_id uuid not null, queue_id uuid not null, since timestamptz not null default now(),
  primary key (tenant_id, source_type, source_id), foreign key (tenant_id, queue_id) references app.queue (tenant_id, id)
);
-- from_*: somebody who isn't in the CRM. escalated_at: it was moved up. answer_draft: an answer that a macro or the agent has prepared, and that nobody has sent yet.
alter table app.support_case add column from_address text check (from_address = lower(from_address)), add column from_name text, add column escalated_at timestamptz, add column answer_draft text;
create index support_case_waiting on app.support_case (tenant_id, queue_id, opened_at) where owner_id is null and status in ('new', 'open') and deleted_at is null;
create index support_case_load on app.support_case (tenant_id, owner_id) where status in ('new', 'open') and deleted_at is null;
create index support_case_last on app.support_case (tenant_id, owner_id, opened_at desc) where owner_id is not null;
create index support_case_stranger on app.support_case (tenant_id, from_address) where from_address is not null and contact_id is null;
create index support_case_solved on app.support_case (tenant_id, solved_at) where status = 'solved';
-- warn_at is the moment of the warning, worked out in working hours like due_at. told_at: somebody was told that the time is over. missed_at only says that it is.
alter table app.case_clock add column warn_at timestamptz, add column warned_at timestamptz, add column told_at timestamptz;
create index case_clock_warn on app.case_clock (tenant_id, warn_at) where met_at is null and warned_at is null and running_since is not null;
create index case_clock_over on app.case_clock (tenant_id, due_at) where met_at is null and told_at is null and running_since is not null;
-- Which set of targets this contract promises, such as "Gold". Without one, the first set counts.
alter table app.contract add column service_level text;
-- An answer that a machine sent, such as "I am out of the office", never opens a case.
alter table app.mail_message add column is_automatic boolean not null default false, add column from_name text;

-- ---------- help articles: search in the language of the article ----------
create function app.words_config(language text) returns regconfig language sql immutable parallel safe set search_path = pg_catalog as $$
  select case split_part(lower(language), '-', 1)
    when 'ar' then 'arabic'::regconfig when 'hy' then 'armenian'::regconfig when 'eu' then 'basque'::regconfig when 'ca' then 'catalan'::regconfig when 'da' then 'danish'::regconfig when 'nl' then 'dutch'::regconfig
    when 'en' then 'english'::regconfig when 'fi' then 'finnish'::regconfig when 'fr' then 'french'::regconfig when 'de' then 'german'::regconfig when 'el' then 'greek'::regconfig when 'hi' then 'hindi'::regconfig
    when 'hu' then 'hungarian'::regconfig when 'id' then 'indonesian'::regconfig when 'ga' then 'irish'::regconfig when 'it' then 'italian'::regconfig when 'lt' then 'lithuanian'::regconfig when 'ne' then 'nepali'::regconfig
    when 'no' then 'norwegian'::regconfig when 'nb' then 'norwegian'::regconfig when 'pt' then 'portuguese'::regconfig when 'ro' then 'romanian'::regconfig when 'ru' then 'russian'::regconfig when 'sr' then 'serbian'::regconfig
    when 'es' then 'spanish'::regconfig when 'sv' then 'swedish'::regconfig when 'ta' then 'tamil'::regconfig when 'tr' then 'turkish'::regconfig when 'yi' then 'yiddish'::regconfig else 'simple'::regconfig end $$;
-- Japanese, Chinese, Korean and Thai have no spaces between words that a computer could rely on, so every pair of letters counts as a word.
create function app.letter_pairs(t text) returns tsvector language sql immutable parallel safe set search_path = pg_catalog as $$
  select coalesce(array_to_tsvector(array_agg(distinct p)), ''::tsvector) from (select substr(x, i, 2) as p from regexp_replace(lower(t), '[[:space:][:punct:]、。「」・！？（）]+', ' ', 'g') x, generate_series(1, length(x) - 1) i) y where p !~ '[[:space:]]' $$;
create function app.article_words(language text, title text, body text) returns tsvector language sql immutable parallel safe set search_path = pg_catalog as $$
  select case when split_part(lower(language), '-', 1) in ('ja', 'zh', 'ko', 'th') then setweight(app.letter_pairs(title), 'A') || setweight(app.letter_pairs(left(body, 30000)), 'B')
    else setweight(to_tsvector(app.words_config(language), title), 'A') || setweight(to_tsvector(app.words_config(language), left(body, 200000)), 'B') end $$;
alter table app.article_version add column words tsvector;
create function app.keep_article_words() returns trigger language plpgsql set search_path = pg_catalog as $$ begin new.words := app.article_words(new.language, new.title, new.body); return new; end $$;
create trigger article_version_words before insert or update on app.article_version for each row execute function app.keep_article_words();
create index article_version_words on app.article_version using gin (words);
-- Lists and links show what an article is called: the title of the version that is live, else of the newest one.
alter table app.article add column title text not null default '';

-- ---------- the same protection for the new table as for all the others ----------
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'app' and tablename not in (select tablename from pg_policies where schemaname = 'app') loop
    execute format('alter table app.%I enable row level security', t); execute format('alter table app.%I force row level security', t);
    execute format('create policy own_tenant on app.%I using (tenant_id = app.tenant()) with check (tenant_id = app.tenant())', t);
    execute format('grant select, insert, update, delete on app.%I to crm_app, crm_mover', t);
  end loop; end $$;
do $$ declare k record; l record; begin
  for k in select c.conrelid::regclass as t, c.conname from pg_constraint c join pg_class r on r.oid = c.conrelid where c.contype = 'f' and c.connamespace = 'app'::regnamespace and c.conparentid = 0 and not c.condeferrable loop
    execute format('alter table %s alter constraint %I deferrable initially immediate', k.t, k.conname); end loop;
  for l in select distinct * from app.links_without_index() loop
    execute format('create index on %s (%s)', l.table_name, (select string_agg(quote_ident(c), ', ') from unnest(l.columns) c)); end loop; end $$;
