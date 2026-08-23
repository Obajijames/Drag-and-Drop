import { verifySession } from '@/src/lib/session';
import { SubscriptionRepository } from '@/src/db/subscription-repository';

// Used by the dashboard to detect that a payment's webhook has granted PRO, so
// the "confirming" pill can flip to "Welcome to PRO" (money-and-billing.md
// rule 10: the live subscription is the source of truth).
export async function GET() {
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }
  const isPro = await SubscriptionRepository.hasLiveSubscription(session.userId);
  return Response.json({ isPro });
}
