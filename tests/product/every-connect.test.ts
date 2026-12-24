import { everyAction } from './every.ts';

const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
everyAction(['connect'], {
  'api_client.create': (s) => ({ input: { name: `Billing ${s.n}`, actsAsId: s.id('rina'), may: ['record.get', 'deal.*'], endsAt: later(90) } }),
  'api_client.end': async (s) => ({ input: { clientId: await s.c.make('api_client.create', { name: `Old ${s.n}`, actsAsId: s.id('rina'), may: ['record.get'], endsAt: later(30) }) } }),
  'webhook.save': (s) => ({ input: { address: `https://hooks.example.test/${s.n}`, topics: ['deal.*'] } }),
  'webhook.send_again': async (s) => ({ input: { webhookId: await s.c.make('webhook.save', { address: `https://hooks.example.test/${s.n}`, topics: ['user.changed'] }), from: later(-1) } }),
}, { ports: { outward: { ask: async () => ({ status: 204, headers: {}, body: new Uint8Array() }) } }, prepare: async (s) => { await s.c.act('place.allow', { host: 'hooks.example.test', isAllowed: true }); } });
