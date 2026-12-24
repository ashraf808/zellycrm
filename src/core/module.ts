import { checkChain, getJob, pauseJob, searchAudit, undoRun } from './actions.ts';
import { clearOldEvents } from './events.ts';
import { undoRuns } from './jobs.ts';
import type { Module } from './runtime.ts';
import { sealChain } from './seal.ts';

export const core: Module = {
  id: 'core',
  actions: [undoRun, pauseJob],
  questions: [getJob, searchAudit, checkChain],
  jobs: [undoRuns],
  duties: [
    { name: 'link new entries of the log', module: 'core', every: 10, run: (tx) => sealChain(tx) },
    { name: 'clear old events', module: 'core', every: 86_400, run: (tx) => clearOldEvents(tx) },
  ],
};
