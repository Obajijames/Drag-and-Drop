import 'server-only';
import { activeBackend } from './backend';
import { StorageUnavailableError, StorageError } from './errors';

// Compiled book PDFs live on their own keys, derived from server-side ids only
// (uploads-and-storage.md rule 5). exportId is the EXPORT job id, so the job's
// status route can reconstruct the key without storing anything new.
export function exportKey(
  userId: string,
  bookId: string,
  exportId: string
): string {
  return `users/${userId}/books/${bookId}/exports/${exportId}.pdf`;
}

// Writes the compiled PDF as a private object. The caller (the worker) keeps
// the job's state in parity: object written, then job marked SUCCEEDED.
export async function uploadExport(input: {
  userId: string;
  bookId: string;
  exportId: string;
  bytes: ArrayBuffer;
}): Promise<void> {
  const key = exportKey(input.userId, input.bookId, input.exportId);
  try {
    await activeBackend().putObject(key, input.bytes);
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      throw new StorageUnavailableError(
        'Exports are temporarily unavailable. Please try again in a moment.'
      );
    }
    console.error('Export object write failed', {
      bookId: input.bookId,
      exportId: input.exportId,
      error: error instanceof Error ? error.message : String(error),
    });
    throw new StorageError('Export object write failed.');
  }
}

export { StorageUnavailableError, StorageError };
