import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import type { Actor, Db } from '../src/core/action.ts';

/** A real PostgreSQL inside the test process. The app role is set, so nothing here runs with extra rights. */
export async function freshDb() {
  const pg = new PGlite();
  for (const f of ['db/001_core.sql', 'db/002_model.sql']) await pg.exec(fs.readFileSync(f, 'utf8'));
  const a = await seed(pg), b = await seed(pg);
  await pg.exec('set role crm_app');
  const db: Db = { transaction: (work) => pg.transaction((tx) => work({ query: (sql, params) => tx.query(sql, params) as never })) };
  const asOwner = async <T>(work: () => Promise<T>): Promise<T> => { await pg.exec('reset role'); try { return await work(); } finally { await pg.exec('set role crm_app'); } };
  const as = <T>(tenant: string, work: (q: <R = any>(sql: string, p?: unknown[]) => Promise<R[]>) => Promise<T>) =>
    db.transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [tenant]); return work(async (sql, p) => (await tx.query(sql, p)).rows as never); });
  return { pg, db, a, b, as, asOwner };
}

/** Puts at least one row into every table of the core, for one tenant. */
export async function seed(pg: PGlite) {
  const id = () => randomUUID();
  const s = { tenant: id(), team: id(), boss: id(), rep: id(), other: id(), admin: id(), repRole: id(), allRole: id(), account: id(), contact: id(), lead: id(), pipeline: id(), open: id(), won: id(), deal: id(), deal2: id(), activity: id(), agent: id(), agentRole: id(), run: id(), actionRun: id(), audit: id(), conversation: id(), test: id() };
  const q = (sql: string, ...p: unknown[]) => pg.query(sql, p);
  await q(`insert into app.tenant (tenant_id, home_region) values ($1, 'eu-central')`, s.tenant);
  await q(`insert into app.team (tenant_id, id, name) values ($1, $2, 'North')`, s.tenant, s.team);
  for (const [who, name, boss] of [[s.boss, 'Vera', null], [s.rep, 'Rina', s.boss], [s.other, 'Sam', s.boss], [s.admin, 'Ada', null]]) await q(`insert into app.app_user (tenant_id, id, email, name, manager_id, team_id) values ($1, $2, $3, $4, $5, $6)`, s.tenant, who, `${name!.toLowerCase()}@example.test`, name, boss, s.team);
  await q(`insert into app.role (tenant_id, id, name, actions, reach) values ($1, $2, 'rep', '{deal.set_next_step,deal.delete}', 'own'), ($1, $3, 'admin', '{deal.set_next_step,deal.delete}', 'all'), ($1, $4, 'agent', '{deal.set_next_step,deal.delete}', 'own')`, s.tenant, s.repRole, s.allRole, s.agentRole);
  await q(`insert into app.user_role (tenant_id, user_id, role_id) values ($1, $2, $4), ($1, $3, $4), ($1, $5, $6)`, s.tenant, s.rep, s.other, s.repRole, s.admin, s.allRole);
  await q(`insert into app.account (tenant_id, id, name, owner_id) values ($1, $2, 'Acme', $3)`, s.tenant, s.account, s.rep);
  await q(`insert into app.contact (tenant_id, id, name, email, phone) values ($1, $2, 'Ōta 太田', 'ota@example.test', '+81312345678')`, s.tenant, s.contact);
  await q(`insert into app.account_contact (tenant_id, account_id, contact_id) values ($1, $2, $3)`, s.tenant, s.account, s.contact);
  await q(`insert into app.lead (tenant_id, id, name) values ($1, $2, 'New lead')`, s.tenant, s.lead);
  await q(`insert into app.pipeline (tenant_id, id, name) values ($1, $2, 'Sales')`, s.tenant, s.pipeline);
  await q(`insert into app.stage (tenant_id, id, pipeline_id, name, position, kind) values ($1, $2, $4, 'Proposal', 1, 'open'), ($1, $3, $4, 'Won', 2, 'won')`, s.tenant, s.open, s.won, s.pipeline);
  for (const [deal, owner] of [[s.deal, s.rep], [s.deal2, s.other]]) await q(`insert into app.deal (tenant_id, id, name, account_id, stage_id, owner_id, amount, currency, next_step) values ($1, $2, 'Acme renewal', $3, $4, $5, 50000, 'EUR', 'Call Rina')`, s.tenant, deal, s.account, s.open, owner);
  await q(`insert into app.deal_stage_history (tenant_id, deal_id, to_stage_id) values ($1, $2, $3)`, s.tenant, s.deal, s.open);
  await q(`insert into app.activity (tenant_id, id, kind, subject, happened_at) values ($1, $2, 'call', 'Budget approved', now())`, s.tenant, s.activity);
  await q(`insert into app.activity_link (tenant_id, activity_id, record_type, record_id) values ($1, $2, 'deal', $3)`, s.tenant, s.activity, s.deal);
  await q(`insert into app.record_share (tenant_id, record_type, record_id, user_id, access) values ($1, 'deal', $2, $3, 'read')`, s.tenant, s.deal2, s.rep);
  await q(`insert into app.record_redirect (tenant_id, record_type, old_id, new_id, undo) values ($1, 'account', $2, $3, '{}')`, s.tenant, id(), s.account);
  await q(`insert into app.fx_rate (tenant_id, from_currency, to_currency, day, rate) values ($1, 'EUR', 'USD', '2027-03-01', 1.1)`, s.tenant);
  await q(`insert into app.pipeline_snapshot (tenant_id, taken_on, deal_id, stage_name, stage_kind, amount, currency, rate) values ($1, '2027-03-01', $2, 'Proposal', 'open', 50000, 'EUR', 1.1)`, s.tenant, s.deal);
  await q(`insert into app.agent (tenant_id, id, name, owner_id, role_id) values ($1, $2, 'Sales agent', $3, $4)`, s.tenant, s.agent, s.admin, s.agentRole);
  await q(`insert into app.agent_level (tenant_id, agent_id, work, level, reason) values ($1, $2, 'pipelines-stages-deals', 1, 'start')`, s.tenant, s.agent);
  await q(`insert into app.agent_run (tenant_id, id, agent_id, for_user_id, goal) values ($1, $2, $3, $4, 'Update my deals')`, s.tenant, s.run, s.agent, s.rep);
  await q(`insert into app.agent_step (tenant_id, run_id, n, kind) values ($1, $2, 1, 'plan')`, s.tenant, s.run);
  await q(`insert into app.action_run (tenant_id, id, action, actor_kind, actor_id, retry_key, input_hash) values ($1, $2, 'seed', 'system', $3, 'seed', 'x')`, s.tenant, s.actionRun, id());
  await q(`insert into app.outbox (tenant_id, topic, payload) values ($1, 'seed', '{}')`, s.tenant);
  await q(`insert into app.event_seen (tenant_id, consumer, event_id) values ($1, 'search', $2)`, s.tenant, id());
  await q(`insert into app.audit_entry (tenant_id, id, actor_kind, action, outcome) values ($1, $2, 'system', 'seed', 'done')`, s.tenant, s.audit);
  await q(`insert into app.audit_seal (tenant_id, seq, entry_id, previous, hash) values ($1, 999999, $2, 'seed', 'seed')`, s.tenant, s.audit);
  await q(`insert into app.person_key (tenant_id, person_id, wrapped_key) values ($1, $2, '\\x00')`, s.tenant, id());
  await q(`insert into app.approval (tenant_id, action, input_hash, input, preview, why, asked_by) values ($1, 'seed', 'x', '{}', '[]', 'seed', $2)`, s.tenant, s.agent);
  await q(`insert into app.memory (tenant_id, record_type, record_id, text, source, ends_at) values ($1, 'account', $2, 'Prefers email', 'message 4', now() + interval '1 year')`, s.tenant, s.account);
  await q(`insert into app.change_sample (tenant_id, action_run_id, work) values ($1, $2, 'pipelines-stages-deals')`, s.tenant, s.actionRun);
  await q(`insert into app.conversation (tenant_id, id, user_id) values ($1, $2, $3)`, s.tenant, s.conversation, s.rep);
  await q(`insert into app.message (tenant_id, conversation_id, n, said_by, channel, content) values ($1, $2, 1, 'person', 'web', '{}')`, s.tenant, s.conversation);
  await q(`insert into app.consent (tenant_id, person_id, channel, purpose, given, wording, place) values ($1, $2, 'email', 'news', true, 'Yes, send me news', 'web form')`, s.tenant, s.contact);
  await q(`insert into app.legal_hold (tenant_id, person_id, reason) values ($1, $2, 'court case')`, s.tenant, s.contact);
  await q(`insert into app.privacy_request (tenant_id, person_id, kind) values ($1, $2, 'export')`, s.tenant, s.contact);
  await q(`insert into app.crm_link (tenant_id, system, external_type, external_id, record_type, record_id) values ($1, 'salesforce', 'Opportunity', '006x', 'deal', $2)`, s.tenant, s.deal);
  await q(`insert into app.sync_change (tenant_id, system, direction, record_type, record_id, field) values ($1, 'salesforce', 'out', 'deal', $2, 'next_step')`, s.tenant, s.deal);
  await q(`insert into app.link_type (tenant_id, name, from_type, to_type, words, words_back) values ($1, 'contact_deal', 'contact', 'deal', 'decides on', 'is decided by')`, s.tenant);
  await q(`insert into app.link (tenant_id, link_type, from_id, to_id, source) values ($1, 'contact_deal', $2, $3, 'person')`, s.tenant, s.contact, s.deal);
  await q(`insert into app.outside_object (tenant_id, kind, source, source_id, account_id, name) values ($1, 'invoice', 'billing', '2411', $2, 'Invoice 2411')`, s.tenant, s.account);
  await q(`insert into app.value_source (tenant_id, record_type, record_id, field, source) values ($1, 'deal', $2, 'amount', 'salesforce')`, s.tenant, s.deal);
  await q(`insert into app.label (tenant_id, name, roles) values ($1, 'confidential', array[$2]::uuid[])`, s.tenant, s.allRole);
  await q(`insert into app.value_label (tenant_id, record_type, record_id, field, label) values ($1, 'deal', $2, 'amount', 'confidential')`, s.tenant, s.deal2);
  await q(`insert into app.what_if (tenant_id, name, owner_id, steps, changes, before, after) values ($1, 'Copy A', $2, '[]', '[]', '{}', '{}')`, s.tenant, s.rep);
  await q(`insert into app.decision (tenant_id, question, chosen, decided_by) values ($1, 'Give Acme a discount?', 'No', $2)`, s.tenant, s.boss);
  await q(`insert into app.goal (tenant_id, name, amount, currency, from_day, to_day, limits, set_by) values ($1, 'First quarter', 1800000, 'USD', '2027-01-01', '2027-03-31', '{"sales hours": 60}', $2)`, s.tenant, s.boss);
  await q(`insert into app.play_test (tenant_id, id, name, old_way, new_way, ends_when) values ($1, $2, 'Business case first', 'demo first', 'business case first', 'closed')`, s.tenant, s.test);
  await q(`insert into app.play_result (tenant_id, test_id, account_id, way) values ($1, $2, $3, 'demo first')`, s.tenant, s.test, s.account);
  await q(`insert into app.care_run (tenant_id, job, found, did, before) values ($1, 'sync-stopped', '{}', 'repaired', 12)`, s.tenant);
  return s;
}
export type Seed = Awaited<ReturnType<typeof seed>>;
export const person = (s: Seed, who: 'rep' | 'other' | 'admin' = 'rep'): Actor => ({ kind: 'person', id: s[who], userId: s[who] });
export const agent = (s: Seed): Actor => ({ kind: 'agent', id: s.agent, userId: s.rep, runId: s.run });
