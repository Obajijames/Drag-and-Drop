'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatNairaFromKobo } from '@/src/lib/money';
import { describePlanAction } from '@/src/domain/plans';
import { PlanCard, type CurrentBillingInterval } from './upgrade-plan-modal';

// Opened from the account menu's Billing item. This is the full subscription
// management surface: current plan + renewal, switching between monthly and
// yearly, and cancelling the subscription. No separate /billing page exists.

export const OPEN_BILLING_EVENT = 'notestobook:open-billing';

type BillingPlan = 'monthly' | 'yearly';

export type SubscriptionStatus = 'ACTIVE' | 'CANCELED' | 'PAST_DUE' | 'PENDING' | null;

export default function BillingModal({
  isPro,
  currentBillingInterval,
  currentPeriodEnd,
  subscriptionStatus,
  proMonthlyMinor,
  proYearlyMinor,
  onSubscriptionCancelled,
}: {
  isPro: boolean;
  currentBillingInterval: CurrentBillingInterval;
  currentPeriodEnd?: Date | null;
  subscriptionStatus: SubscriptionStatus;
  proMonthlyMinor: number;
  proYearlyMinor: number;
  onSubscriptionCancelled?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      setConfirmCancel(false);
      setCancelError(null);
      setCancelReason('');
    };
    window.addEventListener(OPEN_BILLING_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_BILLING_EVENT, onOpen);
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
  const isCancelled = subscriptionStatus === 'CANCELED';

  const actionLabelFor = (target: BillingPlan): string => {
    const action = describePlanAction(currentBillingInterval, target);
    if (action === 'current') return 'Current Plan';
    return action === 'downgrade' ? 'Downgrade Plan' : 'Upgrade Plan';
  };

  const goToCheckout = (plan: BillingPlan) => {
    setOpen(false);
    router.push(`/dashboard?view=checkout&plan=${plan}`);
  };

  const cancelSubscription = async () => {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const response = await fetch('/api/subscription/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason.trim() || null }),
      });
      const body = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !body.ok) {
        setCancelError(body.message ?? 'Could not cancel your subscription. Please try again.');
        setCancelling(false);
        return;
      }
      setOpen(false);
      onSubscriptionCancelled?.();
      router.refresh();
    } catch {
      setCancelError('Could not reach the server. Check your connection and retry.');
      setCancelling(false);
    }
  };

  const renewalLabel = currentPeriodEnd
    ? new Date(currentPeriodEnd).toLocaleDateString('en-NG', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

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
            aria-labelledby="billing-modal-title"
            tabIndex={-1}
            className="relative w-full max-w-lg max-h-[calc(100dvh-2rem)] rounded-3xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface)] shadow-[var(--effect-soft-shadow)] focus:outline-none overflow-y-auto"
          >
            <div className="bg-gradient-to-br from-blue-600 to-indigo-600 px-6 pt-4 pb-10 text-white">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wide">
                    Billing
                  </span>
                  <h2 id="billing-modal-title" className="mt-1.5 text-xl font-bold tracking-tight">
                    Billing &amp; subscription
                  </h2>
                  <p className="mt-1 text-sm text-white/80">
                    {isPro
                      ? 'Manage your plan, renewal, and cancellation.'
                      : 'See the plans, prices, and payment details.'}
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
              {isPro && (
                <div className="rounded-2xl border border-[var(--color-roles-primary-fixed-dim)] bg-[var(--color-roles-primary-container)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-roles-on-primary-container)]">
                      Current plan
                    </p>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        isCancelled
                          ? 'bg-[var(--color-roles-surface)] text-[var(--color-roles-on-surface)]'
                          : 'bg-[var(--color-roles-primary)] text-[var(--color-roles-on-primary)]'
                      }`}
                    >
                      {isCancelled ? 'Cancelled' : 'Active'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-base font-bold text-[var(--color-roles-on-primary-container)]">
                    PRO · {currentBillingInterval === 'MONTHLY' ? 'Monthly' : 'Yearly'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-roles-on-primary-container)]">
                    {currentBillingInterval === 'MONTHLY'
                      ? `${monthly} per month`
                      : `${yearly} per year`}
                    {!isCancelled && renewalLabel ? ` · renews ${renewalLabel}` : ''}
                  </p>
                  {isCancelled && (
                    <p className="mt-1.5 text-xs font-semibold text-[var(--color-roles-on-primary-container)]">
                      Cancelled — your PRO benefits continue until {renewalLabel ?? 'your period ends'}.
                    </p>
                  )}
                </div>
              )}

              <p className="mt-3 text-xs font-bold uppercase tracking-wide text-[var(--color-roles-on-surface-variant)]">
                {isPro ? 'Change plan' : 'Choose a plan'}
              </p>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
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

              {isPro && (
                <div className="mt-4 border-t border-[var(--color-roles-outline-variant)] pt-3">
                  {isCancelled ? (
                    <div className="rounded-xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface-container)] p-3">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-roles-primary-container)] text-[var(--color-roles-on-primary-container)]">
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                          </svg>
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[var(--color-roles-on-surface)]">
                            Subscription Cancelled
                          </p>
                          <p className="mt-1 text-xs text-[var(--color-roles-on-surface-variant)]">
                            Your PRO benefits continue until {renewalLabel ?? 'your period ends'}.
                            You can resubscribe anytime.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : confirmCancel ? (
                    <div className="rounded-xl border border-[var(--color-roles-error)] p-3">
                      <p className="text-sm font-bold text-[var(--color-roles-on-surface)]">
                        Cancel your PRO subscription?
                      </p>
                      <p className="mt-1 text-xs text-[var(--color-roles-on-surface-variant)]">
                        Your card won&apos;t be charged again, and your PRO benefits end as soon
                        as you cancel. You can resubscribe anytime.
                      </p>
                      <div className="mt-3">
                        <label
                          htmlFor="cancel-reason"
                          className="text-xs font-semibold text-[var(--color-roles-on-surface-variant)]"
                        >
                          Why are you cancelling? (optional)
                        </label>
                        <input
                          id="cancel-reason"
                          type="text"
                          value={cancelReason}
                          onChange={(event) => setCancelReason(event.target.value)}
                          maxLength={500}
                          placeholder="Tell us what went wrong — it helps us improve"
                          className="mt-1.5 w-full h-9 rounded-xl border border-[var(--color-roles-outline)] bg-[var(--color-roles-surface)] px-3 text-sm text-[var(--color-roles-on-surface)] placeholder:text-[var(--color-roles-on-surface-variant)] transition-colors focus:border-[var(--color-roles-primary)] focus:outline-none"
                        />
                      </div>
                      {cancelError && (
                        <p role="alert" className="mt-3 text-xs font-semibold text-[var(--color-roles-error)]">
                          {cancelError}
                        </p>
                      )}
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmCancel(false);
                            setCancelError(null);
                          }}
                          disabled={cancelling}
                          className="flex-1 h-9 rounded-xl border border-[var(--color-roles-outline)] bg-[var(--color-roles-surface)] text-sm font-bold text-[var(--color-roles-on-surface)] transition-colors hover:bg-[var(--color-roles-surface-container)] disabled:opacity-60"
                        >
                          Keep PRO
                        </button>
                        <button
                          type="button"
                          onClick={() => void cancelSubscription()}
                          disabled={cancelling}
                          className="flex-1 h-9 rounded-xl text-sm font-bold text-[var(--color-roles-on-error)] bg-[var(--color-roles-error)] transition-opacity hover:opacity-90 disabled:opacity-60"
                        >
                          {cancelling ? 'Cancelling…' : 'Yes, cancel'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(true)}
                      className="w-full h-9 rounded-xl border border-[var(--color-roles-error)] text-sm font-bold text-[var(--color-roles-error)] transition-colors hover:bg-[var(--color-roles-error-container)]"
                    >
                      Cancel Subscription
                    </button>
                  )}
                </div>
              )}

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
