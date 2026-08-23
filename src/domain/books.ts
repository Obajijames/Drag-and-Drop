import { CONFIG } from '@/src/config';
import type { PlanType } from '@prisma/client';

export type BookCreationGate = { ok: true } | { ok: false; error: string };

// Plan limit gate for creating a book (R30, R31). PRO has no book cap; the free
// plan allows CONFIG.limits.free.booksTotal books. Called before any write.
export function checkBookCreation(
  plan: PlanType,
  bookCount: number
): BookCreationGate {
  if (plan === 'PRO') return { ok: true };

  const limit = CONFIG.limits.free.booksTotal;
  if (bookCount >= limit) {
    return {
      ok: false,
      error: `You've reached the free plan limit of ${limit} books. Upgrade to PRO to create more.`,
    };
  }
  return { ok: true };
}
