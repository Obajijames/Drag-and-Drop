'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import NewBookModal from './new-book-modal';
import UploadNotesDrawer from './upload-notes-drawer';
import UpgradePlanModal, {
  UpgradePlanButton,
  type CurrentBillingInterval,
} from './upgrade-plan-modal';
import type { SubscriptionStatus } from './billing-modal';
import UserMenu from './user-menu';
import BillingModal from './billing-modal';
import ConfettiCelebration from './confetti-celebration';
import VerifyEmail from './verify-email';
import NotificationPill from './notification-pill';

export type DashboardShellProps = {
  children: React.ReactNode;
  celebrated?: string;
  needsVerification: boolean;
  verifyEmailDismissed: boolean;
  userEmail?: string;
  emailVerificationExpires?: Date | null;
  userName?: string;
  books: { id: string; title: string }[];
  imagesThisMonth: number;
  bookImageCounts: Record<string, number>;
  limits: { imagesPerMonth: number; perBookCap: number };
  batchCeiling: number;
  maxFileSizeBytes: number;
  proMonthlyMinor: number;
  proYearlyMinor: number;
  // Header pill: reflects an ACTIVE subscription only, so it reverts to
  // "Upgrade Plan" the moment there is no active billing plan.
  isPro: boolean;
  // Feature/benefit truth: ACTIVE or CANCELED with a future period (a cancelled
  // user keeps PRO features until their paid period ends).
  hasLiveBenefits: boolean;
  currentBillingInterval: CurrentBillingInterval;
  currentPeriodEnd?: Date | null;
  subscriptionStatus?: SubscriptionStatus;
};

// The dashboard is one route rendered as an SPA shell: the header and shared
// overlays stay mounted while the active view (home or a book) is swapped in
// beneath them. No separate "books page" route exists.
export default function DashboardShell({
  children,
  celebrated,
  needsVerification,
  verifyEmailDismissed,
  userEmail,
  emailVerificationExpires,
  userName,
  books,
  imagesThisMonth,
  bookImageCounts,
  limits,
  batchCeiling,
  maxFileSizeBytes,
  proMonthlyMinor,
  proYearlyMinor,
  isPro,
  hasLiveBenefits,
  currentBillingInterval,
  currentPeriodEnd,
  subscriptionStatus,
}: DashboardShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // After a payment redirect, the pill starts as "confirming"; once the webhook
  // grants (detected by polling the subscription), it flips to "Welcome to PRO".
  const [paymentPill, setPaymentPill] = useState<'confirming' | 'pro' | null>(() =>
    searchParams.get('status') === 'processing' ? 'confirming' : null
  );
  const [cancelNotice, setCancelNotice] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (paymentPill !== 'confirming') return;
    // The return URL from the checkout carries our tx_ref; the confirm endpoint
    // re-verifies the charge with Flutterwave and grants server-side (the
    // fallback for when the webhook cannot reach the server). Without a tx_ref
    // (no checkout redirect), poll the plain subscription status instead.
    const txRef = searchParams.get('tx_ref');
    pollTimerRef.current = setInterval(async () => {
      try {
        const response = txRef
          ? await fetch('/api/me/subscription/confirm', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ txRef }),
            })
          : await fetch('/api/me/subscription');
        const body = (await response.json()) as { isPro?: boolean };
        if (body.isPro) {
          setPaymentPill('pro');
          router.refresh();
          router.replace('/dashboard');
        }
      } catch {
        // keep polling; the pill auto-dismisses on its own timer
      }
    }, 3_000);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [paymentPill, router, searchParams]);

  return (
    <div className="h-full flex flex-col">
      <header className="shrink-0 sticky top-0 z-20 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => router.push('/dashboard')}
            aria-label="NotesToBook dashboard home"
            className="flex items-center gap-2"
          >
            <div className="flex items-center justify-center w-6 h-6 rounded-md bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-xs shadow-md shadow-blue-500/20">
              N
            </div>
            <span className="font-bold text-lg text-[var(--color-roles-primary)]">
              NotesToBook
            </span>
          </button>
          <div className="flex items-center gap-4">
            {isPro ? (
              <UpgradePlanButton
                ariaLabel="Manage your PRO plan"
                className="bg-[var(--color-roles-surface-container)] text-[var(--color-roles-on-primary-container)] border border-[var(--color-roles-outline)] px-5 py-2.5 flex flex-row gap-1.5 items-center rounded-xl text-sm font-semibold whitespace-nowrap transition-colors hover:bg-[var(--color-roles-surface-container-high)]"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-yellow-500"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                PRO Plan
              </UpgradePlanButton>
            ) : (
              <UpgradePlanButton className="bg-[var(--color-roles-surface-container)] text-[var(--color-roles-on-surface)] border border-[var(--color-roles-outline)] px-5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors hover:bg-[var(--color-roles-surface-container-high)]">
                Upgrade Plan
              </UpgradePlanButton>
            )}
            {userName && <UserMenu name={userName} />}
          </div>
        </div>
      </header>

      <div className="flex-1 min-h-0 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col overflow-hidden">
        {celebrated === '1' && <ConfettiCelebration />}
        {needsVerification && !verifyEmailDismissed && userEmail && (
          <VerifyEmail email={userEmail} expiresAt={emailVerificationExpires} />
        )}
        {children}
      </div>

      <NewBookModal />
      <UpgradePlanModal
        proMonthlyMinor={proMonthlyMinor}
        proYearlyMinor={proYearlyMinor}
        currentBillingInterval={currentBillingInterval}
      />
      <BillingModal
        isPro={hasLiveBenefits}
        currentBillingInterval={currentBillingInterval}
        currentPeriodEnd={currentPeriodEnd}
        subscriptionStatus={subscriptionStatus ?? null}
        proMonthlyMinor={proMonthlyMinor}
        proYearlyMinor={proYearlyMinor}
        onSubscriptionCancelled={() => setCancelNotice(true)}
      />
      <UploadNotesDrawer
        books={books}
        imagesThisMonth={imagesThisMonth}
        bookImageCounts={bookImageCounts}
        limits={limits}
        batchCeiling={batchCeiling}
        maxFileSizeBytes={maxFileSizeBytes}
      />

      {paymentPill === 'confirming' && (
        <NotificationPill message="Payment received — we're confirming it now. Your PRO plan activates as soon as it's verified." />
      )}
      {paymentPill === 'pro' && (
        <NotificationPill
          position="top"
          message="Welcome to PRO! Your books now export without the watermark."
        />
      )}
      {cancelNotice && (
        <NotificationPill
          position="top"
          message="Your PRO subscription was cancelled successfully. Your benefits continue until your paid period ends."
        />
      )}
    </div>
  );
}
