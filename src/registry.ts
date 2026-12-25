// Every module of the product, from the bottom to the top. The API, the workers, the agent and the tests all start from this one list.
import { access } from './access/module.ts';
import { permissions } from './access/reach.ts';
import { approvals } from './approvals/module.ts';
import { automation } from './automation/module.ts';
import { catalog } from './catalog/module.ts';
import { connect } from './connect/module.ts';
import { core } from './core/module.ts';
import type { Module } from './core/runtime.ts';
import { messages } from './messages/module.ts';
import { quotes } from './quotes/module.ts';
import { sales } from './sales/module.ts';
import { objects } from './objects/module.ts';
import { records } from './records/module.ts';
import { service } from './service/module.ts';
import { tenants } from './tenants/module.ts';

export const modules: readonly Module[] = [core, tenants, access, objects, records, approvals, catalog, messages, sales, quotes, automation, service, connect];
export { permissions };
