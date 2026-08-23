import { verifyWebhookSignature, parseWebhookEvent } from '@/src/services/flutterwave/webhook';
import { verifyTransaction, FlutterwaveError } from '@/src/services/flutterwave/client';
import { applySubscriptionCharge } from '@/src/domain/subscriptions';
import { SubscriptionRepository } from '@/src/db/subscription-repository';
import { UserRepository } from '@/src/db/user-repository';
import { PaymentLogRepository } from '@/src/db/payment-log-repository';

// Flutterwave payment webhook. Order is fixed (flutterwave-billing rule 5):
// signature verification first, then parse, then provider re-query, then
// idempotency (inside the apply), then the state change + ledger in one
// transaction. Payment-plan charges (initial AND renewals) are attributed by
// the plan id; a successful charge activates/extends the subscription, a failed
// renewal marks it PAST_DUE. Must answer 200 quickly.
export async function POST(request: Request) {
  const rawBody = await request.text();

  // Rule 5: an unverified webhook is dropped and logged. Never processed.
  const verified = await verifyWebhookSignature(rawBody, request.headers);
  if (!verified) {
    console.warn('Unverified Flutterwave webhook dropped');
    return new Response(null, { status: 401 });
  }

  let event;
  try {
    event = parseWebhookEvent(rawBody);
  } catch {
    console.warn('Malformed Flutterwave webhook body');
    return new Response(null, { status: 200 });
  }

  // Most trusted layer of verification: raw log
  try {
    const payload = JSON.parse(rawBody);
    await PaymentLogRepository.create({
      provider: 'FLUTTERWAVE',
      reference: event.txRef || payload.data?.tx_ref || null,
      status: event.status || payload.data?.status || 'unknown',
      amountMinor: event.amountMinor || null,
      currency: event.currency || null,
      rawPayload: payload,
    });
  } catch (e) {
    console.error('Failed to log payment payload', e);
    // Continue processing even if log fails, or should we fail?
    // It's a log, so continue processing.
  }

  // Only charge events are ours; the charge must belong to one of our plans.
  if (event.event !== 'charge.completed' || !event.planId) {
    return new Response(null, { status: 200 });
  }

  // A failed or cancelled renewal charge marks the subscription PAST_DUE
  // (money-and-billing.md rule 11); it is never deleted.
  if (event.status !== 'successful') {
    await SubscriptionRepository.markPastDue(event.planId);
    console.warn('Flutterwave plan charge not successful; marked PAST_DUE', {
      planId: event.planId,
      status: event.status,
    });
    return new Response(null, { status: 200 });
  }

  // Best practice (Flutterwave webhooks doc): re-query the provider and confirm
  // the charge before granting anything. A failure to reach Flutterwave returns
  // 500 so the webhook is retried; a mismatch is dropped without granting.
  let verifiedCharge;
  try {
    verifiedCharge = await verifyTransaction(event.txRef);
  } catch (error) {
    console.error('Flutterwave re-query failed on webhook', {
      txRef: event.txRef,
      planId: event.planId,
      error: error instanceof FlutterwaveError ? error.message : String(error),
    });
    return new Response(null, { status: 500 });
  }
  if (
    verifiedCharge.status !== 'successful' ||
    verifiedCharge.currency !== 'NGN' ||
    verifiedCharge.amountMinor !== event.amountMinor
  ) {
    console.warn('Flutterwave webhook verification mismatch', {
      txRef: event.txRef,
      planId: event.planId,
      status: verifiedCharge.status,
      currency: verifiedCharge.currency,
      amountMinor: verifiedCharge.amountMinor,
      webhookAmountMinor: event.amountMinor,
    });
    return new Response(null, { status: 200 });
  }

  // Initial charge promotes the PENDING subscription to ACTIVE; a renewal
  // extends the ACTIVE subscription's period. Both write the ledger row
  // atomically and idempotently (money-and-billing.md rules 11 and 12).
  const applied = await applySubscriptionCharge({
    providerRef: event.planId,
    reference: event.txRef,
    amountMinor: event.amountMinor,
    currency: event.currency,
  });
  if (!applied.ok) {
    // A verified successful charge that can't be matched to the current plan
    // (e.g. a renewal from a plan superseded by a switch) still has to appear
    // in the ledger: the customer paid and the ledger must explain it
    // (money-and-billing.md rule 12). Attribute by the email the provider
    // attached to the charge and record the row without granting a new period.
    if (applied.error === 'No subscription exists for this payment plan.' && event.customerEmail) {
      const user = await UserRepository.findByEmail(event.customerEmail);
      if (user) {
        await SubscriptionRepository.recordCharge({
          userId: user.id,
          reference: event.txRef,
          amountMinor: event.amountMinor,
          currency: event.currency,
        });
        console.warn('Recorded ledger-only charge for a plan no longer tracked', {
          userId: user.id,
          txRef: event.txRef,
          planId: event.planId,
        });
        return new Response(null, { status: 200 });
      }
    }
    console.warn('Flutterwave webhook payment rejected', {
      txRef: event.txRef,
      planId: event.planId,
      error: applied.error,
    });
    return new Response(null, { status: 200 });
  }

  return new Response(null, { status: 200 });
}
