// Pure AWS SigV4 request signing, isolated from any Next.js runtime so it can
// be unit-verified against the public AWS test vectors. r2.ts feeds it the
// fixed header set for R2's S3-compatible API.

export type AwsV4SigningOptions = {
  method: string;
  canonicalUri: string;
  canonicalQueryString: string;
  // One "name:value\n" line per signed header, in sorted header-name order.
  canonicalHeaders: string;
  signedHeaders: string;
  hashedPayload: string;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  // ISO8601 basic, e.g. 20130524T000000Z.
  amzDate: string;
};

export type AwsV4Signature = {
  signature: string;
  authorization: string;
};

async function sha256Hex(data: BufferSource | string): Promise<string> {
  const bytes =
    typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

// Raw HMAC-SHA256 bytes. SigV4 chains HMAC keys as raw digest bytes, never as
// their hex string representation.
async function hmacBytes(
  keyBytes: Uint8Array,
  value: string
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(value)
  );
  return new Uint8Array(signature);
}

async function hmacHex(keyBytes: Uint8Array, value: string): Promise<string> {
  const raw = await hmacBytes(keyBytes, value);
  return [...raw].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function signAwsV4(
  options: AwsV4SigningOptions
): Promise<AwsV4Signature> {
  const dateStamp = options.amzDate.slice(0, 8);

  const canonicalRequest = [
    options.method,
    options.canonicalUri,
    options.canonicalQueryString,
    options.canonicalHeaders,
    options.signedHeaders,
    options.hashedPayload,
  ].join('\n');

  const scope = `${dateStamp}/${options.region}/${options.service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    options.amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacBytes(
    new TextEncoder().encode(`AWS4${options.secretAccessKey}`),
    dateStamp
  );
  const kRegion = await hmacBytes(kDate, options.region);
  const kService = await hmacBytes(kRegion, options.service);
  const kSigning = await hmacBytes(kService, 'aws4_request');
  const signature = await hmacHex(kSigning, stringToSign);

  return {
    signature,
    authorization: `AWS4-HMAC-SHA256 Credential=${options.accessKeyId}/${scope}, SignedHeaders=${options.signedHeaders}, Signature=${signature}`,
  };
}
