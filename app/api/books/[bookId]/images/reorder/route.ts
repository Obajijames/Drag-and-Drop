import { z } from 'zod';
import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { BookRepository } from '@/src/db/book-repository';
import { SourceImageRepository } from '@/src/db/source-image-repository';

// Saves a new page order for a book. The client sends the book's image ids in
// the order the user dragged them into; the repository rewrites imageOrder in
// one transaction, re-checking ownership per id (security.md rule 1).
const reorderSchema = z.object({
  order: z
    .array(z.string().min(1))
    .min(1, { message: 'A book needs at least one page.' }),
});

export async function PATCH(
  request: Request,
  ctx: RouteContext<'/api/books/[bookId]/images/reorder'>
) {
  // Ritual step 1: resolve the authenticated user first.
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }

  // Ritual step 2: validate the body.
  const input = reorderSchema.safeParse(await request.json());
  if (!input.success) {
    const field = input.error.issues[0]?.path[0] ?? 'body';
    return Response.json(
      { error: 'INVALID_INPUT', message: `Invalid ${String(field)}.`, issues: input.error.issues },
      { status: 400 }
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

  // Ritual steps 5 and 6: one small write, then answer.
  await SourceImageRepository.reorder(bookId, user.id, input.data.order);
  return Response.json({ ok: true });
}
