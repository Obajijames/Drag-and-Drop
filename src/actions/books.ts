'use server';

import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { BookRepository } from '@/src/db/book-repository';
import { SubscriptionRepository } from '@/src/db/subscription-repository';
import { bookTitleSchema } from '@/src/lib/definitions';
import { checkBookCreation } from '@/src/domain/books';

export type CreateBookResult =
  | { success: true; bookId: string }
  | { success: false; error: string; code?: 'PLAN_LIMIT' };

export type DeleteBookResult =
  | { success: true }
  | { success: false; error: string };

export async function createBook(title: string): Promise<CreateBookResult> {
  const session = await verifySession();
  if (!session) {
    return { success: false, error: 'Your session expired. Please sign in again.' };
  }

  const parsed = bookTitleSchema.safeParse(title);
  if (!parsed.success) {
    return { success: false, error: 'Enter a book title to continue.' };
  }

  const user = await UserRepository.findById(session.userId);
  if (!user) {
    return { success: false, error: 'Account not found. Please sign in again.' };
  }

  const bookCount = await BookRepository.countForUser(user.id);
  // Plan truth is the live subscription, read fresh (money-and-billing.md
  // rule 10); a paid user can create books even though User.plan stays FREE.
  const hasPro = await SubscriptionRepository.hasLiveSubscription(user.id);
  const gate = checkBookCreation(hasPro ? 'PRO' : 'FREE', bookCount);
  if (!gate.ok) {
    return { success: false, error: gate.error, code: 'PLAN_LIMIT' };
  }

  const book = await BookRepository.create({ userId: user.id, title: parsed.data });
  return { success: true, bookId: book.id };
}

export async function deleteBook(bookId: string): Promise<DeleteBookResult> {
  const session = await verifySession();
  if (!session) {
    return { success: false, error: 'Your session expired. Please sign in again.' };
  }

  // Owner-scoped atomic delete; the cascade removes the book's sections, flags,
  // diagrams, images, and jobs (R28). R2 object cleanup lands with storage.
  try {
    await BookRepository.delete(bookId, session.userId);
    return { success: true };
  } catch {
    return { success: false, error: 'Book not found or you do not have permission to delete it.' };
  }
}
