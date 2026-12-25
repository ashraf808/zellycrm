import { everyAction, type Case, type Scene } from './every.ts';

const starts = { on: 'event', topic: 'account.created', type: 'account' }, task = (subject: string) => ({ do: 'act', action: 'task.create', input: { subject } });
const propose = (s: Scene, steps: object[] = [task('One')]) => s.c.make('automation.propose', { words: `Automation ${s.n}`, starts, steps }, 'vera');
const ready = async (s: Scene, steps?: object[]) => { const id = await propose(s, steps); await s.c.sql('update app.automation_version set tested_at = now() where automation_id = $1', [id]); return id; };
const live = async (s: Scene, steps?: object[]) => { const id = await ready(s, steps); await s.c.act('automation.publish', { automationId: id, version: 1 }); return id; };
/** A run that waits, or one that failed because its record is locked by a rule. */
const run = async (s: Scene, steps: object[]) => { const id = await live(s, steps); await s.account(); await s.c.settle(); return s.one('select id from app.automation_run where automation_id = $1 limit 1', [id]); };
const CASES: Record<string, Case> = {
  'automation.propose': (s) => ({ input: { words: `When a company is added, create a task to say hello ${s.n}`, name: 'Hello' }, who: 'vera' }),
  'automation.publish': async (s) => ({ input: { automationId: await ready(s), version: 1 } }),
  'automation.pause': async (s) => ({ input: { automationId: await live(s), isPaused: true } }),
  'automation.new_secret': async (s) => { const id = await s.c.make('automation.propose', { words: 'From outside', starts: { on: 'webhook' }, steps: [task('One')] }); await s.c.sql('update app.automation_version set tested_at = now() where automation_id = $1', [id]); await s.c.act('automation.publish', { automationId: id, version: 1 }); return { input: { automationId: id } }; },
  'automation.retry': async (s) => ({ input: { runId: await run(s, [{ do: 'act', action: 'account.update', input: { accountId: '{{record.id}}', change: { country: '{{record.name}}' } } }]) } }),
  'automation.stop_run': async (s) => ({ input: { runId: await run(s, [{ do: 'wait', days: 3 }, task('Later')]) } }),
};
everyAction(['automation'], CASES);
