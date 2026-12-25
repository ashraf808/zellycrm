// The post on this computer. Every letter that would leave the house lies in a folder instead, one file for each, so that anybody can read what the product wrote.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Letter, Mailboxes } from '../../src/messages/ports.ts';

interface Kept { id: string; from: string; sentAt: string | null; letter: Letter }
export function folderPost(dir: string): Mailboxes {
  fs.mkdirSync(dir, { recursive: true });
  const at = (id: string) => path.join(dir, `${id.replace(/[^a-z0-9-]/gi, '')}.json`), read = (id: string): Kept | undefined => (fs.existsSync(at(id)) ? JSON.parse(fs.readFileSync(at(id), 'utf8')) as Kept : undefined), write = (k: Kept) => fs.writeFileSync(at(k.id), `${JSON.stringify(k, null, 2)}\n`);
  /** The same key is the same letter, so a second try never makes a second one. */
  const idOf = (key: string): string => createHash('sha256').update(key).digest('hex').slice(0, 24);
  return {
    async draft(box, letter) { const id = idOf(letter.key); if (!read(id)) write({ id, from: box.address, sentAt: null, letter }); return id; },
    async send(box, id, letter) { const k = read(id) ?? { id, from: box.address, sentAt: null, letter }; if (!k.sentAt) write({ ...k, letter, sentAt: new Date().toISOString() }); return id; },
    async state(_box, id, key) { const k = read(id ?? idOf(key)); return k ? (k.sentAt ? 'sent' : 'waiting') : 'unknown'; },
    async read(_box, from) { return { letters: [], cursor: from.cursor ?? 'start', more: false }; },
    async watch() { return null; }, async close() { /* a folder has nothing to close */ },
    async settings() { return null; }, async busy() { return []; },
    async invite(box, m) { const id = idOf(`meeting ${m.key}`); fs.writeFileSync(path.join(dir, `${id}.meeting.json`), `${JSON.stringify({ from: box.address, meeting: m }, null, 2)}\n`); return id; },
    async callOff(box, m, note) { fs.writeFileSync(path.join(dir, `${randomUUID()}.called-off.json`), `${JSON.stringify({ from: box.address, meeting: m, note }, null, 2)}\n`); },
    async meetings(_box, from) { return { changes: [], cursor: from.cursor ?? 'start', more: false }; },
  };
}
