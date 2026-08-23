import { CONFIG } from '@/src/config';
import { BillingInterval } from '@prisma/client';
import { SubscriptionRepository } from '@/src/db/subscription-repository';

// Domain rules for subscription grants and renewals. Payment-plan charges are
// attributed by the plan id (renewals arrive with the provider's own tx_ref,
// never ours), then the subscription and ledger change atomically inside
// SubscriptionRepository.applyPayment (money-and-billing.md rules 11 and 12).

export type ApplySubscriptionChargeResult =
  | { ok: true; alreadyApplied: boolean }
  | { ok: false; error: string };

export function addBillingPeriod(date: Date, interval: BillingInterval): Date {
  const next = new Date(date);
  if (interval === 'MONTHLY') {
    const day = next.getDate();
    // Move to the 1st of the next month, then clamp the day to that month's
    // length: Jan 31 + 1 month is Feb 28/29, never a rollover into March.
    next.setMonth(next.getMonth() + 1, 1);
    const lastDayOfTargetMonth = new Date(
      next.getFullYear(),
      next.getMonth() + 1,
      0
    ).getDate();
    next.setDate(Math.min(day, lastDayOfTargetMonth));
  } else {
    next.setFullYear(next.getFullYear() + 1);
  }
  return next;
}

function expectedMinorFor(interval: BillingInterval): number {
  return interval === 'MONTHLY'
    ? CONFIG.pricing.proMonthlyMinor
    : CONFIG.pricing.proYearlyMinor;
}

// Applies a verified payment-plan charge. Works for the initial payment (the
// plan's PENDING subscription is promoted to ACTIVE, period from now) and for
// renewals (the ACTIVE subscription's period is extended from its current end,
// so periods never overlap or shorten). Amount/currency must match the plan.
export async function applySubscriptionCharge(input: {
  providerRef: string;
  reference: string;
  amountMinor: number;
  currency: string;
  providerPaymentMethodId?: string | null;
}): Promise<ApplySubscriptionChargeResult> {
  const subscription = await SubscriptionRepository.findByProviderRef(input.providerRef);
  if (!subscription) {
    return { ok: false, error: 'No subscription exists for this payment plan.' };
  }

  if (
    input.amountMinor !== expectedMinorFor(subscription.billingInterval) ||
    input.currency !== 'NGN'
  ) {
    return { ok: false, error: 'Amount or currency does not match the plan.' };
  }

  const now = new Date();
  const base =
    subscription.status === 'ACTIVE' && subscription.currentPeriodEnd > now
      ? subscription.currentPeriodEnd
      : now;

  const result = await SubscriptionRepository.applyPayment({
    userId: subscription.userId,
    providerRef: input.providerRef,
    billingInterval: subscription.billingInterval,
    providerPaymentMethodId: input.providerPaymentMethodId ?? null,
    reference: input.reference,
    amountMinor: input.amountMinor,
    currency: input.currency,
    currentPeriodEnd: addBillingPeriod(base, subscription.billingInterval),
  });

  return { ok: true, alreadyApplied: result === 'already_applied' };
}

export type ApplyUserChargeResult =
  | { ok: true; alreadyApplied: boolean }
  | { ok: false; error: string };

// Reconciliation path for confirmed charges when the provider does not echo the
// plan id (the /transactions list omits it): attribute by the tx_ref prefix
// (ntb_sub_<userId>) and infer the billed interval from the amount. Behaves
// like applySubscriptionCharge otherwise — idempotent by reference, atomic
// ledger + period change (money-and-billing.md rules 11 and 12). Used by the
// ledger sync script, never by the webhook.
export async function applySubscriptionChargeForUser(input: {
  userId: string;
  reference: string;
  amountMinor: number;
  currency: string;
}): Promise<ApplyUserChargeResult> {
  const subscription = await SubscriptionRepository.findByUser(input.userId);
  // A subscription with no provider plan reference cannot be extended through
  // the normal grant path; the charge is recorded ledger-only instead. CANCELED
  // is accepted so a cancelled-but-unexpired user can be promoted back to
  // ACTIVE by a resubscribe charge (benefits are still live until period end).
  if (
    !subscription ||
    !['ACTIVE', 'PENDING', 'CANCELED'].includes(subscription.status) ||
    !subscription.providerRef
  ) {
    return { ok: false, error: 'No subscription exists for this user.' };
  }

  const chargedInterval: BillingInterval | null =
    input.amountMinor === CONFIG.pricing.proMonthlyMinor
      ? 'MONTHLY'
      : input.amountMinor === CONFIG.pricing.proYearlyMinor
        ? 'YEARLY'
        : null;
  if (!chargedInterval || input.currency !== 'NGN') {
    return { ok: false, error: 'Amount or currency does not match a known plan.' };
  }

  const now = new Date();
  const base =
    subscription.status === 'ACTIVE' && subscription.currentPeriodEnd > now
      ? subscription.currentPeriodEnd
      : now;

  const result = await SubscriptionRepository.applyPayment({
    userId: subscription.userId,
    providerRef: subscription.providerRef,
    billingInterval: subscription.billingInterval,
    reference: input.reference,
    amountMinor: input.amountMinor,
    currency: input.currency,
    // The period extends by the interval the customer actually paid for, even
    // if it differs from the current plan (a renewal from a superseded plan).
    currentPeriodEnd: addBillingPeriod(base, chargedInterval),
  });

  return { ok: true, alreadyApplied: result === 'already_applied' };
}
