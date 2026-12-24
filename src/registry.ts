// Every module of the product, from the bottom to the top. The API, the workers, the agent and the tests all start from this one list.
import { access } from './access/module.ts';
import { permissions } from './access/reach.ts';
import { core } from './core/module.ts';
import type { Module } from './core/runtime.ts';
import { tenants } from './tenants/module.ts';

export const modules: readonly Module[] = [core, tenants, access];
export { permissions };
