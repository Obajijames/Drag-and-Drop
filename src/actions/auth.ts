'use server';

import { Prisma } from '@prisma/client';
import type { User } from '@prisma/client';
import { SignupFormSchema, LoginFormSchema, FormState } from '@/src/lib/definitions';
import { createSession, deleteSession } from '@/src/lib/session';
import { validateCsrfToken } from '@/src/lib/csrf';
import { UserRepository } from '@/src/db/user-repository';
import { EmailVerificationRepository } from '@/src/db/email-verification-repository';
import {
  generateVerificationCode,
  hashVerificationCode,
} from '@/src/lib/verification-code';
import { sendVerificationEmail, sendWelcomeEmail } from '@/src/services/email';
import { CONFIG } from '@/src/config';
import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { cookies } from 'next/headers';

// A fresh sign-in must re-show the verify prompt until the account is verified.
// The per-user dismiss cookie is session-scoped for hiding it mid-session, but
// it must not survive a logout/login cycle in the same browser session.
async function clearVerifyEmailDismissal(userId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(`verifyEmailDismissed_${userId}`);
}

// Idempotent signup. The email unique constraint is the only concurrency guard;
// there is deliberately no check-then-create, so concurrent or retried requests
// can never create two accounts or hit a confusing "check passed, insert failed"
// window.
export async function signup(state: FormState, formData: FormData): Promise<FormState> {
  const validatedFields = SignupFormSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }

  const { name, email, password } = validatedFields.data;
  const hashedPassword = await bcrypt.hash(password, 10);

  let user: User | null = null;
  let accountCreated = false;

  try {
    // Atomic: create + store the initial verification code in one transaction.
    const code = generateVerificationCode();
    const expires = new Date(
      Date.now() + CONFIG.verification.codeTtlMinutes * 60 * 1000
    );
    user = await UserRepository.createWithVerificationCode(
      { name, email, passwordHash: hashedPassword },
      { codeHash: hashVerificationCode(code), expires, sentAt: new Date() }
    );
    accountCreated = true;

    // Emails are sent in the background after the response, so signup is never
    // blocked on SMTP. The welcome email fires only for a genuinely new account,
    // so retried requests never produce duplicate welcomes.
    after(async () => {
      try {
        await sendVerificationEmail({ to: email, code });
      } catch (error) {
        console.error('Failed to send verification email', { userId: user?.id, error });
      }

      try {
        await sendWelcomeEmail({
          to: email,
          name: name.trim().split(/\s+/)[0],
        });
      } catch (error) {
        console.error('Failed to send welcome email', { userId: user?.id, error });
      }
    });
  } catch (error) {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002')
    ) {
      return {
        message: 'Failed to create user account.',
      };
    }
  }

  if (accountCreated && user) {
    await createSession(user.id);
    redirect('/onboarding');
  }

  // An account already exists for this email (concurrent signup, double-click,
  // or a retried request that created the account before the response was
  // lost). Never create a second account. The submitter must still prove they
  // own the account via its password before we hand out a session or touch the
  // verification token.
  const existing = user ?? (await UserRepository.findByEmail(email));
  if (!existing) {
    return {
      message: 'Failed to create user account.',
    };
  }

  const passwordMatches = existing.passwordHash
    ? await bcrypt.compare(password, existing.passwordHash)
    : false;
  if (!passwordMatches) {
    return {
      message: 'An account with this email already exists. Please sign in instead.',
    };
  }

  await createSession(existing.id);
  await clearVerifyEmailDismissal(existing.id);

  if (existing.emailVerified) {
    redirect('/dashboard');
  }

  // Unverified existing account: safely replace the token, but only when the
  // resend policy allows it. The atomic guard means exactly one concurrent
  // request issues a new code and emails it; everyone else within the cooldown
  // reuses the still-valid in-flight code without sending a duplicate email.
  const code = generateVerificationCode();
  const expires = new Date(
    Date.now() + CONFIG.verification.codeTtlMinutes * 60 * 1000
  );
  const issued = await EmailVerificationRepository.issueIfAllowed({
    userId: existing.id,
    codeHash: hashVerificationCode(code),
    expires,
    sentAt: new Date(),
    minSentAt: new Date(
      Date.now() - CONFIG.verification.resendCooldownSeconds * 1000
    ),
  });

  if (issued === 1) {
    after(async () => {
      try {
        await sendVerificationEmail({ to: email, code });
      } catch (error) {
        console.error('Failed to send verification email', { userId: existing.id, error });
      }
    });
  }

  redirect('/onboarding');
}

export async function login(state: FormState, formData: FormData): Promise<FormState> {
  const csrfValid = await validateCsrfToken(
    formData.get('csrfToken')?.toString()
  );
  if (!csrfValid) {
    return {
      message: 'Your session has expired. Please refresh the page and try again.',
    };
  }

  const validatedFields = LoginFormSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }

  const { email, password } = validatedFields.data;

  const user = await UserRepository.findByEmail(email);
  if (!user || !user.passwordHash) {
    return {
      message: 'Invalid email or password.',
    };
  }

  const passwordMatch = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatch) {
    return {
      message: 'Invalid email or password.',
    };
  }

  await createSession(user.id);
  await clearVerifyEmailDismissal(user.id);
  redirect('/dashboard');
}

export async function logout() {
  await deleteSession();
  redirect('/auth?mode=login');
}
