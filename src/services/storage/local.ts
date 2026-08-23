import 'server-only';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { StorageError } from './errors';
import type { StorageBackend } from './backend';

// Development fallback backend: bytes live under a gitignored local folder so
// uploads work before R2 credentials exist. On go-live, R2 takes over
// automatically; this backend is never used when R2_* env vars are set. The
// object keys encode ownership the same way R2 keys do, so every route still
// verifies the requesting user before serving a file.

// Statically scoped to the .uploads subfolder so the bundler only traces that
// directory instead of the whole project.
function baseDir(): string {
  return path.join(process.cwd(), '.uploads');
}

// Resolves a storage key to a path under the base dir and rejects keys that
// would escape it (defense in depth; keys are server-built and URL-safe).
function resolvePath(key: string): string {
  const safeKey = key.split('/').filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
  const target = path.join(baseDir(), ...safeKey);
  const root = path.resolve(baseDir());
  const resolved = path.resolve(target);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new StorageError('Invalid storage key.');
  }
  return resolved;
}

async function ensureDir(filePath: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

export async function putLocalObject(key: string, body: ArrayBuffer): Promise<void> {
  const filePath = resolvePath(key);
  await ensureDir(filePath);
  await fs.writeFile(filePath, Buffer.from(body));
}

export async function deleteLocalObject(key: string): Promise<void> {
  try {
    await fs.unlink(resolvePath(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new StorageError('Local storage delete failed.');
    }
  }
}

// Reads a stored object's bytes (used by the worker when assembling a PDF from
// a book's originals). Returns an empty buffer when the object is missing; the
// caller decides how to surface a gap.
export async function getLocalObject(key: string): Promise<ArrayBuffer> {
  const object = await readLocalObject(key);
  if (!object) {
    throw new StorageError(`Local storage object missing: ${key}`);
  }
  return object.body.buffer.slice(
    object.body.byteOffset,
    object.body.byteOffset + object.body.byteLength
  ) as ArrayBuffer;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  pdf: 'application/pdf',
};

export type LocalObject = { body: Buffer; contentType: string };

export async function readLocalObject(key: string): Promise<LocalObject | null> {
  const filePath = resolvePath(key);
  try {
    const body = await fs.readFile(filePath);
    const extension = key.split('.').pop()?.toLowerCase() ?? '';
    return { body, contentType: MIME_BY_EXTENSION[extension] ?? 'application/octet-stream' };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new StorageError('Local storage read failed.');
  }
}

// The "signed URL" for a local object is a short-lived owner-scoped route that
// streams the file. It is dev-only: R2 never uses this path.
export async function localSignedUrl(key: string): Promise<string> {
  return `/api/objects?key=${encodeURIComponent(key)}`;
}

export const localBackend: StorageBackend = {
  name: 'local',
  putObject: putLocalObject,
  getObject: getLocalObject,
  deleteObject: deleteLocalObject,
  getSignedUrl: localSignedUrl,
};
