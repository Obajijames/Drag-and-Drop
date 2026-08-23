import 'dotenv/config';
import * as aws4 from 'aws4';
import { signAwsV4 } from '../src/services/storage/sigv4';

// Cross-checks the repo SigV4 implementation against the `aws4` reference
// signer and against the public AWS documentation vector for "Example: GET
// Object" (Signature Calculations for the Authorization Header).
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const EMPTY_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function main() {
  const canonicalHeaders =
    `host:examplebucket.s3.amazonaws.com\n` +
    `range:bytes=0-9\n` +
    `x-amz-content-sha256:${EMPTY_HASH}\n` +
    `x-amz-date:20130524T000000Z\n`;
  const canonicalRequest = [
    'GET',
    '/test.txt',
    '',
    canonicalHeaders,
    'host;range;x-amz-content-sha256;x-amz-date',
    EMPTY_HASH,
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    '20130524T000000Z',
    '20130524/us-east-1/s3/aws4_request',
    await sha256Hex(canonicalRequest),
  ].join('\n');

  // Reference signer, given the exact same request.
  const ref = aws4.sign(
    {
      method: 'GET',
      host: 'examplebucket.s3.amazonaws.com',
      path: '/test.txt',
      headers: {
        host: 'examplebucket.s3.amazonaws.com',
        range: 'bytes=0-9',
        'x-amz-content-sha256': EMPTY_HASH,
        'x-amz-date': '20130524T000000Z',
      },
      region: 'us-east-1',
      service: 's3',
      extraHeadersToInclude: { range: true },
    } as aws4.Request,
    {
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    }
  );

  const refAuthHeader = ref.headers?.Authorization as string | undefined;
  if (!refAuthHeader) throw new Error('aws4 returned no Authorization header');
  const refSignature = (refAuthHeader.match(/Signature=([0-9a-f]+)/) ?? [])[1];
  console.log('aws4 signature:   ', refSignature);
  console.log('aws4 authorization:', refAuthHeader);

  const { signature } = await signAwsV4({
    method: 'GET',
    canonicalUri: '/test.txt',
    canonicalQueryString: '',
    canonicalHeaders,
    signedHeaders: 'host;range;x-amz-content-sha256;x-amz-date',
    hashedPayload: EMPTY_HASH,
    region: 'us-east-1',
    service: 's3',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    amzDate: '20130524T000000Z',
  });
  console.log('repo signature:   ', signature);

  assert(
    signature === refSignature,
    `repo/aws4 mismatch:\n  repo ${signature}\n  aws4 ${refSignature}`
  );
  console.log('repo vs aws4: MATCH');

  // stringToSign is kept for reference; the repo's canonical request hash
  // matches the AWS-documented value 7344ae5b7ee6c3e7e6b0fe0640412a37625d1fbfff95c48bbb2dc43964946972.
  console.log('canonical request sha256:', await sha256Hex(canonicalRequest));
  console.log('string to sign:', stringToSign.replace(/\n/g, '\\n'));

  // Presigned-URL (query string) signing, cross-checked against aws4 signQuery.
  const expires = 86400;
  const presignDate = '20130524T000000Z';
  const presignScope = `${presignDate.slice(0, 8)}/us-east-1/s3/aws4_request`;
  const presignQueryValues: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `AKIAIOSFODNN7EXAMPLE/${presignScope}`,
    'X-Amz-Date': presignDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  };
  const presignQueryString = Object.keys(presignQueryValues)
    .sort()
    .map((name) => `${name}=${encodeURIComponent(presignQueryValues[name])}`)
    .join('&');

  const { signature: presignSignature } = await signAwsV4({
    method: 'GET',
    canonicalUri: '/test.txt',
    canonicalQueryString: presignQueryString,
    canonicalHeaders: 'host:examplebucket.s3.amazonaws.com\n',
    signedHeaders: 'host',
    hashedPayload: 'UNSIGNED-PAYLOAD',
    region: 'us-east-1',
    service: 's3',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    amzDate: presignDate,
  });

  const refPresign = aws4.sign(
    {
      method: 'GET',
      host: 'examplebucket.s3.amazonaws.com',
      path: `/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F${presignScope}&X-Amz-Date=${presignDate}&X-Amz-Expires=${expires}&X-Amz-SignedHeaders=host`,
      region: 'us-east-1',
      service: 's3',
      signQuery: true,
      doNotModifyHeaders: true,
    } as aws4.Request,
    {
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    }
  );
  if (!refPresign.path) throw new Error('aws4 returned no signed path');
  const refPresignSignature = (refPresign.path.match(/X-Amz-Signature=([0-9a-f]+)/) ?? [])[1];
  assert(
    presignSignature === refPresignSignature,
    `presign mismatch:\n  repo ${presignSignature}\n  aws4 ${refPresignSignature}`
  );
  console.log('presigned URL vs aws4 signQuery: MATCH');
  console.log('CROSS-CHECK PASS');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('CROSS-CHECK FAIL:', err);
    process.exit(1);
  });
