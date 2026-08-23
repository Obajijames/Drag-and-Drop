import 'dotenv/config';
import { prisma } from '../src/db/client';
import { CONFIG } from '../src/config';
import { UserRepository } from '../src/db/user-repository';
import { SubscriptionRepository } from '../src/db/subscription-repository';
import { applySubscriptionChargeForUser } from '../src/domain/subscriptions';

// Reconciles the local ledger against the provider's records.
//
// The webhook is the only path that writes Transaction rows, and it cannot
// reach localhost during development, so real sandbox charges never land on
// the ledger. The /transactions list does not echo the payment-plan id, but our
// tx_ref is ntb_sub_<userId>_..., so each confirmed successful charge is
// attributed by that prefix (server-side confirmation, security.md rule 7) and
// written as a Transaction row (idempotent by reference, money-and-billing.md
// rule 12). With --apply-subscription it also extends the subscription the way
// the webhook would.
//
// Usage:
//   npx tsx scripts/sync-flutterwave-ledger.ts                      # ledger rows for everyone (dry run first!)
//   npx tsx scripts/sync-flutterwave-ledger.ts --dry-run
//   npx tsx scripts/sync-flutterwave-ledger.ts --apply-subscription
//   npx tsx scripts/sync-flutterwave-ledger.ts --from=2026-08-01 --to=2026-08-23

type ProviderTxn = {
  txRef: string;
  amountMinor: number;
  currency: string;
};

function arg(name: string): string | undefined {
  const prefix = `${name}=`;
  const value = process.argv.find((a) => a.startsWith(prefix));
  return value ? value.slice(prefix.length) : undefined;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// Our checkout tx_ref is ntb_sub_<userId>_<suffix>. Returns the embedded
// userId, or null when the tx_ref is not one of ours.
function userIdFromTxRef(txRef: string): string | null {
  const parts = txRef.split('_');
  if (parts[0] !== 'ntb' || parts[1] !== 'sub') return null;
  return parts[2] ?? null;
}

async function fetchSuccessfulTransactions(from: string, to: string): Promise<ProviderTxn[]> {
  const key = process.env.FLW_SECRET_KEY;
  if (!key) {
    throw new Error('FLW_SECRET_KEY is not set. Add it to your environment to reconcile the ledger.');
  }

  const headers = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  const out: ProviderTxn[] = [];
  let page = 1;
  let totalPages = 1;

  do {
    const params = new URLSearchParams({
      status: 'successful',
      currency: 'NGN',
      from,
      to,
      page: String(page),
    });
    const response = await fetch(`${CONFIG.payment.flutterwave.apiBaseUrl}/transactions?${params}`, {
      headers,
    });
    const json = (await response.json().catch(() => null)) as {
      status?: string;
      message?: string;
      data?: unknown;
      meta?: { page_info?: { total_pages?: number } };
    } | null;

    if (!response.ok || json?.status !== 'success' || !Array.isArray(json.data)) {
      throw new Error(
        `Flutterwave list transactions failed: ${json?.message ?? `HTTP ${response.status}`}`
      );
    }

    const rows = json.data as { tx_ref?: string; amount?: number; currency?: string }[];
    if (rows.length === 0) break;

    for (const row of rows) {
      if (!row.tx_ref || typeof row.amount !== 'number') continue;
      out.push({
        txRef: row.tx_ref,
        // Major units at the provider boundary -> kobo for the ledger
        // (money-and-billing.md rule 1).
        amountMinor: Math.round(row.amount * 100),
        currency: row.currency ?? 'NGN',
      });
    }

    totalPages = json.meta?.page_info?.total_pages ?? page;
    page += 1;
  } while (page <= totalPages);

  return out;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const applySubscription = process.argv.includes('--apply-subscription');
  const from = arg('--from') ?? '2026-01-01';
  const to = arg('--to') ?? today();

  console.log(
    `Syncing ledger from ${from} to ${to}${dryRun ? ' [DRY RUN]' : ''}${applySubscription ? ' [APPLY SUBSCRIPTION]' : ''}`
  );
  const transactions = await fetchSuccessfulTransactions(from, to);
  console.log(`Found ${transactions.length} successful NGN transaction(s).`);

  let applied = 0;
  let ledgerOnly = 0;
  let skipped = 0;
  let rejected = 0;

  for (const tx of transactions) {
    const userId = userIdFromTxRef(tx.txRef);
    if (!userId) {
      console.log(`  skip ${tx.txRef}: tx_ref is not a NotesToBook subscription charge`);
      skipped += 1;
      continue;
    }

    const user = await UserRepository.findById(userId);
    if (!user) {
      console.log(`  warn ${tx.txRef}: user ${userId} not found in the database`);
      skipped += 1;
      continue;
    }

    const existing = await prisma.transaction.findFirst({ where: { reference: tx.txRef } });
    if (existing) {
      console.log(`  skip ${tx.txRef}: already recorded (${existing.type})`);
      skipped += 1;
      continue;
    }

    if (dryRun) {
      console.log(`  would-record ${tx.txRef}: user ${user.email}, ${tx.currency} ${tx.amountMinor / 100}`);
      ledgerOnly += 1;
      continue;
    }

    if (applySubscription) {
      const result = await applySubscriptionChargeForUser({
        userId,
        reference: tx.txRef,
        amountMinor: tx.amountMinor,
        currency: tx.currency,
      });
      if (result.ok) {
        console.log(`  apply ${tx.txRef}: subscription charge recorded (alreadyApplied=${result.alreadyApplied})`);
        applied += 1;
      } else if (result.error === 'No subscription exists for this user.') {
        await SubscriptionRepository.recordCharge({
          userId,
          reference: tx.txRef,
          amountMinor: tx.amountMinor,
          currency: tx.currency,
        });
        console.log(`  ledger-only ${tx.txRef}: no subscription -> recorded`);
        ledgerOnly += 1;
      } else {
        console.log(`  reject ${tx.txRef}: ${result.error}`);
        rejected += 1;
      }
    } else {
      await SubscriptionRepository.recordCharge({
        userId,
        reference: tx.txRef,
        amountMinor: tx.amountMinor,
        currency: tx.currency,
      });
      console.log(`  ledger ${tx.txRef}: recorded`);
      ledgerOnly += 1;
    }
  }

  console.log(
    `\nSummary: ${applied} applied, ${ledgerOnly} ledger rows, ${skipped} skipped, ${rejected} rejected${dryRun ? ' [DRY RUN - nothing written]' : ''}`
  );
}

main()
  .catch((error) => {
    console.error('SYNC FAIL:', error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
