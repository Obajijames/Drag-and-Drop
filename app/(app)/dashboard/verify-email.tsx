'use client';

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { verifyEmail, resendVerificationEmail, dismissVerifyEmail } from '@/src/actions/verification';

const SNACKBAR_DURATION_MS = 10_000;
const SENT_SNACKBAR_DURATION_MS = 8_000;
const RESEND_COOLDOWN_SECONDS = 60;

// Masks the local part of an email, keeping the first character and the last
// two before the @, e.g. oluwasesan@gmail.com -> o*******es@gmail.com.
function maskEmail(email: string): string {
  const atIndex = email.indexOf('@');
  if (atIndex <= 0) return email;
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex);
  if (local.length <= 3) return email;
  return `${local[0]}${'*'.repeat(local.length - 3)}${local.slice(-2)}${domain}`;
}

export default function VerifyEmail({
  email,
  expiresAt,
}: {
  email: string;
  expiresAt?: Date | null;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(verifyEmail, undefined);
  const [resendState, setResendState] = useState<{ success: boolean; message: string } | null>(null);
  const [resendPending, startResendTransition] = useTransition();
  const [dismissPending, startDismissTransition] = useTransition();
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SECONDS);
  const [codeExpiresAt, setCodeExpiresAt] = useState<Date | null>(expiresAt ?? null);
  const [sentSnackbarVisible, setSentSnackbarVisible] = useState(true);
  const [timeExpired, setTimeExpired] = useState(false);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const sentSnackbarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const verified = state?.success;
  const expired = timeExpired || state?.codeExpired === true;

  const showSentSnackbar = useCallback(() => {
    setSentSnackbarVisible(true);
    if (sentSnackbarTimerRef.current) clearTimeout(sentSnackbarTimerRef.current);
    sentSnackbarTimerRef.current = setTimeout(
      () => setSentSnackbarVisible(false),
      SENT_SNACKBAR_DURATION_MS
    );
  }, []);

  // The "code sent" snackbar is visible from first paint; this effect only
  // schedules its dismissal after the 8-second display window.
  useEffect(() => {
    const timer = setTimeout(() => setSentSnackbarVisible(false), SENT_SNACKBAR_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  // Flip to the expired view as soon as the code's deadline passes.
  useEffect(() => {
    if (!codeExpiresAt) return;
    const ms = Math.max(0, new Date(codeExpiresAt).getTime() - Date.now());
    const timer = setTimeout(() => setTimeExpired(true), ms);
    return () => clearTimeout(timer);
  }, [codeExpiresAt]);

  useEffect(() => {
    if (!verified) return;
    const timer = setTimeout(() => {
      router.refresh();
    }, SNACKBAR_DURATION_MS);
    return () => clearTimeout(timer);
  }, [verified, router]);

  const handleResend = () => {
    startResendTransition(async () => {
      const result = await resendVerificationEmail();
      if (result?.success) {
        showSentSnackbar();
        setResendState(null);
        setCountdown(RESEND_COOLDOWN_SECONDS);
        setTimeExpired(false);
        if (result.expiresAt) setCodeExpiresAt(new Date(result.expiresAt));
      } else {
        setResendState({
          success: false,
          message: result?.message || 'Unable to resend the verification code.',
        });
      }
    });
  };

  const handleDismiss = () => {
    startDismissTransition(async () => {
      await dismissVerifyEmail();
      router.refresh();
    });
  };

  if (verified) {
    return (
      <div
        role="status"
        className="fixed top-6 left-6 z-50 flex items-center gap-2 rounded-xl bg-green-600 px-5 py-3 text-sm font-semibold text-white shadow-lg"
      >
        <svg
          className="w-5 h-5 shrink-0"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={2}
          stroke="currentColor"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
        </svg>
        Email Verified Successfully!
      </div>
    );
  }

  return (
    <div className="relative bg-[var(--color-roles-primary-container)] border border-[var(--color-roles-outline-variant)] rounded-3xl p-6 sm:p-8 shadow-sm">
      <button
        type="button"
        onClick={handleDismiss}
        disabled={dismissPending}
        aria-label="Dismiss email verification prompt"
        className="absolute top-4 right-4 p-1.5 rounded-full text-[var(--color-roles-on-primary-container)] hover:bg-[var(--color-roles-surface-container)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <svg
          className="w-4 h-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={2}
          stroke="currentColor"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
        </svg>
      </button>
      <div className="flex flex-col sm:flex-row sm:items-start gap-5">
        <div className="shrink-0 w-12 h-12 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-blue-500/25" aria-hidden="true">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 text-white">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
          </svg>
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-lg font-bold text-[var(--color-roles-on-surface)]">
            Verify your email address
          </h2>

          {expired ? (
            <div className="mt-4">
              <button
                type="button"
                onClick={handleResend}
                disabled={resendPending || countdown > 0}
                className="px-6 h-12 flex items-center justify-center rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
              {resendPending
                ? 'Sending...'
                : countdown > 0
                  ? <>Resend verification code (<span className="font-numbers">{countdown}s</span>)</>
                  : 'Resend verification code'}
              </button>
              <p role="status" className="mt-3 text-sm text-red-600 dark:text-red-400">
                {state?.message || resendState?.message || 'This code has expired. Request a new one.'}
              </p>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-[var(--color-roles-on-surface-variant)]">
                We sent a 6-digit verification code to <span className="font-medium text-[var(--color-roles-on-surface)]">{maskEmail(email)}</span>.
              </p>

              <form action={formAction} className="mt-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    ref={codeInputRef}
                    name="code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    required
                    placeholder="Enter 6-digit code"
                    aria-label="Verification code"
                    className="flex-1 px-4 h-12 rounded-xl border border-slate-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-numbers text-base tracking-[0.3em] text-left placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                  <button
                    type="submit"
                    disabled={pending}
                    className="px-6 h-12 flex items-center justify-center rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {pending ? 'Verifying...' : 'Verify email'}
                  </button>
                </div>
                {(state?.message || resendState?.message) && (
                  <p
                    role="status"
                    className={`mt-3 text-sm ${
                      state?.success || resendState?.success
                        ? 'text-green-700 dark:text-green-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {state?.message || resendState?.message}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendPending || countdown > 0}
                  className="mt-3 text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {resendPending
                    ? 'Sending...'
                    : countdown > 0
                      ? `Resend verification code (${countdown}s)`
                      : 'Resend verification code'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
      {sentSnackbarVisible && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-[var(--color-roles-primary)] px-5 py-3 text-sm font-semibold text-[var(--color-roles-on-primary)] shadow-lg"
        >
          <svg
            className="w-5 h-5 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
          </svg>
          Verification Code Sent! Check Email
        </div>
      )}
    </div>
  );
}
