import { CONFIG } from '@/src/config';
import type { PlanType } from '@prisma/client';

export type UploadAllowanceGate =
  | { ok: true }
  | {
      ok: false;
      code: 'MONTHLY_LIMIT' | 'BOOK_LIMIT' | 'BATCH_LIMIT';
      error: string;
    };

// Plan limit gate for a note upload batch (R3, R31). Plan caps are enforced
// before the technical batch ceiling, and both before any byte is stored or
// any AI cost is incurred (uploads-and-storage.md rule 2).
export function checkUploadAllowance(
  plan: PlanType,
  imagesThisMonth: number,
  imagesInBook: number,
  batchSize: number
): UploadAllowanceGate {
  const planLimits = plan === 'PRO' ? CONFIG.limits.pro : CONFIG.limits.free;

  if (imagesThisMonth + batchSize > planLimits.imagesPerMonth) {
    return {
      ok: false,
      code: 'MONTHLY_LIMIT',
      error: `This upload exceeds your plan's ${planLimits.imagesPerMonth} images this month. Upgrade to PRO or buy credits to continue.`,
    };
  }

  if (imagesInBook + batchSize > planLimits.perBookCap) {
    return {
      ok: false,
      code: 'BOOK_LIMIT',
      error: `This upload exceeds your plan's ${planLimits.perBookCap} images per book. Upgrade to PRO or buy credits to continue.`,
    };
  }

  if (batchSize > CONFIG.limits.batchCeiling) {
    return {
      ok: false,
      code: 'BATCH_LIMIT',
      error: `This batch exceeds the ${CONFIG.limits.batchCeiling} image technical limit. Split it into smaller batches.`,
    };
  }

  return { ok: true };
}
