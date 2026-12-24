import { receiveFile } from '../../src/objects/files.ts';
import { everyAction, type Case, type Scene } from './every.ts';

const upload = async (s: Scene, who = 'rina', text = `Name,Country\nCompany ${s.n},DE\n`) => (await receiveFile(s.w.rt, s.c.id, s.id(who), { name: 'list.csv', mediaType: 'text/csv', bytes: Buffer.from(text) })).uploadId;
const field = (s: Scene, more: object = {}) => s.c.make('field.create', { type: 'account', name: `f${s.n}`, label: 'Own field', kind: 'text', holdsPersonalData: false, ...more });
const kind = async (s: Scene) => { const name = `kind${s.n}`; await s.c.act('object.create', { name, label: 'Thing', labelMany: 'Things', fields: [{ name: 'size', label: 'Size', kind: 'number' }] }); return name; };
const view = (s: Scene) => s.c.make('view.save', { type: 'account', name: `View ${s.n}`, filter: { field: 'country', is: '=', value: 'DE' }, columns: ['name'] }, 'rina');
/** Turning a lead into a deal needs a first stage. */
const prepare = async (s: Scene) => { await s.c.sql(`with p as (insert into app.pipeline (tenant_id, name) select app.tenant(), 'Sales' where not exists (select 1 from app.pipeline) returning id) insert into app.stage (tenant_id, pipeline_id, name, position) select app.tenant(), id, 'New', 1 from p`); };
const CASES: Record<string, Case> = {
  // objects
  'object.create': (s) => ({ input: { name: `thing${s.n}`, label: 'Thing', labelMany: 'Things', fields: [{ name: 'weight', label: 'Weight', kind: 'number', canFilter: true }] } }),
  'object.update': async (s) => ({ input: { type: await kind(s), label: 'Better thing' } }), 'object.delete': async (s) => ({ input: { type: await kind(s) } }),
  'field.create': (s) => ({ input: { type: 'contact', name: `extra${s.n}`, label: 'Extra', kind: 'choice', settings: { choices: ['a', 'b'] }, canFilter: true, holdsPersonalData: false } }),
  'field.update': async (s) => ({ input: { fieldId: await field(s), label: 'New label', canFilter: true } }), 'field.delete': async (s) => ({ input: { fieldId: await field(s) } }),
  'layout.create': async (s) => ({ input: { type: 'account', name: `Form ${s.n}`, sections: [{ title: 'Main', fields: ['name', 'country'] }], forRoles: [await s.role('Sales')] } }),
  'layout.update': async (s) => ({ input: { layoutId: await s.c.make('layout.create', { type: 'account', name: `Form ${s.n}`, sections: [{ title: 'Main', fields: ['name'] }], forRoles: [await s.role('Sales')] }), sections: [{ title: 'Main', fields: ['name', 'domain'] }] } }),
  'validation_rule.save': (s) => ({ input: { type: 'lead', name: `Rule ${s.n}`, mustBeTrue: { field: 'name', is: 'filled' }, message: 'A name please' } }),
  'validation_rule.delete': async (s) => ({ input: { ruleId: await s.c.make('validation_rule.save', { type: 'lead', name: `Rule ${s.n}`, mustBeTrue: { field: 'name', is: 'filled' }, message: 'A name please' }) } }),
  'link_type.create': (s) => ({ input: { name: `advises${s.n}`, fromType: 'contact', toType: 'account', words: 'advises', wordsBack: 'is advised by' } }),
  'link.create': async (s) => { const name = `helps${s.n}`; await s.c.act('link_type.create', { name, fromType: 'contact', toType: 'account', words: 'helps', wordsBack: 'is helped by' }); return { input: { linkType: name, fromId: await s.contact(), toId: await s.account() }, who: 'rina' }; },
  'link.end': async (s) => { const name = `knows${s.n}`; await s.c.act('link_type.create', { name, fromType: 'contact', toType: 'account', words: 'knows', wordsBack: 'is known by' }); return { input: { linkId: await s.c.make('link.create', { linkType: name, fromId: await s.contact(), toId: await s.account() }, 'rina') }, who: 'rina' }; },
  'label.save': async (s) => ({ input: { name: `label ${s.n}`, forRoles: [await s.role('Sales manager')] } }),
  'label.set': async (s) => { const label = `secret ${s.n}`; await s.c.act('label.save', { name: label, forRoles: [await s.role('Sales manager')] }); return { input: { record: { type: 'account', id: await s.account({ country: 'DE' }) }, field: 'country', label, isOn: true } }; },
  'view.save': (s) => ({ input: { type: 'account', name: `View ${s.n}`, filter: { field: 'country', is: '=', value: 'DE' }, columns: ['name'] }, who: 'rina' }), 'view.delete': async (s) => ({ input: { viewId: await view(s) }, who: 'rina' }),
  'file.attach': async (s) => ({ input: { uploadId: await upload(s), name: 'list.csv', record: { type: 'account', id: await s.account() } }, who: 'rina' }),
  'file.delete': async (s) => { const fileId = await upload(s); await s.c.act('file.attach', { uploadId: fileId, name: 'list.csv', record: { type: 'account', id: await s.account() } }, 'rina'); return { input: { fileId } }; },
  'custom_record.create': async (s) => ({ input: { type: await kind(s), name: 'One', custom: { size: 3 } } }),
  'custom_record.update': async (s) => ({ input: { recordId: await s.c.make('custom_record.create', { type: await kind(s), name: 'One', custom: { size: 3 } }), version: 1, change: { size: 4, name: 'Two' } } }),
  'record.change_owner': async (s) => ({ input: { records: [{ type: 'account', id: await s.account() }, { type: 'contact', id: await s.contact() }], ownerId: s.id('sam') }, who: 'rina' }),
  'record.delete': async (s) => ({ input: { record: { type: 'contact', id: await s.contact({ email: `x${s.n}@example.test` }) }, version: 1 } }),
  'record.restore': async (s) => { const record = { type: 'contact', id: await s.contact() }; await s.c.act('record.delete', { record, version: 1 }); return { input: { record } }; },
  'record.merge': async (s) => ({ input: { type: 'account', keepId: await s.account({ country: 'DE' }), otherId: await s.account({ domain: `m${s.n}.example` }, 'sam') }, who: 'vera' }),
  // records
  'account.create': (s) => ({ input: { name: `New ${s.n}`, domain: `n${s.n}.example`, country: 'DE' }, who: 'rina' }), 'account.update': async (s) => ({ input: { accountId: await s.account(), version: 1, change: { name: 'Better name', country: 'AT' } }, who: 'rina' }),
  'contact.create': async (s) => ({ input: { name: 'Eva', email: `eva${s.n}@example.test`, phone: '+4915112345678', accountIds: [await s.account()] }, who: 'rina' }), 'contact.update': async (s) => ({ input: { contactId: await s.contact(), version: 1, change: { phone: '+49 30 1234567', accountIds: [await s.account()] } }, who: 'rina' }),
  'lead.create': (s) => ({ input: { name: 'Tom', email: `tom${s.n}@example.test`, company: 'Berg', source: 'fair' }, who: 'rina' }), 'lead.update': async (s) => ({ input: { leadId: await s.lead(), version: 1, change: { status: 'qualified' } }, who: 'rina' }),
  'lead.convert': async (s) => ({ input: { leadId: await s.lead({ company: `Berg ${s.n}`, email: `c${s.n}@berg${s.n}.example` }), makeDeal: true }, who: 'rina' }),
  'activity.log': async (s) => ({ input: { kind: 'note', subject: 'Met them', body: 'They need 40 seats', happenedAt: '2026-12-01T10:00:00Z', records: [{ type: 'account', id: await s.account() }] }, who: 'rina' }),
  'activity.update': async (s) => ({ input: { activityId: await s.c.make('activity.log', { kind: 'note', subject: 'Met them', happenedAt: '2026-12-01T10:00:00Z', records: [{ type: 'account', id: await s.account() }] }, 'rina'), body: 'They need 50 seats', records: [{ type: 'contact', id: await s.contact() }] }, who: 'rina' }),
  'task.create': async (s) => ({ input: { subject: 'Call back', dueAt: '2027-01-05T09:00:00Z', ownerId: s.id('sam'), records: [{ type: 'account', id: await s.account() }] }, who: 'rina' }), 'task.complete': async (s) => ({ input: { taskId: await s.c.make('task.create', { subject: 'Call back' }, 'rina') }, who: 'rina' }),
  'duplicate.dismiss': async (s) => { const n = s.n; await s.account({ name: `Twin ${n}`, domain: `twin${n}.example` }); await s.account({ name: `Twin ${n}`, domain: `twin${n}.example` }); await s.c.settle(); return { input: { pairId: (await s.c.ask('duplicate.find', { type: 'account' })).pairs[0].pairId } }; },
  'duplicate_rule.save': () => ({ input: { type: 'lead', compare: [{ field: 'email', how: 'same', points: 0.95 }], sureFrom: 0.9, maybeFrom: 0.6, whichWins: { '*': 'newest' } } }),
  'import.start': async (s) => ({ input: { jobId: (await s.c.ask('import.preview', { uploadId: await upload(s, 'admin'), type: 'account' })).jobId }, stays: ['import_job'] }),
  'export.start': () => ({ input: { type: 'account', filter: { field: 'country', is: '=', value: 'DE' }, columns: ['name'], format: 'csv' } }),
  // catalog
  'product.save': (s) => ({ input: { code: `P${s.n}`, name: 'Seat', kind: 'recurring', unit: 'seat' } }),
  'bundle.save': async (s) => ({ input: { bundleId: await s.c.make('product.save', { code: `B${s.n}`, name: 'Pack', kind: 'once' }), items: [{ productId: await s.c.make('product.save', { code: `P${s.n}`, name: 'Part', kind: 'once' }), quantity: 2 }] } }),
  'price_book.save': (s) => ({ input: { name: `List ${s.n}`, currency: 'EUR', fromDay: '2027-01-01' } }),
  'price.set': async (s) => ({ input: { priceBookId: await s.c.make('price_book.save', { name: `List ${s.n}`, currency: 'EUR', fromDay: '2027-01-01' }), productId: await s.c.make('product.save', { code: `P${s.n}`, name: 'Seat', kind: 'recurring' }), per: 'month', amount: 40, cost: 10, tiers: [{ from: 100, amount: 35 }] } }),
};
everyAction(['objects', 'records', 'catalog'], CASES, { prepare });
