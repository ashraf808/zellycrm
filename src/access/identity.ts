// The identity server, such as Keycloak, checks passwords and passkeys and speaks to the sign-in system of a company. This is all that the product asks of it.
export interface Provider { tenantId: string; providerId: string; kind: 'saml' | 'oidc'; name: string; domains: readonly string[]; settings: Record<string, unknown>; /** From the vault. */ secret?: string | undefined }
export interface Identity {
  /** Somebody new. The server knows the address from now on, and sends a link to set up a passkey. The same call again changes nothing. to: the page where they go on after that, when it isn't the app itself. */
  invite(p: { email: string; name: string; to?: string }): Promise<void>;
  /** The account of an address that nobody here needs any more, after somebody asked to be deleted. An address without an account is fine. */
  forget(p: { email: string }): Promise<void>;
  /** People with an address of these domains are sent to the system of their company from now on. */
  connect(p: Provider): Promise<void>;
  disconnect(p: { tenantId: string; providerId: string }): Promise<void>;
}
/** The DNS, for the proof that a domain belongs to a company. */
export interface Names { txt(name: string): Promise<string[]> }
declare module '../core/action.ts' { interface Ports { identity: Identity; names: Names } }
/** The entry in the DNS of each domain that proves it. */
export const proofAt = (domain: string): string => `_crm-proof.${domain}`;
