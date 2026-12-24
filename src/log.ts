// One line of JSON for each thing worth knowing. It holds numbers of records and people, and never a name, an address, a text or a key.
export type Level = 'info' | 'warn' | 'error';
export type Log = (level: Level, what: string, more?: Record<string, unknown>) => void;
const HIDE = /(authorization|cookie|secret|password|token|key|email|phone|name|address|body|text)$/i;
/** An error with its place in the code. Its words can hold values of a customer, so they are cut to the part before the first quote. */
export const trouble = (e: unknown): Record<string, unknown> => { const x = e as { name?: string; code?: string; message?: string; stack?: string }; return { error: x?.name ?? 'Error', ...(x?.code ? { errorCode: x.code } : {}), words: String(x?.message ?? e).split(/["'“]/)[0]!.slice(0, 200), where: (x?.stack ?? '').split('\n').slice(1, 6).map((l) => l.trim().replace(/^at /, '')) }; };
export const toLines = (write: (line: string) => void = (l) => process.stdout.write(`${l}\n`)): Log => (level, what, more = {}) => write(JSON.stringify({ at: new Date().toISOString(), level, what, ...Object.fromEntries(Object.entries(more).filter(([k]) => !HIDE.test(k))) }));
export const quiet: Log = () => undefined;
