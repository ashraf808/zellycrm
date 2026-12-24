// Every request to an address that somebody typed in goes through here: webhooks, web pages, log streams.
// docs/THREAT_MODEL.md: the name is looked up once, addresses inside our own network are refused, and a redirect is an answer and is never followed by itself.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { Refused } from './action.ts';

export interface Answer { status: number; headers: Record<string, string>; body: Uint8Array }
export interface Ask { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string | Uint8Array; seconds?: number; /** More bytes than this end the call. */ most?: number }
export interface Outward { ask(address: string, ask?: Ask): Promise<Answer> }
declare module './action.ts' { interface Ports { outward: Outward } }

const inside = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) inside.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]] as const) inside.addSubnet(a, n, 'ipv6');
/** True for every address that isn't a public one. An IPv4 address that hides in an IPv6 one is looked at as IPv4. */
export function isInside(ip: string): boolean {
  const old = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1] ?? (/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip) ? hex(ip) : undefined);
  if (old) return inside.check(old, 'ipv4');
  const kind = net.isIP(ip);
  return kind === 0 || inside.check(ip, kind === 4 ? 'ipv4' : 'ipv6');
}
const hex = (ip: string): string => { const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip)!, a = Number.parseInt(m[1]!, 16), b = Number.parseInt(m[2]!, 16); return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`; };
const no = (why: string) => new Refused(why, 'outside_down');

/** open: hosts with their port that may lie inside, such as 127.0.0.1:4190 on a computer for building. Empty in the cloud. */
export function outward(open: readonly string[] = [], resolve: typeof dns.promises.lookup = dns.promises.lookup): Outward {
  return { async ask(address, { method = 'GET', headers = {}, body, seconds = 10, most = 5_000_000 } = {}) {
    const url = new URL(address), free = open.includes(url.host);
    if (url.username || url.password) throw no('an address with a password in it is not allowed');
    if (url.protocol !== 'https:' && !(free && url.protocol === 'http:')) throw no('only https addresses are allowed');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const found = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await resolve(host, { all: true }).catch(() => { throw no(`the address ${host} doesn't exist`); });
    if (!found.length || (!free && found.some((f) => isInside(f.address)))) throw no(`${host} is not a public address`);
    const ip = found[0]!;
    return new Promise<Answer>((done, failed) => {
      const req = (url.protocol === 'https:' ? https : http).request(url, {
        method, headers: { ...headers, ...(body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }) }, agent: false, timeout: seconds * 1000,
        // The connection goes to the address that was just checked, whatever the name says a moment later.
        lookup: ((_h: string, o: { all?: boolean }, cb: (e: null, a: unknown, f?: number) => void) => { if (o.all) cb(null, [ip]); else cb(null, ip.address, ip.family); }) as never,
      }, (res) => {
        const parts: Buffer[] = []; let n = 0;
        res.on('data', (b: Buffer) => { n += b.length; if (n > most) { failed(no('the answer is too long')); req.destroy(); return; } parts.push(b); });
        res.on('end', () => { clearTimeout(clock); done({ status: res.statusCode ?? 0, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v ?? ''])), body: new Uint8Array(Buffer.concat(parts)) }); });
        res.on('error', failed);
      });
      const clock = setTimeout(() => req.destroy(no(`no answer after ${seconds} seconds`)), seconds * 1000);
      req.on('timeout', () => req.destroy(no(`no answer after ${seconds} seconds`)));
      req.on('error', (e) => { clearTimeout(clock); failed(e instanceof Refused ? e : no(`${host} can't be reached: ${(e as NodeJS.ErrnoException).code ?? e.message}`)); });
      if (body !== undefined) req.write(body);
      req.end();
    });
  } };
}
