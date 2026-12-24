-- Module: sales. Splits, quotas, forecast, scoring, routing, territories, sequences and playbooks.

create table app.deal_product (
  tenant_id uuid not null, id uuid not null default uuidv7(), deal_id uuid not null, product_id uuid not null, quantity numeric(18, 4) not null check (quantity > 0), amount numeric(18, 4) not null check (amount >= 0), per text not null default 'once' check (per in ('once', 'month', 'year', 'unit')),
  primary key (tenant_id, id), foreign key (tenant_id, deal_id) references app.deal (tenant_id, id), foreign key (tenant_id, product_id) references app.product (tenant_id, id)
);
create table app.deal_member (
  tenant_id uuid not null, deal_id uuid not null, user_id uuid not null, job text not null, access text not null default 'read' check (access in ('read', 'write')), primary key (tenant_id, deal_id, user_id),
  foreign key (tenant_id, deal_id) references app.deal (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.deal_split (                          -- the shares of kind 'revenue' add up to exactly 1, or there are none
  tenant_id uuid not null, deal_id uuid not null, user_id uuid not null, kind text not null default 'revenue' check (kind in ('revenue', 'extra')), share numeric(6, 5) not null check (share > 0 and share <= 1), primary key (tenant_id, deal_id, user_id, kind),
  foreign key (tenant_id, deal_id) references app.deal (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create function app.split_adds_up() returns trigger language plpgsql as $$
declare d uuid := coalesce(new.deal_id, old.deal_id); t uuid := coalesce(new.tenant_id, old.tenant_id); total numeric;
begin
  select sum(share) into total from app.deal_split where tenant_id = t and deal_id = d and kind = 'revenue';
  if total is not null and total <> 1 then raise exception 'the shares of this deal add up to %, not to 1', total; end if;
  return null;
end $$;
create constraint trigger split_adds_up after insert or update or delete on app.deal_split deferrable initially deferred for each row execute function app.split_adds_up();

create table app.quota (
  tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid not null, metric text not null, from_day date not null, to_day date not null, amount numeric(18, 4) not null check (amount >= 0), currency char(3),
  primary key (tenant_id, id), check (to_day > from_day), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.forecast (                            -- added_up comes from the deals, said is the person's own number. A new row each time, so the past stays
  tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid not null, from_day date not null, to_day date not null, kind text not null check (kind in ('commit', 'best case', 'pipeline')), added_up numeric(18, 4) not null, said numeric(18, 4), currency char(3) not null, rate_day date not null,
  note text, made_by_agent boolean not null default false, made_at timestamptz not null default now(), sent_at timestamptz,
  primary key (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.score_model (
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, version_no integer not null, factors jsonb not null, tested jsonb, is_live boolean not null default false, made_at timestamptz not null default now(), primary key (tenant_id, id)
);
create unique index one_live_model on app.score_model (tenant_id, object_type) where is_live;
create table app.record_score (                        -- a score never stands without its reasons
  tenant_id uuid not null, record_type text not null, record_id uuid not null, model_id uuid not null, score numeric(5, 2) not null check (score between 0 and 100), reasons jsonb not null check (jsonb_array_length(reasons) > 0), made_at timestamptz not null default now(),
  primary key (tenant_id, record_type, record_id), foreign key (tenant_id, model_id) references app.score_model (tenant_id, id)
);
create table app.routing_rule (
  tenant_id uuid not null, id uuid not null default uuidv7(), object_type text not null, place integer not null, when_true jsonb not null, give_to_kind text not null check (give_to_kind in ('user', 'team', 'territory')), give_to uuid not null, answer_minutes integer check (answer_minutes > 0), is_on boolean not null default true, primary key (tenant_id, id)
);
create table app.assignment (
  tenant_id uuid not null, id uuid not null default uuidv7(), record_type text not null, record_id uuid not null, user_id uuid not null, rule_id uuid, given_at timestamptz not null default now(), answer_by timestamptz, answered_at timestamptz, moved_on_at timestamptz,
  primary key (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id), foreign key (tenant_id, rule_id) references app.routing_rule (tenant_id, id)
);
create index on app.assignment (tenant_id, answer_by) where answered_at is null and moved_on_at is null;

create table app.territory_plan (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, status text not null default 'draft' check (status in ('draft', 'live', 'old')), starts_on date not null, made_by uuid, primary key (tenant_id, id));
create unique index one_live_plan on app.territory_plan (tenant_id) where status = 'live';
create table app.territory (
  tenant_id uuid not null, id uuid not null default uuidv7(), plan_id uuid not null, parent_id uuid, name text not null, when_true jsonb not null,
  primary key (tenant_id, id), foreign key (tenant_id, plan_id) references app.territory_plan (tenant_id, id), foreign key (tenant_id, parent_id) references app.territory (tenant_id, id)
);
create table app.territory_member (
  tenant_id uuid not null, territory_id uuid not null, user_id uuid not null, job text not null default 'owner', primary key (tenant_id, territory_id, user_id),
  foreign key (tenant_id, territory_id) references app.territory (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.account_territory (
  tenant_id uuid not null, account_id uuid not null, territory_id uuid not null, from_day date not null, to_day date, primary key (tenant_id, account_id, territory_id, from_day),
  foreign key (tenant_id, account_id) references app.account (tenant_id, id), foreign key (tenant_id, territory_id) references app.territory (tenant_id, id)
);
create table app.territory_move (                      -- the preview: every account that would move, before anything moves
  tenant_id uuid not null, plan_id uuid not null, account_id uuid not null, from_owner uuid, to_owner uuid, open_deals integer not null, closed_deals_that_stay integer not null, applied_at timestamptz, primary key (tenant_id, plan_id, account_id),
  foreign key (tenant_id, plan_id) references app.territory_plan (tenant_id, id), foreign key (tenant_id, account_id) references app.account (tenant_id, id),
  foreign key (tenant_id, from_owner) references app.app_user (tenant_id, id), foreign key (tenant_id, to_owner) references app.app_user (tenant_id, id)
);

create table app.sequence (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, version_no integer not null default 1, send_hours jsonb not null, most_a_day integer not null default 50 check (most_a_day > 0), is_on boolean not null default false, primary key (tenant_id, id));
create table app.sequence_step (
  tenant_id uuid not null, sequence_id uuid not null, version_no integer not null, n integer not null, kind text not null check (kind in ('email', 'call', 'task', 'message')), wait_days integer not null default 0 check (wait_days >= 0), template_id uuid,
  primary key (tenant_id, sequence_id, version_no, n), foreign key (tenant_id, sequence_id) references app.sequence (tenant_id, id), foreign key (tenant_id, template_id) references app.template (tenant_id, id)
);
create table app.sequence_person (
  tenant_id uuid not null, id uuid not null default uuidv7(), sequence_id uuid not null, version_no integer not null, person_type text not null check (person_type in ('lead', 'contact')), person_id uuid not null, sender_id uuid not null, next_step integer not null default 1, next_at timestamptz,
  status text not null default 'running' check (status in ('running', 'answered', 'finished', 'stopped', 'bounced', 'unsubscribed')), ended_at timestamptz,
  primary key (tenant_id, id), check ((status = 'running') = (ended_at is null)), foreign key (tenant_id, sequence_id) references app.sequence (tenant_id, id), foreign key (tenant_id, sender_id) references app.app_user (tenant_id, id)
);
create unique index one_run_for_each_person on app.sequence_person (tenant_id, sequence_id, person_id) where status = 'running';
create index on app.sequence_person (tenant_id, next_at) where status = 'running';
create table app.playbook (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, when_true jsonb not null, is_on boolean not null default true, primary key (tenant_id, id));
create table app.playbook_step (tenant_id uuid not null, playbook_id uuid not null, n integer not null, title text not null, done_when jsonb not null, help text, primary key (tenant_id, playbook_id, n), foreign key (tenant_id, playbook_id) references app.playbook (tenant_id, id));
create table app.deal_playbook (
  tenant_id uuid not null, deal_id uuid not null, playbook_id uuid not null, step_n integer not null default 1, since timestamptz not null default now(), primary key (tenant_id, deal_id),
  foreign key (tenant_id, deal_id) references app.deal (tenant_id, id), foreign key (tenant_id, playbook_id) references app.playbook (tenant_id, id)
);
