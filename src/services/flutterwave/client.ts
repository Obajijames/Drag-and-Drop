import 'server-only';
import { CONFIG } from '@/src/config';
import { koboToNaira } from '@/src/lib/money';

// Flutterwave v3 client. The webhook uses verifyTransaction to re-query the
// provider before granting (Flutterwave best practice, security.md rule 7).
// Amounts are converted to kobo at this boundary (money-and-billing.md rule 1).

export class FlutterwaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FlutterwaveError';
  }
}

export class FlutterwaveNotConfiguredError extends FlutterwaveError {
  constructor() {
    super('Payments are not configured yet. Please try again shortly.');
    this.name = 'FlutterwaveNotConfiguredError';
  }
}

function secretKey(): string {
  const key = process.env.FLW_SECRET_KEY;
  if (!key) {
    throw new FlutterwaveNotConfiguredError();
  }
  return key;
}

type FlutterwaveResponse<T> = {
  status: string;
  message?: string;
  data: T;
};

async function flwRequest<T>(
  path: string,
  init: { method: 'GET' | 'POST' | 'PUT'; body?: string }
): Promise<FlutterwaveResponse<T>> {
  const response = await fetch(`${CONFIG.payment.flutterwave.apiBaseUrl}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      'Content-Type': 'application/json',
    },
    body: init.body,
  });

  let parsed: FlutterwaveResponse<T> | null = null;
  try {
    parsed = (await response.json()) as FlutterwaveResponse<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || parsed?.status !== 'success') {
    throw new FlutterwaveError(
      parsed?.message ?? 'The payment provider could not complete the request.'
    );
  }
  return parsed;
}

export type VerifiedTransaction = {
  reference: string;
  status: string;
  amountMinor: number;
  currency: string;
};

// Server-side confirmation of a charge. Returns the provider's own record so
// the webhook can match status, amount, and currency before granting.
export async function verifyTransaction(txRef: string): Promise<VerifiedTransaction> {
  const { data } = await flwRequest<{
    tx_ref: string;
    amount: number;
    currency: string;
    status: string;
  }>(`/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`, {
    method: 'GET',
  });
  return {
    reference: data.tx_ref,
    status: data.status,
    amountMinor: Math.round(data.amount * 100),
    currency: data.currency,
  };
}

export type BillingInterval = 'monthly' | 'yearly';

// Step 1: Creates a Flutterwave Payment Plan (the recurring billing vehicle).
// The plan defines the interval and amount. It does NOT produce a checkout link.
async function createPlan(input: {
  amountMinor: number;
  interval: BillingInterval;
  name: string;
}): Promise<{ planId: string }> {
  const { data } = await flwRequest<{ id: string | number }>('/payment-plans', {
    method: 'POST',
    body: JSON.stringify({
      amount: koboToNaira(input.amountMinor),
      name: input.name,
      interval: input.interval,
      currency: 'NGN',
    }),
  });
  // The provider returns the plan id as a number; providerRef is a String
  // everywhere in our schema, so coerce at this boundary.
  return { planId: String(data.id) };
}

// Step 2: Initializes a Flutterwave Standard payment with the plan attached.
// This call returns the hosted checkout link that the user is redirected to.
// On successful payment, Flutterwave subscribes the customer to the plan and
// fires a charge.completed webhook per charge (initial + renewals).
async function initializePayment(input: {
  amountMinor: number;
  planId: string;
  customerEmail: string;
  customerName?: string;
  txRef: string;
  redirectUrl: string;
}): Promise<{ link: string }> {
  const { data } = await flwRequest<{ link: string }>('/payments', {
    method: 'POST',
    body: JSON.stringify({
      tx_ref: input.txRef,
      amount: koboToNaira(input.amountMinor),
      currency: 'NGN',
      payment_plan: input.planId,
      redirect_url: input.redirectUrl,
      customer: {
        email: input.customerEmail,
        name: input.customerName,
      },
      customizations: {
        title: 'NotesToBook PRO',
        description: 'Subscribe to NotesToBook PRO',
      },
    }),
  });
  return { link: data.link };
}

// Public API: creates a payment plan then initializes a checkout payment that
// references it. Returns both the planId (for the PENDING subscription row) and
// the checkout link (for the redirect).
export async function createPaymentPlan(input: {
  amountMinor: number;
  interval: BillingInterval;
  name: string;
  redirectUrl: string;
  customerEmail: string;
  customerName?: string;
  txRef: string;
}): Promise<{ planId: string; link: string }> {
  const { planId } = await createPlan({
    amountMinor: input.amountMinor,
    interval: input.interval,
    name: input.name,
  });

  const { link } = await initializePayment({
    amountMinor: input.amountMinor,
    planId,
    customerEmail: input.customerEmail,
    customerName: input.customerName,
    txRef: input.txRef,
    redirectUrl: input.redirectUrl,
  });

  return { planId, link };
}

// Cancels a Flutterwave payment plan so no further recurring charges fire. Used
// when a subscription is cancelled or switched to the other interval — the old
// plan must stop billing or the customer is charged twice. Server-side action,
// never triggered from client claims (security.md rule 7).
//
// The v3 Payment Plans API has no cancel/pause route; a plan is stopped by
// updating its status to "cancelled" (verified against the sandbox: PUT
// /v3/payment-plans/{id} with {"status":"cancelled"} returns the plan with
// status "cancelled"). `flwRequest` throws unless the API answers success.
export async function cancelPlan(planId: string): Promise<void> {
  await flwRequest(`/payment-plans/${encodeURIComponent(planId)}`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'cancelled' }),
  });
}

