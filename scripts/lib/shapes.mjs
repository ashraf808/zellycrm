// The short language in plan/actions.json for what goes into an action and what comes out, turned into JSON Schema.
//   dealId: id            must be there
//   nextStep?: text       may be left out
//   status: open|closed   one of these words
//   steps: [n: int, did: text]   a list of rows with these fields
const pattern = (p, words) => ({ type: 'string', pattern: p, ...(words ? { description: words } : {}) });
export const TYPES = {
  text: { type: 'string', maxLength: 100_000 }, id: { type: 'string', format: 'uuid' }, ids: { type: 'array', items: { type: 'string', format: 'uuid' }, maxItems: 1000 },
  int: { type: 'integer' }, ints: { type: 'array', items: { type: 'integer' }, maxItems: 1000 }, number: { type: 'number' }, bool: { type: 'boolean' },
  date: { type: 'string', format: 'date' }, time: { type: 'string', format: 'date-time', description: 'With a time zone, such as 2027-03-01T09:00:00Z.' },
  email: { type: 'string', format: 'email', maxLength: 320 }, phone: pattern('^\\+[1-9][0-9]{6,14}$', 'With the country code, such as +4915112345678.'), address: { type: 'string', format: 'uri', maxLength: 2000 },
  country: pattern('^[A-Z]{2}$', 'Two letters, ISO 3166.'), currency: pattern('^[A-Z]{3}$', 'Three letters, ISO 4217.'),
  list: { type: 'array', items: { type: 'string', maxLength: 10_000 }, maxItems: 1000 }, map: { type: 'object', description: 'Names of fields with their values. record.find on field_def lists the fields that exist.' }, maps: { type: 'array', items: { type: 'object' }, maxItems: 1000 },
  money: { $ref: '#/components/schemas/Money' }, period: { $ref: '#/components/schemas/Period' }, ref: { $ref: '#/components/schemas/Ref' }, refs: { type: 'array', items: { $ref: '#/components/schemas/Ref' }, maxItems: 1000 },
  filter: { $ref: '#/components/schemas/Filter' }, sort: { $ref: '#/components/schemas/Sort' },
};
export const SHARED = {
  Money: { type: 'object', description: 'An amount as text, so that no cent gets lost.', properties: { amount: pattern('^-?[0-9]{1,15}(\\.[0-9]{1,4})?$'), currency: TYPES.currency }, required: ['amount', 'currency'], additionalProperties: false },
  Period: { type: 'object', properties: { from: TYPES.date, to: { ...TYPES.date, description: 'The first day after the period.' } }, required: ['from', 'to'], additionalProperties: false },
  Ref: { type: 'object', description: 'A record: its kind and its ID.', properties: { type: { type: 'string' }, id: TYPES.id, name: { type: 'string' } }, required: ['type', 'id'], additionalProperties: false },
  Sort: { type: 'object', properties: { field: { type: 'string' }, down: { type: 'boolean' } }, required: ['field'], additionalProperties: false },
  Filter: { description: 'One condition, or several joined with all or any.', oneOf: [
    { type: 'object', properties: { field: { type: 'string' }, is: { enum: ['=', '!=', '<', '<=', '>', '>=', 'has', 'starts', 'in', 'empty', 'filled', 'within'] }, value: {} }, required: ['field', 'is'], additionalProperties: false },
    { type: 'object', properties: { all: { type: 'array', items: { $ref: '#/components/schemas/Filter' }, minItems: 1, maxItems: 50 } }, required: ['all'], additionalProperties: false },
    { type: 'object', properties: { any: { type: 'array', items: { $ref: '#/components/schemas/Filter' }, minItems: 1, maxItems: 50 } }, required: ['any'], additionalProperties: false }] },
};

/** Cuts "a: x, b: [c: y, d: z]" at the commas outside of [ ]. */
export function cut(words) {
  const out = []; let deep = 0, now = '';
  for (const ch of words) { deep += ch === '[' ? 1 : ch === ']' ? -1 : 0; if (ch === ',' && deep === 0) { out.push(now.trim()); now = ''; } else now += ch; }
  return [...out, now.trim()].filter(Boolean);
}
export function typeOf(word) {
  const w = word.trim();
  if (w.startsWith('[') && w.endsWith(']')) return { type: 'array', items: shape(Object.fromEntries(cut(w.slice(1, -1)).map((x) => { const i = x.indexOf(': '); return [x.slice(0, i), x.slice(i + 2)]; }))) };
  if (w.includes('|')) return { type: 'string', enum: w.split('|').map((x) => x.trim()) };
  if (!Object.hasOwn(TYPES, w)) throw new Error(`unknown type: ${w}`);
  return TYPES[w];
}
/** The JSON Schema of one line of fields. */
export function shape(fields) {
  const names = Object.keys(fields), bare = (n) => n.replace(/\?$/, '');
  for (const n of names) if (!/^[a-z][A-Za-z0-9]*\??$/.test(n)) throw new Error(`not a name for a field: ${n}`);
  const needed = names.filter((n) => !n.endsWith('?'));
  return { type: 'object', properties: Object.fromEntries(names.map((n) => [bare(n), typeOf(fields[n])])), ...(needed.length ? { required: needed } : {}), additionalProperties: false };
}
