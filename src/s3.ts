// Files in a store that speaks S3. s3://bucket?endpoint=https://…&region=…, and the keys come from the environment as usual for S3.
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Ports } from './core/action.ts';

const SHOWN = /^(image\/(png|jpeg|gif|webp|avif)|application\/pdf|text\/plain)$/;
export async function s3Store(address: string, env: Readonly<Record<string, string | undefined>>): Promise<NonNullable<Ports['files']>> {
  const u = new URL(address), Bucket = u.hostname, endpoint = u.searchParams.get('endpoint'), region = u.searchParams.get('region') ?? 'eu-central-1', outside = u.searchParams.get('outside');
  const credentials = env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, ...(env.AWS_SESSION_TOKEN ? { sessionToken: env.AWS_SESSION_TOKEN } : {}) } : undefined;
  const open = (at: string | null) => new S3Client({ region, ...(at ? { endpoint: at, forcePathStyle: true } : {}), ...(credentials ? { credentials } : {}), requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' });
  const s3 = open(endpoint), links = outside ? open(outside) : s3;                // people may reach the store at another address than the servers do
  return {
    async put(Key, Body) { await s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: 'application/octet-stream' })); },
    async get(Key, from = 0, to = Infinity) {
      try { const r = await s3.send(new GetObjectCommand({ Bucket, Key, ...(from || to !== Infinity ? { Range: `bytes=${from}-${to === Infinity ? '' : to - 1}` } : {}) })); return await r.Body!.transformToByteArray(); } catch (e) { if ((e as { name?: string }).name === 'InvalidRange') return new Uint8Array(); throw e; }
    },
    async link(Key, name, mediaType, seconds) { const kind = SHOWN.test(mediaType) ? mediaType : 'application/octet-stream'; return getSignedUrl(links, new GetObjectCommand({ Bucket, Key, ResponseContentType: kind, ResponseContentDisposition: `${kind === 'application/octet-stream' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`, ResponseCacheControl: 'private, max-age=300' }), { expiresIn: seconds }); },
    async remove(Key) { await s3.send(new DeleteObjectCommand({ Bucket, Key })); },
  };
}
