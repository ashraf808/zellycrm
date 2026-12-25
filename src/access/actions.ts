// People, teams, roles, sharing and sign-in.
import { randomBytes } from 'node:crypto';
import { broken, NOBODY, notFound, Refused, wrong, type Ref } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import { startJob } from '../core/jobs.ts';
import { KINDS, columnsOf, named, readBack } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { changes as CHANGES, reads as READS } from '../core/plan.ts';
import { NOW } from '../core/tables.ts';
import { extraFields, sound } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { allows, hiderFor, reachOf, rightsOf, viewerFor, viewerFrom } from './reach.ts';

/** Somebody has to stay who can change roles and people. Otherwise nobody could ever let anyone in again. */
async function anAdminStays(w: Work): Promise<void> {
  const admins = await w.rows<{ actions: string[] }>(`select r.actions from app.role r join app.user_role ur on ur.role_id = r.id join app.app_user u on u.id = ur.user_id where u.status = 'active'`);
  if (!admins.some((r) => allows(r.actions, 'role.update') && allows(r.actions, 'user.update'))) throw broken('after this, nobody could change roles any more. Give another person the admin role first');
}
const activeUser = async (w: Work, id: string, field: string) => { const u = await w.look('app_user', id); if (!u) throw notFound('colleague'); if (u.status !== 'active') throw wrong(field, 'this person was switched off'); return u; };
async function setRoles(w: Work, userId: string, roleIds: readonly string[]): Promise<void> {
  const have = (await w.rows<{ role_id: string }>('select role_id from app.user_role where user_id = $1', [userId])).map((r) => r.role_id);
  const known = new Set((await w.rows<{ id: string }>('select id from app.role where id = any ($1::uuid[])', [roleIds])).map((r) => r.id));
  for (const id of roleIds) if (!known.has(id)) throw notFound('role');
  for (const id of have) if (!roleIds.includes(id)) await w.remove('user_role', { user_id: userId, role_id: id });
  for (const id of new Set(roleIds)) if (!have.includes(id)) await w.add('user_role', { user_id: userId, role_id: id });
}
async function noCircle(w: Work, userId: string, managerId: string): Promise<void> {
  if (userId === managerId) throw wrong('managerId', 'nobody can be their own manager');
  const up = await w.rows<{ id: string }>(`with recursive up (id, path) as (select $1::uuid, array[$1::uuid] union all select u.manager_id, x.path || u.manager_id from up x join app.app_user u on u.id = x.id where u.manager_id is not null and not u.manager_id = any (x.path)) select id from up`, [managerId]);
  if (up.some((r) => r.id === userId)) throw wrong('managerId', 'this person already works below the other one');
}

export const inviteUser = action('user.invite', {
  description: 'Adds a new colleague with an email address, a name and at least one role. The person can sign in as soon as this is saved. It takes one seat of the plan.',
  touches: () => [],
  async run(w, i) {
    if (!i.roleIds.length) throw wrong('roleIds', 'a person without a role can do nothing. Name at least one role');
    const seats = (await w.row<{ seats: number; used: number }>(`select t.seats, (select count(*)::int from app.app_user where status = 'active') as used from app.tenant t`))!;
    if (seats.used >= seats.seats) throw new Refused(`all ${seats.seats} seats are taken`, 'limit_reached', { why: `the plan has ${seats.seats} seats` });
    if (i.managerId) await activeUser(w, i.managerId, 'managerId');
    if (i.teamId && !(await w.look('team', i.teamId))) throw notFound('team');
    const id = await w.add('app_user', { email: i.email.trim().toLowerCase(), name: i.name.trim(), manager_id: i.managerId, team_id: i.teamId });
    await setRoles(w, id, i.roleIds);
    return { type: 'app_user', id };
  },
});

export const updateUser = action('user.update', {
  description: 'Changes the manager, the team, the roles or the skills of a colleague. The list of roles or skills replaces the old one. A skill is a word such as French or billing, and new leads and cases go to people who have it. A level from 1 to 5 can follow after a colon, such as French: 5, and 3 is meant without one: whoever knows a thing best gets it first. What the person can see follows within seconds, also in conversations that are open.',
  touches: () => [],
  async run(w, i) {
    await w.take('app_user', i.userId);
    if (i.managerId) { await activeUser(w, i.managerId, 'managerId'); await noCircle(w, i.userId, i.managerId); }
    if (i.teamId && !(await w.look('team', i.teamId))) throw notFound('team');
    await w.set('app_user', i.userId, { manager_id: i.managerId, team_id: i.teamId });
    if (i.roleIds) { if (!i.roleIds.length) throw wrong('roleIds', 'name at least one role'); await setRoles(w, i.userId, i.roleIds); }
    if (i.skills) {
      const want = new Map(i.skills.map((s) => /^(.*?)\s*(?::\s*(\d+))?$/s.exec(s.trim())!).filter((m) => m[1]).map((m) => [m[1]!.toLowerCase(), { name: m[1]!, level: Number(m[2] ?? 3) }]));
      const have = new Map((await w.rows<{ id: string; name: string; level: number }>('select s.id, s.name, u.level from app.user_skill u join app.skill s on s.id = u.skill_id where u.user_id = $1', [i.userId])).map((s) => [s.name.toLowerCase(), s]));
      for (const s of want.values()) if (s.level < 1 || s.level > 5) throw wrong('skills', `the level of ${s.name} goes from 1 to 5`);
      for (const [k, s] of have) if (!want.has(k)) await w.remove('user_skill', { user_id: i.userId, skill_id: s.id });
      for (const [k, s] of want) { const old = have.get(k); if (!old) await w.add('user_skill', { user_id: i.userId, skill_id: (await w.row<{ id: string }>('select id from app.skill where lower(name) = $1', [k]))?.id ?? await w.add('skill', { name: s.name }), level: s.level }); else if (old.level !== s.level) await w.set('user_skill', { user_id: i.userId, skill_id: old.id }, { level: s.level }); }
    }
    await anAdminStays(w);
    return { type: 'app_user', id: i.userId };
  },
  differences: (i, s) => [...(i.managerId === undefined || s.manager_id === i.managerId ? [] : ['manager']), ...(i.teamId === undefined || s.team_id === i.teamId ? [] : ['team']), ...(!i.roleIds || JSON.stringify([...new Set(i.roleIds)].sort()) === JSON.stringify(s.role_ids) ? [] : ['roles'])],
  read: async (tx, ref) => ({ ...(await readBack(tx, ref)), role_ids: (await tx.query<{ role_id: string }>('select role_id from app.user_role where user_id = $1 order by role_id', [ref.id])).rows.map((r) => r.role_id) }),
});

export const deactivateUser = action('user.deactivate', {
  description: 'Switches a colleague off and hands over everything they own, such as companies, deals, tasks and automations, to another person. The person can\'t sign in from this moment on. Handing over runs as one long job.',
  touches: () => [],
  async run(w, i) {
    const u = await w.take('app_user', i.userId);
    // A manager may do this for the people below them. For anybody else it takes somebody who may change people at all.
    const me = w.by ?? NOBODY, rights = await rightsOf(w.tx, me), v = await viewerFor(w.tx, me, 'user.deactivate');
    if (me !== NOBODY && !rights?.roles.some((r) => allows(r.actions, 'user.update')) && !v.owners.includes(i.userId)) throw new Refused('only an admin or a manager of this person may do that', 'not_allowed', { rule: 'role' });
    if (u.status !== 'active') throw broken('this person is already switched off');
    if (i.userId === w.by) throw wrong('userId', 'nobody can switch themselves off');
    if (i.userId === i.newOwnerId) throw wrong('newOwnerId', 'somebody else has to take over');
    await activeUser(w, i.newOwnerId, 'newOwnerId');
    await w.set('app_user', i.userId, { status: 'deactivated' });
    await anAdminStays(w);
    await startJob(w, 'user.hand_over', { from: i.userId, to: i.newOwnerId }, { record: { type: 'app_user', id: i.userId } });
    return { type: 'app_user', id: i.userId };
  },
  differences: (_i, saved) => (saved.status === 'deactivated' ? [] : ['status']),
  async afterUndo(w, list) {
    const job = list.find((c) => c.record.type === 'job' && c.field === 'created')?.record.id, user = list.find((c) => c.record.type === 'app_user')!.record.id;
    if (job) await startJob(w, 'user.hand_back', { job, to: user });
  },
});

/** Names in a role have to exist, or a typing mistake would quietly take a right away. */
async function soundRole(w: Work, i: { actions?: string[] | undefined; hiddenFields?: string[] | undefined }): Promise<void> {
  const all = [...Object.keys(CHANGES), ...Object.keys(READS)], groups = new Set(all.map((a) => a.split('.')[0]));
  const bad = (i.actions ?? []).filter((a) => a !== '*' && !all.includes(a) && !(a.endsWith('.*') && groups.has(a.slice(0, -2))));
  if (bad.length) throw wrong('actions', `there is no action called ${bad.join(', ')}`);
  for (const h of i.hiddenFields ?? []) {
    const [type, field] = [h.slice(0, h.indexOf('.')), h.slice(h.indexOf('.') + 1)];
    const known = KINDS[type]?.fields.some((f) => f.name === field || columnsOf(f).includes(field)) || field === '*' || (type && (await extraFields(w.tx, type)).has(field));
    if (!known) throw wrong('hiddenFields', `there is no field called ${h}. Write it like deal.amount`);
  }
}
export const createRole = action('role.create', {
  description: 'Adds a role: which actions its people may use, which fields they never see, and how far they reach: their own records, their team, everybody below them, or all. "deal.*" stands for all actions on deals.',
  touches: () => [],
  async run(w, i) {
    await soundRole(w, i);
    return { type: 'role', id: await w.add('role', { name: i.name.trim(), actions: i.actions, hidden_fields: i.hiddenFields, reach: i.reach }) };
  },
  differences: false,
});
export const updateRole = action('role.update', {
  description: 'Changes what a role may do, which fields it hides and how far it reaches. It counts for everybody with this role within seconds. The list of actions replaces the old one.',
  touches: () => [],
  async run(w, i) {
    await soundRole(w, i);
    await w.take('role', i.roleId);
    await w.set('role', i.roleId, { actions: i.actions, hidden_fields: i.hiddenFields, reach: i.reach });
    await anAdminStays(w);
    return { type: 'role', id: i.roleId };
  },
  differences: false,
});

export const shareRecord = action('record.share', {
  description: 'Lets one more colleague read or change one record. Use it when somebody outside the team has to help with a single company, deal or case. Only somebody who can change the record can share it.',
  touches: (i) => [{ ...i.record, need: 'write' }],
  async run(w, i) {
    if (isCustom(i.record.type) === false && !['account', 'contact', 'lead', 'deal', 'support_case', 'quote', 'contract'].includes(i.record.type)) throw wrong('record', `a ${nameOf(i.record.type)} is shared in its own settings`);
    await activeUser(w, i.userId, 'userId');
    const key = { record_type: i.record.type, record_id: i.record.id, user_id: i.userId };
    if (await w.look('record_share', key)) await w.set('record_share', key, { access: i.access }); else await w.add('record_share', { ...key, access: i.access });
    return { type: i.record.type, id: i.record.id };
  },
  differences: false,
});
export const unshareRecord = action('record.unshare', {
  description: 'Takes back that a single record was shared with one colleague. The person may still see it for another reason, such as a rule or a team.',
  touches: (i) => [{ ...i.record, need: 'write' }],
  async run(w, i) {
    const key = { record_type: i.record.type, record_id: i.record.id, user_id: i.userId };
    if (!(await w.look('record_share', key))) throw broken('this record isn\'t shared with this person');
    await w.remove('record_share', key);
    return { type: i.record.type, id: i.record.id };
  },
  differences: false,
});

export const GROUP_KINDS: Record<string, 'user' | 'team' | 'role' | 'territory'> = { app_user: 'user', user: 'user', team: 'team', role: 'role', territory: 'territory' };
export const saveSharingRule = action('sharing_rule.save', {
  description: 'Shares all records that fit a condition with a person, a team, a role or a territory, now and in the future. For example: all deals above 100,000 with the finance team, to read.',
  touches: () => [],
  async run(w, i) {
    const kind = GROUP_KINDS[i.shareWith.type];
    if (!kind) throw wrong('shareWith', 'share with a person, a team, a role or a territory');
    if (!['account', 'contact', 'lead', 'deal', 'support_case'].includes(i.type) && !(isCustom(i.type) && await w.look('object_type', { name: i.type }))) throw wrong('type', 'rules work for companies, people, leads, deals, cases and your own kinds of record');
    if (!(await w.look(tableOf(kind === 'user' ? 'app_user' : kind), i.shareWith.id))) throw notFound(kind === 'user' ? 'colleague' : kind);
    await sound(w.tx, i.type, i.when);
    const values = { record_type: i.type, name: i.name.trim(), when_true: i.when, share_with_kind: kind, share_with: i.shareWith.id, access: i.access };
    if (i.ruleId) { await w.take('sharing_rule', i.ruleId); await w.set('sharing_rule', i.ruleId, values); return { type: 'sharing_rule', id: i.ruleId }; }
    return { type: 'sharing_rule', id: await w.add('sharing_rule', values) };
  },
  differences: false,
});
export const deleteSharingRule = action('sharing_rule.delete', {
  description: 'Removes a sharing rule. People who saw records only because of this rule lose them within seconds.',
  touches: () => [],
  async run(w, i) { await w.take('sharing_rule', i.ruleId); await w.remove('sharing_rule', i.ruleId); return { type: 'sharing_rule', id: i.ruleId }; },
  differences: (_i, saved) => (saved.deleted ? [] : ['deleted']),
});

export const saveTeam = action('team.save', {
  description: 'Adds a team or renames it, and says who belongs to it. The list of members replaces the old one. A person belongs to one team at a time.',
  touches: () => [],
  async run(w, i) {
    const id = i.teamId ?? await w.add('team', { name: i.name.trim() });
    if (i.teamId) { await w.take('team', id); await w.set('team', id, { name: i.name.trim() }); }
    if (i.memberIds) {
      const now = (await w.rows<{ id: string }>('select id from app.app_user where team_id = $1', [id])).map((r) => r.id);
      for (const u of now) if (!i.memberIds.includes(u)) await w.set('app_user', u, { team_id: null });
      for (const u of new Set(i.memberIds)) if (!now.includes(u)) { await activeUser(w, u, 'memberIds'); await w.set('app_user', u, { team_id: id }); }
    }
    return { type: 'team', id };
  },
});

export const mapGroup = action('directory.map_group', {
  description: 'Gives everybody in a group of the company directory a role and a team. New members of that group get both by themselves, and people who leave it lose the role.',
  touches: () => [],
  async run(w, i) {
    await w.take('directory_group', i.groupId);
    if (i.roleId && !(await w.look('role', i.roleId))) throw notFound('role');
    if (i.teamId && !(await w.look('team', i.teamId))) throw notFound('team');
    const was = (await w.look('directory_group', i.groupId))!;
    await w.set('directory_group', i.groupId, { role_id: i.roleId, team_id: i.teamId });
    const members = (await w.rows<{ user_id: string }>('select user_id from app.directory_member where group_id = $1', [i.groupId])).map((r) => r.user_id);
    for (const u of members) await followGroups(w, u, was.role_id && was.role_id !== i.roleId ? [was.role_id] : []);
    await anAdminStays(w);
    return { type: 'directory_group', id: i.groupId };
  },
});
/** Gives a person the roles and the team of their directory groups, and takes away roles that no group gives any more. */
export async function followGroups(w: Work, userId: string, maybeGone: readonly string[]): Promise<void> {
  const groups = await w.rows<{ role_id: string | null; team_id: string | null }>('select g.role_id, g.team_id from app.directory_member m join app.directory_group g on g.id = m.group_id where m.user_id = $1 order by g.name', [userId]);
  const give = new Set(groups.flatMap((g) => g.role_id ?? [])), have = new Set((await w.rows<{ role_id: string }>('select role_id from app.user_role where user_id = $1', [userId])).map((r) => r.role_id));
  for (const r of give) if (!have.has(r)) await w.add('user_role', { user_id: userId, role_id: r });
  for (const r of maybeGone) if (have.has(r) && !give.has(r)) await w.remove('user_role', { user_id: userId, role_id: r });
  const team = groups.find((g) => g.team_id)?.team_id;
  if (team) await w.set('app_user', userId, { team_id: team });
}

export const setProvider = action('sign_in.set_provider', {
  description: 'Connects the company\'s own sign-in system by SAML or OpenID Connect, for one or more email domains. The answer names a proof: put it as a TXT entry into the DNS of each domain, and the system is switched on by itself. Secrets never go into the settings: put them into the vault and write the name of the entry here.',
  touches: () => [],
  async run(w, i) {
    const secret = Object.entries(i.settings).find(([k, v]) => /secret|password|private/i.test(k) && !/name$/i.test(k) && typeof v === 'string' && v);
    if (secret) throw wrong(`settings.${secret[0]}`, 'never put a secret here. Put it into the vault, and give the name of the entry as secretName');
    const need = i.kind === 'oidc' ? ['issuer', 'clientId'] : ['entityId', 'signOnAddress'], missing = need.filter((k) => !i.settings[k]);
    if (missing.length) throw new Refused(`the settings miss ${missing.join(', ')}`, 'input_wrong', { fields: missing.map((k) => ({ field: `settings.${k}`, why: 'is needed' })) });
    const domains = [...new Set(i.domains.map((d) => d.trim().toLowerCase()))];
    if (!domains.length || domains.some((d) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d))) throw wrong('domains', 'name at least one domain, such as example.com');
    const taken = await w.row<{ name: string }>('select name from app.sign_in_provider where domains && $1::text[] and name <> $2', [domains, i.name]);
    if (taken) throw broken(`${taken.name} already takes care of one of these domains`);
    // It counts only once every domain has shown the proof in its DNS. Otherwise anybody could speak for the people of another company.
    const old = await w.row<{ id: string; domains: string[]; proof: string | null; is_on: boolean }>('select id, domains, proof, is_on from app.sign_in_provider where name = $1', [i.name]), stays = Boolean(old?.is_on && domains.every((d) => old.domains.includes(d)));
    const values = { kind: i.kind, name: i.name, domains, settings: i.settings, is_the_only_way: i.isTheOnlyWay, is_on: stays, proof: old?.proof ?? `crm-proof=${w.trying ? 'comes when this is saved' : randomBytes(18).toString('base64url')}`, ...(stays ? {} : { proved_at: null }) };
    const id = old ? (await w.set('sign_in_provider', old.id, values), old.id) : await w.add('sign_in_provider', values);
    await startJob(w, 'sign_in.prove', { providerId: id }, { record: { type: 'sign_in_provider', id } });
    return { type: 'sign_in_provider', id };
  },
  differences: false,
});
export const setSignInRules = action('sign_in.set_rules', {
  description: 'Sets how long somebody stays signed in, after how many quiet minutes they are signed out, from which networks people may sign in, and whether a passkey is needed. It counts for sessions that are open too.',
  touches: () => [],
  async run(w, i) {
    if (i.sessionMinutes !== undefined && (i.sessionMinutes < 5 || i.sessionMinutes > 43_200)) throw wrong('sessionMinutes', 'use 5 minutes to 30 days');
    if (i.idleMinutes !== undefined && i.idleMinutes < 5) throw wrong('idleMinutes', 'use at least 5 minutes');
    const values = { session_minutes: i.sessionMinutes, idle_minutes: i.idleMinutes, networks: i.networks, needs_passkey: i.needsPasskey };
    if (await w.row('select 1 from app.sign_in_rule')) await w.set('sign_in_rule', {}, values); else await w.add('sign_in_rule', values);
    return { type: 'sign_in_rule', id: (await w.row<{ id: string }>('select app.tenant() as id'))!.id };
  },
  differences: false,
});
export const endSession = action('session.end', {
  description: 'Signs one device out at once. People do it for their own devices, and an admin for everybody, for example after a phone was lost.',
  touches: () => [],
  async run(w, i) {
    const s = await w.take('user_session', i.sessionId);
    if (w.by && s.user_id !== w.by && await w.around.permissions.mayDo(w.tx, w.by, 'user.update', [], w.actor)) throw notFound('session');
    if (s.ended_at) throw broken('this session is already over');
    await w.set('user_session', i.sessionId, { ended_at: NOW });
    return { type: 'user_session', id: i.sessionId };
  },
  differences: (_i, saved) => (saved.ended_at ? [] : ['ended']),
});

export const askSupport = action('support.ask', {
  description: 'Asks the customer to let our support team in, and says why. Nobody of us sees anything before an admin of the customer says yes.',
  touches: () => [],
  async run(w, i) {
    const may = i.may ?? ['read'], bad = may.filter((m) => m !== 'read' && !(m in CHANGES) && !(m in READS));
    if (bad.length) throw wrong('may', `there is no action called ${bad.join(', ')}`);
    return { type: 'support_grant', id: await w.add('support_grant', { asked_by: i.askedBy, why: i.why, may }) };
  },
  differences: false,
});
export const allowSupport = action('support.allow', {
  description: 'Lets our support team in for some hours, 24 at most, after they said why. Every step they take is written into the audit log. Only a person can say this yes.',
  touches: () => [],
  async run(w, i) {
    const g = await w.take('support_grant', i.grantId);
    if (g.approved_at) throw broken('somebody already said yes to this request');
    if (g.ended_at) throw broken('this request is over');
    if (i.hours < 1 || i.hours > 24) throw wrong('hours', 'use 1 to 24 hours');
    await w.set('support_grant', i.grantId, { approved_by: w.by, approved_at: NOW, ends_at: new Date((await w.now()).getTime() + i.hours * 3_600_000) });
    return { type: 'support_grant', id: i.grantId };
  },
  differences: (_i, saved) => (saved.approved_at ? [] : ['approved']),
});
export const endSupport = action('support.end', {
  description: 'Ends the access of our support team at once, before its time is over, or refuses a request that is still open.',
  touches: () => [],
  async run(w, i) {
    const g = await w.take('support_grant', i.grantId);
    if (g.ended_at) throw broken('this access is already over');
    await w.set('support_grant', i.grantId, { ended_at: NOW });
    return { type: 'support_grant', id: i.grantId };
  },
  differences: (_i, saved) => (saved.ended_at ? [] : ['ended']),
});

const REACH_WORDS = { own: 'sees their own records', team: 'sees the records of their team', managed: 'sees the records of everybody below them', all: 'sees all records' } as const;
export const explainAccess = question('record.explain_access', {
  description: 'Says why a person can see or change a record, and names each rule: as its owner, as a manager, through a team, a role, a territory, a sharing rule, or because somebody shared it.',
  touches: (i) => [{ type: i.type, id: i.id, need: 'read' }],
  async answer(tx, i, actor) {
    const userId = i.userId ?? actor.userId, rights = await rightsOf(tx, userId);
    if (!rights) throw notFound('colleague');
    const v = await viewerFrom(tx, userId, rights.roles), level = (await reachOf(tx, v, [{ type: i.type, id: i.id }])).get(`${i.type} ${i.id}`), because: { rule: string; through?: Ref }[] = [];
    const table = tableOf(i.type), row = (await readBack(tx, { type: i.type, id: i.id })) as { owner_id?: string | null };
    if (rights.person !== 'active') because.push({ rule: 'this person was switched off, so they see nothing' });
    for (const r of rights.roles) if (r.reach !== 'own') because.push({ rule: `their role ${REACH_WORDS[r.reach]}`, through: (await named(tx, [{ type: 'role', id: r.id }]))[0]! });
    if (row.owner_id === userId) because.push({ rule: 'they own it' });
    else if (row.owner_id && v.owners.includes(row.owner_id)) because.push({ rule: 'it belongs to somebody whose records they see', through: (await named(tx, [{ type: 'app_user', id: row.owner_id }]))[0]! });
    const given = (await tx.query<{ access: string; why: string; group_id: string }>('select access, why, group_id from app.record_access where record_type = $1 and record_id = $2 and group_id = any ($3::uuid[]) order by access desc, why', [i.type, i.id, v.groups])).rows;
    for (const g of given) {
      const rule = /^(?:company: )?rule ([0-9a-f-]{36})$/.exec(g.why)?.[1], what = g.access === 'write' ? 'change' : 'read';
      because.push({ rule: rule ? `a sharing rule lets them ${what} it` : `${g.why}: they may ${what} it`, ...(rule ? { through: (await named(tx, [{ type: 'sharing_rule', id: rule }]))[0]! } : {}) });
    }
    if (!because.length && level) because.push({ rule: table === 'custom_record' || row.owner_id === undefined ? 'it belongs to a record that they reach' : 'it is open to everybody with this role' });
    const active = rights.person === 'active';
    return { maySee: active && level !== undefined, mayChange: active && level === 'write', because };
  },
});

export const whoAmI = question('me.get', {
  description: 'Tells who is signed in: the name, the company, the roles, which actions this person may use and which fields stay hidden.',
  touches: () => [],
  async answer(tx, _i, actor) {
    const u = (await tx.query<{ id: string; name: string; email: string; access_version: number }>('select id, name, email, access_version from app.app_user where id = $1', [actor.userId])).rows[0], r = await rightsOf(tx, actor.userId);
    if (!u || !r) throw new Refused('there is no such person here', 'not_signed_in');
    const t = (await tx.query<{ name: string | null; currency: string }>(`select settings ->> 'name' as name, reporting_currency as currency from app.tenant`)).rows[0]!, all = [...Object.keys(CHANGES), ...Object.keys(READS)];
    return {
      user: { type: 'app_user', id: u.id, name: u.name }, email: u.email, tenant: t.name ?? '', currency: t.currency, accessVersion: u.access_version, roles: await named(tx, r.roles.map((x) => ({ type: 'role', id: x.id }))),
      may: all.filter((a) => r.roles.some((x) => allows(x.actions, a))), hiddenFields: r.roles[0]?.hidden.filter((f) => r.roles.every((x) => x.hidden.includes(f))) ?? [],
      flags: (await tx.query<{ flag: string }>('select flag from app.tenant_flag where is_on')).rows.map((x) => x.flag),
    };
  },
});
export { hiderFor, viewerFor };
