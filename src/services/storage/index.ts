// Single door to object storage. Components and routes import storage from
// here; they never touch a backend client directly (AGENTS.md section 4). The
// active backend (R2 or the local dev fallback) is chosen in ./backend.
import { activeBackend } from './backend';

export {
  uploadOriginal,
  deleteOriginal,
  StorageUnavailableError,
  StorageError,
} from './originals';
export { uploadExport, exportKey } from './exports';
export { activeBackend } from './backend';

export function getSignedUrl(
  key: string,
  expiresInSeconds: number
): Promise<string> {
  return activeBackend().getSignedUrl(key, expiresInSeconds);
}

export function getObject(key: string): Promise<ArrayBuffer> {
  return activeBackend().getObject(key);
}
