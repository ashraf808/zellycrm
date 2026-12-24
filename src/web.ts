// The web app as files. They are read once at the start and served from memory, already packed small.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import type { FastifyReply, FastifyRequest } from 'fastify';

const KINDS: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
interface Served { kind: string; plain: Buffer; br?: Buffer; gz?: Buffer; tag: string; stays: boolean }
export interface WebFiles { answer(req: FastifyRequest, res: FastifyReply): boolean }
/** files: the address that files of customers come from. It is another one than the app, so that a file never runs inside it. */
export function webFiles(dir: string, files: URL): WebFiles | undefined {
  if (!fs.existsSync(path.join(dir, 'index.html'))) return undefined;
  const all = new Map<string, Served>();
  for (const f of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) if (f.isFile()) {
    const full = path.join(f.parentPath, f.name), plain = fs.readFileSync(full), ext = path.extname(f.name), small = plain.length > 1000 && !['.png', '.woff2', '.ico'].includes(ext), name = `/${path.relative(dir, full).split(path.sep).join('/')}`;
    all.set(name, { kind: KINDS[ext] ?? 'application/octet-stream', plain, tag: `"${createHash('sha256').update(plain).digest('base64url').slice(0, 20)}"`, stays: name.startsWith('/assets/'), ...(small ? { br: brotliCompressSync(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }), gz: gzipSync(plain, { level: 9 }) } : {}) });
  }
  const policy = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: ${files.origin}; font-src 'self'; connect-src 'self' ${files.origin}; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; require-trusted-types-for 'script'`;
  return { answer(req, res) {
    const at = decodeURI(req.url.split('?')[0]!), known = all.get(at);
    if (!known && (/^\/(v1|sign-|assets|hooks|scim|mcp)/.test(at) || /\.[a-z0-9]{2,5}$/.test(at))) return false;   // every other address is a place inside the app
    const f = known ?? all.get('/index.html')!, want = String(req.headers['accept-encoding'] ?? '');
    void res.header('etag', f.tag).header('cache-control', f.stays ? 'public, max-age=31536000, immutable' : 'no-cache').header('vary', 'accept-encoding');
    if (f.kind.startsWith('text/html')) void res.header('content-security-policy', policy).header('permissions-policy', 'camera=(), geolocation=(), payment=(), usb=()');
    if (req.headers['if-none-match'] === f.tag) { void res.status(304).send(); return true; }
    const body = f.br && /\bbr\b/.test(want) ? (void res.header('content-encoding', 'br'), f.br) : f.gz && /\bgzip\b/.test(want) ? (void res.header('content-encoding', 'gzip'), f.gz) : f.plain;
    void res.header('content-type', f.kind).send(body); return true;
  } };
}
