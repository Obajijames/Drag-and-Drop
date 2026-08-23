import 'server-only';
import { signAwsV4 } from './sigv4';
import { StorageError, StorageUnavailableError } from './errors';
import type { StorageBackend } from './backend';

// Cloudflare R2 client over the S3-compatible API. Only this module reads R2
// credentials and signs requests. Signing region for R2 is "auto".

const R2_REGION = 'auto';

function r2Config():
  | {
      accessKeyId: string;
      secretAccessKey: string;
      bucketName: string;
      host: string;
    }
  | null {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;
  const accountId = process.env.R2_ACCOUNT_ID;
  if (!accessKeyId || !secretAccessKey || !bucketName || !accountId) {
    return null;
  }
  return {
    accessKeyId,
    secretAccessKey,
    bucketName,
    host: `${accountId}.r2.cloudflarestorage.com`,
  };
}

export function isR2Configured(): boolean {
  return r2Config() !== null;
}

// SigV4 canonical URI: each path segment percent-encoded, separators kept.
// Our keys are server-built (cuid/uuid + safe extension) so encoding is
// effectively a no-op, but it is applied so malformed keys cannot smuggle
// path traversal into the bucket.
function encodedPath(key: string): string {
  return key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function sha256Hex(data: ArrayBuffer | string): Promise<string> {
  const bytes =
    typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function requestHeaders(
  method: 'PUT' | 'DELETE' | 'GET',
  config: { accessKeyId: string; secretAccessKey: string; bucketName: string; host: string },
  key: string,
  payload: ArrayBuffer
): Promise<Record<string, string>> {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const hashedPayload = await sha256Hex(payload);

  // host stays in the canonical request and signed headers, but is NOT sent as
  // a header: the runtime sets Host from the URL, and it matches config.host.
  const canonicalHeaders =
    `host:${config.host}\n` +
    `x-amz-content-sha256:${hashedPayload}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const { authorization } = await signAwsV4({
    method,
    canonicalUri: `/${config.bucketName}/${encodedPath(key)}`,
    canonicalQueryString: '',
    canonicalHeaders,
    signedHeaders,
    hashedPayload,
    region: R2_REGION,
    service: 's3',
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    amzDate,
  });

  return {
    'x-amz-date': amzDate,
    'x-amz-content-sha256': hashedPayload,
    authorization,
  };
}

// GET has no body: the payload hash is the literal string UNSIGNED-PAYLOAD and
// only the host header is signed (same convention as the presigned URLs below).
async function getRequestHeaders(
  config: { accessKeyId: string; secretAccessKey: string; bucketName: string; host: string },
  key: string
): Promise<Record<string, string>> {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');

  const canonicalHeaders = `host:${config.host}\n`;
  const signedHeaders = 'host';

  const { authorization } = await signAwsV4({
    method: 'GET',
    canonicalUri: `/${config.bucketName}/${encodedPath(key)}`,
    canonicalQueryString: '',
    canonicalHeaders,
    signedHeaders,
    hashedPayload: 'UNSIGNED-PAYLOAD',
    region: R2_REGION,
    service: 's3',
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    amzDate,
  });

  return { authorization };
}

function objectUrl(config: { host: string; bucketName: string }, key: string): string {
  return `https://${config.host}/${config.bucketName}/${encodedPath(key)}`;
}

export async function putObject(key: string, body: ArrayBuffer): Promise<void> {
  const config = r2Config();
  if (!config) {
    throw new StorageUnavailableError(
      'Object storage is not configured. Please set R2 credentials.'
    );
  }
  const headers = await requestHeaders('PUT', config, key, body);
  const response = await fetch(objectUrl(config, key), {
    method: 'PUT',
    headers,
    body,
  });
  if (!response.ok) {
    throw new StorageError(`Object storage write failed (HTTP ${response.status}).`);
  }
}

export async function getObject(key: string): Promise<ArrayBuffer> {
  const config = r2Config();
  if (!config) {
    throw new StorageUnavailableError(
      'Object storage is not configured. Please set R2 credentials.'
    );
  }
  const headers = await getRequestHeaders(config, key);
  const response = await fetch(objectUrl(config, key), {
    method: 'GET',
    headers,
  });
  if (!response.ok) {
    throw new StorageError(`Object storage read failed (HTTP ${response.status}).`);
  }
  return response.arrayBuffer();
}

export async function deleteObject(key: string): Promise<void> {
  const config = r2Config();
  if (!config) {
    throw new StorageUnavailableError(
      'Object storage is not configured. Please set R2 credentials.'
    );
  }
  const headers = await requestHeaders('DELETE', config, key, new ArrayBuffer(0));
  const response = await fetch(objectUrl(config, key), {
    method: 'DELETE',
    headers,
  });
  if (!response.ok) {
    throw new StorageError(`Object storage delete failed (HTTP ${response.status}).`);
  }
}

// Short-lived signed GET URL scoped to the object's owner
// (uploads-and-storage.md rule 6, security.md rule 8). Query-string presigning
// uses UNSIGNED-PAYLOAD and signs only the host header.
export async function getSignedUrl(
  key: string,
  expiresInSeconds: number
): Promise<string> {
  const config = r2Config();
  if (!config) {
    throw new StorageUnavailableError(
      'Object storage is not configured. Please set R2 credentials.'
    );
  }
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${R2_REGION}/s3/aws4_request`;

  const queryValues: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresInSeconds),
    'X-Amz-SignedHeaders': 'host',
  };
  const canonicalQueryString = Object.keys(queryValues)
    .sort()
    .map((name) => `${name}=${encodeURIComponent(queryValues[name])}`)
    .join('&');

  const { signature } = await signAwsV4({
    method: 'GET',
    canonicalUri: `/${config.bucketName}/${encodedPath(key)}`,
    canonicalQueryString,
    canonicalHeaders: `host:${config.host}\n`,
    signedHeaders: 'host',
    hashedPayload: 'UNSIGNED-PAYLOAD',
    region: R2_REGION,
    service: 's3',
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    amzDate,
  });

  return `${objectUrl(config, key)}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

export const r2Backend: StorageBackend = {
  name: 'r2',
  putObject,
  getObject,
  deleteObject,
  getSignedUrl,
};
