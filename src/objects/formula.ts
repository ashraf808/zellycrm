// Formulas that an admin writes, such as: amount * probability / 100, or if(priority = "high", 1, 5).
// They are read by this small interpreter and never run as code. It knows values, fields and a fixed list of functions, and it can't reach files or the network.
export type Value = number | string | boolean | null;
type Node = { is: 'value'; value: Value } | { is: 'field'; name: string } | { is: 'call'; name: string; with: Node[] } | { is: 'op'; op: string; a: Node; b: Node } | { is: 'minus' | 'not'; a: Node };
export interface Formula { node: Node; fields: string[]; /** It counts days from today, so it has to be worked out again every night. */ daily: boolean }

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([A-Za-z_][A-Za-z0-9_.]*)|(<=|>=|<>|!=|[-+*/%&()=<>,]))/y;
type Token = { t: 'number' | 'text' | 'name' | 'sign'; v: string; at: number };
function tokens(s: string): Token[] {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  let at = 0;
  while (at < s.length) {
    if (!s.slice(at).trim()) break;
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(s);
    if (!m) throw new SyntaxError(`"${s.slice(at).trim().slice(0, 12)}" isn't understood here`);
    const text = m[2] ?? m[3];
    out.push(m[1] !== undefined ? { t: 'number', v: m[1], at } : text !== undefined ? { t: 'text', v: text.replace(/\\(.)/g, '$1'), at } : m[4] !== undefined ? { t: 'name', v: m[4], at } : { t: 'sign', v: m[5]!, at });
    at = TOKEN.lastIndex;
  }
  return out;
}
/** How strongly a sign binds. */
const POWER: Readonly<Record<string, number>> = { or: 1, and: 2, '=': 3, '!=': 3, '<>': 3, '<': 3, '<=': 3, '>': 3, '>=': 3, '&': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
const MOST_DEEP = 40;

const num = (v: Value): number | null => (v === null || v === '' ? null : typeof v === 'boolean' ? Number(v) : typeof v === 'number' ? v : Number.isFinite(Number(v)) ? Number(v) : null);
const text = (v: Value): string => (v === null ? '' : String(v));
const truth = (v: Value): boolean => v === true || (typeof v === 'number' && v !== 0) || (typeof v === 'string' && v !== '' && v.toLowerCase() !== 'false');
const day = (v: Value): number | null => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null; const t = Date.parse(v.length === 10 ? `${v}T00:00:00Z` : v); return Number.isNaN(t) ? null : t; };
const onNumbers = (f: (...n: number[]) => number) => (a: Value[]): Value => { const n = a.map(num); return n.some((x) => x === null) ? null : f(...(n as number[])); };
const DAY = 86_400_000;
/** name: [fewest, most, what it does]. */
const FUNCTIONS: Readonly<Record<string, readonly [number, number, (a: Value[], today: Date) => Value]>> = {
  round: [1, 2, onNumbers((x, d = 0) => { const f = 10 ** Math.min(10, Math.max(0, d)); return Math.round((x + Math.sign(x) * Number.EPSILON) * f) / f; })],
  floor: [1, 1, onNumbers(Math.floor)], ceil: [1, 1, onNumbers(Math.ceil)], abs: [1, 1, onNumbers(Math.abs)],
  min: [1, 20, (a) => { const n = a.map(num).filter((x) => x !== null); return n.length ? Math.min(...n) : null; }], max: [1, 20, (a) => { const n = a.map(num).filter((x) => x !== null); return n.length ? Math.max(...n) : null; }],
  first: [1, 20, (a) => a.find((x) => x !== null && x !== '') ?? null],                     // the first value that is filled
  empty: [1, 1, (a) => a[0] === null || a[0] === ''],
  length: [1, 1, (a) => text(a[0]!).length], lower: [1, 1, (a) => text(a[0]!).toLowerCase()], upper: [1, 1, (a) => text(a[0]!).toUpperCase()], trim: [1, 1, (a) => text(a[0]!).trim()],
  left: [2, 2, (a) => text(a[0]!).slice(0, Math.max(0, num(a[1]!) ?? 0))], right: [2, 2, (a) => { const n = Math.max(0, num(a[1]!) ?? 0); return n ? text(a[0]!).slice(-n) : ''; }],
  contains: [2, 2, (a) => text(a[0]!).toLowerCase().includes(text(a[1]!).toLowerCase())],
  today: [0, 0, (_a, t) => t.toISOString().slice(0, 10)],
  days: [2, 2, (a) => { const x = day(a[0]!), y = day(a[1]!); return x === null || y === null ? null : Math.round((y - x) / DAY); }],   // days from the first date to the second
  add_days: [2, 2, (a) => { const x = day(a[0]!), n = num(a[1]!); return x === null || n === null || Math.abs(n) > 100_000 ? null : new Date(x + n * DAY).toISOString().slice(0, 10); }],
  year: [1, 1, (a) => { const x = day(a[0]!); return x === null ? null : new Date(x).getUTCFullYear(); }], month: [1, 1, (a) => { const x = day(a[0]!); return x === null ? null : new Date(x).getUTCMonth() + 1; }],
};
export const FUNCTION_NAMES = [...Object.keys(FUNCTIONS), 'if'];

export function parseFormula(source: string): Formula {
  if (source.length > 2000) throw new SyntaxError('a formula has at most 2,000 letters');
  const list = tokens(source), fields = new Set<string>(); let i = 0, daily = false;
  const next = () => list[i], sign = (v: string) => next()?.t === 'sign' && next()!.v === v, eat = (v: string) => { if (!sign(v)) throw new SyntaxError(`"${v}" is missing${next() ? ` before "${next()!.v}"` : ' at the end'}`); i += 1; };
  const expr = (least: number, deep: number): Node => {
    if (deep > MOST_DEEP) throw new SyntaxError('this formula goes too deep');
    let a = one(deep + 1);
    for (;;) {
      const t = next(), op = t && (t.t === 'sign' || (t.t === 'name' && ['and', 'or'].includes(t.v.toLowerCase()))) ? t.v.toLowerCase() : '', power = POWER[op];
      if (!power || power < least) return a;
      i += 1;
      a = { is: 'op', op: op === '<>' ? '!=' : op, a, b: expr(power + 1, deep + 1) };
    }
  };
  const one = (deep: number): Node => {
    const t = next();
    if (!t) throw new SyntaxError('something is missing at the end');
    i += 1;
    if (t.t === 'number') return { is: 'value', value: Number(t.v) };
    if (t.t === 'text') return { is: 'value', value: t.v };
    if (t.v === '(') { const e = expr(1, deep + 1); eat(')'); return e; }
    if (t.v === '-') return { is: 'minus', a: expr(6, deep + 1) };
    if (t.t !== 'name') throw new SyntaxError(`"${t.v}" can't stand here`);
    const name = t.v.toLowerCase();
    if (name === 'not') return { is: 'not', a: expr(3, deep + 1) };
    if (name === 'true' || name === 'false') return { is: 'value', value: name === 'true' };
    if (name === 'null') return { is: 'value', value: null };
    if (!sign('(')) { fields.add(t.v); return { is: 'field', name: t.v }; }
    eat('(');
    const args: Node[] = [];
    if (!sign(')')) for (;;) { args.push(expr(1, deep + 1)); if (sign(',')) i += 1; else break; }
    eat(')');
    const [low, high] = name === 'if' ? [2, 3] : FUNCTIONS[name] ?? [];
    if (low === undefined || high === undefined) throw new SyntaxError(`there is no function called ${t.v}. Use one of ${FUNCTION_NAMES.join(', ')}`);
    if (args.length < low || args.length > high) throw new SyntaxError(`${name} needs ${low === high ? low : `${low} to ${high}`} values, and it has ${args.length}`);
    if (name === 'today') daily = true;
    return { is: 'call', name, with: args };
  };
  if (!list.length) throw new SyntaxError('this formula is empty');
  const node = expr(1, 0);
  if (i < list.length) throw new SyntaxError(`"${next()!.v}" can't stand here`);
  return { node, fields: [...fields], daily };
}

export function work(f: Formula, valueOf: (field: string) => Value, today: Date): Value {
  const go = (n: Node): Value => {
    switch (n.is) {
      case 'value': return n.value;
      case 'field': return valueOf(n.name);
      case 'minus': { const x = num(go(n.a)); return x === null ? null : -x; }
      case 'not': return !truth(go(n.a));
      case 'call': return n.name === 'if' ? (truth(go(n.with[0]!)) ? go(n.with[1]!) : n.with[2] ? go(n.with[2]) : null) : FUNCTIONS[n.name]![2](n.with.map(go), today);
      case 'op': return op(n.op, go(n.a), () => go(n.b));
    }
  };
  const v = go(f.node);
  return typeof v === 'number' && !Number.isFinite(v) ? null : v;
}
function op(sign: string, a: Value, later: () => Value): Value {
  if (sign === 'and') return truth(a) && truth(later());
  if (sign === 'or') return truth(a) || truth(later());
  const b = later();
  if (sign === '&') return text(a) + text(b);
  if (sign === '=' || sign === '!=') { const x = num(a), y = num(b), same = a === null || b === null ? text(a) === text(b) : x !== null && y !== null ? x === y : text(a).toLowerCase() === text(b).toLowerCase(); return same === (sign === '='); }
  if (['<', '<=', '>', '>='].includes(sign)) {
    if (a === null || b === null) return false;
    const x = num(a), y = num(b), c = x !== null && y !== null ? x - y : text(a).localeCompare(text(b));
    return sign === '<' ? c < 0 : sign === '<=' ? c <= 0 : sign === '>' ? c > 0 : c >= 0;
  }
  if ((sign === '+' || sign === '-') && day(a) !== null && num(b) !== null && num(a) === null) return new Date(day(a)! + (sign === '+' ? 1 : -1) * num(b)! * DAY).toISOString().slice(0, 10);
  const x = num(a), y = num(b);
  if (x === null || y === null) return null;
  return sign === '+' ? x + y : sign === '-' ? x - y : sign === '*' ? x * y : y === 0 ? null : sign === '/' ? x / y : x % y;
}
