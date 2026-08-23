import type { BillingInterval } from '@prisma/client';

// Pure plan-action rules for the upgrade modal. Kept in its own module (no db
// or repo imports) so a client component can import it without pulling the
// server stack into the bundle.

export type PlanTarget = 'monthly' | 'yearly';
export type PlanAction = 'current' | 'upgrade' | 'downgrade';

// Names the action a plan card shows for a target plan: the card for the plan
// the user is already on is 'current'; monthly -> yearly is an upgrade,
// yearly -> monthly is a downgrade; a user with no subscription always sees
// 'upgrade' (there is nothing to move down from).
export function describePlanAction(
  current: BillingInterval | null,
  target: PlanTarget
): PlanAction {
  if (current === null) return 'upgrade';
  if (current.toLowerCase() === target) return 'current';
  return current === 'MONTHLY' ? 'upgrade' : 'downgrade';
}
