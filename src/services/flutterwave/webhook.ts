import { z } from 'zod';

// Signature verification and parsing for Flutterwave webhooks. The webhook
// handler runs signature verification BEFORE any logic (security.md rule 5);
// an unverified body is dropped, never processed.

const chargeCompletedSchema = z.object({
  event: z.string().min(1),
  data: z.object({
    tx_ref: z.string().min(1),
    amount: z.number(),
    currency: z.string().min(1),
    status: z.string().min(1),
    // The customer email is the fallback attribution for a charge on a plan we
    // no longer track (e.g. a renewal from a plan superseded by a switch): the
    // ledger must still explain the charge (money-and-billing.md rule 12).
    customer: z.object({ email: z.string().optional() }).nullish(),
    // Payment-plan charges carry the plan id so a renewal can be attributed
    // back to the subscription. The provider sends it as a number; coerce.
    payment_plan: z
      .object({ id: z.union([z.string(), z.number()]).optional() })
      .nullish(),
    plan: z.object({ id: z.union([z.string(), z.number()]).optional() }).nullish(),
    plan_id: z.union([z.string(), z.number()]).nullish(),
  }),
});

export type FlutterwaveWebhookEvent = {
  event: string;
  txRef: string;
  amountMinor: number;
  currency: string;
  status: string;
  planId: string | null;
  customerEmail: string | null;
};

async function hmacSha256Base64(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
}

// v3 sends the secret hash in the `verif-hash` header; v4 signs the raw body
// (HMAC-SHA256, base64) in `flutterwave-signature`. Either, verified, passes.
export async function verifyWebhookSignature(
  rawBody: string,
  headers: Headers
): Promise<boolean> {
  const secretHash = process.env.FLW_SECRET_HASH;
  if (!secretHash) return false;

  if (headers.get('verif-hash') === secretHash) return true;

  const signature = headers.get('flutterwave-signature');
  if (signature) {
    try {
      const expected = await hmacSha256Base64(secretHash, rawBody);
      return expected === signature;
    } catch {
      return false;
    }
  }

  return false;
}

export function parseWebhookEvent(rawBody: string): FlutterwaveWebhookEvent {
  const parsed = chargeCompletedSchema.parse(JSON.parse(rawBody));
  return {
    event: parsed.event,
    txRef: parsed.data.tx_ref,
    // Flutterwave sends major units; convert to kobo at this boundary
    // (money-and-billing.md rule 1). Rounding is exact for whole-Naira prices.
    amountMinor: Math.round(parsed.data.amount * 100),
    currency: parsed.data.currency,
    status: parsed.data.status,
    planId: parsed.data.payment_plan?.id != null
      ? String(parsed.data.payment_plan.id)
      : parsed.data.plan?.id != null
        ? String(parsed.data.plan.id)
        : parsed.data.plan_id != null
          ? String(parsed.data.plan_id)
          : null,
    customerEmail: parsed.data.customer?.email ?? null,
  };
}
