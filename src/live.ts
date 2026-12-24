// The live line tells an open screen that something changed, so that it asks again. It sends the kind and the number of a record, and never a value.
// Each person hears only about records that they reach. A person who lost access hears nothing from the next event on.
import type { Ref, Tx } from './core/action.ts';
import { reachOf, viewerFor } from './access/reach.ts';
import { isKnown } from './access/rules.ts';
import type { Runtime } from './core/runtime.ts';

export interface Said { topic: string; type?: string; id?: string; run?: string; by?: string }
interface Line { userId: string; send(what: Said): void }
interface Room { lines: Set<Line>; seen: Map<string, number>; busy: boolean; again: boolean }
/** Two changes can be saved in another order than they began. So each look goes back a little, and what was sent already is left out. */
const BACK_SECONDS = 30, MOST = 500;
const asId = (ms: number): string => { const h = Math.max(0, Math.floor(ms)).toString(16).padStart(12, '0'); return `${h.slice(0, 8)}-${h.slice(8)}-7000-8000-000000000000`; };

export function live(rt: Runtime, failed: (e: unknown) => void = () => undefined) {
  const rooms = new Map<string, Room>();
  const fresh = async (tx: Tx, room: Room) => (await tx.query<{ id: string; topic: string; record: Ref | null; run: string | null; by: string | null }>(`select id, topic, payload -> 'record' as record, payload ->> 'run' as run, payload ->> 'by' as by from app.outbox where id > $1 order by id desc limit $2`, [asId(Date.now() - BACK_SECONDS * 1000), MOST])).rows.filter((e) => !room.seen.has(e.id)).reverse();
  const look = async (tenantId: string, room: Room): Promise<void> => {
    if (room.busy) { room.again = true; return; }
    room.busy = true;
    try {
      do {
        room.again = false;
        const work = await rt.for(tenantId, async (tx) => {
          const events = await fresh(tx, room), out: { line: Line; said: Said }[] = [];
          if (!events.length) return { events, out };
          const refs = [...new Map(events.filter((e) => e.record && isKnown(e.record.type)).map((e) => [`${e.record!.type} ${e.record!.id}`, e.record!])).values()], people = new Set([...room.lines].map((l) => l.userId)), sees = new Map<string, Set<string>>();
          for (const id of people) sees.set(id, new Set((await reachOf(tx, await viewerFor(tx, id, 'record.get'), refs)).keys()));
          for (const line of room.lines) for (const e of events) {
            const r = e.record, open = r && sees.get(line.userId)!.has(`${r.type} ${r.id}`);
            // A kind that everybody may know about, without saying which one it was. Nothing at all about records that this person can't reach.
            if (!r || open) out.push({ line, said: { topic: e.topic, ...(r ? { type: r.type, id: r.id } : {}), ...(e.run ? { run: e.run } : {}), ...(e.by ? { by: e.by } : {}) } });
          }
          return { events, out };
        });
        const now = Date.now(); for (const e of work.events) room.seen.set(e.id, now); for (const [k, t] of room.seen) if (now - t > 2 * BACK_SECONDS * 1000) room.seen.delete(k);
        for (const { line, said } of work.out) if (room.lines.has(line)) line.send(said);
      } while (room.again && room.lines.size);
    } catch (e) { failed(e); } finally { room.busy = false; }
  };
  return {
    /** Opens a line for one person. The answer closes it. */
    async open(tenantId: string, userId: string, send: (what: Said) => void): Promise<() => void> {
      let room = rooms.get(tenantId);
      if (!room) { room = { lines: new Set(), seen: new Map(), busy: false, again: false }; rooms.set(tenantId, room); }
      const mine = room, line: Line = { userId, send };
      if (!mine.lines.size) for (const e of await rt.for(tenantId, (tx) => fresh(tx, mine))) mine.seen.set(e.id, Date.now());   // what happened before is on the screen already
      mine.lines.add(line);
      return () => { mine.lines.delete(line); if (!mine.lines.size && rooms.get(tenantId) === mine) rooms.delete(tenantId); };
    },
    /** Something was saved for this customer. */
    heard(tenantId: string): void { const room = rooms.get(tenantId); if (room?.lines.size) void look(tenantId, room); },
    /** The line to the database was away for a moment, so every room looks once by itself. */
    all(): void { for (const [id, room] of rooms) void look(id, room); },
    count(): number { let n = 0; for (const r of rooms.values()) n += r.lines.size; return n; },
  };
}
export type Live = ReturnType<typeof live>;
