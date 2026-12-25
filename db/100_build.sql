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
alter table app.user_session add column secret_hash text, add column via text not null default 'web' check (via in ('web', 'phone', 'portal')), add column has_passkey boolean not null default false,
  add column proved_at timestamptz not null default now(), add column provider_id uuid;                -- when this person last showed at the identity server who they are, and by which system of their company
-- A customer says which domains are theirs, and an entry in the DNS of each one proves it. Until then nobody is sent to their sign-in system.
alter table app.sign_in_provider add column proof text, add column proved_at timestamptz, add column looked_at timestamptz;

-- ---------- approvals ----------
-- A no without its reason teaches nobody anything. The hours say when somebody is reminded and when the manager gets the question.
alter table app.approval add column note text;
alter table app.approval_request add column note text;
alter table app.approval_step add column remind_hours integer not null default 24 check (remind_hours > 0), add column escalate_hours integer check (escalate_hours > 0), add column policy_id uuid,
  add foreign key (tenant_id, policy_id) references app.approval_policy (tenant_id, id);
create index on app.approval_step (tenant_id, approver_id) where status = 'waiting';
create index on app.approval (tenant_id, approver_id) where status = 'waiting';
create index on app.approval_request (tenant_id, record_type, record_id, id desc);

-- ---------- records ----------
-- The rules of a country decide whether somebody may be written to, so a lead needs its country and its phone as much as a person does.
alter table app.lead add column phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'), add column phone_as_typed text, add column country char(2);

-- ---------- sales ----------
-- A forecast adds deals up by how sure they are. The stage says it for most of them, and the owner may say it for one deal.
alter table app.stage add column forecast text not null default 'pipeline' check (forecast in ('commit', 'best case', 'pipeline', 'left out')), add column chance numeric(5, 4) check (chance between 0 and 1),
  add column retired_at timestamptz;                   -- an old stage stays for the history of its deals
alter table app.pipeline add column won_on_signature boolean not null default true;
alter table app.deal add column forecast text check (forecast in ('commit', 'best case', 'pipeline', 'left out'));
create index deal_by_close on app.deal (tenant_id, close_date) where deleted_at is null;
create index deal_closed_on on app.deal (tenant_id, closed_on) where closed_on is not null;
-- Open deals stand in every picture. A closed one stands once, on the day after it closed, and counts from then on.
alter table app.pipeline_snapshot alter column rate drop not null, add column close_date date, add column closed_on date, add column forecast text, add column pipeline_id uuid, add column splits jsonb not null default '[]';
create index pipeline_snapshot_by_deal on app.pipeline_snapshot (tenant_id, deal_id, taken_on);
alter table app.forecast add column adjusted_by uuid, add column adjusts_id uuid;
alter table app.routing_rule add column skill_id uuid;
create index assignment_waiting on app.assignment (tenant_id, answer_by) where answered_at is null and moved_on_at is null;
create index assignment_by_record on app.assignment (tenant_id, record_type, record_id);
alter table app.sequence_step add column words text;
alter table app.sequence_person add column started_at timestamptz not null default now(), add column activity_id uuid, add column last_sent_at timestamptz, add column why text;
create index sequence_person_by_person on app.sequence_person (tenant_id, person_id) where status = 'running';

-- ---------- messages ----------
-- A lawyer has looked at this line. Until then an AI voice stays off in that country, whatever a source says.
alter table ref.country_rule add column cleared_on date;
-- The calendar of a person says when they work. A page for bookings has hours of its own.
alter table app.mailbox add column time_zone text not null default 'UTC', add column error text, add column looked_at timestamptz, add column meetings_cursor text,
  add column open_hours jsonb not null default '{"mon": [["09:00", "17:00"]], "tue": [["09:00", "17:00"]], "wed": [["09:00", "17:00"]], "thu": [["09:00", "17:00"]], "fri": [["09:00", "17:00"]]}';
-- A shared inbox gives each conversation to one person.
alter table app.mail_thread add column mailbox_id uuid, add column owner_id uuid, add foreign key (tenant_id, mailbox_id) references app.mailbox (tenant_id, id), add foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id);
-- Who sends it, whether an agent wrote it, and when it may go at the earliest.
alter table app.outbound add column by_user_id uuid, add column by_agent boolean not null default false, add column send_after timestamptz, add column tries smallint not null default 0, add foreign key (tenant_id, by_user_id) references app.app_user (tenant_id, id);
create index on app.outbound (tenant_id, provider_id) where provider_id is not null;
create index on app.meeting (tenant_id, outside_id) where outside_id is not null;
alter table app.chat add column summary text, add column activity_id uuid, add foreign key (tenant_id, activity_id) references app.activity (tenant_id, id);
alter table app.chat_message add unique (tenant_id, provider_id);
-- A yes counts for exactly what somebody saw. So an entry counts its changes, and a draft that was edited after the yes doesn't go out.
alter table app.activity add column version integer not null default 1, add column created_by uuid, add column changed_at timestamptz not null default now(), add column changed_by uuid;

-- ---------- quotes, contracts and renewals ----------
-- The sums of the version that counts now stand on the quote itself, so that lists, discount rules and approvals can look at them. The version holds the whole offer.
alter table app.quote add column currency char(3), add column net_total numeric(18, 4), add column discount numeric(6, 5), add column margin numeric(12, 5), add column months integer, add column starts_on date, add column contract_id uuid,
  add column prices_changed boolean not null default false, add column why text, add foreign key (tenant_id, contract_id) references app.contract (tenant_id, id);
create index quote_by_deal on app.quote (tenant_id, deal_id);
create index quote_by_account on app.quote (tenant_id, account_id);
create index contract_by_account on app.contract (tenant_id, account_id);
create index contract_by_end on app.contract (tenant_id, to_day) where status = 'active';
create index subscription_by_contract on app.subscription (tenant_id, contract_id);
create index revenue_change_by_day on app.revenue_change (tenant_id, day);
create index signature_by_quote on app.signature (tenant_id, quote_id);
create index signature_by_outside on app.signature (tenant_id, outside_id) where outside_id is not null;
alter table app.quote_version add column price_book_id uuid, add foreign key (tenant_id, price_book_id) references app.price_book (tenant_id, id);
-- A reduction takes seats away from a running contract, so its sum counts down.
alter table app.quote_line add column is_less boolean not null default false;
-- waiting: the offer is closed, and the signature service doesn't have it yet.
alter table app.signature drop constraint signature_status_check, add constraint signature_status_check check (status in ('waiting', 'sent', 'seen', 'signed', 'refused', 'stopped')), add column problem text;
-- The PDF of a closed version is written once, right after it was closed. Everything else stays as it is.
create or replace function app.closed_version() returns trigger language plpgsql as $$
declare r record := coalesce(new, old);
begin
  if app.is_copying() then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and tg_table_name = 'quote_version' then
    if old.closed_at is null or (old.pdf_file_id is null and to_jsonb(new) - 'pdf_file_id' = to_jsonb(old) - 'pdf_file_id') then return new; end if;
    raise exception 'this version was sent, so it can''t change: make a new version';
  end if;
  if exists (select 1 from app.quote_version v where v.tenant_id = r.tenant_id and v.quote_id = r.quote_id and v.version_no = r.version_no and v.closed_at is not null) then
    raise exception 'this version was sent, so it can''t change: make a new version';
  end if;
  return coalesce(new, old);
end $$;
-- A contract that follows another one shares its recurring revenue, so a renewal isn't counted as lost and new again.
alter table app.contract add column follows_id uuid, add column term_months integer not null default 12 check (term_months > 0), add column ended_why text, add column days_asked integer not null default 120 check (days_asked between 1 and 720), add foreign key (tenant_id, follows_id) references app.contract (tenant_id, id);
alter table app.subscription add column a_month numeric(18, 4) not null default 0;
alter table app.renewal add column prepared_at timestamptz;
-- One row for each kind of number and each year. The row is locked while a number is taken, so no two quotes get the same one.
create table app.number_counter (tenant_id uuid not null, object_type text not null, period text not null, last bigint not null default 0, primary key (tenant_id, object_type, period));

-- The next time that a clock starts this automation. Empty for everything that waits for an event.
alter table app.automation add column next_at timestamptz;
create index automation_due on app.automation (tenant_id, next_at) where next_at is not null and is_on;
create index automation_run_newest on app.automation_run (tenant_id, automation_id, id desc);
create index automation_run_record on app.automation_run (tenant_id, record_id) where record_id is not null;
-- Runs that wait for an event, and the run behind an action. Both are asked for with every event.
create index automation_step_topic on app.automation_step (tenant_id, (output ->> 'topic')) where status = 'running';
create index automation_step_approval on app.automation_step (tenant_id, (output ->> 'approvalId')) where status = 'running';
create index automation_step_action on app.automation_step (tenant_id, action_run_id) where action_run_id is not null;
-- What the admin asked for, next to the steps that came out of it.
alter table app.automation_version add column words text;
-- A run that waits finishes on the version it started with, so a version never changes. Only the note that it was tried comes later.
create function app.fixed_automation() returns trigger language plpgsql as $$
begin
  if app.is_copying() or to_jsonb(new) - 'tested_at' = to_jsonb(old) - 'tested_at' then return new; end if;
  raise exception 'a version of an automation never changes: make a new one';
end $$;
create trigger fixed_automation before update on app.automation_version for each row execute function app.fixed_automation();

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

-- ---------- objects: search in words, and lists by the last change ----------
-- The search of the design looks at titles alone. This one takes the kinds, looks at all words, and says how well each record fits: 1 begins with it, 2 holds it, 3 holds all its words.
-- names_only is for people who may not see some fields: for them, only the part before the first dot counts, so nobody can find a person by a hidden email address.
create function app.search(find text, prefix_words text, kinds text[], groups uuid[], sees_all boolean, names_only boolean, most integer) returns table (record_type text, record_id uuid, title text, fit integer)
  language plpgsql stable security definer set search_path = pg_catalog, public, app set pg_trgm.word_similarity_threshold = 0.5 as $$
declare n integer := 0; low text := lower(btrim(find)); pattern text := replace(replace(replace(low, '\', '\\'), '%', '\%'), '_', '\_'); q tsquery := case when prefix_words = '' then null else to_tsquery('simple', prefix_words) end;
begin
  if low = '' then return; end if;
  if not sees_all and cardinality(groups) <= 200 then                           -- few owners: start from their records
    return query select m.record_type, m.record_id, m.title, min(case when lower(m.title) like pattern || '%' then 1 when m.title ilike '%' || pattern || '%' then 2 else 3 end)::integer from (
        select s.* from app.search_entry s where s.tenant_id = app.tenant() and s.owner_id = any (groups)
        union all select s.* from app.record_access a join app.search_entry s on s.tenant_id = a.tenant_id and s.record_type = a.record_type and s.record_id = a.record_id where a.tenant_id = app.tenant() and a.group_id = any (groups)) m
      where (kinds is null or m.record_type = any (kinds)) and (split_part(m.title, ' · ', 1) ilike '%' || pattern || '%' or (not names_only and (m.title ilike '%' || pattern || '%' or m.words @@ q)))
      group by 1, 2, 3 order by 4, 3 limit most;
    get diagnostics n = row_count;
    if n = 0 and length(low) >= 4 then                                          -- nothing fits, so it may be a typing mistake
      return query select m.record_type, m.record_id, m.title, 4 from (
          select s.* from app.search_entry s where s.tenant_id = app.tenant() and s.owner_id = any (groups)
          union select s.* from app.record_access a join app.search_entry s on s.tenant_id = a.tenant_id and s.record_type = a.record_type and s.record_id = a.record_id where a.tenant_id = app.tenant() and a.group_id = any (groups)) m
        where (kinds is null or m.record_type = any (kinds)) and word_similarity(low, lower(split_part(m.title, ' · ', 1))) >= 0.5 order by word_similarity(low, lower(split_part(m.title, ' · ', 1))) desc, 3 limit least(most, 20);
    end if;
    return;
  end if;
  return query select s.record_type, s.record_id, s.title, 1 from app.search_entry s where s.tenant_id = app.tenant() and lower(s.title) like pattern || '%' and (kinds is null or s.record_type = any (kinds))
    and (not names_only or split_part(s.title, ' · ', 1) ilike pattern || '%')
    and (sees_all or s.owner_id = any (groups) or exists (select 1 from app.record_access a where a.tenant_id = s.tenant_id and a.record_type = s.record_type and a.record_id = s.record_id and a.group_id = any (groups))) limit most;
  get diagnostics n = row_count;
  if n < most and length(low) >= 3 then
    return query select s.record_type, s.record_id, s.title, 2 from app.search_entry s where s.tenant_id = app.tenant() and s.title ilike '%' || pattern || '%' and lower(s.title) not like pattern || '%' and (kinds is null or s.record_type = any (kinds))
      and (not names_only or split_part(s.title, ' · ', 1) ilike '%' || pattern || '%')
      and (sees_all or s.owner_id = any (groups) or exists (select 1 from app.record_access a where a.tenant_id = s.tenant_id and a.record_type = s.record_type and a.record_id = s.record_id and a.group_id = any (groups))) limit most - n;
    get diagnostics n = row_count;
  end if;
  if n < most and q is not null and not names_only then
    return query select s.record_type, s.record_id, s.title, 3 from app.search_entry s where s.tenant_id = app.tenant() and s.words @@ q and s.title not ilike '%' || pattern || '%' and (kinds is null or s.record_type = any (kinds))
      and (sees_all or s.owner_id = any (groups) or exists (select 1 from app.record_access a where a.tenant_id = s.tenant_id and a.record_type = s.record_type and a.record_id = s.record_id and a.group_id = any (groups))) limit most - n;
    get diagnostics n = row_count;
  end if;
  if n = 0 and length(low) >= 4 then
    return query select s.record_type, s.record_id, s.title, 4 from app.search_entry s where s.tenant_id = app.tenant() and low <% s.title and word_similarity(low, lower(split_part(s.title, ' · ', 1))) >= 0.5 and (kinds is null or s.record_type = any (kinds))
      and (sees_all or s.owner_id = any (groups) or exists (select 1 from app.record_access a where a.tenant_id = s.tenant_id and a.record_type = s.record_type and a.record_id = s.record_id and a.group_id = any (groups))) order by word_similarity(low, lower(split_part(s.title, ' · ', 1))) desc, 3 limit least(most, 20);
  end if;
end $$;
revoke all on function app.search(text, text, text[], uuid[], boolean, boolean, integer) from public;
grant create on schema app to crm_search;
alter function app.search(text, text, text[], uuid[], boolean, boolean, integer) owner to crm_search;
revoke create on schema app from crm_search;
grant execute on function app.search(text, text, text[], uuid[], boolean, boolean, integer) to crm_app;
-- "Changed last" is the order that people open most often.
create index account_by_change on app.account (tenant_id, changed_at, id) where deleted_at is null;
create index contact_by_change on app.contact (tenant_id, changed_at, id) where deleted_at is null;
create index lead_by_change on app.lead (tenant_id, changed_at, id) where deleted_at is null;
create index deal_by_change on app.deal (tenant_id, changed_at, id) where deleted_at is null;
create index support_case_by_change on app.support_case (tenant_id, changed_at, id) where deleted_at is null;

-- ---------- for the people who run the product ----------
-- A worker has to know which customers this database holds, because without a customer every table looks empty to it. The list holds numbers and nothing else.
create schema if not exists ops;                       -- the list of finished migrations may have made it already
grant usage on schema ops to crm_app, crm_mover;
create table ops.tenant_here (tenant_id uuid primary key, since timestamptz not null default now(), gone_at timestamptz);
grant select, insert, update on ops.tenant_here to crm_app, crm_mover;

-- Somebody who signs in shows an address, and not the customer that they work for. This list answers that, inside one region, and only after the identity server has checked the person.
-- It holds a fingerprint of the address and never the address. The app can ask about one address, and it can't read the list.
create table ops.person_here (tenant_id uuid not null, user_id uuid not null, address_hash bytea not null, primary key (tenant_id, user_id));
create index on ops.person_here (address_hash);
create function ops.keep_person_here() returns trigger language plpgsql security definer set search_path = pg_catalog, ops as $$
begin
  if tg_op = 'DELETE' then delete from ops.person_here where tenant_id = old.tenant_id and user_id = old.id; return null; end if;
  if new.status = 'active' then
    insert into ops.person_here (tenant_id, user_id, address_hash) values (new.tenant_id, new.id, sha256(convert_to(lower(new.email), 'UTF8'))) on conflict (tenant_id, user_id) do update set address_hash = excluded.address_hash;
  else delete from ops.person_here where tenant_id = new.tenant_id and user_id = new.id; end if;
  return null;
end $$;
create trigger keep_person_here after insert or delete or update of email, status on app.app_user for each row execute function ops.keep_person_here();
create function ops.where_is(address text) returns table (tenant_id uuid, user_id uuid) language sql stable security definer set search_path = pg_catalog, ops
  as $$ select p.tenant_id, p.user_id from ops.person_here p join ops.tenant_here t on t.tenant_id = p.tenant_id and t.gone_at is null where p.address_hash = sha256(convert_to(lower(address), 'UTF8')) order by 1 $$;
-- One domain belongs to one customer. It stands here only after the proof.
create table ops.domain_here (domain text primary key, tenant_id uuid not null, provider_id uuid not null, since timestamptz not null default now());
create function ops.claim_domain(wanted text, tenant uuid, provider uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, ops as $$
begin
  insert into ops.domain_here (domain, tenant_id, provider_id) values (lower(wanted), tenant, provider) on conflict (domain) do update set provider_id = excluded.provider_id where domain_here.tenant_id = excluded.tenant_id;
  return found;
end $$;
create function ops.drop_domains(tenant uuid, provider uuid) returns void language sql security definer set search_path = pg_catalog, ops as $$ delete from ops.domain_here where tenant_id = tenant and provider_id = provider $$;
create function ops.provider_of(wanted text) returns table (tenant_id uuid, provider_id uuid) language sql stable security definer set search_path = pg_catalog, ops as $$ select d.tenant_id, d.provider_id from ops.domain_here d where d.domain = lower(wanted) $$;
revoke all on function ops.where_is(text), ops.claim_domain(text, uuid, uuid), ops.drop_domains(uuid, uuid), ops.provider_of(text), ops.keep_person_here() from public;
grant execute on function ops.where_is(text), ops.claim_domain(text, uuid, uuid), ops.drop_domains(uuid, uuid), ops.provider_of(text) to crm_app;
grant execute on function ops.keep_person_here() to crm_app, crm_mover;

-- Keys to other systems, for places that have no vault of their own. The main key of the region never stands in the database, so a copy of it opens nothing.
create table ops.sealed (name text primary key, box bytea not null, changed_at timestamptz not null default now());
grant select, insert, update, delete on ops.sealed to crm_app;
