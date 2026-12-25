// Keycloak checks who somebody is. This file does the three things that the product asks of it: invite a person, connect the sign-in system of a company, and cut it off.
// It signs in with a service account that may manage people and providers of one realm, and nothing else.
import type { Identity, Provider } from './access/identity.ts';

interface Admin { address: URL; client: string; secret: string }
/** admin.address names the realm: https://id.example.com/realms/crm */
export function keycloak(admin: Admin, home: URL, ask: typeof fetch = fetch): Identity {
  const base = admin.address.href.replace(/\/$/, ''), api = base.replace('/realms/', '/admin/realms/'); let token: { text: string; until: number } | undefined;
  const key = async (): Promise<string> => {
    if (token && token.until > Date.now()) return token.text;
    const r = await ask(`${base}/protocol/openid-connect/token`, { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { authorization: `Basic ${Buffer.from(`${encodeURIComponent(admin.client)}:${encodeURIComponent(admin.secret)}`).toString('base64')}` }, body: new URLSearchParams({ grant_type: 'client_credentials' }) });
    if (!r.ok) throw new Error(`the sign-in server refused the service account: ${r.status}`);
    const x = await r.json() as { access_token: string; expires_in: number }; token = { text: x.access_token, until: Date.now() + (x.expires_in - 20) * 1000 }; return token.text;
  };
  const call = async (method: string, path: string, body?: unknown, fine: readonly number[] = []): Promise<Response> => {
    const r = await ask(`${api}${path}`, { method, signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${await key()}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!r.ok && !fine.includes(r.status)) throw new Error(`the sign-in server answered ${r.status} to ${method} ${path.split('?')[0]!.replace(/[0-9a-f-]{36}/g, '…')}`);
    return r;
  };
  const aliasOf = (p: { tenantId: string; providerId: string }) => `${p.tenantId}.${p.providerId}`, text = (s: Record<string, unknown>, k: string): string | undefined => (typeof s[k] === 'string' && s[k] ? s[k] as string : undefined);
  const configOf = (p: Provider): Record<string, string> => {
    const s = p.settings, must = (k: string): string => { const v = text(s, k); if (!v) throw new Error(`the settings of this sign-in system have no ${k}`); return v; };
    const all = { syncMode: 'FORCE', hideOnLoginPage: 'true', guiOrder: '' };
    if (p.kind === 'saml') return { ...all, entityId: `${base}`, idpEntityId: must('entityId'), singleSignOnServiceUrl: must('signInAddress'), ...(text(s, 'signOutAddress') ? { singleLogoutServiceUrl: text(s, 'signOutAddress')! } : {}), signingCertificate: must('certificate').replace(/-----(BEGIN|END) CERTIFICATE-----|\s/g, ''), validateSignature: 'true', wantAssertionsSigned: 'true', postBindingResponse: 'true', postBindingAuthnRequest: 'true', nameIDPolicyFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress', principalType: 'SUBJECT', signatureAlgorithm: 'RSA_SHA256' };
    return { ...all, issuer: must('issuer'), authorizationUrl: text(s, 'signInAddress') ?? '', tokenUrl: text(s, 'tokenAddress') ?? '', jwksUrl: text(s, 'keysAddress') ?? '', useJwksUrl: 'true', validateSignature: 'true', clientId: must('clientId'), clientSecret: p.secret ?? '', clientAuthMethod: 'client_secret_basic', defaultScope: 'openid email profile', pkceEnabled: 'true', pkceMethod: 'S256' };
  };
  return {
    async invite(p) {
      const r = await call('POST', '/users', { username: p.email, email: p.email, firstName: p.name.split(' ')[0], lastName: p.name.split(' ').slice(1).join(' ') || p.name, enabled: true, emailVerified: false, requiredActions: ['VERIFY_EMAIL', 'webauthn-register-passwordless'] }, [409]);
      if (r.status === 409) return;                                               // this address has an account already, for another customer or from an earlier try
      const id = r.headers.get('location')?.split('/').pop();
      if (id) await call('PUT', `/users/${id}/execute-actions-email?lifespan=604800&client_id=${p.to ? 'crm-pages' : 'crm'}&redirect_uri=${encodeURIComponent(p.to ?? home.href)}`, ['VERIFY_EMAIL', 'webauthn-register-passwordless']);
    },
    async forget(p) {
      for (const u of await (await call('GET', `/users?email=${encodeURIComponent(p.email)}&exact=true`)).json() as { id: string; email?: string }[]) if (u.email?.toLowerCase() === p.email.toLowerCase()) await call('DELETE', `/users/${u.id}`, undefined, [404]);
    },
    async connect(p) {
      const alias = aliasOf(p), config = configOf(p);
      if (p.kind === 'oidc' && !config.tokenUrl) {
        const found = await call('POST', '/identity-provider/import-config', { fromUrl: `${config.issuer!.replace(/\/$/, '')}/.well-known/openid-configuration`, providerId: 'oidc' }), x = await found.json() as Record<string, string>;
        for (const k of ['authorizationUrl', 'tokenUrl', 'jwksUrl', 'userInfoUrl', 'logoutUrl'] as const) if (x[k]) config[k] = x[k];
      }
      const one = { alias, displayName: p.name, providerId: p.kind, enabled: true, trustEmail: true, storeToken: false, linkOnly: false, firstBrokerLoginFlowAlias: 'first broker login', config: { ...config, 'home.idp.discovery.domains': p.domains.join('##') } };
      const old = await call('GET', `/identity-provider/instances/${alias}`, undefined, [404]);
      if (old.status === 404) await call('POST', '/identity-provider/instances', one); else await call('PUT', `/identity-provider/instances/${alias}`, { ...one, internalId: ((await old.json()) as { internalId: string }).internalId });
      // People of these domains go to their own system by themselves. Keycloak calls such a company an organisation.
      const list = await (await call('GET', `/organizations?search=${encodeURIComponent(alias)}&exact=true`)).json() as { id: string }[], org = { name: alias, alias: alias.replaceAll('.', '-'), enabled: true, domains: p.domains.map((name) => ({ name, verified: true })) };
      let id = list[0]?.id;
      if (id) await call('PUT', `/organizations/${id}`, { ...org, id }); else id = (await call('POST', '/organizations', org)).headers.get('location')?.split('/').pop();
      if (id) { await call('POST', `/organizations/${id}/identity-providers`, alias, [409, 400]); await call('PUT', `/identity-provider/instances/${alias}`, { ...one, organizationId: id, config: { ...one.config, 'kc.org.domain': p.domains[0]!, 'kc.org.broker.redirect.mode.email-matches': 'true' } }, [400]); }
    },
    async disconnect(p) {
      const alias = aliasOf(p), list = await (await call('GET', `/organizations?search=${encodeURIComponent(alias)}&exact=true`)).json() as { id: string }[];
      for (const o of list) await call('DELETE', `/organizations/${o.id}`, undefined, [404]); await call('DELETE', `/identity-provider/instances/${alias}`, undefined, [404]);
    },
  };
}
