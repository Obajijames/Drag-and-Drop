import 'dotenv/config';
import { createHmac } from 'node:crypto';
import { CONFIG } from '../src/config';
import {
  verifyWebhookSignature,
  parseWebhookEvent,
} from '../src/services/flutterwave/webhook';
import { addBillingPeriod } from '../src/domain/subscriptions';

// Validates the Flutterwave webhook verification pipeline locally, without
// needing a live Flutterwave call: signature checks (v3 verif-hash + v4 HMAC),
// event parsing + kobo conversion, tx_ref attribution, and period math.
// Optional SMOKE_BASE_URL posts a signed event to a running server and asserts
// the request gets past signature verification.

const secretHash = process.env.FLW_SECRET_HASH ?? '';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log(`  ok - ${message}`);
}

function samplePayload(txRef: string, planId?: string): string {
  return JSON.stringify({
    event: 'charge.completed',
    data: {
      id: 289400,
      tx_ref: txRef,
      flw_ref: 'FLW_MOCK_REF',
      amount: CONFIG.pricing.proMonthlyMinor / 100,
      currency: 'NGN',
      status: 'successful',
      ...(planId ? { payment_plan: { id: planId } } : {}),
      customer: { id: 1, email: 'test@example.com' },
      processor_response: { code: '00', type: 'approved' },
    },
  });
}

async function main() {
  const txRef = `${CONFIG.payment.flutterwave.txPrefix}clxv1234567890abcdef_monthly_0123456789abcdef`;

  console.log('1. Signature verification');
  assert(
    await verifyWebhookSignature(samplePayload(txRef), new Headers({ 'verif-hash': secretHash })),
    'v3 verif-hash matches FLW_SECRET_HASH -> accepted'
  );
  assert(
    !(await verifyWebhookSignature(
      samplePayload(txRef),
      new Headers({ 'verif-hash': 'wrong-hash' })
    )),
    'wrong verif-hash -> rejected'
  );
  assert(
    !(await verifyWebhookSignature(samplePayload(txRef), new Headers())),
    'missing headers -> rejected'
  );
  const hmacSignature = createHmac('sha256', secretHash)
    .update(samplePayload(txRef))
    .digest('base64');
  assert(
    await verifyWebhookSignature(
      samplePayload(txRef),
      new Headers({ 'flutterwave-signature': hmacSignature })
    ),
    'v4 HMAC flutterwave-signature -> accepted'
  );
  assert(
    !(await verifyWebhookSignature(
      samplePayload(txRef),
      new Headers({ 'flutterwave-signature': 'not-a-real-signature' })
    )),
    'bad HMAC flutterwave-signature -> rejected'
  );

  console.log('2. Event parsing (kobo conversion + plan attribution)');
  const event = parseWebhookEvent(samplePayload(txRef, 'plan_mock123'));
  assert(event.event === 'charge.completed', 'event is charge.completed');
  assert(event.status === 'successful', 'status is successful');
  assert(event.currency === 'NGN', 'currency is NGN');
  assert(
    event.amountMinor === CONFIG.pricing.proMonthlyMinor,
    `amount ${event.amountMinor} kobo matches monthly plan (${CONFIG.pricing.proMonthlyMinor})`
  );
  assert(event.planId === 'plan_mock123', 'recovers the payment-plan id');
  assert(event.customerEmail === 'test@example.com', 'recovers the customer email');
  assert(parseWebhookEvent(samplePayload(txRef)).planId === null, 'no plan id when absent');

  console.log('3. Billing period math');
  const base = new Date('2026-01-31T12:00:00Z');
  assert(addBillingPeriod(base, 'MONTHLY').getMonth() === 1, 'monthly adds one month (clamped)');
  assert(addBillingPeriod(base, 'YEARLY').getFullYear() === 2027, 'yearly adds one year');

  // Optional live-server check: POST a signed event and assert it gets past
  // signature verification (a 401 means signature failed; 500 means it passed
  // and only the fake-tx_ref re-query failed).
  const baseUrl = process.env.SMOKE_BASE_URL;
  if (baseUrl) {
    console.log('5. Live handler (optional)');
    const response = await fetch(`${baseUrl}/api/webhooks/flutterwave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'verif-hash': secretHash },
      body: samplePayload(txRef),
    });
    console.log(`  handler responded ${response.status} (401 = signature failed)`);
    if (response.status === 401) throw new Error('live handler rejected the signed event');
  }
}

main()
  .then(() => console.log('SMOKE PASS'))
  .catch((err) => {
    console.error('SMOKE FAIL:', err);
    process.exit(1);
  });
