import { z } from 'zod';
import { CONFIG } from '@/src/config';
import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { SubscriptionRepository } from '@/src/db/subscription-repository';
import { checkRateLimit } from '@/src/lib/rate-limit';
import { createPaymentPlan, cancelPlan, FlutterwaveError } from '@/src/services/flutterwave/client';

// Starts a PRO subscription payment by creating a recurring Flutterwave Payment
// Plan. The plan id is recorded in a PENDING subscription so the webhook can
// attribute the first charge (and every renewal) back to the user and plan.
// This route grants nothing (money-and-billing.md rule 11). Amounts are kobo
// until the provider boundary (money-and-billing.md rule 1).
const checkoutSchema = z.object({
  plan: z.enum(['monthly', 'yearly']),
});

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
  const input = checkoutSchema.safeParse(await request.json());
  if (!input.success) {
    return Response.json(
      { error: 'INVALID_INPUT', message: 'Choose a valid billing plan.' },
      { status: 400 }
    );
  }

  const user = await UserRepository.findById(session.userId);
  if (!user) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Account not found. Please sign in again.' },
      { status: 401 }
    );
  }

  // Per-user throttle before any payment session is created (security.md
  // rule 3 style): a user can't spam Flutterwave checkout sessions.
  const rate = checkRateLimit(
    `checkout:${user.id}`,
    CONFIG.payment.rateLimit.checkoutPerUser.limit,
    CONFIG.payment.rateLimit.checkoutPerUser.windowMs
  );
  if (!rate.ok) {
    return Response.json(
      {
        error: 'RATE_LIMITED',
        message: 'You\'re starting too many checkouts. Wait a moment and try again.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSeconds) },
      }
    );
  }

  const requestedInterval = input.data.plan === 'monthly' ? 'MONTHLY' : 'YEARLY';

  // Already subscribed: a switch to the OTHER interval is allowed; a request for
  // the plan the user is already on has nothing to do (R31 gives the way
  // forward). Benefits stay live during a switch because the row stays ACTIVE.
  const active = await SubscriptionRepository.findActiveByUser(user.id);
  if (active && active.billingInterval === requestedInterval) {
    return Response.json(
      {
        error: 'ALREADY_PRO',
        message: `You're already on the ${input.data.plan} PRO plan.`,
      },
      { status: 409 }
    );
  }

  const amountMinor =
    input.data.plan === 'monthly'
      ? CONFIG.pricing.proMonthlyMinor
      : CONFIG.pricing.proYearlyMinor;

  // Ritual steps 5 and 6: create the recurring plan and record it.
  const origin = new URL(request.url).origin;
  const txRef = `${CONFIG.payment.flutterwave.txPrefix}${user.id}_${Date.now()}`;
  let plan: { planId: string; link: string };
  try {
    plan = await createPaymentPlan({
      amountMinor,
      interval: input.data.plan,
      name: `NotesToBook PRO (${input.data.plan})`,
      // The tx_ref rides back in the return URL so the dashboard can confirm
      // the charge server-side when the webhook cannot reach the server.
      redirectUrl: `${origin}/dashboard?status=processing&tx_ref=${encodeURIComponent(txRef)}`,
      customerEmail: user.email,
      customerName: user.name ?? undefined,
      txRef,
    });
  } catch (error) {
    if (error instanceof FlutterwaveError) {
      console.error('Flutterwave payment plan creation failed', {
        userId: user.id,
        plan: input.data.plan,
        error: error.message,
      });
      return Response.json(
        {
          error: 'PAYMENT_FAILED',
          message: error.message,
        },
        { status: error.name === 'FlutterwaveNotConfiguredError' ? 503 : 502 }
      );
    }
    throw error;
  }

  if (active) {
    // Plan switch: cancel the old provider plan first so the customer is never
    // charged twice. If the cancel fails, leave the subscription untouched (the
    // freshly created plan is an unused orphan) and ask the user to retry.
    if (active.providerRef) {
      try {
        await cancelPlan(active.providerRef);
      } catch (error) {
        console.error('Failed to cancel previous Flutterwave plan on switch', {
          userId: user.id,
          planId: active.providerRef,
          error: error instanceof FlutterwaveError ? error.message : String(error),
        });
        return Response.json(
          {
            error: 'PAYMENT_FAILED',
            message: 'Could not switch plans right now. Please try again shortly.',
          },
          { status: 502 }
        );
      }
    }
    await SubscriptionRepository.updatePlan({
      userId: user.id,
      providerRef: plan.planId,
      billingInterval: requestedInterval,
    });
  } else {
    // No actively-billing subscription. A CANCELED subscription whose paid
    // period is still in the future keeps its benefits: repoint it at the new
    // plan so an abandoned resubscribe checkout never locks the user out of
    // time they already paid for. A user with no live subscription gets a
    // fresh PENDING row instead.
    const existing = await SubscriptionRepository.findByUser(user.id);
    if (
      existing &&
      existing.status === 'CANCELED' &&
      existing.currentPeriodEnd > new Date()
    ) {
      await SubscriptionRepository.repointPlan({
        userId: user.id,
        providerRef: plan.planId,
        billingInterval: requestedInterval,
      });
    } else {
      // Replace any previous abandoned checkout with the fresh plan.
      await SubscriptionRepository.clearPending(user.id);
      await SubscriptionRepository.createPending({
        userId: user.id,
        providerRef: plan.planId,
        billingInterval: requestedInterval,
      });
    }
  }

  return Response.json({ url: plan.link });
}
