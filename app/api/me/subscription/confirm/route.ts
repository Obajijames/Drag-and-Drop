import { z } from 'zod';
import { CONFIG } from '@/src/config';
import { verifySession } from '@/src/lib/session';
import { checkRateLimit } from '@/src/lib/rate-limit';
import { SubscriptionRepository } from '@/src/db/subscription-repository';
import { verifyTransaction, FlutterwaveError } from '@/src/services/flutterwave/client';
import { applySubscriptionChargeForUser } from '@/src/domain/subscriptions';

// Server-side payment confirmation — the fallback grant path for when the
// webhook cannot reach the server (local development). Payment state changes
// come only from verified webhooks or verified server-side confirmation
// (money-and-billing.md rule 11, security.md rule 7): nothing is granted from
// a client claim. The tx_ref is one we minted with ntb_sub_<userId>_..., so
// ownership is proven by that prefix, then the charge is re-verified with the
// provider (status, currency) and the amount is validated against a known plan
// before the subscription is promoted. Idempotent by provider reference, so a
// webhook that already granted is a no-op.
const confirmSchema = z.object({
  txRef: z.string().min(1),
});

function userIdFromTxRef(txRef: string): string | null {
  const parts = txRef.split('_');
  if (parts[0] !== 'ntb' || parts[1] !== 'sub') return null;
  return parts[2] ?? null;
}

export async function POST(request: Request) {
  // Ritual step 1: resolve the authenticated user first.
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }

  // Ritual step 2: validate the body.
  const input = confirmSchema.safeParse(await request.json().catch(() => ({})));
  if (!input.success) {
    return Response.json(
      { error: 'INVALID_INPUT', message: 'Invalid payment reference.' },
      { status: 400 }
    );
  }

  // Ownership: the tx_ref must be one we minted for THIS user. A user can only
  // confirm a charge under their own namespace; anything else is ignored.
  const ownerId = userIdFromTxRef(input.data.txRef);
  if (!ownerId || ownerId !== session.userId) {
    return Response.json({ isPro: false });
  }

  // Throttle provider re-queries per user.
  const rate = checkRateLimit(
    `confirm:${session.userId}`,
    CONFIG.payment.rateLimit.confirmPerUser.limit,
    CONFIG.payment.rateLimit.confirmPerUser.windowMs
  );
  if (!rate.ok) {
    return Response.json({ isPro: false });
  }

  // Re-verify with the provider before granting anything (security.md rule 7).
  let verified;
  try {
    verified = await verifyTransaction(input.data.txRef);
  } catch (error) {
    console.warn('Payment confirm: provider verification failed', {
      userId: session.userId,
      txRef: input.data.txRef,
      error: error instanceof FlutterwaveError ? error.message : String(error),
    });
    return Response.json({ isPro: false });
  }

  if (verified.status !== 'successful' || verified.currency !== 'NGN') {
    console.warn('Payment confirm: charge not confirmed', {
      userId: session.userId,
      txRef: input.data.txRef,
      status: verified.status,
      currency: verified.currency,
    });
    return Response.json({ isPro: false });
  }

  // Idempotent grant: applySubscriptionChargeForUser validates the amount
  // against a known plan and extends/activates the subscription, keyed by the
  // provider reference so a webhook that already granted is a no-op.
  const applied = await applySubscriptionChargeForUser({
    userId: session.userId,
    reference: verified.reference,
    amountMinor: verified.amountMinor,
    currency: verified.currency,
  });
  if (!applied.ok) {
    console.warn('Payment confirm: charge not applicable', {
      userId: session.userId,
      txRef: input.data.txRef,
      error: applied.error,
    });
  }

  const isPro = await SubscriptionRepository.hasLiveSubscription(session.userId);
  return Response.json({ isPro });
}
