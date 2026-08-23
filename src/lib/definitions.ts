import { z } from 'zod';

export const SignupFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: 'Full Name field Cannot Be Empty' })
    .regex(/^[a-zA-Z]+(\s[a-zA-Z]+)+$/, { message: 'Full Name must use only letters and contain at least two words separated by a space.' }),
  email: z
    .string()
    .email({ message: 'Please enter a valid email address.' })
    .trim()
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(8, { message: 'Password must be at least 8 characters long.' })
    .regex(/[a-z]/, { message: 'Password must contain a lowercase letter.' })
    .regex(/[A-Z]/, { message: 'Password must contain an uppercase letter.' })
    .regex(/[0-9]/, { message: 'Password must contain a number.' })
    .regex(/[#@>^]/, { message: 'Password must contain a special character (#@>^).' })
    .trim(),
});

export const LoginFormSchema = z.object({
  email: z
    .string()
    .email({ message: 'Please enter a valid email address.' })
    .trim()
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1, { message: 'Password is required.' }),
});

const resetPasswordSchema = z
  .string()
  .min(8, { message: 'Password must be at least 8 characters long.' })
  .regex(/[a-z]/, { message: 'Password must contain a lowercase letter.' })
  .regex(/[A-Z]/, { message: 'Password must contain an uppercase letter.' })
  .regex(/[0-9]/, { message: 'Password must contain a number.' })
  .regex(/[#@>^]/, { message: 'Password must contain a special character (#@>^).' })
  .trim();

export const ForgotPasswordSchema = z.object({
  email: z
    .string()
    .email({ message: 'Please enter a valid email address.' })
    .trim()
    .transform((value) => value.toLowerCase()),
});

export const ResetPasswordSchema = z.object({
  email: z
    .string()
    .email({ message: 'Please enter a valid email address.' })
    .trim()
    .transform((value) => value.toLowerCase()),
  code: z
    .string()
    .regex(/^\d{6}$/, { message: 'Enter the 6-digit code from the email.' })
    .trim(),
  password: resetPasswordSchema,
});

export const bookTitleSchema = z
  .string()
  .trim()
  .min(1, { message: 'Enter a book title.' })
  .max(120, { message: 'Book title must be 120 characters or fewer.' });

export type FormState =
  | {
      errors?: {
        name?: string[];
        email?: string[];
        password?: string[];
      };
      message?: string;
    }
  | undefined;

export type VerificationFormState =
  | {
      success?: boolean;
      message?: string;
      codeExpired?: boolean;
      expiresAt?: string;
    }
  | undefined;

export type PasswordResetFormState =
  | {
      success?: boolean;
      message?: string;
      errors?: {
        email?: string[];
        code?: string[];
        password?: string[];
      };
    }
  | undefined;

export type SessionPayload = {
  userId: string;
  expiresAt: Date;
};
