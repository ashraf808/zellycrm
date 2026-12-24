-- Module: messages. Mail, calendar, chat, phone, templates, and the rules about who may be contacted.

create schema ref;                                     -- facts that are the same for every tenant. The app can only read them
grant usage on schema ref to crm_app;
create table ref.country_rule (
  country char(2) not null, topic text not null check (topic in ('email', 'call', 'sms', 'recording', 'ai notice', 'ai voice')), needs text not null check (needs in ('yes first', 'no after', 'both sides agree', 'one side agrees', 'notice', 'forbidden')),
  note text, source text not null, checked_on date not null, primary key (country, topic)
);
grant select on ref.country_rule to crm_app;

create table app.mailbox (
  tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid, team_id uuid, kind text not null check (kind in ('gmail', 'microsoft', 'forwarding')), address text not null check (address = lower(address)),
  status text not null default 'on' check (status in ('on', 'needs sign-in', 'paused', 'off')), cursor text, synced_to timestamptz, watch_ends_at timestamptz, secret_name text,       -- the name of the key in the vault, never the key
  primary key (tenant_id, id), unique (tenant_id, address), check (num_nonnulls(user_id, team_id) = 1),
  foreign key (tenant_id, user_id) references app.app_user (tenant_id, id), foreign key (tenant_id, team_id) references app.team (tenant_id, id)
);
create table app.mail_thread (tenant_id uuid not null, id uuid not null default uuidv7(), subject text, last_at timestamptz not null, primary key (tenant_id, id));
create table app.mail_message (                        -- the text is in the file store, and activity.body holds the first lines
  tenant_id uuid not null, activity_id uuid not null, thread_id uuid not null, direction text not null check (direction in ('in', 'out')), header_id text not null, reply_to_header text,
  from_address text not null, to_addresses text[] not null, cc_addresses text[] not null default '{}', body_file_id uuid,
  primary key (tenant_id, activity_id), unique (tenant_id, header_id),
  foreign key (tenant_id, activity_id) references app.activity (tenant_id, id), foreign key (tenant_id, thread_id) references app.mail_thread (tenant_id, id), foreign key (tenant_id, body_file_id) references app.file (tenant_id, id)
);
create table app.mail_copy (                           -- one message in three mailboxes is one activity with three rows here
  tenant_id uuid not null, mailbox_id uuid not null, outside_id text not null, activity_id uuid not null, primary key (tenant_id, mailbox_id, outside_id),
  foreign key (tenant_id, mailbox_id) references app.mailbox (tenant_id, id), foreign key (tenant_id, activity_id) references app.mail_message (tenant_id, activity_id)
);
create table app.template (
  tenant_id uuid not null, id uuid not null default uuidv7(), channel text not null check (channel in ('email', 'sms', 'whatsapp', 'chat', 'document')), name text not null, language text not null default 'en', subject text, body text not null, outside_id text,
  status text not null default 'draft' check (status in ('draft', 'live', 'old')), primary key (tenant_id, id)
);
select app.as_record('template');
create table app.outbound (                            -- every message that leaves. checked_at is the last look at the consent, seconds before it goes
  tenant_id uuid not null, id uuid not null default uuidv7(), channel text not null check (channel in ('email', 'sms', 'whatsapp', 'chat', 'call')), purpose text not null check (purpose in ('service', 'contract', 'sales', 'news')),
  person_type text, person_id uuid, address text not null, template_id uuid, activity_id uuid, status text not null default 'waiting' check (status in ('waiting', 'handed over', 'not sure', 'sent', 'delivered', 'bounced', 'blocked', 'taken back')), blocked_why text,
  checked_at timestamptz, sent_at timestamptz, provider_id text, draft_id text, action_run_id uuid,   -- an email is saved as a draft first. When the line breaks, a draft that is gone went out
  primary key (tenant_id, id), check (status in ('waiting', 'blocked', 'taken back') or (checked_at is not null and sent_at >= checked_at)), check ((status = 'blocked') = (blocked_why is not null)),
  foreign key (tenant_id, template_id) references app.template (tenant_id, id), foreign key (tenant_id, activity_id) references app.activity (tenant_id, id)
);
create index on app.outbound (tenant_id, id) where status = 'waiting';
create table app.do_not_contact (tenant_id uuid not null, channel text not null, address_hash text not null, why text not null check (why in ('unsubscribed', 'bounced', 'complained', 'asked')), at timestamptz not null default now(), primary key (tenant_id, channel, address_hash));

create table app.meeting (
  tenant_id uuid not null, activity_id uuid not null, starts_at timestamptz not null, ends_at timestamptz not null, time_zone text not null, place text, outside_id text, status text not null default 'planned' check (status in ('planned', 'moved', 'cancelled', 'held')),
  primary key (tenant_id, activity_id), check (ends_at > starts_at), foreign key (tenant_id, activity_id) references app.activity (tenant_id, id)
);
create table app.meeting_guest (
  tenant_id uuid not null, activity_id uuid not null, address text not null, contact_id uuid, user_id uuid, answer text not null default 'none' check (answer in ('none', 'yes', 'no', 'maybe')), primary key (tenant_id, activity_id, address),
  foreign key (tenant_id, activity_id) references app.meeting (tenant_id, activity_id), foreign key (tenant_id, contact_id) references app.contact (tenant_id, id), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);
create table app.meeting_page (
  tenant_id uuid not null, id uuid not null default uuidv7(), user_id uuid not null, slug text not null, minutes integer not null check (minutes between 5 and 480), open_hours jsonb not null, days_ahead integer not null default 30, is_on boolean not null default true,
  primary key (tenant_id, id), unique (tenant_id, slug), foreign key (tenant_id, user_id) references app.app_user (tenant_id, id)
);

create table app.channel_account (
  tenant_id uuid not null, id uuid not null default uuidv7(), channel text not null check (channel in ('whatsapp', 'sms', 'web chat', 'phone')), name text not null, address text, provider text not null, secret_name text, is_on boolean not null default false, primary key (tenant_id, id)
);
create table app.chat (
  tenant_id uuid not null, id uuid not null default uuidv7(), channel_account_id uuid not null, contact_id uuid, visitor text, status text not null default 'open' check (status in ('open', 'with a person', 'ended')), owner_id uuid,
  reply_until timestamptz,                             -- WhatsApp: 24 hours after the last message of the other side
  opened_at timestamptz not null default now(), ended_at timestamptz,
  primary key (tenant_id, id), check (num_nonnulls(contact_id, visitor) >= 1),
  foreign key (tenant_id, channel_account_id) references app.channel_account (tenant_id, id), foreign key (tenant_id, contact_id) references app.contact (tenant_id, id), foreign key (tenant_id, owner_id) references app.app_user (tenant_id, id)
);
create table app.chat_message (
  tenant_id uuid not null, chat_id uuid not null, n integer not null, said_by text not null check (said_by in ('visitor', 'person', 'agent')), body text, template_id uuid, file_id uuid, provider_id text, at timestamptz not null default now(),
  primary key (tenant_id, chat_id, n), check (num_nonnulls(body, template_id, file_id) >= 1),
  foreign key (tenant_id, chat_id) references app.chat (tenant_id, id), foreign key (tenant_id, template_id) references app.template (tenant_id, id), foreign key (tenant_id, file_id) references app.file (tenant_id, id)
);
create function app.reply_window() returns trigger language plpgsql as $$
begin
  if not app.is_copying() and new.said_by <> 'visitor' and new.template_id is null and exists (select 1 from app.chat c where c.tenant_id = new.tenant_id and c.id = new.chat_id and c.reply_until < new.at) then
    raise exception 'the 24 hours for a free reply are over: use an approved template';
  end if;
  return new;
end $$;
create trigger reply_window before insert on app.chat_message for each row execute function app.reply_window();

create table app.phone_call (                          -- no recording and no AI voice without a consent that is on file
  tenant_id uuid not null, activity_id uuid not null, direction text not null check (direction in ('in', 'out')), from_number text not null, to_number text not null, started_at timestamptz not null, seconds integer not null default 0 check (seconds >= 0),
  provider_id text, ai_voice boolean not null default false, consent_id uuid, recording_file_id uuid, words_file_id uuid,
  primary key (tenant_id, activity_id), check (recording_file_id is null or consent_id is not null), check (not ai_voice or consent_id is not null),
  foreign key (tenant_id, activity_id) references app.activity (tenant_id, id), foreign key (tenant_id, consent_id) references app.consent (tenant_id, id),
  foreign key (tenant_id, recording_file_id) references app.file (tenant_id, id), foreign key (tenant_id, words_file_id) references app.file (tenant_id, id)
);
