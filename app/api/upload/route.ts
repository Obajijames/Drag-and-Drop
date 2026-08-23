import { z } from 'zod';
import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { BookRepository } from '@/src/db/book-repository';
import { SourceImageRepository } from '@/src/db/source-image-repository';
import { SubscriptionRepository } from '@/src/db/subscription-repository';
import { JobRepository } from '@/src/db/job-repository';
import { checkUploadAllowance } from '@/src/domain/uploads';
import { uploadOriginal } from '@/src/services/storage';

// One upload request holds one image per file slot. The client sends one file
// per request so per-image status and progress stay truthful (R6) and a failed
// image is isolated from the rest of the batch (R5).
const uploadSchema = z.object({
  bookId: z.string().min(1, { message: 'bookId is required.' }),
  uploadIds: z
    .array(z.string().min(1))
    .min(1, { message: 'uploadIds must match the files.' }),
  files: z
    .array(z.instanceof(File))
    .min(1, { message: 'At least one file is required.' })
    .max(50, { message: 'A batch cannot exceed 50 images.' }),
});

export async function POST(request: Request) {
  // Ritual step 1: resolve the authenticated user first.
  const session = await verifySession();
  if (!session) {
    return Response.json(
      {
        error: 'UNAUTHENTICATED',
        message: 'Your session expired. Please sign in again.',
      },
      { status: 401 }
    );
  }

  // Ritual step 2: validate the multipart body. File content itself is sniffed
  // later; this only checks shape.
  const formData = await request.formData();
  const input = uploadSchema.safeParse({
    bookId: formData.get('bookId'),
    uploadIds: formData.getAll('uploadIds'),
    files: formData.getAll('files').filter((entry): entry is File => entry instanceof File),
  });
  if (!input.success) {
    const field = input.error.issues[0]?.path[0] ?? 'body';
    return Response.json(
      { error: 'INVALID_INPUT', message: `Invalid ${String(field)}.`, issues: input.error.issues },
      { status: 400 }
    );
  }
  if (input.data.uploadIds.length !== input.data.files.length) {
    return Response.json(
      { error: 'INVALID_INPUT', message: 'Each file needs a matching upload id.' },
      { status: 400 }
    );
  }

  const user = await UserRepository.findById(session.userId);
  if (!user) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Account not found. Please sign in again.' },
      { status: 401 }
    );
  }

  // Ritual step 3: fetch every client-sent id scoped to the session user.
  const book = await BookRepository.findById(input.data.bookId, user.id);
  if (!book) {
    return Response.json(
      { error: 'NOT_FOUND', message: 'Book not found or you do not have permission to upload to it.' },
      { status: 404 }
    );
  }

  // Ritual step 4: plan caps before any byte is stored or any cost incurred
  // (R3, R31; uploads-and-storage.md rule 2). Plan truth is the live
  // subscription, read fresh (money-and-billing.md rule 10).
  const [imagesThisMonth, imagesInBook, hasPro] = await Promise.all([
    BookRepository.countImagesThisMonth(user.id),
    SourceImageRepository.countForBook(book.id, user.id),
    SubscriptionRepository.hasLiveSubscription(user.id),
  ]);
  const gate = checkUploadAllowance(
    hasPro ? 'PRO' : 'FREE',
    imagesThisMonth,
    imagesInBook,
    input.data.files.length
  );
  if (!gate.ok) {
    return Response.json({ error: gate.code, message: gate.error }, { status: 403 });
  }

  // Ritual steps 5 and 6: persist each image (object + row as a pair) through
  // the storage service, enqueue the per-image TRANSCRIBE job, and answer with
  // per-image results so the UI can show isolated status.
  const results = [];
  for (let i = 0; i < input.data.files.length; i += 1) {
    const file = input.data.files[i];
    const uploadId = input.data.uploadIds[i];
    const bytes = await file.arrayBuffer();
    const stored = await uploadOriginal({
      userId: user.id,
      bookId: book.id,
      uploadId,
      bytes,
      imageOrder: imagesInBook + i + 1,
    });

    if (stored.ok) {
      await JobRepository.enqueueTranscribe({
        userId: user.id,
        bookId: book.id,
        sourceImageId: stored.sourceImageId,
      });
    }

    results.push({ uploadId, ok: stored.ok, ...(stored.ok ? { sourceImageId: stored.sourceImageId } : { code: stored.code, message: stored.message }) });
  }

  return Response.json({ results });
}
