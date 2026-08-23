'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatNairaFromKobo } from '@/src/lib/money';
import type { BillingPlan } from '../upgrade-plan-modal';

const PLANS: Record<BillingPlan, { label: string; periodLabel: string }> = {
  monthly: {
    label: 'Monthly',
    periodLabel: 'billed every month',
  },
  yearly: {
    label: 'Yearly',
    periodLabel: 'billed once a year',
  },
};

type PayState =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'failed'; message: string };

function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  );
}

export default function CheckoutView({
  plan,
  proMonthlyMinor,
  proYearlyMinor,
  processing,
}: {
  plan: BillingPlan;
  proMonthlyMinor: number;
  proYearlyMinor: number;
  processing: boolean;
}) {
  const router = useRouter();
  const [pay, setPay] = useState<PayState>({ kind: 'idle' });

  const amountMinor = plan === 'monthly' ? proMonthlyMinor : proYearlyMinor;
  const price = formatNairaFromKobo(amountMinor);

  const startPayment = useCallback(async () => {
    if (pay.kind === 'starting') return;
    setPay({ kind: 'starting' });
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      const body = (await response.json()) as { url?: string; message?: string };
      if (!response.ok || !body.url) {
        setPay({
          kind: 'failed',
          message: body.message ?? 'Could not start the payment. Please try again.',
        });
        return;
      }
      window.location.href = body.url;
    } catch {
      setPay({ kind: 'failed', message: 'Could not reach the server. Check your connection and retry.' });
    }
  }, [plan, pay.kind]);

  const goHome = () => {
    router.push('/dashboard');
  };

  return (
    <div className="max-w-lg mx-auto w-full flex flex-col">
      <button
        type="button"
        aria-label="Back to My Books"
        onClick={goHome}
        className="group self-start flex items-center gap-1.5 py-2 pr-3 pl-2 rounded-xl text-sm font-semibold text-[var(--color-roles-on-surface-variant)] hover:text-[var(--color-roles-primary)] hover:bg-[var(--color-roles-surface-container)] transition-colors"
      >
        <svg className="w-5 h-5 transition-transform group-hover:-translate-x-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
        </svg>
        Back to My Books
      </button>

      <h1 className="mt-4 text-2xl font-bold tracking-tight text-[var(--color-roles-on-surface)]">
        Checkout
      </h1>
      <p className="mt-1 text-sm text-[var(--color-roles-on-surface-variant)]">
        You&apos;re almost there — your PRO workspace is one step away.
      </p>

      {processing && (
        <div className="mt-5 rounded-2xl border border-[var(--color-roles-primary-fixed-dim)] bg-[var(--color-roles-primary-container)] px-4 py-3 text-sm font-semibold text-[var(--color-roles-on-primary-container)]">
          Payment received — we&apos;re confirming it now. Your PRO plan activates
          as soon as it&apos;s verified.
        </div>
      )}

      <div className="mt-5 rounded-3xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface)] shadow-[var(--effect-soft-shadow)] p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-roles-on-surface-variant)]">
              NotesToBook PRO
            </p>
            <p className="mt-1 text-sm font-semibold text-[var(--color-roles-on-surface)]">
              {PLANS[plan].label} plan · {PLANS[plan].periodLabel}
            </p>
          </div>
          <span className="inline-flex items-center rounded-full bg-[var(--color-roles-primary-container)] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[var(--color-roles-on-primary-container)]">
            PRO
          </span>
        </div>

        <div className="mt-5 flex items-end justify-between gap-3 border-t border-[var(--color-roles-outline-variant)] pt-5">
          <div>
            <p className="font-numbers text-[2.5rem] font-extrabold leading-none text-[var(--color-roles-on-surface)]">
              {price}
            </p>
            <p className="mt-1.5 text-xs text-[var(--color-roles-on-surface-variant)]">
              {plan === 'yearly'
                ? `≈ ${formatNairaFromKobo(Math.round(proYearlyMinor / 12))}/month · ${PLANS[plan].periodLabel}`
                : PLANS[plan].periodLabel}
            </p>
          </div>
          <p className="text-xs font-semibold text-[var(--color-roles-on-surface-variant)]">
            No watermark · Unlimited books
          </p>
        </div>

        <ul className="mt-5 space-y-2">
          {['Unlimited books', '150 images per month', 'No PDF watermark', 'Priority compiles'].map(
            (item) => (
              <li key={item} className="flex items-center gap-2.5 text-sm text-[var(--color-roles-on-surface)]">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[var(--color-roles-primary-container)] text-[var(--color-roles-on-primary-container)] shrink-0">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                </span>
                {item}
              </li>
            )
          )}
        </ul>

        {pay.kind === 'failed' && (
          <div role="alert" className="mt-5 rounded-xl bg-[var(--color-roles-error-container)] px-4 py-3 text-sm font-semibold text-[var(--color-roles-on-error-container)]">
            {pay.message}
          </div>
        )}

        <button
          type="button"
          disabled={pay.kind === 'starting'}
          onClick={() => void startPayment()}
          className="mt-6 w-full h-12 flex items-center justify-center gap-2 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 transition-all duration-200 disabled:opacity-60"
        >
          {pay.kind === 'starting' && <Spinner className="w-4 h-4" />}
          {pay.kind === 'starting' ? 'Redirecting to payment…' : `Pay ${price}`}
        </button>
        <p className="mt-2.5 text-center text-[11px] text-[var(--color-roles-on-surface-variant)]">
          Secure payment powered by Flutterwave. Cancel anytime.
        </p>
      </div>
    </div>
  );
}
