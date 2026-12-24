#!/usr/bin/env node
// Writes docs/api/openapi.json and docs/api/mcp-tools.json from plan/actions.json. With "check" it only says whether they are up to date.
import fs from 'node:fs';
import { readJson } from './lib/plan.mjs';
import { shape, SHARED, TYPES } from './lib/shapes.mjs';

const { actions } = readJson('plan/actions.json'), { errors } = readJson('plan/errors.json'), { modules } = readJson('plan/modules.json');
const name = (m) => modules.find((x) => x.id === m).name, ref = (s) => ({ $ref: `#/components/${s}` }), json = (schema) => ({ 'application/json': { schema } });
const nameOf = (a) => a.name.replace('.', '_');
const riskWords = { read: 'Reads only.', internal: 'Changes data inside the product.', external: 'Reaches somebody outside.', restricted: 'Always needs the yes of an admin when an agent calls it.' };
const words = (a) => [`${a.title}.`, riskWords[a.risk], a.risk === 'read' ? '' : a.undo === 'yes' ? 'It can be undone.' : `It can't be undone: ${a.undo.slice(4)}.`, a.people_only ? 'Only a person can do this, never an agent.' : '', a.long ? 'It starts a long job. Ask job.get how far it is.' : ''].filter(Boolean).join(' ');

/** What a call gives back when it's done. */
const answer = (a) => a.risk === 'read' ? shape(a.gives) : { type: 'object', properties: { run: { ...TYPES.id, description: 'The number of this change. run.undo takes it back.' }, record: ref('schemas/Ref'), version: { type: 'integer' }, saved: { type: 'object', description: 'The record as it was read back after saving.' }, ...(a.long ? { jobId: TYPES.id } : {}), repeated: { type: 'boolean', description: 'True when this retry key was used before. The work was not done again.' } }, required: ['run', 'record', 'saved', ...(a.long ? ['jobId'] : [])], additionalProperties: false };
/** Fields in curly brackets are kept short: everything that is the same for all actions stands once, under components. */
const operation = (a) => ({
  operationId: a.name, summary: a.title, description: words(a), tags: [name(a.module)],
  'x-risk': a.risk, 'x-work': a.work, ...(a.event ? { 'x-event': a.event } : {}), ...(a.people_only ? { 'x-people-only': true } : {}),
  ...(a.risk === 'read' ? {} : { parameters: [ref('parameters/RetryKey'), ref('parameters/TryOnly')] }),
  requestBody: { required: Object.keys(a.input).some((k) => !k.endsWith('?')), content: json(shape(a.input)) },
  responses: { 200: { description: a.risk === 'read' ? 'The answer.' : 'Done, saved and read back. With Try-Only, the changes that would be made.', content: json(a.risk === 'read' ? answer(a) : { oneOf: [answer(a), ref('schemas/Tried')] }) }, ...(a.risk === 'read' ? {} : { 202: ref('responses/NeedsAYes') }), '4XX': ref('responses/Problem'), '5XX': ref('responses/Problem') },
});
const paths = Object.fromEntries(actions.filter((a) => !a.connection_only).map((a) => [`/v1/${a.name.replace('.', '/')}`, { post: operation(a) }]));
const events = [...new Set(actions.flatMap((a) => a.event ?? []))].sort();
const list = (s) => ({ type: 'array', items: s });

const api = {
  openapi: '3.1.1', jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
  info: { title: 'CRM API', version: '1', description: 'Every action of the product, for other programs. Each address stands for one action, and each call is a POST, so that personal data never stands in an address. The same checks run for screens, programs and AI agents. This file is made by scripts/openapi.mjs. Don\'t edit it.' },
  servers: [{ url: 'https://{region}.api.example.com', description: 'Each customer has one home region. Other regions send the call on without keeping it.', variables: { region: { default: 'eu', enum: ['eu', 'us', 'ap'] } } }],
  security: [{ key: [] }], tags: modules.map((m) => ({ name: m.name, description: m.why })), paths,
  webhooks: { event: { post: { operationId: 'event', summary: 'Tells your address that something happened', description: 'The same event can come more than once, and events can come out of order. Its id never changes, so remember the ids you have handled. The event names the record, but holds none of its values: read them with your own key. Answer with 2XX within 10 seconds. Otherwise it is sent again for three days, with longer and longer waits.', parameters: ['webhook-id', 'webhook-timestamp', 'webhook-signature'].map((h) => ({ name: h, in: 'header', required: true, schema: { type: 'string' } })), requestBody: { required: true, content: json(ref('schemas/Event')) }, responses: { '2XX': { description: 'Received.' } } } } },
  components: {
    securitySchemes: { key: { type: 'http', scheme: 'bearer', description: 'A key from api_client.create, or an OAuth 2.1 token of a person. Both act as one person and can never do more than that person.' } },
    parameters: {
      RetryKey: { name: 'Idempotency-Key', in: 'header', required: true, description: 'A new random text for each new request. When a call fails without a clear answer, send it again with the same key: the work is done once at most.', schema: { type: 'string', minLength: 16, maxLength: 200 } },
      TryOnly: { name: 'Try-Only', in: 'header', description: 'With true, nothing is saved, and the answer lists what would change.', schema: { type: 'boolean', default: false } },
    },
    responses: {
      NeedsAYes: { description: 'Nothing was done yet. A person has to agree first. Send the same call with the same key again after the yes, or wait for the event approval.decided.', content: json({ type: 'object', properties: { approvalId: TYPES.id, from: { enum: ['person', 'admin'] }, why: { type: 'string' }, changes: list(ref('schemas/Change')) }, required: ['approvalId', 'from', 'why', 'changes'], additionalProperties: false }) },
      Problem: { description: 'It didn\'t work. code says why.', headers: { 'Retry-After': { description: 'Seconds to wait, with 429 and 503.', schema: { type: 'integer' } } }, content: { 'application/problem+json': { schema: ref('schemas/Problem') } } },
    },
    schemas: {
      ...SHARED,
      Change: { type: 'object', properties: { record: ref('schemas/Ref'), field: { type: 'string' }, from: {}, to: {} }, required: ['record', 'field'], additionalProperties: false },
      Tried: { type: 'object', properties: { changes: list(ref('schemas/Change')) }, required: ['changes'], additionalProperties: false },
      Event: { type: 'object', properties: { id: TYPES.id, topic: { enum: events }, at: TYPES.time, tenant: TYPES.id, record: ref('schemas/Ref'), run: TYPES.id, by: { enum: ['person', 'agent', 'system'] } }, required: ['id', 'topic', 'at', 'tenant', 'run', 'by'], additionalProperties: false },
      Problem: { type: 'object', description: errors.map((e) => `${e.code} (${e.status}): ${e.title}. ${e.do}`).join('\n'), properties: { type: { type: 'string', format: 'uri' }, title: { type: 'string' }, status: { type: 'integer' }, detail: { type: 'string' }, instance: { type: 'string', description: 'The number of this call in our log.' }, code: { enum: errors.map((e) => e.code) }, fields: list({ type: 'object', properties: { field: { type: 'string' }, why: { type: 'string' } }, required: ['field', 'why'] }), rule: { type: 'string' }, why: { type: 'string' }, version: { type: 'integer' } }, required: ['type', 'title', 'status', 'code', 'instance'] },
    },
  },
};

// Tools for other AI agents (MCP). Four tools reach every action, and the 20 most used actions have a tool of their own.
const local = (s) => JSON.parse(JSON.stringify(s).replaceAll('#/components/schemas/', '#/$defs/'));
const defs = (s) => { const t = JSON.stringify(s), used = {}; const add = (x) => { for (const [, n] of x.matchAll(/#\/\$defs\/(\w+)/g)) if (!used[n]) { used[n] = local(SHARED[n] ?? api.components.schemas[n]); add(JSON.stringify(used[n])); } }; add(t); return Object.keys(used).length ? { ...s, $defs: used } : s; };
const hints = (a) => ({ readOnlyHint: a.risk === 'read', destructiveHint: a.risk === 'restricted', idempotentHint: true, openWorldHint: a.risk === 'external' });
const withKey = (a) => { const s = local(shape(a.input)); return a.risk === 'read' ? s : { ...s, properties: { ...s.properties, retryKey: { type: 'string', minLength: 16, description: 'A new random text for each new request. Use the same one when you try again.' }, tryOnly: { type: 'boolean', description: 'Shows what would change, and saves nothing.' } }, required: [...(s.required ?? []), 'retryKey'] }; };
const any = { type: 'object' }, act = { type: 'string', description: 'The name of an action, such as quote.create.' };
const tools = [
  { name: 'find_actions', title: 'Find the right action', description: `Searches all ${actions.filter((a) => !a.connection_only).length} actions by what you want to do. Gives back names, titles and risks.`, inputSchema: { type: 'object', properties: { words: { type: 'string' }, limit: { type: 'integer', maximum: 25 } }, required: ['words'], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: 'describe_action', title: 'See how an action works', description: 'Gives back what goes into one action, what comes out, its risk, and whether it can be undone.', inputSchema: { type: 'object', properties: { action: act }, required: ['action'], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: 'read_with_action', title: 'Run an action that only reads', description: 'Runs one reading action. It refuses any action that changes something.', inputSchema: { type: 'object', properties: { action: act, input: any }, required: ['action', 'input'], additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'run_action', title: 'Run any action', description: 'Runs one action. Call it with tryOnly first to see what would change. If a person has to agree, the answer says so and nothing is done.', inputSchema: { type: 'object', properties: { action: act, input: any, retryKey: { type: 'string', minLength: 16 }, tryOnly: { type: 'boolean' } }, required: ['action', 'input', 'retryKey'], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true } },
  ...actions.filter((a) => a.direct).map((a) => ({ name: nameOf(a), title: a.title, description: words(a), inputSchema: defs(withKey(a)), ...(a.risk === 'read' ? { outputSchema: defs(local(shape(a.gives))) } : {}), annotations: hints(a) })),
];

/** One line for each address, so that a change is easy to see. */
const file = (o) => `{\n${Object.entries(o).map(([k, v]) => `"${k}": ${k === 'paths' ? `{\n${Object.entries(v).map(([p, x]) => `${JSON.stringify(p)}: ${JSON.stringify(x)}`).join(',\n')}\n}` : k === 'tools' ? `[\n${v.map((x) => JSON.stringify(x)).join(',\n')}\n]` : JSON.stringify(v)}`).join(',\n')}\n}\n`;
const files = { 'docs/api/openapi.json': file(api), 'docs/api/mcp-tools.json': file({ note: 'Made by scripts/openapi.mjs. Do not edit it.', protocol: '2026-07-28', tools }) };
if (process.argv[2] === 'check') {
  const old = Object.entries(files).filter(([f, text]) => !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== text).map(([f]) => f);
  if (old.length) { console.error(`out of date: ${old.join(', ')}. Run node scripts/openapi.mjs`); process.exit(1); }
} else for (const [f, text] of Object.entries(files)) { fs.mkdirSync('docs/api', { recursive: true }); fs.writeFileSync(f, text); }
console.log(`${Object.keys(paths).length} addresses, ${events.length} events, ${errors.length} errors and ${tools.length} tools for other agents.`);
