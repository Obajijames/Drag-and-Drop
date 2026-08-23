'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatNairaFromKobo } from '@/src/lib/money';
import { describePlanAction } from '@/src/domain/plans';

const OPEN_UPGRADE_PLAN_EVENT = 'notestobook:open-upgrade-plan';

export type BillingPlan = 'monthly' | 'yearly';

export type CurrentBillingInterval = 'MONTHLY' | 'YEARLY' | null;

const BENEFITS: { title: string; description: string }[] = [
  {
    title: 'Unlimited books',
    description: 'Move past the 3-book free limit and create as many as you need.',
  },
  {
    title: '150 images a month',
    description: 'Five times the free plan’s 30-image monthly allowance.',
  },
  {
    title: '300 images per book',
    description: 'Big notebooks, scanned end to end — up from 20 per book.',
  },
  {
    title: 'No watermark on PDFs',
    description: 'Clean compiled books with the NotesToBook mark removed.',
  },
  {
    title: 'Faster compiles',
    description: 'Your books get built and queued ahead of free-plan jobs.',
  },
  {
    title: 'Export anytime',
    description: 'Compile and download your finished book as a PDF whenever you like.',
  },
];

export function UpgradePlanButton({
  className,
  children,
  ariaLabel,
}: {
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      className={`${className ?? ''} cursor-pointer`}
      aria-label={ariaLabel}
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_UPGRADE_PLAN_EVENT))}
    >
      {children}
    </button>
  );
}

export type PlanCardProps = {
  label: string;
  amount: string;
  note: React.ReactNode;
  badge?: React.ReactNode;
  isCurrent: boolean;
  actionLabel: string;
  onAction: () => void;
};

export function PlanCard({ label, amount, note, badge, isCurrent, actionLabel, onAction }: PlanCardProps) {
  return (
    <div
      className={`flex flex-col gap-2 rounded-2xl border p-3 ${
        isCurrent
          ? 'border-[var(--color-roles-primary)] bg-[var(--color-roles-surface-container-lowest)]'
          : 'border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-[var(--color-roles-on-surface)]">{label}</p>
        {badge}
      </div>
      <div>
        <p className="font-numbers text-3xl font-extrabold leading-none text-[var(--color-roles-on-surface)]">
          {amount}
        </p>
        <p className="mt-1 text-xs font-medium text-[var(--color-roles-on-surface-variant)]">
          {note}
        </p>
      </div>
      {isCurrent ? (
        <span className="mt-auto inline-flex items-center justify-center gap-1.5 h-8 rounded-xl bg-[var(--color-roles-primary-container)] text-[var(--color-roles-on-primary-container)] text-sm font-bold">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
          </svg>
          Current Plan
        </span>
      ) : (
        <button
          type="button"
          onClick={onAction}
          className="mt-auto h-8 rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] transition-opacity hover:opacity-90"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export default function UpgradePlanModal({
  proMonthlyMinor,
  proYearlyMinor,
  currentBillingInterval,
}: {
  proMonthlyMinor: number;
  proYearlyMinor: number;
  currentBillingInterval: CurrentBillingInterval;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_UPGRADE_PLAN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_UPGRADE_PLAN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const monthly = formatNairaFromKobo(proMonthlyMinor);
  const yearly = formatNairaFromKobo(proYearlyMinor);
  const monthlyPerYear = proMonthlyMinor * 12;
  const savingsPercent = Math.round(
    ((monthlyPerYear - proYearlyMinor) / monthlyPerYear) * 100
  );

  const isCurrentMonthly = currentBillingInterval === 'MONTHLY';
  const isCurrentYearly = currentBillingInterval === 'YEARLY';
  const isPro = isCurrentMonthly || isCurrentYearly;

  const goToCheckout = (plan: BillingPlan) => {
    setOpen(false);
    router.push(`/dashboard?view=checkout&plan=${plan}`);
  };

  // The non-current card reads as the action the user takes: monthly -> yearly
  // is an upgrade, yearly -> monthly is a downgrade, no plan is always upgrade.
  const actionLabelFor = (target: BillingPlan): string => {
    const action = describePlanAction(currentBillingInterval, target);
    if (action === 'current') return 'Current Plan';
    return action === 'downgrade' ? 'Downgrade Plan' : 'Upgrade Plan';
  };

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-plan-title"
            tabIndex={-1}
            className="relative w-full max-w-lg max-h-[calc(100dvh-2rem)] rounded-3xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface)] shadow-[var(--effect-soft-shadow)] focus:outline-none overflow-y-auto"
          >
            <div className="bg-gradient-to-br from-blue-600 to-indigo-600 px-6 pt-5 pb-12 text-white">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wide">
                    PRO
                  </span>
                  <h2 id="upgrade-plan-title" className="mt-2 text-2xl font-bold tracking-tight">
                    {isPro ? 'Your PRO plan' : 'Upgrade to PRO'}
                  </h2>
                  <p className="mt-1 text-sm text-white/80">
                    {isPro
                      ? 'Manage your subscription or switch billing plans.'
                      : 'Unlock the full NotesToBook workspace.'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-full text-white/80 hover:text-white hover:bg-white/15 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="px-6 pb-5 -mt-7">
              <div className="rounded-2xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface)] shadow-[var(--effect-soft-shadow)] p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <PlanCard
                    label="Monthly"
                    amount={monthly}
                    note={
                      <>
                        Cancel anytime · billed monthly
                      </>
                    }
                    isCurrent={isCurrentMonthly}
                    actionLabel={actionLabelFor('monthly')}
                    onAction={() => goToCheckout('monthly')}
                  />
                  <PlanCard
                    label="Yearly"
                    amount={yearly}
                    note={
                      <>
                        ≈ {formatNairaFromKobo(Math.round(proYearlyMinor / 12))}/month · billed yearly
                        <span className="mt-1 block text-xs font-semibold text-[var(--color-roles-primary)]">
                          2 months free
                        </span>
                      </>
                    }
                    badge={
                      <span className="rounded-full bg-[var(--color-roles-secondary-container)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-roles-on-secondary-container)]">
                        Save {savingsPercent}%
                      </span>
                    }
                    isCurrent={isCurrentYearly}
                    actionLabel={actionLabelFor('yearly')}
                    onAction={() => goToCheckout('yearly')}
                  />
                </div>
              </div>

              <p className="mt-4 text-xs font-bold uppercase tracking-wide text-[var(--color-roles-on-surface-variant)]">
                Everything in Free, plus
              </p>
              <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                {BENEFITS.map((benefit) => (
                  <li key={benefit.title} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex items-center justify-center w-5 h-5 rounded-full bg-[var(--color-roles-primary-container)] text-[var(--color-roles-on-primary-container)] shrink-0">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                      </svg>
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[var(--color-roles-on-surface)]">
                        {benefit.title}
                      </span>
                      <span className="block text-xs text-[var(--color-roles-on-surface-variant)]">
                        {benefit.description}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>

              <p className="mt-3 text-center text-[11px] text-[var(--color-roles-on-surface-variant)]">
                Secure payment powered by Flutterwave. Cancel anytime.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
