'use client';

import { useActionState, useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Suspense } from 'react';
import { signup, login } from '@/src/actions/auth';
import { getCsrfToken } from '@/src/actions/csrf';
import ResetPasswordForm from './reset-password-form';

type AuthMode = 'login' | 'signup' | 'reset';

const PASSWORD_REQUIREMENTS = [
  { label: 'Password must contain a lowercase letter', test: (value: string) => /[a-z]/.test(value) },
  { label: 'Password must contain an uppercase letter', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'Password must contain a number', test: (value: string) => /[0-9]/.test(value) },
  { label: 'Password must contain a special character(#@>^)', test: (value: string) => /[#@>^]/.test(value) },
  { label: 'Minimum Of 8 Characters', test: (value: string) => value.length >= 8 },
];

export default function AuthClient() {
  return (
    <Suspense fallback={null}>
      <AuthPageInner />
    </Suspense>
  );
}

function AuthPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const modeParam = searchParams.get('mode');
  const mode: AuthMode =
    modeParam === 'signup' ? 'signup' : modeParam === 'reset' ? 'reset' : 'login';
  const resetSuccess = searchParams.get('reset') === 'success';
  const [loginState, loginAction, loginPending] = useActionState(login, undefined);
  const [signupState, signupAction, signupPending] = useActionState(signup, undefined);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');
  const [csrfStatus, setCsrfStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let active = true;
    getCsrfToken()
      .then(({ token }) => {
        if (active) {
          setCsrfToken(token);
          setCsrfStatus('ready');
        }
      })
      .catch(() => {
        if (active) setCsrfStatus('failed');
      });
    return () => {
      active = false;
    };
  }, []);

  const fieldKey = (fieldName: string) => `${mode}.${fieldName}`;

  const isLogin = mode === 'login';
  const isReset = mode === 'reset';
  const state = isLogin ? loginState : signupState;
  const pending = isLogin ? loginPending : signupPending;
  const action = isLogin ? loginAction : signupAction;

  const isValidName = (value: string) => /^[a-zA-Z]+([ ][a-zA-Z]+)*$/.test(value);

  const isFieldValid = (fieldName: string, value: string) => {
    if (!value || validationErrors[fieldKey(fieldName)]) return false;
    if (fieldName === 'name') return isValidName(value.trim()) && value.trim().split(/\s+/).length >= 2;
    if (fieldName === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    if (fieldName === 'password') return PASSWORD_REQUIREMENTS.every((req) => req.test(value));
    return false;
  };

  const getFieldBg = (fieldName: string) => {
    const value = fieldValues[fieldKey(fieldName)] || '';
    return isFieldValid(fieldName, value)
      ? 'bg-blue-50 dark:bg-blue-950/50'
      : 'bg-white/50 dark:bg-slate-900/50';
  };

  const isSignupFormValid = isFieldValid('name', fieldValues[fieldKey('name')] || '') &&
    isFieldValid('email', fieldValues[fieldKey('email')] || '') &&
    isFieldValid('password', fieldValues[fieldKey('password')] || '') &&
    !validationErrors[fieldKey('name')] && !validationErrors[fieldKey('email')] && !validationErrors[fieldKey('password')];

  const handleBlur = (fieldName: string, label: string, value: string) => {
    setTouchedFields(prev => ({ ...prev, [fieldKey(fieldName)]: true }));
    if (!value.trim()) {
      setValidationErrors(prev => ({ ...prev, [fieldKey(fieldName)]: `${label} field Cannot Be Empty` }));
    } else if (fieldName === 'name' && !isValidName(value.trim())) {
      setValidationErrors(prev => ({ ...prev, [fieldKey(fieldName)]: 'Full Name Must Use Only Letters' }));
    } else if (fieldName === 'name' && value.trim().split(/\s+/).length < 2) {
      setValidationErrors(prev => ({ ...prev, [fieldKey(fieldName)]: 'Please enter your first and last name' }));
    } else {
      setValidationErrors(prev => {
        const next = { ...prev };
        delete next[fieldKey(fieldName)];
        return next;
      });
    }
  };

  const getError = (fieldName: string) => {
    if (validationErrors[fieldKey(fieldName)]) return validationErrors[fieldKey(fieldName)];
    if (state?.errors?.[fieldName as keyof typeof state.errors]) {
      return state.errors[fieldName as keyof typeof state.errors]![0];
    }
    return null;
  };

  const passwordValue = fieldValues[fieldKey('password')] || '';

  return (
    <div className="flex-1 flex items-center justify-center relative overflow-hidden py-12 px-4 sm:px-6 lg:px-8">
      <div className="absolute inset-0 bg-slate-50 dark:bg-slate-950 -z-20" />
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-blue-500/20 blur-[120px] -z-10 animate-pulse motion-reduce:animate-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] rounded-full bg-indigo-500/20 blur-[120px] -z-10 animate-pulse motion-reduce:animate-none" style={{ animationDelay: '2s' }} />

      <div className="max-w-md w-full space-y-8 bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl p-8 sm:p-10 rounded-3xl border border-white/20 dark:border-slate-800/50">
        <div className="text-center">
          <Link href="/" className="mx-auto w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-blue-500/30 mb-4" aria-label="NotesToBook home">
            N
          </Link>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {isLogin ? 'Welcome back' : isReset ? 'Reset your password' : 'Create an account'}
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {isLogin
              ? 'Sign in to access your digital books'
              : isReset
                ? 'We\'ll email you a code to set a new password'
                : 'Start converting your handwritten notes today'}
          </p>
        </div>

        {!isReset && resetSuccess && (
          <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 text-sm border border-emerald-100 dark:border-emerald-900/50" role="status">
            <span>Password changed successfully. Sign in with your new password.</span>
            <button
              type="button"
              onClick={() => router.replace('/auth')}
              className="shrink-0 text-emerald-700 hover:text-emerald-900 dark:hover:text-emerald-300 transition-colors p-1"
              aria-label="Dismiss"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        {isLogin ? (
          <form className="mt-8 space-y-6" action={action} aria-label="Sign in form">
            {csrfToken && <input type="hidden" name="csrfToken" value={csrfToken} />}
            {csrfStatus === 'failed' && (
              <p className="text-sm text-red-600 text-center" role="alert">
                We couldn&apos;t load your security token. Please refresh the page and try again.
              </p>
            )}
            {state?.message && (
              <p className="text-sm text-red-600 text-center" role="alert">{state.message}</p>
            )}
            <div className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  onChange={(e) => setFieldValues(prev => ({ ...prev, [fieldKey('email')]: e.target.value.trimEnd() }))}
                  onBlur={(e) => handleBlur('email', 'Email address', e.target.value)}
                  aria-describedby={getError('email') ? 'login-email-error' : undefined}
                  className={`appearance-none relative block w-full px-4 py-3 border border-slate-500 text-slate-900 dark:text-white rounded-xl ${getFieldBg('email')} focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all`}
                />
                {getError('email') && (
                  <p id="login-email-error" aria-live="polite" className="mt-1 text-sm text-red-600">{getError('email')}</p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  <Link
                    href="/auth?mode=reset"
                    className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-500 transition-colors"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    onChange={(e) => setFieldValues(prev => ({ ...prev, [fieldKey('password')]: e.target.value.trimEnd() }))}
                    onBlur={(e) => handleBlur('password', 'Password', e.target.value)}
                    aria-describedby={getError('password') ? 'login-password-error' : undefined}
                    className={`appearance-none relative block w-full px-4 py-3 border border-slate-500 text-slate-900 dark:text-white rounded-xl ${getFieldBg('password')} focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all ${fieldValues[fieldKey('password')] ? 'pr-12' : ''}`}
                  />
                  {fieldValues[fieldKey('password')] && (
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 dark:hover:text-slate-200 transition-colors p-1"
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPassword ? (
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
                {getError('password') && (
                  <p id="login-password-error" aria-live="polite" className="mt-2 text-sm text-red-600">{getError('password')}</p>
                )}
              </div>
            </div>
            <div>
              <button
                type="submit"
                disabled={pending || csrfStatus === 'loading'}
                className="group relative w-full flex justify-center py-3 px-4 border border-transparent text-sm font-medium rounded-xl text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 focus:ring-offset-slate-900 shadow-lg shadow-blue-500/25 transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {pending ? 'Signing in...' : 'Sign in'}
              </button>
            </div>
          </form>
        ) : isReset ? (
          <ResetPasswordForm />
        ) : (
          <form className="mt-8 space-y-6" action={action} aria-label="Create account form">
            <div className="space-y-4">
              <div>
                <label htmlFor="signup-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  id="signup-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  onChange={(e) => {
                    setFieldValues(prev => ({ ...prev, [fieldKey('name')]: e.target.value.trimEnd() }));
                    if (touchedFields[fieldKey('name')] || e.target.value) {
                      const val = e.target.value;
                      if (val && !isValidName(val)) {
                        setValidationErrors(prev => ({ ...prev, [fieldKey('name')]: 'Full Name Must Use Only Letters' }));
                      } else if (val && val.trim().split(/\s+/).length < 2) {
                        setValidationErrors(prev => ({ ...prev, [fieldKey('name')]: 'Please enter your first and last name' }));
                      } else if (val) {
                        setValidationErrors(prev => {
                          const next = { ...prev };
                          delete next[fieldKey('name')];
                          return next;
                        });
                      }
                    }
                  }}
                  onBlur={(e) => handleBlur('name', 'Full Name', e.target.value)}
                  aria-describedby={getError('name') ? 'signup-name-error' : undefined}
                  className={`appearance-none relative block w-full px-4 py-3 border border-slate-500 text-slate-900 dark:text-white rounded-xl ${getFieldBg('name')} focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all`}
                />
                {getError('name') && (
                  <p id="signup-name-error" aria-live="polite" className="mt-1 text-sm text-red-600">{getError('name')}</p>
                )}
              </div>
              <div>
                <label htmlFor="signup-email" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email address
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  onChange={(e) => {
                    const val = e.target.value.trimEnd();
                    setFieldValues(prev => ({ ...prev, [fieldKey('email')]: val }));
                    if (val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
                      setValidationErrors(prev => ({ ...prev, [fieldKey('email')]: 'Enter A Valid Email Address' }));
                    } else if (val) {
                      setValidationErrors(prev => {
                        const next = { ...prev };
                        delete next[fieldKey('email')];
                        return next;
                      });
                    }
                  }}
                  onBlur={(e) => handleBlur('email', 'Email address', e.target.value)}
                  aria-describedby={getError('email') ? 'signup-email-error' : undefined}
                  className={`appearance-none relative block w-full px-4 py-3 border border-slate-500 text-slate-900 dark:text-white rounded-xl ${getFieldBg('email')} focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all`}
                />
                {getError('email') && (
                  <p id="signup-email-error" aria-live="polite" className="mt-1 text-sm text-red-600">{getError('email')}</p>
                )}
              </div>
              <div>
                <label htmlFor="signup-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    name="password"
                    type={showSignupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    onChange={(e) => setFieldValues(prev => ({ ...prev, [fieldKey('password')]: e.target.value.trimEnd() }))}
                    onBlur={(e) => handleBlur('password', 'Password', e.target.value)}
                    aria-describedby={
                      getError('password')
                        ? 'signup-password-error'
                        : passwordValue
                          ? 'signup-password-reqs'
                          : undefined
                    }
                    className={`appearance-none relative block w-full px-4 py-3 border border-slate-500 text-slate-900 dark:text-white rounded-xl ${getFieldBg('password')} focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all ${fieldValues[fieldKey('password')] ? 'pr-12' : ''}`}
                  />
                  {fieldValues[fieldKey('password')] && (
                    <button
                      type="button"
                      onClick={() => setShowSignupPassword(!showSignupPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 dark:hover:text-slate-200 transition-colors p-1"
                      aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                    >
                      {showSignupPassword ? (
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
                {getError('password') ? (
                  <p id="signup-password-error" aria-live="polite" className="mt-2 text-sm text-red-600">{getError('password')}</p>
                ) : passwordValue ? (
                  <ul id="signup-password-reqs" className="mt-2 space-y-1" aria-label="Password requirements">
                    {PASSWORD_REQUIREMENTS.map((req) => {
                      const met = req.test(passwordValue);
                      return (
                        <li key={req.label} className={`flex items-center gap-2 text-sm ${met ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                          {met ? (
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4 text-green-700 dark:text-green-400 shrink-0" aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                            </svg>
                          ) : (
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                            </svg>
                          )}
                          <span>{req.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            </div>
            {state?.message && (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm text-center border border-red-100 dark:border-red-900/50" role="alert">
                {state.message}
              </div>
            )}
            <div>
              <button
                type="submit"
                disabled={pending || !isSignupFormValid}
                className="group relative w-full flex justify-center py-3 px-4 border border-transparent text-sm font-medium rounded-xl text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 focus:ring-offset-slate-900 shadow-lg shadow-blue-500/25 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pending ? 'Creating account...' : 'Create account'}
              </button>
            </div>
          </form>
        )}

        <div className="text-center mt-6">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isReset ? 'Remembered your password? ' : isLogin ? "Don't have an account? " : 'Already have an account? '}
            <Link
              href={isReset || !isLogin ? '/auth?mode=login' : '/auth?mode=signup'}
              className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-500 transition-colors"
            >
              {isReset ? 'Sign in' : isLogin ? 'Sign up' : 'Sign in'}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
