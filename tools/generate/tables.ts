// Writes src/core/tables.ts: the columns, keys and choices of every table, read from the real database after all migrations.
// So a wrong column name or a wrong choice in an action is found by the type check, and not by a customer.
//   node tools/generate/tables.ts [check]
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const OUT = 'src/core/tables.ts', files = fs.readdirSync('db').filter((f) => /^\d{3}_.*\.sql$/.test(f) && f !== '000_global.sql').sort();
const pg = new PGlite({ extensions: { pg_trgm } });
for (const f of files) await pg.exec(fs.readFileSync(`db/${f}`, 'utf8'));
const rows = async <T>(sql: string) => (await pg.query<T>(sql)).rows;
const cols = await rows<{ t: string; c: string; type: string; needed: boolean; has_default: boolean }>(`select c.relname as t, a.attname as c, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as needed, a.atthasdef as has_default from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relispartition and a.attnum > 0 and not a.attisdropped order by c.relname, a.attnum`);
const keys = await rows<{ t: string; cols: string[] }>(`select c.conrelid::regclass::text as t, array(select a.attname::text from unnest(c.conkey) with ordinality x(n, i) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = x.n order by x.i) as cols from pg_constraint c where c.contype = 'p' and c.connamespace = 'app'::regnamespace and c.conparentid = 0`);
const others = await rows<{ t: string; kind: string; to: string | null; cols: string[]; partial: boolean }>(`select i.indrelid::regclass::text as t, 'u' as kind, null as to, array(select a.attname::text from unnest(i.indkey::int2[]) with ordinality x(n, k) join pg_attribute a on a.attrelid = i.indrelid and a.attnum = x.n order by x.k) as cols, i.indpred is not null or i.indexprs is not null as partial from pg_index i join pg_class r on r.oid = i.indrelid join pg_namespace n on n.oid = r.relnamespace where n.nspname = 'app' and i.indisunique and not i.indisprimary and not r.relispartition
  union all select c.conrelid::regclass::text, 'f', c.confrelid::regclass::text, array(select a.attname::text from unnest(c.conkey) with ordinality x(n, i) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = x.n order by x.i), false from pg_constraint c where c.contype = 'f' and c.connamespace = 'app'::regnamespace and c.conparentid = 0 order by 1, 2, 4`);
const bare = (t: string) => t.replace(/^app\./, ''), without = (c: string[]) => c.filter((x) => x !== 'tenant_id');
const checks = await rows<{ t: string; def: string }>(`select conrelid::regclass::text as t, pg_get_constraintdef(oid) as def from pg_constraint where contype = 'c' and connamespace = 'app'::regnamespace and conparentid = 0`);
const choice = new Map<string, string[]>();
for (const k of checks) { const m = /^CHECK \(\((\w+) = ANY \(ARRAY\[(.*)\]\)\)\)$/.exec(k.def); if (m) choice.set(`${k.t.replace(/^app\./, '')}.${m[1]}`, [...m[2]!.matchAll(/'((?:[^']|'')*)'::text/g)].map((x) => x[1]!.replaceAll("''", "'"))); }
const ts = (t: string, c: string, type: string): string => {
  const one = choice.get(`${t}.${c}`);
  if (one) return one.map((x) => `'${x.replaceAll("'", "\\'")}'`).join(' | ');
  if (type.endsWith('[]')) return 'readonly string[]';
  if (type === 'boolean') return 'boolean';
  if (type === 'jsonb') return 'Json';
  if (type === 'bytea') return 'Uint8Array';
  if (type === 'date' || type.startsWith('timestamp')) return 'When';
  if (/^(integer|smallint|double precision)/.test(type)) return 'number';
  if (/^(bigint|numeric)/.test(type)) return 'number | string';
  return 'string';
};
/** What a query gives back: numbers with decimals and moments come as text, so that nothing is rounded on the way. */
const row = (t: string, c: string, type: string): string => {
  const one = choice.get(`${t}.${c}`);
  if (one) return one.map((x) => `'${x.replaceAll("'", "\\'")}'`).join(' | ');
  if (type.endsWith('[]')) return 'string[]';
  if (type === 'jsonb') return 'any';
  if (type === 'boolean') return 'boolean';
  if (type === 'bytea') return 'Uint8Array';
  if (/^(integer|smallint|double precision|bigint)/.test(type)) return 'number';
  return 'string';
};
const tables = [...new Set(cols.map((c) => c.t))];
const extra = (t: string): string => {
  const mine = others.filter((o) => bare(o.t) === t), u = mine.filter((o) => o.kind === 'u' && !o.partial).map((o) => without(o.cols)), f = mine.filter((o) => o.kind === 'f' && without(o.cols).length === 1).map((o) => [without(o.cols)[0]!, bare(o.to!)] as const);
  return `${u.length ? `, unique: [${u.map((c) => `[${c.map((x) => `'${x}'`).join(', ')}]`).join(', ')}]` : ''}${f.length ? `, links: { ${f.map(([c, to]) => `${c}: '${to}'`).join(', ')} }` : ''}`;
};
const text = `// Made by tools/generate/tables.ts from the files in db/. Don't change it by hand: add a migration and run npm run generate.
/** A moment. NOW is the time of the transaction, so that a dry run and the real run say the same. */
export const NOW = Symbol('now');
export type When = string | Date | typeof NOW;
export type Json = unknown;

export interface Tables {
${tables.map((t) => `  ${t}: { ${cols.filter((c) => c.t === t && c.c !== 'tenant_id').map((c) => { const may = !c.needed || c.has_default; return `${/^[a-z_][a-z0-9_]*$/.test(c.c) ? c.c : `'${c.c}'`}${may ? '?' : ''}: ${ts(t, c.c, c.type)}${c.needed ? '' : ' | null'}`; }).join('; ')} };`).join('\n')}
}
export type TableName = keyof Tables;
/** The same tables, as a query gives them back. */
export interface Rows {
${tables.map((t) => `  ${t}: { ${cols.filter((c) => c.t === t && c.c !== 'tenant_id').map((c) => `${c.c}: ${row(t, c.c, c.type)}${c.needed ? '' : ' | null'}`).join('; ')} };`).join('\n')}
}
/** key: the columns of the primary key without the tenant. version: the column that counts the changes. unique: other columns that together stand only once. links: columns that point at one row of another table. */
export interface Table { key: readonly string[]; version?: string; bin?: true; unique?: readonly (readonly string[])[]; links?: Readonly<Record<string, TableName>>; columns: Readonly<Record<string, string>> }
export const tables: { readonly [T in TableName]: Table } = {
${tables.map((t) => { const mine = cols.filter((c) => c.t === t && c.c !== 'tenant_id'), key = keys.find((k) => k.t.replace(/^app\./, '') === t)!.cols.filter((c) => c !== 'tenant_id'), has = (c: string) => mine.some((x) => x.c === c), v = has('edit_version') ? 'edit_version' : has('version') && has('changed_at') ? 'version' : ''; return `  ${t}: { key: [${key.map((k) => `'${k}'`).join(', ')}]${v ? `, version: '${v}'` : ''}${v && has('deleted_at') ? ', bin: true' : ''}${extra(t)}, columns: { ${mine.map((c) => `${c.c}: '${c.type}'`).join(', ')} } },`; }).join('\n')}
};
`;
if (process.argv[2] === 'check') { if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) { console.error(`${OUT} is out of date. Run npm run generate`); process.exit(1); } console.log(`${OUT} says the same as the database.`); }
else { fs.writeFileSync(OUT, text); console.log(`${OUT}: ${tables.length} tables, ${cols.length} columns.`); }
await pg.close();
process.exit(0);
