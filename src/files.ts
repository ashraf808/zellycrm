// Where files lie: in a folder, or in any store that speaks S3. A link to a file works for a few minutes and comes from an address of its own.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import type { Ports } from './core/action.ts';
import { sealer } from './memory.ts';

type Files = NonNullable<Ports['files']>; type Scanner = NonNullable<Ports['scanner']>;
const KEY = /^[\w-]+(\/[\w.-]+)+$/;
/** The headers under which every file leaves. The browser never shows a page or runs a script out of a file. */
const HEAD = { 'content-security-policy': `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=300', 'referrer-policy': 'no-referrer' };
/** Kinds that a browser may show itself. All others are saved to the disk. */
const SHOWN = /^(image\/(png|jpeg|gif|webp|avif)|application\/pdf|text\/plain)$/;

/** Files in a folder, for one computer. The server hands them out itself, at an address that isn't the one of the app. */
export function folderStore(dir: string, address: URL, mainKey: string): { store: Files; answer: http.RequestListener } {
  const seal = sealer(mainKey, 'files'), at = (key: string): string => { if (!KEY.test(key) || key.includes('..')) throw new Error('not a key of a file'); return path.join(dir, ...key.split('/')); };
  return {
    store: {
      async put(key, bytes) { const f = at(key); await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(`${f}.part`, bytes); await fs.promises.rename(`${f}.part`, f); },
      async get(key, from = 0, to = Infinity) { const h = await fs.promises.open(at(key)); try { const { size } = await h.stat(), end = Math.min(to, size), b = Buffer.alloc(Math.max(0, end - from)); await h.read(b, 0, b.length, from); return new Uint8Array(b); } finally { await h.close(); } },
      async link(key, name, mediaType, seconds) { return new URL(`/file/${seal.close({ key, name, mediaType }, seconds)}`, address).href; },
      async remove(key) { await fs.promises.rm(at(key), { force: true }); },
    },
    answer(req, res) {
      const f = req.method === 'GET' ? seal.open<{ key: string; name: string; mediaType: string }>(/^\/file\/([\w-]+)$/.exec(req.url ?? '')?.[1]) : undefined;
      if (!f) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('This link has ended. Open the file again in the CRM.'); return; }
      const kind = SHOWN.test(f.mediaType) ? f.mediaType : 'application/octet-stream', s = fs.createReadStream(at(f.key));
      s.on('error', () => { if (!res.headersSent) res.writeHead(404, { 'content-type': 'text/plain' }); res.end(); });
      s.on('open', () => { res.writeHead(200, { ...HEAD, 'content-type': kind, 'content-disposition': `${kind === 'application/octet-stream' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.name)}` }); s.pipe(res); });
    },
  };
}

/** Asks a ClamAV daemon. address: tcp://scanner:3310. A scanner that doesn't answer is an error, so the file stays closed and is looked at again. */
export function clamav(address: string): Scanner {
  const u = new URL(address), port = Number(u.port) || 3310;
  return { scan: (bytes) => new Promise((done, failed) => {
    const s = net.connect(port, u.hostname), parts: Buffer[] = [];
    s.setTimeout(60_000, () => s.destroy(new Error('the scanner doesn\'t answer'))); s.on('error', failed); s.on('data', (b: Buffer) => { parts.push(b); });
    s.on('close', () => { const t = Buffer.concat(parts).toString('utf8').replaceAll('\0', '').trim(); if (/: OK$/.test(t)) done({ clean: true }); else if (/FOUND$/.test(t)) done({ clean: false }); else failed(new Error(`the scanner said: ${t.slice(0, 100) || 'nothing'}`)); });
    s.on('connect', () => {
      s.write('zINSTREAM\0'); const size = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
      for (let i = 0; i < bytes.length; i += 1_000_000) { const p = bytes.subarray(i, i + 1_000_000); s.write(size(p.length)); s.write(p); }
      s.write(size(0));
    });
  }) };
}
