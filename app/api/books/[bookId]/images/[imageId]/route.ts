import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { BookRepository } from '@/src/db/book-repository';
import { SourceImageRepository } from '@/src/db/source-image-repository';
import { deleteOriginal } from '@/src/services/storage';

// Removes one uploaded note: the row first, then the R2 object. Row gone but
// object orphaned is a failed task, so a failed object delete is logged and
// never silently accepted (uploads-and-storage.md rule 11).
export async function DELETE(
  _request: Request,
  ctx: RouteContext<'/api/books/[bookId]/images/[imageId]'>
) {
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }

  const { bookId, imageId } = await ctx.params;
  const user = await UserRepository.findById(session.userId);
  if (!user) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Account not found. Please sign in again.' },
      { status: 401 }
    );
  }

  const book = await BookRepository.findById(bookId, user.id);
  if (!book) {
    return Response.json(
      { error: 'NOT_FOUND', message: 'Book not found.' },
      { status: 404 }
    );
  }

  const image = await SourceImageRepository.findByIdScoped(imageId, bookId, user.id);
  if (!image) {
    return Response.json(
      { error: 'NOT_FOUND', message: 'Note not found.' },
      { status: 404 }
    );
  }

  await SourceImageRepository.delete(imageId, user.id);

  try {
    await deleteOriginal(image.storageKey);
  } catch (error) {
    console.error('R2 object delete failed after row delete', {
      imageId,
      bookId,
      storageKey: image.storageKey,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return Response.json({ ok: true });
}
