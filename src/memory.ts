// Short memories of one process. Nothing here is the only copy of anything, so it can be thrown away at any moment.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/** Remembers answers for a few seconds. */
export class Short<T> {
  readonly #all = new Map<string, { value: T; until: number }>(); readonly #ms: number; readonly #most: number;
  constructor(seconds: number, most = 20_000) { this.#ms = seconds * 1000; this.#most = most; }
  get(key: string): T | undefined { const x = this.#all.get(key); if (!x) return undefined; if (x.until < Date.now()) { this.#all.delete(key); return undefined; } return x.value; }
  set(key: string, value: T): T {
    if (this.#all.size >= this.#most) for (const k of [...this.#all.keys()].slice(0, Math.ceil(this.#most / 10))) this.#all.delete(k);
    this.#all.set(key, { value, until: Date.now() + this.#ms }); return value;
  }
  drop(key: string): void { this.#all.delete(key); }
  dropWhere(is: (value: T) => boolean): void { for (const [k, x] of this.#all) if (is(x.value)) this.#all.delete(k); }
}
/** Text that a browser carries for us and can neither read nor change, such as the first half of a sign-in. It ends by itself. */
export function sealer(mainKey: string, use: string) {
  const key = Buffer.from(hkdfSync('sha256', Buffer.from(mainKey, 'base64'), use, 'crm cookies', 32));
  return {
    close(value: unknown, seconds: number): string { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(JSON.stringify({ v: value, e: Date.now() + seconds * 1000 })), c.final(), c.getAuthTag()]).toString('base64url'); },
    open<T>(text: string | undefined): T | undefined {
      if (!text) return undefined;
      try {
        const b = Buffer.from(text, 'base64url'), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)).setAuthTag(b.subarray(-16)), x = JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8')) as { v: T; e: number };
        return x.e > Date.now() ? x.v : undefined;
      } catch { return undefined; }
    },
  };
}
export type Sealer = ReturnType<typeof sealer>;
