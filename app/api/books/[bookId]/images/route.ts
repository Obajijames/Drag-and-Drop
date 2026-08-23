import { CONFIG } from '@/src/config';
import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { BookRepository } from '@/src/db/book-repository';
import { SourceImageRepository } from '@/src/db/source-image-repository';
import { getSignedUrl } from '@/src/services/storage';

// Lists a book's uploaded notes with short-lived signed URLs so the client can
// render and act on them (R7, uploads-and-storage.md rule 6).
export async function GET(
  _request: Request,
  ctx: RouteContext<'/api/books/[bookId]/images'>
) {
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }

  const { bookId } = await ctx.params;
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

  const images = await SourceImageRepository.findByBookId(bookId, user.id);
  const result = await Promise.all(
    images.map(async (image) => {
      let url: string | null = null;
      try {
        url = await getSignedUrl(image.storageKey, CONFIG.storage.signedUrlTtlSeconds);
      } catch {
        console.warn('Signed URL generation failed; preview unavailable', {
          imageId: image.id,
          bookId,
        });
      }
      return {
        id: image.id,
        format: image.format,
        status: image.status,
        imageOrder: image.imageOrder,
        createdAt: image.createdAt,
        url,
      };
    })
  );

  return Response.json({ images: result });
}
