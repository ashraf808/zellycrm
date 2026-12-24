// Everything that differs between two installations. It is read from the environment once, at the start, and a wrong value ends the start with plain words.
// Keys come from the vault of the place where this runs, as variables of the process. No file of the project holds one.
export interface Config {
  /** The address that people and programs use, such as https://crm.example.com. Web app and API share it. */
  address: URL;
  /** Files come from an address of their own, so that a file never runs inside the app. */
  filesAddress: URL;
  /** Forms, quotes, help centre, portal and booking. */
  publicAddress: URL;
  host: string; port: number;
  /** The proxies before the app, such as 10.0.0.0/8. Only they are believed when they say from where somebody calls. */
  proxies?: string | undefined;
  database: string; mostConnections: number;
  /** Only the step that brings the database up to date signs in as its owner. */
  databaseOwner?: string | undefined;
  /** 32 random bytes in base64. Keys of customers, cookies and links are worked out from it. */
  mainKey: string;
  identity: {
    issuer: URL; client: string; secret?: string | undefined;
    /** What a token for the API has to be made for. */
    audience: string;
    /** The way to invite people and to connect the systems of companies. */
    admin?: { address: URL; client: string; secret: string } | undefined;
    /** The value of acr or amr that stands for a passkey. */
    passkey: readonly string[];
  };
  /** Shared counters for limits and short memories. The product also works without it. */
  valkey?: string | undefined;
  temporal?: { address: string; space: string } | undefined;
  /** folder:/path, or s3://bucket?endpoint=…&region=… */
  files: string;
  /** The address of a ClamAV daemon, such as tcp://scanner:3310. Without one, no upload can be opened. */
  scanner?: string | undefined;
  /** Hosts inside our own network that a webhook may reach. Only for a computer where the product is built. */
  openHosts: readonly string[];
  /** The version that runs, for logs and for the care module. */
  release: string;
}
const url = (name: string, v: string): URL => { try { return new URL(v); } catch { throw new Error(`${name} has to be a full address, such as https://crm.example.com`); } };

export function config(env: Readonly<Record<string, string | undefined>> = process.env): Config {
  const missing: string[] = [];
  const must = (name: string): string => { const v = env[name]?.trim(); if (!v) missing.push(name); return v ?? ''; }, may = (name: string): string | undefined => env[name]?.trim() || undefined;
  const number = (name: string, usual: number): number => { const v = may(name); if (v === undefined) return usual; const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Error(`${name} has to be a whole number`); return n; };
  const addressText = must('CRM_ADDRESS'), database = must('CRM_DATABASE_URL'), mainKey = must('CRM_MAIN_KEY'), issuer = must('CRM_ID_ISSUER'), files = must('CRM_FILES');
  if (missing.length) throw new Error(`these settings are missing: ${missing.join(', ')}. infra/README.md explains each one`);
  const address = url('CRM_ADDRESS', addressText), home = ['localhost', '127.0.0.1'].includes(address.hostname);
  if (address.protocol !== 'https:' && !home) throw new Error('CRM_ADDRESS has to begin with https://');
  if (Buffer.from(mainKey, 'base64').length !== 32) throw new Error('CRM_MAIN_KEY has to be 32 random bytes in base64. Make one with: openssl rand -base64 32');
  if (/^A+=*$/.test(mainKey) && !home) throw new Error('CRM_MAIN_KEY is not random');
  const admin = may('CRM_ID_ADMIN_ADDRESS'), temporal = may('CRM_TEMPORAL'), openHosts = (may('CRM_OPEN_HOSTS') ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  if (openHosts.length && !home) throw new Error('CRM_OPEN_HOSTS is only for a computer where the product is built');
  return {
    address, host: may('CRM_HOST') ?? '127.0.0.1', proxies: may('CRM_PROXIES'), port: number('CRM_PORT', Number(address.port) || 4180), filesAddress: url('CRM_FILES_ADDRESS', may('CRM_FILES_ADDRESS') ?? address.href), publicAddress: url('CRM_PUBLIC_ADDRESS', may('CRM_PUBLIC_ADDRESS') ?? address.href),
    database, databaseOwner: may('CRM_DATABASE_OWNER_URL'), mostConnections: number('CRM_DATABASE_CONNECTIONS', 20), mainKey, files, scanner: may('CRM_SCANNER'), valkey: may('CRM_VALKEY_URL'), openHosts, release: may('CRM_RELEASE') ?? 'unknown',
    identity: {
      issuer: url('CRM_ID_ISSUER', issuer), client: may('CRM_ID_CLIENT') ?? 'crm', secret: may('CRM_ID_SECRET'), audience: may('CRM_ID_AUDIENCE') ?? address.origin, passkey: (may('CRM_ID_PASSKEY') ?? 'passkey,webauthn,hwk,swk,phr,phrh').split(','),
      admin: admin ? { address: url('CRM_ID_ADMIN_ADDRESS', admin), client: must('CRM_ID_ADMIN_CLIENT'), secret: must('CRM_ID_ADMIN_SECRET') } : undefined,
    },
    temporal: temporal ? { address: temporal, space: may('CRM_TEMPORAL_SPACE') ?? 'crm' } : undefined,
  };
}
