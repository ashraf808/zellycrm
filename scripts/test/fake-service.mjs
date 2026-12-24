// A stand-in for the mail service, the card and the signature service. It writes down each act, and refuses what a test tells it to refuse.
import fs from 'node:fs';
import path from 'node:path';
let text = ''; for await (const c of process.stdin) text += c;
const act = JSON.parse(text), f = path.join(process.env.FAKE_DIR, 'service.txt');
if (process.env.REFUSE && act.what.includes(process.env.REFUSE)) { console.log(JSON.stringify({ ok: false, why: 'The card refused it.' })); process.exit(0); }
fs.appendFileSync(f, `${act.kind} ${act.what}\n`);
console.log(JSON.stringify({ ok: true, ref: `ref-${fs.readFileSync(f, 'utf8').trim().split('\n').length}` }));
