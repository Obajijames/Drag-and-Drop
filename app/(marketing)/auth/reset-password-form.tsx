'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { requestPasswordReset, resetPassword } from '@/src/actions/password-reset';

const PASSWORD_REQUIREMENTS = [
  { label: 'Password must contain a lowercase letter', test: (value: string) => /[a-z]/.test(value) },
  { label: 'Password must contain an uppercase letter', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'Password must contain a number', test: (value: string) => /[0-9]/.test(value) },
  { label: 'Password must contain a special character(#@>^)', test: (value: string) => /[#@>^]/.test(value) },
  { label: 'Minimum Of 8 Characters', test: (value: string) => value.length >= 8 },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_REGEX = /^\d{6}$/;

const inputBase =
  'appearance-none relative block w-full px-4 py-3 border border-slate-500 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all';

const fieldBg = (valid: boolean) =>
  valid ? 'bg-blue-50 dark:bg-blue-950/50' : 'bg-white/50 dark:bg-slate-900/50';

const submitClass =
  'group relative w-full flex justify-center py-3 px-4 border border-transparent text-sm font-medium rounded-xl text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 focus:ring-offset-slate-900 shadow-lg shadow-blue-500/25 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed';

const labelClass = 'block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1';

const errorClass = 'mt-1 text-sm text-red-600';

const linkClass = 'font-medium text-blue-600 dark:text-blue-400 hover:text-blue-500 transition-colors';

export default function ResetPasswordForm() {
  const [requestState, requestAction, requestPending] = useActionState(requestPasswordReset, undefined);
  const [resetState, resetAction, resetPending] = useActionState(resetPassword, undefined);

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const emailInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const requested = requestState?.success === true;

  const validateEmail = (value: string) => {
    if (!value.trim()) return 'Email address field Cannot Be Empty';
    if (!EMAIL_REGEX.test(value.trim())) return 'Enter A Valid Email Address';
    return null;
  };

  const validateCode = (value: string) => {
    if (!value.trim()) return 'Reset code field Cannot Be Empty';
    if (!CODE_REGEX.test(value.trim())) return 'Enter the 6-digit code from the email';
    return null;
  };

  const handleBlur = (field: 'email' | 'code', value: string) => {
    const validate = field === 'email' ? validateEmail : validateCode;
    setValidationErrors((prev) => {
      const err = validate(value);
      const next = { ...prev };
      if (err) next[field] = err;
      else delete next[field];
      return next;
    });
  };

  const handleChange = (field: 'email' | 'code', value: string) => {
    const validate = field === 'email' ? validateEmail : validateCode;
    setValidationErrors((prev) => {
      const err = validate(value);
      const next = { ...prev };
      if (err) next[field] = err;
      else delete next[field];
      return next;
    });
  };

  const emailValid = EMAIL_REGEX.test(email.trim()) && !validationErrors.email;
  const codeValid = CODE_REGEX.test(code.trim()) && !validationErrors.code;
  const passwordValid = PASSWORD_REQUIREMENTS.every((req) => req.test(password));
  const unmetPasswordRequirements = PASSWORD_REQUIREMENTS.filter((req) => !req.test(password));

  const getFieldError = (field: 'email' | 'code') => {
    if (validationErrors[field]) return validationErrors[field];
    if (requestState?.errors?.[field]) return requestState.errors[field]![0];
    if (resetState?.errors?.[field]) return resetState.errors[field]![0];
    return null;
  };

  const showStepTwo = requested && !editingEmail;

  useEffect(() => {
    if (showStepTwo) {
      codeInputRef.current?.focus();
    } else if (editingEmail) {
      emailInputRef.current?.focus();
    }
  }, [showStepTwo, editingEmail]);

  return (
    <>
      {!showStepTwo ? (
        <form
          className="mt-8 space-y-6"
          action={requestAction}
          onSubmit={() => setEditingEmail(false)}
          aria-label="Request password reset form"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="reset-email" className={labelClass}>
                Email address
              </label>
              <input
                ref={emailInputRef}
                id="reset-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value.trimEnd())}
                onBlur={(e) => handleBlur('email', e.target.value)}
                aria-describedby={getFieldError('email') ? 'reset-email-error' : undefined}
                className={`${inputBase} ${fieldBg(emailValid && email.length > 0)}`}
              />
              {getFieldError('email') && (
                <p id="reset-email-error" aria-live="polite" className={errorClass}>{getFieldError('email')}</p>
              )}
            </div>
          </div>
          <div>
            <button
              type="submit"
              disabled={requestPending || !emailValid}
              className={submitClass}
            >
              {requestPending ? 'Sending...' : 'Send reset code'}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-8 space-y-6">
          {requestState?.message && (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 text-sm text-center border border-emerald-100 dark:border-emerald-900/50" role="status">
              {requestState.message}
            </div>
          )}
          <form className="space-y-6" action={resetAction} aria-label="Reset password form">
            <input type="hidden" name="email" value={email.trim()} />
            <div className="space-y-4">
              <div>
                <label htmlFor="reset-code" className={labelClass}>
                  Reset code
                </label>
                <input
                  ref={codeInputRef}
                  id="reset-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  placeholder="000000"
                  value={code}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setCode(digits);
                    handleChange('code', digits);
                  }}
                  onBlur={(e) => handleBlur('code', e.target.value)}
                  aria-describedby={getFieldError('code') ? 'reset-code-error' : undefined}
                  className={`${inputBase} ${fieldBg(codeValid)} tracking-widest text-center font-mono`}
                />
                {getFieldError('code') && (
                  <p id="reset-code-error" aria-live="polite" className={errorClass}>{getFieldError('code')}</p>
                )}
              </div>
              <div>
                <label htmlFor="reset-password" className={labelClass}>
                  New password
                </label>
                <div className="relative">
                  <input
                    id="reset-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value.trimEnd())}
                    aria-describedby={
                      resetState?.errors?.password
                        ? 'reset-password-error'
                        : password && unmetPasswordRequirements.length > 0
                          ? 'reset-password-reqs'
                          : undefined
                    }
                    className={`${inputBase} ${fieldBg(passwordValid)} ${password ? 'pr-12' : ''}`}
                  />
                  {password && (
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 dark:hover:text-slate-200 transition-colors p-1"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                        </svg>
                      ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                        </svg>
                      )}
                    </button>
                  )}
                </div>
                {resetState?.errors?.password ? (
                  <p id="reset-password-error" aria-live="polite" className="mt-2 text-sm text-red-600">{resetState.errors.password[0]}</p>
                ) : password && unmetPasswordRequirements.length > 0 ? (
                  <ul id="reset-password-reqs" className="mt-2 space-y-1" aria-label="Password requirements">
                    {unmetPasswordRequirements.map((req) => (
                      <li key={req.label} className="text-sm text-slate-500 dark:text-slate-400">
                        {req.label}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
            {resetState?.message && (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm text-center border border-red-100 dark:border-red-900/50" role="alert">
                {resetState.message}
              </div>
            )}
            <div>
              <button
                type="submit"
                disabled={resetPending || !(codeValid && passwordValid)}
                className={submitClass}
              >
                {resetPending ? 'Resetting...' : 'Reset password'}
              </button>
            </div>
          </form>
          <div className="flex items-center justify-between text-sm pt-2">
            <button
              type="button"
              onClick={() => setEditingEmail(true)}
              className={linkClass}
              aria-label="Change email address"
            >
              Change email
            </button>
            <form action={requestAction}>
              <input type="hidden" name="email" value={email.trim()} />
              <button
                type="submit"
                disabled={requestPending}
                className={`${linkClass} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {requestPending ? 'Sending...' : 'Resend code'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
