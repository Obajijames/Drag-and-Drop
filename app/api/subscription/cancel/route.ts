import { z } from 'zod';
import { CONFIG } from '@/src/config';
import { verifySession } from '@/src/lib/session';
import { checkRateLimit } from '@/src/lib/rate-limit';
import { SubscriptionRepository } from '@/src/db/subscription-repository';
import { PaymentLogRepository } from '@/src/db/payment-log-repository';
import { cancelPlan, FlutterwaveError } from '@/src/services/flutterwave/client';

// Optional, user-supplied cancellation reason. It is stored in the payment log
// only; it grants nothing and is never treated as a value decision.
const cancelBodySchema = z.object({
  reason: z.string().trim().max(500, { message: 'The reason is too long.' }).optional(),
});

// Cancels the user's PRO subscription. Server-side action, so this is a
// verified server-side confirmation: the authenticated user's own session is
// the authority (security.md rule 7). Order: find the live subscription, cancel
// the provider plan so no further charges fire, then mark the row CANCELED
// (money-and-billing.md rule 11 — a cancellation updates status, never deletes
// the row). A provider-cancel failure leaves the local state untouched so the
// user is never left with a dead row but a still-billing plan.
export async function POST(request: Request) {
  // Ritual step 1: resolve the authenticated user first.
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }

  // Ritual step 2: validate the body. The reason is optional; a missing or
  // unparseable body is treated as no reason.
  const input = cancelBodySchema.safeParse(await request.json().catch(() => ({})));
  if (!input.success) {
    return Response.json(
      { error: 'INVALID_INPUT', message: 'Invalid cancellation details.' },
      { status: 400 }
    );
  }
  const reason = input.data.reason ?? null;

  // Per-user throttle before any provider call (security.md rule 3 style).
  const rate = checkRateLimit(
    `cancel:${session.userId}`,
    CONFIG.payment.rateLimit.cancelPerUser.limit,
    CONFIG.payment.rateLimit.cancelPerUser.windowMs
  );
  if (!rate.ok) {
    return Response.json(
      {
        error: 'RATE_LIMITED',
        message: 'You\'re doing that too often. Wait a moment and try again.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSeconds) },
      }
    );
  }

  // Ritual step 3: the subscription is fetched scoped to the session user; a
  // live subscription (ACTIVE or PAST_DUE) is the only thing that can cancel.
  const subscription = await SubscriptionRepository.findByUser(session.userId);
  const live = subscription && ['ACTIVE', 'PAST_DUE'].includes(subscription.status);
  if (!live) {
    return Response.json(
      {
        error: 'NO_SUBSCRIPTION',
        message: 'You don\'t have an active subscription to cancel.',
      },
      { status: 409 }
    );
  }

  // Cancel the provider plan first so renewals stop. Failure returns 502 and
  // leaves the subscription live; a retry is safe.
  if (subscription.providerRef) {
    try {
      await cancelPlan(subscription.providerRef);
    } catch (error) {
      console.error('Failed to cancel Flutterwave plan', {
        userId: session.userId,
        planId: subscription.providerRef,
        error: error instanceof FlutterwaveError ? error.message : String(error),
      });
      return Response.json(
        {
          error: 'CANCEL_FAILED',
          message: 'We could not cancel with the payment provider. Please try again shortly.',
        },
        { status: 502 }
      );
    }
  }

  try {
    await SubscriptionRepository.cancel(session.userId, reason);
  } catch (error) {
    console.error('Failed to mark subscription CANCELED', {
      userId: session.userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json(
      {
        error: 'CANCEL_FAILED',
        message: 'We could not cancel your subscription. Please try again shortly.',
      },
      { status: 500 }
    );
  }

  // Record the cancellation in the payment log so it is auditable. The webhook
  // only logs provider events; a server-side cancel has to log itself.
  try {
    await PaymentLogRepository.create({
      provider: 'FLUTTERWAVE',
      reference: subscription.providerRef ?? subscription.id,
      status: 'cancelled',
      amountMinor: null,
      currency: 'NGN',
      rawPayload: {
        source: 'subscription_cancel',
        reason: reason ?? 'User cancelled their subscription from the dashboard',
        userId: session.userId,
        planId: subscription.providerRef ?? null,
        cancelledAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    // A log failure must not fail an already-successful cancellation: the plan
    // is stopped at the provider and the row is already CANCELED.
    console.error('Failed to log subscription cancellation', {
      userId: session.userId,
      planId: subscription.providerRef ?? null,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return Response.json({ ok: true });
}
