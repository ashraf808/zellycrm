// The way to the identity server, such as Keycloak. It checks who somebody is, and we believe only what it signed.
// Sign-in follows OpenID Connect with PKCE. The libraries openid-client and jose do the hard parts, so nothing of that is written by hand here.
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import * as oidc from 'openid-client';
import type { Shown } from './access/sessions.ts';
import type { Config } from './config.ts';
import { Refused } from './core/action.ts';

/** What the browser keeps while it is away at the identity server. */
export interface Trip { state: string; nonce: string; verifier: string; to: string; /** Somebody who is signed in shows again who they are. */ again?: true }
export interface SignIn {
  start(trip: { to: string; again?: { email: string } }): Promise<{ address: string; trip: Trip }>;
  finish(address: URL, trip: Trip): Promise<Shown>;
  /** Where the browser goes to end the session at the identity server too. */
  end(back: string): Promise<string | undefined>;
  /** Checks the token of a program that a person signed in to. */
  token(text: string): Promise<{ shown: Shown; scopes: string[]; customer?: string | undefined; client: string } | undefined>;
}
const alias = /^([0-9a-f-]{36})\.([0-9a-f-]{36})$/;
export function signIn(c: Config['identity'], home: URL): SignIn {
  let known: { at: number; config: oidc.Configuration; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;
  const server = async () => {
    if (known && Date.now() - known.at < 3_600_000) return known;
    try {
      const config = await oidc.discovery(c.issuer, c.client, undefined, c.secret ? oidc.ClientSecretBasic(c.secret) : oidc.None(), { timeout: 10, ...(c.issuer.protocol === 'http:' ? { execute: [oidc.allowInsecureRequests] } : {}) });
      known = { at: Date.now(), config, keys: createRemoteJWKSet(new URL(config.serverMetadata().jwks_uri!)) };
    } catch (e) { if (!known) throw new Refused('the sign-in server doesn\'t answer', 'outside_down', { why: (e as Error).name }); known.at = Date.now() - 3_540_000; }   // it is asked again in a minute, and until then the old answer counts
    return known;
  };
  const back = new URL('/sign-in/back', home).href;
  const shownBy = (claims: JWTPayload | oidc.IDToken): Shown => {
    const { email, email_verified: checked, amr, acr, identity_provider: from } = claims as Record<string, unknown>;
    if (typeof email !== 'string' || checked !== true) throw new Refused('your email address isn\'t confirmed yet. Open the link in the email that you got', 'not_allowed', { rule: 'email' });
    const how = [...(Array.isArray(amr) ? amr : []), acr].filter((x): x is string => typeof x === 'string'), m = typeof from === 'string' ? alias.exec(from) : null;
    return { email, hasPasskey: how.some((x) => c.passkey.includes(x)), ...(m ? { provider: { tenantId: m[1]!, providerId: m[2]! } } : {}) };
  };
  return {
    async start({ to, again }) {
      const { config } = await server(), trip: Trip = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier(), to, ...(again ? { again: true as const } : {}) };
      return { trip, address: oidc.buildAuthorizationUrl(config, { redirect_uri: back, scope: 'openid email', state: trip.state, nonce: trip.nonce, code_challenge: await oidc.calculatePKCECodeChallenge(trip.verifier), code_challenge_method: 'S256', ...(again ? { prompt: 'login', max_age: '0', login_hint: again.email, acr_values: c.passkey[0]! } : {}) }).href };
    },
    async finish(address, trip) {
      const { config } = await server(), here = new URL(back); here.search = address.search;
      let claims: oidc.IDToken | undefined;
      try { claims = (await oidc.authorizationCodeGrant(config, here, { pkceCodeVerifier: trip.verifier, expectedState: trip.state, expectedNonce: trip.nonce, idTokenExpected: true, ...(trip.again ? { maxAge: 120 } : {}) })).claims(); } catch (e) {
        if (e instanceof oidc.AuthorizationResponseError) throw new Refused(e.error === 'access_denied' ? 'you stopped the sign-in' : 'the sign-in didn\'t work. Try it again', 'not_allowed', { rule: 'sign-in' });
        throw new Refused('the sign-in didn\'t work. Try it again', 'not_allowed', { rule: 'sign-in', why: (e as { code?: string }).code ?? (e as Error).name });
      }
      return shownBy(claims!);
    },
    async end(to) { const { config } = await server(); return config.serverMetadata().end_session_endpoint ? oidc.buildEndSessionUrl(config, { post_logout_redirect_uri: to }).href : undefined; },
    async token(text) {
      const { config, keys } = await server();
      try {
        const { payload } = await jwtVerify(text, keys, { issuer: config.serverMetadata().issuer, audience: c.audience, algorithms: ['RS256', 'PS256', 'ES256', 'EdDSA'], clockTolerance: 5, requiredClaims: ['exp', 'sub'] });
        const x = payload as Record<string, unknown>; return { shown: shownBy(payload), scopes: typeof x.scope === 'string' ? x.scope.split(' ') : [], client: String(x.azp ?? x.client_id ?? ''), customer: typeof x.crm_customer === 'string' ? x.crm_customer : undefined };
      } catch (e) { if (e instanceof Refused) throw e; return undefined; }
    },
  };
}
