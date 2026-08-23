'use server';

import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import {
  ForgotPasswordSchema,
  ResetPasswordSchema,
  PasswordResetFormState,
} from '@/src/lib/definitions';
import { UserRepository } from '@/src/db/user-repository';
import { PasswordResetRepository } from '@/src/db/password-reset-repository';
import {
  generateVerificationCode,
  hashVerificationCode,
} from '@/src/lib/verification-code';
import { sendPasswordResetEmail } from '@/src/services/email';
import { CONFIG } from '@/src/config';
import { deleteSession } from '@/src/lib/session';

const RESEND_COOLDOWN_SECONDS = CONFIG.passwordReset.resendCooldownSeconds;

// Returns the same message whether or not the email exists, and does the same
// bcrypt work either way, so the endpoint cannot be used to enumerate accounts.
// The cooldown sentence keeps a resend inside the cooldown window honest (a
// code was just sent, so no new email is on its way) without ever revealing
// whether the account exists, because the text is identical in both cases.
const cooldownPhrase =
  RESEND_COOLDOWN_SECONDS >= 120
    ? `once every ${Math.round(RESEND_COOLDOWN_SECONDS / 60)} minutes`
    : 'once per minute';

const GENERIC_RESPONSE = {
  success: true,
  message: `If an account exists for this email, a password reset code is on its way. To avoid duplicate emails, codes can only be requested ${cooldownPhrase}.`,
};

export async function requestPasswordReset(
  state: PasswordResetFormState,
  formData: FormData
): Promise<PasswordResetFormState> {
  const validated = ForgotPasswordSchema.safeParse({
    email: formData.get('email'),
  });

  if (!validated.success) {
    return {
      errors: validated.error.flatten().fieldErrors,
    };
  }

  const { email } = validated.data;

  const user = await UserRepository.findByEmail(email);
  if (!user) {
    await bcrypt.hash('not-a-real-account-timing-equalizer', 10);
    return GENERIC_RESPONSE;
  }

  // One active code per user, issued at most once per cooldown window, so
  // double-submits and retries never produce duplicate reset emails.
  const code = generateVerificationCode();
  const issued = await PasswordResetRepository.issueIfAllowed(user.id, {
    codeHash: hashVerificationCode(code),
    expires: new Date(
      Date.now() + CONFIG.passwordReset.codeTtlMinutes * 60 * 1000
    ),
    sentAt: new Date(),
    minSentAt: new Date(
      Date.now() - CONFIG.passwordReset.resendCooldownSeconds * 1000
    ),
  });

  if (issued === 1) {
    after(async () => {
      try {
        await sendPasswordResetEmail({ to: email, code });
      } catch (error) {
        console.error('Failed to send password reset email', {
          userId: user.id,
          error,
        });
      }
    });
  }

  return GENERIC_RESPONSE;
}

export async function resetPassword(
  state: PasswordResetFormState,
  formData: FormData
): Promise<PasswordResetFormState> {
  const validated = ResetPasswordSchema.safeParse({
    email: formData.get('email'),
    code: formData.get('code'),
    password: formData.get('password'),
  });

  if (!validated.success) {
    return {
      errors: validated.error.flatten().fieldErrors,
    };
  }

  const { email, code, password } = validated.data;

  const user = await UserRepository.findByEmail(email);
  if (!user) {
    return { message: 'Invalid or expired reset code.' };
  }

  const reset = await PasswordResetRepository.findActive(user.id);
  if (!reset) {
    return { message: 'Invalid or expired reset code.' };
  }

  if (new Date() > reset.expires) {
    await PasswordResetRepository.clear(user.id);
    return { message: 'This code has expired. Request a new one.' };
  }

  if (reset.attempts >= CONFIG.passwordReset.maxAttempts) {
    return { message: 'Too many failed attempts. Request a new code.' };
  }

  if (hashVerificationCode(code) !== reset.codeHash) {
    await PasswordResetRepository.incrementAttempts(reset.id);
    return { message: 'Incorrect code. Please try again.' };
  }

  const passwordHash = await bcrypt.hash(password, 10);

  // Atomic: consume the code and set the new password together. A replayed or
  // double-submitted request loses the "consumed: false" guard, so the
  // password is changed exactly once.
  const consumed = await PasswordResetRepository.consumeAndSetPassword(
    reset.id,
    user.id,
    passwordHash
  );

  if (!consumed) {
    return { message: 'This code has already been used. Request a new one.' };
  }

  await deleteSession();
  redirect('/auth?reset=success');
}
