import { isR2Configured, r2Backend } from './r2';
import { localBackend } from './local';

// Storage is reached only through these functions (AGENTS.md section 4). The
// active backend is selected automatically: Cloudflare R2 when its credentials
// are set, otherwise a local-filesystem backend for development. Go-live means
// filling in R2_* env vars — no code change required.
export type StorageBackend = {
  name: 'r2' | 'local';
  putObject(key: string, body: ArrayBuffer): Promise<void>;
  getObject(key: string): Promise<ArrayBuffer>;
  deleteObject(key: string): Promise<void>;
  getSignedUrl(key: string, expiresInSeconds: number): Promise<string>;
};

let warned = false;

export function activeBackend(): StorageBackend {
  if (isR2Configured()) return r2Backend;
  if (!warned) {
    warned = true;
    console.warn(
      'R2 is not configured. Uploads are stored on the local filesystem (dev fallback). ' +
        'Set R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME and R2_ACCOUNT_ID to use Cloudflare R2.'
    );
  }
  return localBackend;
}
