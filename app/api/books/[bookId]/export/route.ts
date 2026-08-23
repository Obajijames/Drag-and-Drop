import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { BookRepository } from '@/src/db/book-repository';
import { SourceImageRepository } from '@/src/db/source-image-repository';
import { JobRepository } from '@/src/db/job-repository';

// Compiles a book into its PDF. This is thin: it enqueues the EXPORT job; the
// worker builds the PDF and stores it (AGENTS.md section 4). The route answers
// with the job id; the client polls the job status route for the signed URL.
export async function POST(
  _request: Request,
  ctx: RouteContext<'/api/books/[bookId]/export'>
) {
  // Ritual step 1: resolve the authenticated user first.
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

  // Ritual step 3: fetch the book scoped to the session user.
  const book = await BookRepository.findById(bookId, user.id);
  if (!book) {
    return Response.json(
      { error: 'NOT_FOUND', message: 'Book not found.' },
      { status: 404 }
    );
  }

  // Ritual step 4: a book with no pages has nothing to compile. Blocked
  // responses name what happened and the way forward (R31).
  const pageCount = await SourceImageRepository.countForBook(bookId, user.id);
  if (pageCount === 0) {
    return Response.json(
      {
        error: 'NO_IMAGES',
        message: 'This book has no pages to compile. Upload some notes first.',
      },
      { status: 422 }
    );
  }

  // Ritual steps 5 and 6: enqueue the whole-book EXPORT job and answer.
  const job = await JobRepository.enqueueExport({ userId: user.id, bookId });
  return Response.json({ jobId: job.id, status: job.status });
}
