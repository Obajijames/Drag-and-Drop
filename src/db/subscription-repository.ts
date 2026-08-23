import { prisma } from './client';
import { BillingInterval, Subscription } from '@prisma/client';

export class SubscriptionRepository {
  // The benefit gate reads one source of truth: a subscription whose paid
  // period is still in the future (R25, R34). ACTIVE grants; CANCELED keeps
  // granting until the paid period ends, so cancelling never locks a user out
  // of benefits they already paid for. A user with no live subscription exports
  // with the free-plan watermark.
  static async hasLiveSubscription(userId: string): Promise<boolean> {
    const subscription = await prisma.subscription.findFirst({
      where: {
        userId,
        status: { in: ['ACTIVE', 'CANCELED'] },
        currentPeriodEnd: { gt: new Date() },
      },
    });
    return subscription !== null;
  }

  static async findByUser(userId: string): Promise<Subscription | null> {
    return prisma.subscription.findUnique({ where: { userId } });
  }

  // The actively-billing subscription: ACTIVE with a period still in the
  // future. Returns the row so the interval and providerRef (plan switch,
  // cancellation) can be read. A CANCELED subscription is deliberately NOT
  // "active": its owner may still hold benefits until the period end, but they
  // can also start a fresh checkout.
  static async findActiveByUser(userId: string): Promise<Subscription | null> {
    return prisma.subscription.findFirst({
      where: {
        userId,
        status: 'ACTIVE',
        currentPeriodEnd: { gt: new Date() },
      },
    });
  }

  // Repoints an existing subscription (any status) at a new Flutterwave
  // payment-plan id and billing interval without touching status or the paid
  // period. Used when a CANCELED-but-unexpired user starts a resubscribe
  // checkout: benefits stay live, and the charge webhook can attribute the new
  // plan back to the row.
  static async repointPlan(data: {
    userId: string;
    providerRef: string;
    billingInterval: BillingInterval;
  }): Promise<void> {
    const result = await prisma.subscription.updateMany({
      where: { userId: data.userId },
      data: { providerRef: data.providerRef, billingInterval: data.billingInterval },
    });
    if (result.count === 0) {
      throw new Error('No subscription to repoint');
    }
  }

  // Points an ACTIVE subscription at a new Flutterwave payment-plan id and
  // billing interval for a plan switch (monthly <-> yearly). The status and
  // period are untouched so PRO benefits never lapse mid-checkout. The old plan
  // must have been cancelled at the provider before this is called.
  static async updatePlan(data: {
    userId: string;
    providerRef: string;
    billingInterval: BillingInterval;
  }): Promise<void> {
    const result = await prisma.subscription.updateMany({
      where: { userId: data.userId, status: 'ACTIVE' },
      data: { providerRef: data.providerRef, billingInterval: data.billingInterval },
    });
    if (result.count === 0) {
      throw new Error('No active subscription to switch');
    }
  }

  // Records a charge in the ledger without touching the subscription. Used when
  // a verified, successful charge arrives for a plan we no longer track (e.g. a
  // renewal that fired from a plan superseded by a switch): the customer paid,
  // so the ledger must explain it even though no period is granted
  // (money-and-billing.md rules 7 and 12). Idempotent by provider reference.
  static async recordCharge(data: {
    userId: string;
    reference: string;
    amountMinor: number;
    currency: string;
  }): Promise<'recorded' | 'already_recorded'> {
    return prisma.$transaction(async (tx) => {
      const seen = await tx.transaction.findFirst({
        where: { reference: data.reference },
      });
      if (seen) return 'already_recorded';
      await tx.transaction.create({
        data: {
          userId: data.userId,
          type: 'SUBSCRIPTION_CHARGE',
          amountMinor: data.amountMinor,
          currency: data.currency,
          reference: data.reference,
        },
      });
      return 'recorded';
    });
  }

  // Marks the live subscription CANCELED (money-and-billing.md rule 11: a
  // cancellation updates status, never deletes the row) and records the user's
  // free-text reason (R33). Returns the row so the caller can cancel the
  // provider plan; returns null when nothing is live.
  static async cancel(
    userId: string,
    cancellationReason: string | null = null
  ): Promise<Subscription | null> {
    const live = await prisma.subscription.findFirst({
      where: { userId, status: { in: ['ACTIVE', 'PAST_DUE'] } },
    });
    if (!live) return null;
    return prisma.subscription.update({
      where: { id: live.id },
      data: { status: 'CANCELED', cancellationReason },
    });
  }

  // A renewal webhook arrives with the plan id, not the customer; this is how
  // a charge is attributed back to the subscription (money-and-billing rule 11).
  static async findByProviderRef(providerRef: string): Promise<Subscription | null> {
    return prisma.subscription.findFirst({ where: { providerRef } });
  }

  static async findPendingByUser(userId: string): Promise<Subscription | null> {
    return prisma.subscription.findFirst({
      where: { userId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
  }

  // A checkout in progress records the Flutterwave payment-plan id so the
  // webhook can attribute the first charge to this user and plan. Upsert, not
  // create: userId is unique, and a CANCELED or PAST_DUE row can already exist
  // (a cancelled user resubscribing) — the new checkout takes the row over and
  // clears any prior cancellation reason.
  static async createPending(data: {
    userId: string;
    providerRef: string;
    billingInterval: BillingInterval;
  }): Promise<Subscription> {
    return prisma.subscription.upsert({
      where: { userId: data.userId },
      update: {
        providerRef: data.providerRef,
        billingInterval: data.billingInterval,
        status: 'PENDING',
        cancellationReason: null,
        // Grants nothing while PENDING; the epoch only satisfies the non-null
        // column until the verified charge promotes the row to ACTIVE.
        currentPeriodEnd: new Date(0),
      },
      create: {
        userId: data.userId,
        providerRef: data.providerRef,
        billingInterval: data.billingInterval,
        status: 'PENDING',
        currentPeriodEnd: new Date(0),
      },
    });
  }

  static async clearPending(userId: string): Promise<void> {
    await prisma.subscription.deleteMany({ where: { userId, status: 'PENDING' } });
  }

  // A failed or cancelled renewal charge marks the subscription PAST_DUE; it is
  // never deleted (money-and-billing.md rule 11).
  static async markPastDue(providerRef: string): Promise<void> {
    await prisma.subscription.updateMany({
      where: { providerRef, status: 'ACTIVE' },
      data: { status: 'PAST_DUE' },
    });
  }

  // Atomic grant: activates/extends the subscription and writes the ledger row
  // in one transaction, idempotent by provider reference (security.md rules 6
  // and 7, money-and-billing.md rules 11 and 12). Returns 'already_applied'
  // when the charge reference has been seen before.
  static async applyPayment(data: {
    userId: string;
    providerRef: string;
    billingInterval: BillingInterval;
    providerPaymentMethodId?: string | null;
    reference: string;
    amountMinor: number;
    currency: string;
    currentPeriodEnd: Date;
  }): Promise<'applied' | 'already_applied'> {
    return prisma.$transaction(async (tx) => {
      const seen = await tx.transaction.findFirst({
        where: { reference: data.reference },
      });
      if (seen) return 'already_applied';

      await tx.subscription.upsert({
        where: { userId: data.userId },
        update: {
          status: 'ACTIVE',
          currentPeriodEnd: data.currentPeriodEnd,
          providerRef: data.providerRef,
          billingInterval: data.billingInterval,
          cancellationReason: null,
          ...(data.providerPaymentMethodId != null
            ? { providerPaymentMethodId: data.providerPaymentMethodId }
            : {}),
        },
        create: {
          userId: data.userId,
          status: 'ACTIVE',
          currentPeriodEnd: data.currentPeriodEnd,
          providerRef: data.providerRef,
          billingInterval: data.billingInterval,
          providerPaymentMethodId: data.providerPaymentMethodId ?? null,
        },
      });

      await tx.transaction.create({
        data: {
          userId: data.userId,
          type: 'SUBSCRIPTION_CHARGE',
          amountMinor: data.amountMinor,
          currency: data.currency,
          reference: data.reference,
        },
      });

      return 'applied';
    });
  }
}
