// Keys to other systems. A table holds only the name of a key, and the key itself lies in the vault of the region.
// The adapter is src/vault.ts, or the vault of a cloud. Nothing here writes a key into a log, an event or an answer that is kept.
import type { Tx } from './action.ts';

export interface Vault {
  /** With an open transaction, the key is kept only when that transaction ends well. A vault outside the database can't do that, and an unused key does no harm. */
  put(tenantId: string, name: string, value: string, tx?: Tx): Promise<void>;
  get(tenantId: string, name: string, tx?: Tx): Promise<string | undefined>;
  drop(tenantId: string, name: string, tx?: Tx): Promise<void>;
}
declare module './action.ts' { interface Ports { vault: Vault } }
