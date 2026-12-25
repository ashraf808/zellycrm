import type { Module } from '../core/runtime.ts';
import { createClient, endClient } from './keys.ts';
import { lineUpAgain, saveWebhook, sendAgain, sendWaiting, tellOthers } from './webhooks.ts';

export const connect: Module = {
  id: 'connect', topics: ['webhook.switched_off'],
  actions: [createClient, endClient, saveWebhook, sendAgain],
  listeners: [
    { name: 'connect: tell webhooks', module: 'connect', on: ['*'], within: 60, run: tellOthers },
    { name: 'connect: end every way in and out', module: 'connect', on: ['tenant.closing'], within: 60, async run(tx, _e, rt) {
      await tx.query('update app.api_client set ended_at = now() where ended_at is null');
      const gone = (await tx.query<{ secret_name: string; tenant_id: string }>('update app.webhook set is_on = false where is_on returning secret_name, tenant_id')).rows;
      for (const g of gone) await rt.ports.vault?.drop(g.tenant_id, g.secret_name, tx);
    } },
  ],
  jobs: [{ kind: 'webhook.send', module: 'connect', outside: sendWaiting }, { kind: 'webhook.again', module: 'connect', part: lineUpAgain }],
};
