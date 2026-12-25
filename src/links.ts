// Addresses of the public pages and of the app. A signed one holds the customer, the record and an end, and a seal that only this product can make.
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import type { Pages } from './core/pages.ts';

const bytes = (id: string): Buffer => Buffer.from(id.replaceAll('-', ''), 'hex');
const long = (b: Buffer): string => { const h = b.toString('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
export function links(publicAddress: string, address: string, mainKey: string): Pages {
  const key = Buffer.from(hkdfSync('sha256', Buffer.from(mainKey, 'base64'), '', 'crm public links', 32)), pages = publicAddress.replace(/\/+$/, ''), app = address.replace(/\/+$/, '');
  const seal = (what: string, body: Buffer): Buffer => createHmac('sha256', key).update(`${what}\n`).update(body).digest().subarray(0, 16);
  return {
    open: (name, path = '') => `${pages}/${name}${path ? `/${path.replace(/^\/+/, '')}` : ''}`,
    inside: (path) => `${app}/${path.replace(/^\/+/, '')}`,
    signed(what, tenantId, id, until) {
      const end = Buffer.alloc(4); end.writeUInt32BE(until ? Math.floor(until.getTime() / 1000) : 0);
      const body = Buffer.concat([bytes(tenantId), bytes(id), end]);
      return `${pages}/${what}/${Buffer.concat([body, seal(what, body)]).toString('base64url')}`;
    },
    read(what, text) {
      const all = Buffer.from(text, 'base64url');
      if (all.length !== 52 || all.toString('base64url') !== text) return undefined;
      const body = all.subarray(0, 36), end = body.readUInt32BE(32);
      if (!timingSafeEqual(seal(what, body), all.subarray(36)) || (end && end * 1000 < Date.now())) return undefined;
      return { tenantId: long(body.subarray(0, 16)), id: long(body.subarray(16, 32)) };
    },
  };
}
