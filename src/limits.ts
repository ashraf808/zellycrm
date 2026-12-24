// How many calls each program and each customer may make. A bucket fills up again with time, and a call takes one drop out of it.
// Several processes share their buckets in Valkey. When it is away, each process counts for itself, and the product goes on.
import { Redis } from 'iovalkey';

export interface Buckets {
  /** Takes one. 0 means go on, and anything else is the seconds to wait. aSecond: how fast it fills up. most: how many fit in. */
  take(name: string, aSecond: number, most: number): Promise<number>;
  close(): Promise<void>;
}
export function inMemory(now: () => number = Date.now): Buckets {
  const all = new Map<string, { left: number; at: number }>();
  return {
    async take(name, aSecond, most) {
      const t = now(), b = all.get(name) ?? { left: most, at: t };
      if (all.size > 50_000) for (const [k, x] of all) if (t - x.at > 600_000) all.delete(k);
      b.left = Math.min(most, b.left + ((t - b.at) / 1000) * aSecond); b.at = t; all.set(name, b);
      if (b.left < 1) return Math.max(1, Math.ceil((1 - b.left) / aSecond));
      b.left -= 1; return 0;
    },
    async close() { all.clear(); },
  };
}
const SCRIPT = `local t = redis.call('TIME') local now = tonumber(t[1]) + tonumber(t[2]) / 1000000
local b = redis.call('HMGET', KEYS[1], 'left', 'at') local rate, most = tonumber(ARGV[1]), tonumber(ARGV[2])
local left = math.min(most, (tonumber(b[1]) or most) + (now - (tonumber(b[2]) or now)) * rate) local wait = 0
if left < 1 then wait = math.max(1, math.ceil((1 - left) / rate)) else left = left - 1 end
redis.call('HSET', KEYS[1], 'left', tostring(left), 'at', tostring(now)) redis.call('EXPIRE', KEYS[1], math.ceil(most / rate) + 5) return wait`;
export function inValkey(address: string, trouble: (why: string) => void = () => undefined): Buckets {
  const own = inMemory(), line = new Redis(address, { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000, commandTimeout: 200, lazyConnect: false, retryStrategy: (n) => Math.min(n * 500, 10_000) });
  let away = false; line.on('error', (e: Error) => { if (!away) trouble(e.message); away = true; }); line.on('ready', () => { away = false; });
  return {
    async take(name, aSecond, most) { try { return Number(await line.eval(SCRIPT, 1, `crm:limit:${name}`, String(aSecond), String(most))); } catch { return own.take(name, aSecond, most); } },
    async close() { line.disconnect(); await own.close(); },
  };
}
