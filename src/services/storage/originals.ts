import 'server-only';
import { Prisma } from '@prisma/client';
import { CONFIG } from '@/src/config';
import { SourceImageRepository } from '@/src/db/source-image-repository';
import { detectImageFormat, extensionForFormat } from './magic-bytes';
import { activeBackend } from './backend';
import { StorageUnavailableError, StorageError } from './errors';

export type UploadOriginalInput = {
  // Ownership is derived server-side: userId from the session, bookId from an
  // owner-scoped lookup. Neither is raw client input (uploads-and-storage.md
  // rule 5).
  userId: string;
  bookId: string;
  // Client-supplied idempotency key so a retried upload never duplicates the
  // object or the row (uploads-and-storage.md rule 9).
  uploadId: string;
  bytes: ArrayBuffer;
  imageOrder: number;
};

export type UploadOriginalResult =
  | { ok: true; sourceImageId: string }
  | {
      ok: false;
      code:
        | 'TYPE_NOT_ALLOWED'
        | 'SIZE_EXCEEDED'
        | 'STORAGE_UNAVAILABLE'
        | 'UPLOAD_FAILED';
      message: string;
    };

function objectKey(userId: string, bookId: string, imageId: string, format: string): string {
  return `users/${userId}/books/${bookId}/originals/${imageId}.${format}`;
}

function formatBytes(bytes: number): string {
  return `${Math.ceil(bytes / (1024 * 1024))}MB`;
}

// Writes the R2 object and the SourceImage row as a pair
// (uploads-and-storage.md rule 10). Object write fails: no row. Row write
// fails: the object is cleaned up. Never a row without an object.
export async function uploadOriginal(
  input: UploadOriginalInput
): Promise<UploadOriginalResult> {
  const headerBytes = new Uint8Array(
    input.bytes,
    0,
    Math.min(16, input.bytes.byteLength)
  );
  const format = detectImageFormat(headerBytes);
  if (!format) {
    return {
      ok: false,
      code: 'TYPE_NOT_ALLOWED',
      message: 'Only JPEG, PNG, and HEIC images are supported. This file was not uploaded.',
    };
  }

  if (input.bytes.byteLength > CONFIG.limits.maxFileSizeBytes) {
    return {
      ok: false,
      code: 'SIZE_EXCEEDED',
      message: `This image is over the ${formatBytes(CONFIG.limits.maxFileSizeBytes)} limit. Compress it and try again.`,
    };
  }

  // Idempotent retry: a completed upload answers with its existing row and
  // stores nothing twice.
  const existing = await SourceImageRepository.findByUploadId(
    input.uploadId,
    input.userId
  );
  if (existing) {
    return { ok: true, sourceImageId: existing.id };
  }

  const imageId = crypto.randomUUID();
  const extension = extensionForFormat(format);
  const storageKey = objectKey(input.userId, input.bookId, imageId, extension);

  try {
    await activeBackend().putObject(storageKey, input.bytes);
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return {
        ok: false,
        code: 'STORAGE_UNAVAILABLE',
        message: 'Uploads are temporarily unavailable. Please try again in a moment.',
      };
    }
    console.error('R2 object write failed', {
      imageId,
      bookId: input.bookId,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      ok: false,
      code: 'UPLOAD_FAILED',
      message: 'Your image could not be stored. Check your connection and retry.',
    };
  }

  try {
    const sourceImage = await SourceImageRepository.create({
      id: imageId,
      bookId: input.bookId,
      storageKey,
      format: extension,
      uploadId: input.uploadId,
      status: 'UPLOADED',
      imageOrder: input.imageOrder,
    });
    return { ok: true, sourceImageId: sourceImage.id };
  } catch (error) {
    // Row write failed: delete the object so no orphan is left behind.
    try {
      await activeBackend().deleteObject(storageKey);
    } catch (cleanupError) {
      console.error('R2 cleanup after failed row write', {
        storageKey,
        error:
          cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
      });
    }

    // A concurrent retry won the race on the idempotency key. Answer with the
    // existing row instead of failing the user's retry.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const existingAfterRace = await SourceImageRepository.findByUploadId(
        input.uploadId,
        input.userId
      );
      if (existingAfterRace) {
        return { ok: true, sourceImageId: existingAfterRace.id };
      }
    }

    console.error('SourceImage row write failed', {
      imageId,
      bookId: input.bookId,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      ok: false,
      code: 'UPLOAD_FAILED',
      message: 'Your image could not be saved. Please retry.',
    };
  }
}

export { StorageUnavailableError, StorageError };

// Deletes a single original object. The caller is responsible for deleting the
// matching SourceImage row in the same operation so deletion parity holds
// (uploads-and-storage.md rule 11).
export async function deleteOriginal(storageKey: string): Promise<void> {
  await activeBackend().deleteObject(storageKey);
}
