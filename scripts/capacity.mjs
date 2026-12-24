#!/usr/bin/env node
// Works out how large the servers have to be, from plan/capacity.json.
import { pathToFileURL } from 'node:url';
import { readJson } from './lib/plan.mjs';

export function capacity(name, c = readJson('plan/capacity.json')) {
  const s = c.sizes[name], m = c.measured, g = c.guessed, people = s.customers * s.people_each;
  const changes = s.agent_actions_a_second_at_peak * g.share_of_agent_actions_that_change_something + s.requests_a_second_at_peak * g.share_of_requests_that_change_something;
  const all = s.agent_actions_a_second_at_peak + s.requests_a_second_at_peak, reads = all - changes;
  const main = changes * (m.core_ms_for_a_change + g.core_ms_for_the_listeners_of_a_change) / 1000, copy = reads * g.core_ms_for_a_read / 1000;
  const changesDay = s.agent_actions_a_day * g.share_of_agent_actions_that_change_something + people * g.changes_a_day_for_each_person, gbDay = changesDay * m.kb_of_proof_for_a_change / 1e6;
  return {
    people, changes_a_second: changes, reads_a_second: reads,
    database_cores_needed: { main: main / g.busy_at_peak, reading: copy / g.busy_at_peak }, database_cores_planned: { main: s.databases * s.cores_each, reading: name === 'pilot' ? 0 : s.databases * s.cores_each },
    server_cores_needed: all * g.server_ms_for_a_request / 1000 / g.busy_at_peak, worker_cores_needed: changes * g.worker_ms_for_a_change / 1000 / g.busy_at_peak,
    proof_gb_a_day: gbDay, proof_gb_in_the_database: gbDay * g.months_in_the_database * 30.4, sealed_gb_a_year: gbDay * 365 / g.sealed_files_are_smaller_by,
  };
}
const short = (v) => (typeof v === 'number' ? Number(v.toPrecision(3)) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, short(x)])));
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) for (const n of ['pilot', 'full']) console.log(n, short(capacity(n)));
