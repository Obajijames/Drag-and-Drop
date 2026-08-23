'use server';

import { verifySession } from '@/src/lib/session';
import { UserRepository } from '@/src/db/user-repository';
import { EmailVerificationRepository } from '@/src/db/email-verification-repository';
import {
  generateVerificationCode,
  hashVerificationCode,
  isVerificationCodeFormat,
} from '@/src/lib/verification-code';
import { sendVerificationEmail } from '@/src/services/email';
import { CONFIG } from '@/src/config';
import { VerificationFormState } from '@/src/lib/definitions';
import { after } from 'next/server';
import { cookies } from 'next/headers';

export async function verifyEmail(
  state: VerificationFormState,
  formData: FormData
): Promise<VerificationFormState> {
  const session = await verifySession();
  if (!session) {
    return { message: 'Your session expired. Please sign in again.' };
  }

  const code = String(formData.get('code') || '').trim();
  if (!isVerificationCodeFormat(code)) {
    return { message: 'Enter the 6-digit code from the email.' };
  }

  const user = await UserRepository.findById(session.userId);
  if (!user) {
    return { message: 'Account not found. Please sign in again.' };
  }

  if (user.emailVerified) {
    return { success: true, message: 'Your email is already verified.' };
  }

  // The pending code lives in EmailVerification; reading it deletes an expired
  // code so it disappears from the table (R26).
  const { row, expired } = await EmailVerificationRepository.findForUser(user.id);
  if (expired) {
    return { codeExpired: true, message: 'This code has expired. Request a new one.' };
  }
  if (!row) {
    return { message: 'No verification code found. Request a new one.' };
  }

  if (row.attempts >= CONFIG.verification.maxAttempts) {
    return {
      message: 'Too many failed attempts. Request a new verification code.',
    };
  }

  if (hashVerificationCode(code) !== row.codeHash) {
    await EmailVerificationRepository.incrementAttempts(row.id);
    return { message: 'Incorrect code. Please try again.' };
  }

  await UserRepository.markEmailVerified(user.id);
  // Used code disappears from the table.
  try {
    await EmailVerificationRepository.deleteForUser(user.id);
  } catch (error) {
    console.error('Failed to delete used verification code', { userId: user.id, error });
  }
  return { success: true, message: 'Email verified. Welcome to NotesToBook!' };
}

export async function resendVerificationEmail(): Promise<VerificationFormState> {
  const session = await verifySession();
  if (!session) {
    return { message: 'Your session expired. Please sign in again.' };
  }

  const user = await UserRepository.findById(session.userId);
  if (!user) {
    return { message: 'Account not found. Please sign in again.' };
  }

  if (user.emailVerified) {
    return { success: true, message: 'Your email is already verified.' };
  }

  const code = generateVerificationCode();
  const expires = new Date(
    Date.now() + CONFIG.verification.codeTtlMinutes * 60 * 1000
  );
  const sentAt = new Date();
  const minSentAt = new Date(
    Date.now() - CONFIG.verification.resendCooldownSeconds * 1000
  );

  // Single atomic statement guards the cooldown, so concurrent resends (double
  // clicks, multiple tabs) cannot each issue a new code and overwrite the other.
  const issued = await EmailVerificationRepository.issueIfAllowed({
    userId: user.id,
    codeHash: hashVerificationCode(code),
    expires,
    sentAt,
    minSentAt,
  });

  if (issued === 0) {
    const fresh = await UserRepository.findById(user.id);
    if (fresh?.emailVerified) {
      return { success: true, message: 'Your email is already verified.' };
    }
    const { row } = await EmailVerificationRepository.findForUser(user.id);
    const waitMs = row?.sentAt
      ? CONFIG.verification.resendCooldownSeconds * 1000 -
        (Date.now() - row.sentAt.getTime())
      : 0;
    if (waitMs > 0) {
      const seconds = Math.ceil(waitMs / 1000);
      return { message: `Please wait ${seconds}s before requesting another code.` };
    }
    return { message: 'Please wait before requesting another code.' };
  }

  after(async () => {
    try {
      await sendVerificationEmail({ to: user.email, code });
    } catch (error) {
      console.error('Failed to resend verification email', { userId: user.id, error });
    }
  });

  return {
    success: true,
    message: 'A new verification code has been emailed to you.',
    expiresAt: expires.toISOString(),
  };
}

// Hides the verify-email prompt for the current browser session only. The cookie
// carries no expiry, so the browser drops it when the session ends and the
// prompt reappears next session until the account is actually verified. Scoped
// per user so a dismissed prompt never suppresses another account on the same
// browser.
export async function dismissVerifyEmail(): Promise<void> {
  const session = await verifySession();
  if (!session) return;

  const cookieStore = await cookies();
  cookieStore.set(`verifyEmailDismissed_${session.userId}`, '1', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
}
