-- Module: quotes. From the offer to the renewal.

create table app.discount_rule (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, when_true jsonb not null, highest_discount numeric(6, 5) not null check (highest_discount between 0 and 1), lowest_margin numeric(6, 5), policy_id uuid,
  primary key (tenant_id, id), foreign key (tenant_id, policy_id) references app.approval_policy (tenant_id, id)
);
create table app.quote (
  tenant_id uuid not null, id uuid not null default uuidv7(), number text not null, deal_id uuid not null, account_id uuid not null, status text not null default 'draft' check (status in ('draft', 'in approval', 'approved', 'sent', 'signed', 'withdrawn', 'ended')),
  version_no integer not null default 1, valid_until date,
  primary key (tenant_id, id), unique (tenant_id, number), foreign key (tenant_id, deal_id) references app.deal (tenant_id, id), foreign key (tenant_id, account_id) references app.account (tenant_id, id)
);
select app.as_record('quote');
alter table app.quote rename column version to edit_version;   -- version_no is the version that the customer sees
create table app.quote_version (                       -- closed_at is set when it is sent. After that, neither the version nor its lines can change
  tenant_id uuid not null, quote_id uuid not null, version_no integer not null, currency char(3) not null, months integer check (months > 0), starts_on date, list_total numeric(18, 4) not null default 0, discount_total numeric(18, 4) not null default 0, net_total numeric(18, 4) not null default 0, cost_total numeric(18, 4),
  terms_file_id uuid, pdf_file_id uuid, content_hash text, closed_at timestamptz, made_by uuid, made_at timestamptz not null default now(),
  primary key (tenant_id, quote_id, version_no), check (net_total = list_total - discount_total),
  foreign key (tenant_id, quote_id) references app.quote (tenant_id, id), foreign key (tenant_id, terms_file_id) references app.file (tenant_id, id), foreign key (tenant_id, pdf_file_id) references app.file (tenant_id, id)
);
create table app.quote_line (
  tenant_id uuid not null, quote_id uuid not null, version_no integer not null, n integer not null, product_id uuid not null, words text, quantity numeric(18, 4) not null check (quantity > 0), list_price numeric(18, 4) not null check (list_price >= 0), discount numeric(6, 5) not null default 0 check (discount between 0 and 1),
  per text not null check (per in ('once', 'month', 'year', 'unit')), from_day date, to_day date, net_total numeric(18, 4) not null check (net_total >= 0),
  primary key (tenant_id, quote_id, version_no, n), foreign key (tenant_id, quote_id, version_no) references app.quote_version (tenant_id, quote_id, version_no), foreign key (tenant_id, product_id) references app.product (tenant_id, id)
);
create function app.closed_version() returns trigger language plpgsql as $$
declare r record := coalesce(new, old);
begin
  if not app.is_copying() and exists (select 1 from app.quote_version v where v.tenant_id = r.tenant_id and v.quote_id = r.quote_id and v.version_no = r.version_no and v.closed_at is not null) then
    raise exception 'this version was sent, so it can''t change: make a new version';
  end if;
  return coalesce(new, old);
end $$;
create trigger closed_version before insert or update or delete on app.quote_line for each row execute function app.closed_version();
create trigger closed_version before update or delete on app.quote_version for each row execute function app.closed_version();
create table app.signature (
  tenant_id uuid not null, id uuid not null default uuidv7(), quote_id uuid not null, version_no integer not null, provider text not null, outside_id text, status text not null default 'sent' check (status in ('sent', 'seen', 'signed', 'refused', 'stopped')), signer_name text not null, signer_email text not null check (signer_email = lower(signer_email)),
  sent_at timestamptz not null default now(), ended_at timestamptz, file_id uuid,
  primary key (tenant_id, id), foreign key (tenant_id, quote_id, version_no) references app.quote_version (tenant_id, quote_id, version_no), foreign key (tenant_id, file_id) references app.file (tenant_id, id)
);
create function app.sign_only_what_is_open() returns trigger language plpgsql as $$
begin
  if not app.is_copying() and new.status = 'signed' and not exists (select 1 from app.quote q where q.tenant_id = new.tenant_id and q.id = new.quote_id and q.status = 'sent' and q.version_no = new.version_no and (q.valid_until is null or q.valid_until >= current_date)) then
    raise exception 'this offer was withdrawn, replaced or is out of date, so it can''t be signed';
  end if;
  return new;
end $$;
create trigger sign_only_what_is_open before insert or update on app.signature for each row execute function app.sign_only_what_is_open();

create table app.contract (
  tenant_id uuid not null, id uuid not null default uuidv7(), number text not null, account_id uuid not null, quote_id uuid, status text not null default 'draft' check (status in ('draft', 'active', 'ended', 'stopped')), from_day date not null, to_day date not null, renews text not null default 'by order' check (renews in ('by itself', 'by order', 'no')), notice_days integer not null default 60, currency char(3) not null, file_id uuid,
  primary key (tenant_id, id), unique (tenant_id, number), check (to_day > from_day),
  foreign key (tenant_id, account_id) references app.account (tenant_id, id), foreign key (tenant_id, quote_id) references app.quote (tenant_id, id), foreign key (tenant_id, file_id) references app.file (tenant_id, id)
);
select app.as_record('contract');
create table app.subscription (                        -- a change adds a row and never edits an old one, so every past day can be worked out again
  tenant_id uuid not null, id uuid not null default uuidv7(), contract_id uuid not null, product_id uuid not null, quantity numeric(18, 4) not null check (quantity <> 0), price numeric(18, 4) not null check (price >= 0), per text not null check (per in ('month', 'year', 'unit')), from_day date not null, to_day date not null,
  change text not null check (change in ('new', 'more', 'less', 'renewed')), quote_id uuid,
  primary key (tenant_id, id), check (to_day > from_day), check ((change = 'less') = (quantity < 0)),
  foreign key (tenant_id, contract_id) references app.contract (tenant_id, id), foreign key (tenant_id, product_id) references app.product (tenant_id, id), foreign key (tenant_id, quote_id) references app.quote (tenant_id, id)
);
create function app.ends_with_the_contract() returns trigger language plpgsql as $$
begin
  if not app.is_copying() and exists (select 1 from app.contract c where c.tenant_id = new.tenant_id and c.id = new.contract_id and (new.to_day <> c.to_day or new.from_day < c.from_day)) then
    raise exception 'an addition ends on the same day as the contract';
  end if;
  return new;
end $$;
create trigger ends_with_the_contract before insert on app.subscription for each row when (new.change in ('more', 'less')) execute function app.ends_with_the_contract();
create table app.revenue_change (                      -- the source of recurring revenue and churn
  tenant_id uuid not null, id uuid not null default uuidv7(), contract_id uuid not null, day date not null, kind text not null check (kind in ('new', 'more', 'less', 'lost', 'price')), a_month numeric(18, 4) not null, currency char(3) not null, rate numeric(18, 8) not null check (rate > 0),
  primary key (tenant_id, id), foreign key (tenant_id, contract_id) references app.contract (tenant_id, id)
);
create table app.renewal (
  tenant_id uuid not null, contract_id uuid not null, deal_id uuid, ask_on date not null, risk numeric(5, 4) check (risk between 0 and 1), reasons jsonb not null default '[]', plan text, status text not null default 'watching' check (status in ('watching', 'open', 'renewed', 'lost')),
  primary key (tenant_id, contract_id), foreign key (tenant_id, contract_id) references app.contract (tenant_id, id), foreign key (tenant_id, deal_id) references app.deal (tenant_id, id)
);
