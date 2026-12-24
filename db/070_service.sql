-- Modules: service, marketing.

-- ---------- service ----------
create table app.work_hours (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, time_zone text not null, week jsonb not null, primary key (tenant_id, id));   -- {"mon": [["09:00", "18:00"]], …}
create table app.holiday (tenant_id uuid not null, work_hours_id uuid not null, day date not null, name text not null, primary key (tenant_id, work_hours_id, day), foreign key (tenant_id, work_hours_id) references app.work_hours (tenant_id, id));
create table app.service_target (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, priority text not null check (priority in ('low', 'normal', 'high', 'urgent')), kind text not null check (kind in ('first answer', 'solved')), minutes integer not null check (minutes > 0), work_hours_id uuid not null,
  stops_while text[] not null default '{waiting}', warn_at numeric(4, 3) not null default 0.8 check (warn_at between 0 and 1), escalate_to uuid,
  primary key (tenant_id, id), unique (tenant_id, name, priority, kind), foreign key (tenant_id, work_hours_id) references app.work_hours (tenant_id, id), foreign key (tenant_id, escalate_to) references app.app_user (tenant_id, id)
);
create table app.skill (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, primary key (tenant_id, id), unique (tenant_id, name));
create table app.user_skill (
  tenant_id uuid not null, user_id uuid not null, skill_id uuid not null, level smallint not null default 3 check (level between 1 and 5), primary key (tenant_id, user_id, skill_id),
  foreign key (tenant_id, user_id) references app.app_user (tenant_id, id), foreign key (tenant_id, skill_id) references app.skill (tenant_id, id)
);
create table app.queue (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, when_true jsonb not null default '{}', needs_skills uuid[] not null default '{}', work_hours_id uuid, primary key (tenant_id, id), foreign key (tenant_id, work_hours_id) references app.work_hours (tenant_id, id));
create table app.queue_member (
  tenant_id uuid not null, queue_id uuid not null, user_id uuid not null, at_once integer not null default 5 check (at_once > 0), primary key (tenant_id, queue_id, user_id),
  foreign key (tenant_id, queue_id) references app.queue (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.support_case (
  tenant_id uuid not null, id uuid not null default uuidv7(), number bigint not null, subject text not null, status text not null default 'new' check (status in ('new', 'open', 'waiting', 'solved', 'closed')), priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  channel text not null check (channel in ('email', 'web', 'chat', 'whatsapp', 'phone', 'api', 'portal')), account_id uuid, contact_id uuid, contract_id uuid, chat_id uuid, queue_id uuid, owner_id uuid,
  opened_at timestamptz not null default now(), first_answer_at timestamptz, solved_at timestamptz, closed_at timestamptz, follows_id uuid, merged_into_id uuid,
  primary key (tenant_id, id), unique (tenant_id, number), check ((status = 'closed') = (closed_at is not null)), check (merged_into_id is null or merged_into_id <> id),
  foreign key (tenant_id, account_id) references app.account (tenant_id, id), foreign key (tenant_id, contact_id) references app.contact (tenant_id, id), foreign key (tenant_id, contract_id) references app.contract (tenant_id, id), foreign key (tenant_id, chat_id) references app.chat (tenant_id, id),
  foreign key (tenant_id, queue_id) references app.queue (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id), foreign key (tenant_id, follows_id) references app.support_case (tenant_id, id), foreign key (tenant_id, merged_into_id) references app.support_case (tenant_id, id)
);
select app.as_record('support_case');
create table app.case_clock (                          -- used_minutes counts working minutes so far. When the priority changes, only minutes and due_at change
  tenant_id uuid not null, case_id uuid not null, kind text not null check (kind in ('first answer', 'solved')), target_id uuid not null, minutes integer not null, used_minutes numeric(12, 2) not null default 0 check (used_minutes >= 0), running_since timestamptz, due_at timestamptz, met_at timestamptz, missed_at timestamptz,
  primary key (tenant_id, case_id, kind), foreign key (tenant_id, case_id) references app.support_case (tenant_id, id), foreign key (tenant_id, target_id) references app.service_target (tenant_id, id)
);
create index on app.case_clock (tenant_id, due_at) where met_at is null and running_since is not null;
create table app.macro (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, steps jsonb not null, primary key (tenant_id, id));
create table app.survey_answer (tenant_id uuid not null, case_id uuid not null, score smallint not null check (score between 1 and 5), words text, at timestamptz not null default now(), primary key (tenant_id, case_id), foreign key (tenant_id, case_id) references app.support_case (tenant_id, id));
create table app.help_site (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, host text not null, languages text[] not null default '{en}', is_on boolean not null default false, primary key (tenant_id, id));
create table app.article (
  tenant_id uuid not null, id uuid not null default uuidv7(), site_id uuid not null, slug text not null, for_whom text not null default 'our people' check (for_whom in ('everyone', 'customers', 'our people')), live_version integer, owner_id uuid, check_again_on date,
  primary key (tenant_id, id), unique (tenant_id, site_id, slug), foreign key (tenant_id, site_id) references app.help_site (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.article_version (
  tenant_id uuid not null, article_id uuid not null, version_no integer not null, language text not null, title text not null, body text not null, made_by uuid, made_at timestamptz not null default now(), approved_by uuid,
  primary key (tenant_id, article_id, version_no, language), foreign key (tenant_id, article_id) references app.article (tenant_id, id), foreign key (tenant_id, approved_by) references app.app_user (tenant_id, id)
);
create table app.article_use (
  tenant_id uuid not null, article_id uuid not null, case_id uuid not null, helped boolean, at timestamptz not null default now(), primary key (tenant_id, article_id, case_id),
  foreign key (tenant_id, article_id) references app.article (tenant_id, id), foreign key (tenant_id, case_id) references app.support_case (tenant_id, id)
);
create table app.portal_user (
  tenant_id uuid not null, id uuid not null default uuidv7(), contact_id uuid not null, email text not null check (email = lower(email)), status text not null default 'invited' check (status in ('invited', 'active', 'off')), last_seen_at timestamptz,
  primary key (tenant_id, id), unique (tenant_id, email), foreign key (tenant_id, contact_id) references app.contact (tenant_id, id)
);

-- ---------- marketing ----------
create table app.segment (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, kind text not null check (kind in ('live', 'fixed')), filter jsonb not null default '{}', people integer, counted_at timestamptz, owner_id uuid not null,
  primary key (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.segment_person (tenant_id uuid not null, segment_id uuid not null, person_type text not null check (person_type in ('lead', 'contact')), person_id uuid not null, added_at timestamptz not null default now(), primary key (tenant_id, segment_id, person_type, person_id), foreign key (tenant_id, segment_id) references app.segment (tenant_id, id));
create table app.campaign (
  tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, kind text not null, status text not null default 'plan' check (status in ('plan', 'running', 'ended')), budget numeric(18, 4), currency char(3), from_day date, to_day date, parent_id uuid,
  primary key (tenant_id, id), check ((budget is null) = (currency is null)), foreign key (tenant_id, parent_id) references app.campaign (tenant_id, id)
);
select app.as_record('campaign');
create table app.sending_domain (tenant_id uuid not null, id uuid not null default uuidv7(), domain text not null, spf_ok boolean not null default false, dkim_ok boolean not null default false, dmarc_ok boolean not null default false, checked_at timestamptz, primary key (tenant_id, id), unique (tenant_id, domain));
create table app.mailing (
  tenant_id uuid not null, id uuid not null default uuidv7(), campaign_id uuid not null, segment_id uuid not null, domain_id uuid not null, purpose text not null default 'news', status text not null default 'draft' check (status in ('draft', 'approved', 'sending', 'done', 'stopped')), starts_at timestamptz, approval_id uuid, winner text,
  primary key (tenant_id, id), check (status not in ('approved', 'sending', 'done') or approval_id is not null),
  foreign key (tenant_id, campaign_id) references app.campaign (tenant_id, id), foreign key (tenant_id, segment_id) references app.segment (tenant_id, id), foreign key (tenant_id, domain_id) references app.sending_domain (tenant_id, id)
);
create table app.mailing_version (
  tenant_id uuid not null, mailing_id uuid not null, name text not null, template_id uuid not null, share numeric(6, 5) not null check (share > 0 and share <= 1), primary key (tenant_id, mailing_id, name),
  foreign key (tenant_id, mailing_id) references app.mailing (tenant_id, id), foreign key (tenant_id, template_id) references app.template (tenant_id, id)
);
create table app.mailing_person (                      -- the key is the address, so somebody who is a lead and a contact gets one email
  tenant_id uuid not null, mailing_id uuid not null, address_hash text not null, person_type text not null, person_id uuid not null, version_name text not null, status text not null default 'waiting' check (status in ('waiting', 'sent', 'left out', 'bounced')), left_out_why text, outbound_id uuid, opened_at timestamptz, clicked_at timestamptz,
  primary key (tenant_id, mailing_id, address_hash), check ((status = 'left out') = (left_out_why is not null)),
  foreign key (tenant_id, mailing_id, version_name) references app.mailing_version (tenant_id, mailing_id, name), foreign key (tenant_id, outbound_id) references app.outbound (tenant_id, id)
);
create index on app.mailing_person (tenant_id, mailing_id) where status = 'waiting';
create table app.form (tenant_id uuid not null, id uuid not null default uuidv7(), name text not null, live_version integer, primary key (tenant_id, id));
create table app.form_version (tenant_id uuid not null, form_id uuid not null, version_no integer not null, fields jsonb not null, consent_words text, next_page text, made_at timestamptz not null default now(), primary key (tenant_id, form_id, version_no), foreign key (tenant_id, form_id) references app.form (tenant_id, id));
create table app.form_entry (
  tenant_id uuid not null, id uuid not null default uuidv7(), form_id uuid not null, version_no integer not null, answers jsonb not null, page text not null, network inet, at timestamptz not null default now(), looks_like_spam boolean not null default false, lead_id uuid, consent_id uuid,
  primary key (tenant_id, id), foreign key (tenant_id, form_id, version_no) references app.form_version (tenant_id, form_id, version_no), foreign key (tenant_id, lead_id) references app.lead (tenant_id, id), foreign key (tenant_id, consent_id) references app.consent (tenant_id, id)
);
create table app.landing_page (
  tenant_id uuid not null, id uuid not null default uuidv7(), slug text not null, title text not null, blocks jsonb not null, form_id uuid, status text not null default 'draft' check (status in ('draft', 'live', 'off')),
  primary key (tenant_id, id), unique (tenant_id, slug), foreign key (tenant_id, form_id) references app.form (tenant_id, id)
);
create table app.touch (
  tenant_id uuid not null, id uuid not null default uuidv7(), person_type text not null, person_id uuid not null, campaign_id uuid, source text not null, medium text, page text, at timestamptz not null default now(),
  primary key (tenant_id, id), foreign key (tenant_id, campaign_id) references app.campaign (tenant_id, id)
);
create index on app.touch (tenant_id, person_id, at);
create table app.deal_credit (
  tenant_id uuid not null, deal_id uuid not null, touch_id uuid not null, way text not null check (way in ('first', 'last', 'even', 'by place')), share numeric(6, 5) not null check (share > 0 and share <= 1), primary key (tenant_id, deal_id, touch_id, way),
  foreign key (tenant_id, deal_id) references app.deal (tenant_id, id), foreign key (tenant_id, touch_id) references app.touch (tenant_id, id)
);
