import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { SignJWT } from 'jose';
import { prisma } from '../src/db/client';
import { checkUploadAllowance } from '../src/domain/uploads';

const BASE_URL = process.env.UPLOAD_SMOKE_BASE_URL ?? 'http://localhost:3000';

// The smoke runs under tsx, outside Next's bundler, where the server-only
// guard on src/lib/session and src/services/storage would throw. These two
// helpers mirror them so the script stays runnable.
async function signSessionToken(userId: string): Promise<string> {
  const secretKey = process.env.SESSION_SECRET;
  if (!secretKey) throw new Error('SESSION_SECRET is not set');
  return new SignJWT({ userId, expiresAt: new Date(Date.now() + 60 * 60 * 1000) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secretKey));
}

async function r2DeleteObject(key: string): Promise<void> {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;
  const accountId = process.env.R2_ACCOUNT_ID;
  if (!accessKeyId || !secretAccessKey || !bucketName || !accountId) return;
  const region = 'auto';
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const emptyHash =
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const path = `/${bucketName}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${emptyHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = ['DELETE', path, '', canonicalHeaders, signedHeaders, emptyHash].join('\n');
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const digest = (data: string) =>
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)).then((d) =>
      [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
    );
  const sign = async (keyBytes: Uint8Array, value: string) => {
    const key = await crypto.subtle.importKey('raw', keyBytes as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
    return new Uint8Array(sig);
  };
  const hmacHex = async (keyBytes: Uint8Array, value: string) =>
    [...(await sign(keyBytes, value))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const kDate = await sign(new TextEncoder().encode(`AWS4${secretAccessKey}`), dateStamp);
  const kRegion = await sign(kDate, region);
  const kService = await sign(kRegion, 's3');
  const kSigning = await sign(kService, 'aws4_request');
  const signature = await hmacHex(kSigning, ['AWS4-HMAC-SHA256', amzDate, scope, await digest(canonicalRequest)].join('\n'));
  const response = await fetch(`https://${host}${path}`, {
    method: 'DELETE',
    headers: {
      'x-amz-date': amzDate,
      'x-amz-content-sha256': emptyHash,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  });
  if (!response.ok) throw new Error(`R2 delete failed (HTTP ${response.status})`);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const r2Configured = [
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET_NAME',
  'R2_ACCOUNT_ID',
].every((key) => (process.env[key] ?? '').length > 0);

// Deletes a stored object on whichever backend is active, so smoke runs never
// leave bytes behind.
async function deleteStoredObject(key: string): Promise<void> {
  if (r2Configured) {
    await r2DeleteObject(key);
    return;
  }
  const fs = await import('node:fs/promises');
  const nodePath = await import('node:path');
  const baseDir = nodePath.join(process.cwd(), '.uploads');
  const filePath = nodePath.join(baseDir, ...key.split('/'));
  await fs.unlink(filePath).catch(() => undefined);
}

function buildMultipart(boundary: string, bookId: string, uploadId: string, file: { filename: string; contentType: string; data: Buffer }) {
  const parts: Buffer[] = [];
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="bookId"\r\n\r\n${bookId}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="uploadIds"\r\n\r\n${uploadId}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`));
  parts.push(file.data);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return Buffer.concat(parts);
}

async function postUpload(cookie: string, bookId: string, uploadId: string, file: { filename: string; contentType: string; data: Buffer }) {
  const boundary = `smoke-${randomBytes(8).toString('hex')}`;
  const body = buildMultipart(boundary, bookId, uploadId, file);
  const response = await fetch(`${BASE_URL}/api/upload`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body,
  });
  const text = await response.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  if (!parsed) {
    throw new Error(`upload returned non-JSON (HTTP ${response.status}): ${text.slice(0, 500)}`);
  }
  return { status: response.status, body: parsed };
}

const ONE_PX_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function main() {
  const email = `upload-smoke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;

  // Domain gate, exercised directly (R3, R31).
  const freeGate = checkUploadAllowance('FREE', 0, 0, 1);
  assert(freeGate.ok === true, 'free plan should allow 1 image');
  const monthlyGate = checkUploadAllowance('FREE', 30, 0, 1);
  assert(monthlyGate.ok === false && monthlyGate.code === 'MONTHLY_LIMIT', 'monthly cap should block with MONTHLY_LIMIT');
  const bookGate = checkUploadAllowance('FREE', 0, 20, 1);
  assert(bookGate.ok === false && bookGate.code === 'BOOK_LIMIT', 'per-book cap should block with BOOK_LIMIT');
  const batchGate = checkUploadAllowance('PRO', 0, 0, 51);
  assert(batchGate.ok === false && batchGate.code === 'BATCH_LIMIT', 'batch ceiling should block with BATCH_LIMIT');
  console.log('domain gate: PASS');

  console.log(`storage backend: ${r2Configured ? 'r2' : 'local (dev fallback)'}`);

  const user = await prisma.user.create({
    data: { email, passwordHash: 'smoke', name: 'Upload Smoke', plan: 'FREE' },
  });
  const createdBook = await prisma.book.create({
    data: { userId: user.id, title: 'Smoke Book' },
  });
  const token = await signSessionToken(user.id);
  const cookie = `session=${token}`;

  const storedKeys: string[] = [];
  try {
    // 1. Valid PNG upload lands a SourceImage row and a TRANSCRIBE job.
    const uploadId1 = `smoke-1-${randomBytes(4).toString('hex')}`;
    const res1 = await postUpload(cookie, createdBook.id, uploadId1, {
      filename: 'page.png',
      contentType: 'image/png',
      data: ONE_PX_PNG,
    });
    assert(res1.status === 200, `upload should succeed, got HTTP ${res1.status}: ${JSON.stringify(res1.body)}`);
    const result1 = (res1.body.results as { ok?: boolean; sourceImageId?: string }[])[0];
    assert(result1.ok === true, `result should be ok, got ${JSON.stringify(res1.body)}`);
    const sourceImageId = result1.sourceImageId as string;
    const imageRow = await prisma.sourceImage.findUniqueOrThrow({ where: { id: sourceImageId } });
    assert(imageRow.uploadId === uploadId1, 'row should carry the upload id');
    assert(imageRow.storageKey.startsWith(`users/${user.id}/books/${createdBook.id}/originals/`), 'storage key should be owner-scoped');
    assert(imageRow.format === 'png', `format should be png, got ${imageRow.format}`);
    storedKeys.push(imageRow.storageKey);
    const jobRow = await prisma.job.findFirstOrThrow({
      where: { bookId: createdBook.id, sourceImageId, type: 'TRANSCRIBE' },
    });
    assert(jobRow.status === 'QUEUED', 'job should be queued');
    console.log('valid PNG upload + pair write + job enqueue: PASS');

    // 1b. The note is retrievable: the images route hands back a URL and that
    // URL streams back the exact uploaded bytes (R7 view path).
    const listRes = await fetch(`${BASE_URL}/api/books/${createdBook.id}/images`, {
      headers: { Cookie: cookie },
    });
    assert(listRes.status === 200, `images list should succeed, got HTTP ${listRes.status}`);
    const listBody = (await listRes.json()) as { images: { id: string; url: string | null }[] };
    assert(listBody.images.length === 1, `exactly one image expected, got ${listBody.images.length}`);
    assert(typeof listBody.images[0].url === 'string' && listBody.images[0].url.length > 0, 'image should carry a viewable url');
    const objectRes = await fetch(`${BASE_URL}${listBody.images[0].url}`, {
      headers: { Cookie: cookie },
    });
    assert(objectRes.status === 200, `object stream should succeed, got HTTP ${objectRes.status}`);
    const objectBytes = Buffer.from(await objectRes.arrayBuffer());
    assert(objectBytes.equals(ONE_PX_PNG), 'streamed bytes should match the uploaded image');
    console.log('note retrieval + object stream: PASS');

    // 2. Retrying the same upload id is idempotent: same row, one copy.
    const res2 = await postUpload(cookie, createdBook.id, uploadId1, {
      filename: 'page-retry.png',
      contentType: 'image/png',
      data: ONE_PX_PNG,
    });
    assert(res2.status === 200, `retry should succeed, got HTTP ${res2.status}`);
    const result2 = (res2.body.results as { sourceImageId?: string }[])[0];
    assert(result2.sourceImageId === sourceImageId, 'retry should answer with the same row');
    assert((await prisma.sourceImage.count({ where: { uploadId: uploadId1 } })) === 1, 'idempotent retry must leave one row');
    console.log('idempotent retry: PASS');

    // 3. A non-image file is rejected by magic bytes, no row, no job.
    const uploadIdBad = `smoke-bad-${randomBytes(4).toString('hex')}`;
    const res3 = await postUpload(cookie, createdBook.id, uploadIdBad, {
      filename: 'notes.txt',
      contentType: 'text/plain',
      data: Buffer.from('hello world'),
    });
    assert(res3.status === 200, `bad file request should answer 200 with a per-file result, got ${res3.status}`);
    const result3 = (res3.body.results as { ok?: boolean; code?: string }[])[0];
    assert(result3.ok === false && result3.code === 'TYPE_NOT_ALLOWED', 'magic-byte rejection expected');
    assert((await prisma.sourceImage.count({ where: { uploadId: uploadIdBad } })) === 0, 'rejected file must leave no row');
    console.log('magic-byte rejection: PASS');

    // 4. The route enforces the monthly plan cap with a specific 403 message.
    await prisma.sourceImage.createMany({
      data: Array.from({ length: 29 }, (_, i) => ({
        bookId: createdBook.id,
        storageKey: `users/${user.id}/books/${createdBook.id}/originals/fake-${i}.png`,
        format: 'png',
        status: 'UPLOADED',
      })),
    });
    const uploadIdGate = `smoke-gate-${randomBytes(4).toString('hex')}`;
    const res4 = await postUpload(cookie, createdBook.id, uploadIdGate, {
      filename: 'page.png',
      contentType: 'image/png',
      data: ONE_PX_PNG,
    });
    assert(res4.status === 403, `gate should answer 403, got HTTP ${res4.status}: ${JSON.stringify(res4.body)}`);
    assert(res4.body.error === 'MONTHLY_LIMIT', 'gate should name the limit');
    assert(typeof res4.body.message === 'string' && (res4.body.message as string).length > 10, 'gate should carry a specific message');
    assert((await prisma.sourceImage.count({ where: { uploadId: uploadIdGate } })) === 0, 'blocked upload must store nothing');
    console.log('plan cap 403 with specific message: PASS');

    // 5. DELETE removes the row and the stored object together (rule 11).
    const delRes = await fetch(`${BASE_URL}/api/books/${createdBook.id}/images/${sourceImageId}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    assert(delRes.status === 200, `delete should succeed, got HTTP ${delRes.status}: ${await delRes.text()}`);
    assert((await prisma.sourceImage.count({ where: { id: sourceImageId } })) === 0, 'deleted image row must be gone');
    const goneRes = await fetch(`${BASE_URL}${listBody.images[0].url}`, {
      headers: { Cookie: cookie },
    });
    assert(goneRes.status === 404, `deleted object should 404, got HTTP ${goneRes.status}`);
    console.log('note delete + object parity: PASS');

    console.log('SMOKE PASS');
  } finally {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
    for (const key of storedKeys) {
      await deleteStoredObject(key).catch(() => undefined);
    }
    console.log('cleaned up');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('SMOKE FAIL:', err);
    process.exit(1);
  });
