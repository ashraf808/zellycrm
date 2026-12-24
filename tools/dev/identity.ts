// A stand-in for the identity server, for a computer where the product is built or tried out. It shows a list of made-up people and asks for no password.
// Only tools/dev/start.ts and the tests start it. The product itself has no way in like this: it believes only what its identity server signed.
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Provider from 'oidc-provider';
import { escape, page, pagePolicy } from '../../src/pages.ts';

export interface MadeUp { email: string; name: string; note?: string; /** False for somebody who never opened the link in the first email. */ checked?: boolean; /** The system of a company that this person came through: <customer>.<provider>. */ from?: string; passkey?: boolean }
export interface StandIn { issuer: string; people: MadeUp[]; close(): Promise<void>; server: http.Server }
/** redirects: the addresses that may get people back. audience: what tokens for programs are made for. */
export async function identityServer(o: { port?: number; host?: string; people: MadeUp[]; redirects: string[]; ends: string[]; audience: string; secret: string; programs?: { client: string; redirects: string[] }[] }): Promise<StandIn> {
  const people = o.people, host = o.host ?? '127.0.0.1', server = http.createServer();
  await new Promise<void>((ok) => { server.listen(o.port ?? 0, host, ok); });
  const issuer = `http://${host}:${(server.address() as AddressInfo).port}`, scopes = 'crm.read crm.write';
  const claimsOf = (p: MadeUp) => ({ email: p.email, email_verified: p.checked !== false, name: p.name, ...(p.from ? { identity_provider: p.from } : {}) });
  const oidc = new Provider(issuer, {
    clients: [{ client_id: 'crm', client_secret: o.secret, redirect_uris: o.redirects, post_logout_redirect_uris: o.ends, grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'client_secret_basic' },
      ...(o.programs ?? []).map((p) => ({ client_id: p.client, redirect_uris: p.redirects, grant_types: ['authorization_code', 'refresh_token'] as never, response_types: ['code'] as never, token_endpoint_auth_method: 'none' as const, application_type: 'native' as const }))],
    cookies: { keys: [randomBytes(24).toString('hex')] }, pkce: { required: () => true }, claims: { openid: ['sub'], email: ['email', 'email_verified', 'name', 'identity_provider', 'amr'] }, conformIdTokenClaims: false, scopes: ['openid', 'offline_access', ...scopes.split(' ')],
    acrValues: ['passkey'], ttl: { AccessToken: 300, IdToken: 300, Session: 3600, Interaction: 600, Grant: 3600, AuthorizationCode: 60 },
    async findAccount(_ctx, id) { const p = people.find((x) => x.email === id); return p ? { accountId: id, async claims() { return { sub: id, ...claimsOf(p), amr: p.passkey === false ? ['pwd'] : ['passkey'] }; } } : undefined; },
    async loadExistingGrant(ctx) { const g = new ctx.oidc.provider.Grant({ clientId: ctx.oidc.client!.clientId, accountId: ctx.oidc.session!.accountId! }); g.addOIDCScope(`openid email offline_access ${scopes}`); g.addResourceScope(o.audience, scopes); await g.save(); return g; },
    async extraTokenClaims(_ctx, token) { const p = people.find((x) => 'accountId' in token && x.email === token.accountId); return p ? { ...claimsOf(p), amr: p.passkey === false ? ['pwd'] : ['passkey'] } : undefined; },
    features: { devInteractions: { enabled: false }, rpInitiatedLogout: { enabled: true, async logoutSource(ctx, form) { ctx.type = 'html'; ctx.set('content-security-policy', pagePolicy(`'self' ${o.ends.map((e) => new URL(e).origin).join(' ')}`)); ctx.body = page('Sign out?', `${form}<button type="submit" form="op.logoutForm" name="logout" value="yes">Sign out</button>`); } },
      resourceIndicators: { enabled: true, defaultResource: () => undefined as never, useGrantedResource: () => true, getResourceServerInfo: () => ({ scope: scopes, audience: o.audience, accessTokenFormat: 'jwt', accessTokenTTL: 300 }) } },
    interactions: { url: (_ctx, i) => `/who/${i.uid}` },
  });
  oidc.on('server_error', (_ctx, e) => { process.stderr.write(`stand-in identity server: ${e.message}\n`); });
  const next = oidc.callback();
  server.on('request', (req, res) => { void (async () => {
    const at = /^\/who\/([\w-]+)(?:\?as=(.*))?$/.exec(req.url ?? '');
    if (!at) { next(req, res); return; }
    // A program of somebody else asks for a yes first, as the real server does.
    if (at[2] === 'yes') { await oidc.interactionFinished(req, res, { consent: {} }, { mergeWithLastSubmission: true }); return; }
    const who = at[2] === undefined ? undefined : people.find((p) => p.email === decodeURIComponent(at[2]!));
    if (who) { await oidc.interactionFinished(req, res, { login: { accountId: who.email, acr: who.passkey === false ? '0' : 'passkey', amr: who.passkey === false ? ['pwd'] : ['passkey'], remember: false } }, { mergeWithLastSubmission: false }); return; }
    const { params, prompt } = await oidc.interactionDetails(req, res), first = typeof params.login_hint === 'string' ? params.login_hint : '';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': pagePolicy(`'self' ${o.redirects.map((e) => new URL(e).origin).join(' ')}`) });
    if (prompt.name === 'consent') { res.end(page('Let this program work for you?', `<p>${escape(String(params.client_id))} asks to act as you in the CRM.</p><form method="post" action="/who/${escape(at[1]!)}?as=yes"><button>Allow it</button></form>`)); return; }
    res.end(page('Who are you today?', `<p>These people are made up. This page exists only on a computer where the product is tried out.</p>${[...people].sort((a, b) => Number(b.email === first) - Number(a.email === first)).map((p) => `<form method="post" action="/who/${escape(at[1]!)}?as=${encodeURIComponent(p.email)}"><button>${escape(p.name)}${p.note ? ` · ${escape(p.note)}` : ''}</button></form>`).join('')}`));
  })().catch((e: unknown) => { res.writeHead(400, { 'content-type': 'text/plain' }); res.end(e instanceof Error ? e.message : 'no'); }); });
  return { issuer, people, server, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(() => ok()); }) };
}
