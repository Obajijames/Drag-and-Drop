import { prisma } from './src/db/client';

// Backfills the payment log from recorded charges. Idempotent: a charge whose
// reference is already logged is skipped, so it can be run repeatedly.
// This exists because the Flutterwave webhook cannot reach localhost during
// development; once the webhook URL is publicly reachable and configured in
// the Flutterwave dashboard, the webhook writes the log automatically.
async function main() {
  const transactions = await prisma.transaction.findMany({
    where: { type: 'SUBSCRIPTION_CHARGE' },
    orderBy: { createdAt: 'asc' },
    include: { user: true },
  });

  let created = 0;
  let skipped = 0;

  for (const tx of transactions) {
    const reference = tx.reference ?? tx.id;
    const existing = await prisma.paymentLog.findFirst({ where: { reference } });
    if (existing) {
      skipped += 1;
      continue;
    }
    await prisma.paymentLog.create({
      data: {
        provider: 'FLUTTERWAVE',
        reference,
        status: 'successful',
        amountMinor: tx.amountMinor,
        currency: tx.currency,
        rawPayload: {
          source: 'manual_backfill',
          reason: 'Webhook unreachable on localhost; payment confirmed via Flutterwave sandbox',
          userId: tx.userId,
          userEmail: tx.user.email,
          transactionId: tx.id,
          amountMinor: tx.amountMinor,
          currency: tx.currency,
          backfilledAt: new Date().toISOString(),
        },
      },
    });
    created += 1;
    console.log(`  backfilled ${reference} (${tx.currency} ${(tx.amountMinor ?? 0) / 100})`);
  }

  console.log(`Backfilled ${created} payment log(s), skipped ${skipped} existing.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
