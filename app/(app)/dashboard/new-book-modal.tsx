'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createBook } from '@/src/actions/books';

const OPEN_NEW_BOOK_EVENT = 'notestobook:open-new-book';
const LIMIT_SNACKBAR_DURATION_MS = 8_000;

export function NewBookButton({
  className,
  'aria-label': ariaLabel,
  disabled = false,
  children,
}: {
  className?: string;
  'aria-label'?: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      className={className}
      onClick={() => {
        if (!disabled) window.dispatchEvent(new CustomEvent(OPEN_NEW_BOOK_EVENT));
      }}
    >
      {children}
    </button>
  );
}

export default function NewBookModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const limitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const canCreate = title.trim().length > 0;

  const showLimitSnackbar = (message: string) => {
    setLimitMessage(message);
    if (limitTimerRef.current) clearTimeout(limitTimerRef.current);
    limitTimerRef.current = setTimeout(
      () => setLimitMessage(null),
      LIMIT_SNACKBAR_DURATION_MS
    );
  };

  const handleCreate = () => {
    if (!canCreate || pending) return;
    setError(null);
    startTransition(async () => {
      const result = await createBook(title);
      if (result.success) {
        setTitle('');
        setOpen(false);
        router.refresh();
      } else if (result.code === 'PLAN_LIMIT') {
        setOpen(false);
        showLimitSnackbar(result.error);
      } else {
        setError(result.error);
      }
    });
  };

  useEffect(() => {
    const onOpen = () => {
      setTitle('');
      setError(null);
      setOpen(true);
    };
    window.addEventListener(OPEN_NEW_BOOK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_NEW_BOOK_EVENT, onOpen);
  }, []);

  useEffect(() => {
    return () => {
      if (limitTimerRef.current) clearTimeout(limitTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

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
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-book-title"
            className="relative w-full max-w-md rounded-2xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface)] shadow-[var(--effect-soft-shadow)] p-6"
          >
            <h2 id="new-book-title" className="text-lg font-bold text-[var(--color-roles-on-surface)]">
              New Book
            </h2>

            <div className="mt-4">
              <label
                htmlFor="book-title"
                className="block text-sm font-medium text-[var(--color-roles-on-surface-variant)]"
              >
                Book title
              </label>
              <input
                ref={inputRef}
                id="book-title"
                name="bookTitle"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. Biology 101 notes"
                className="mt-1 w-full px-4 h-12 rounded-xl border border-slate-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-base placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
              />
              {error && (
                <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-5 h-12 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-surface)] border border-[var(--color-roles-outline-variant)] hover:bg-[var(--color-roles-surface-container)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canCreate || pending}
                onClick={handleCreate}
                className="px-5 h-12 flex items-center justify-center rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pending ? 'Creating...' : 'Create Book'}
              </button>
            </div>
          </div>
        </div>
      )}

      {limitMessage && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-[var(--color-roles-error-container)] px-5 py-3 text-sm font-semibold text-[var(--color-roles-on-error-container)] shadow-lg max-w-[calc(100vw-2rem)] text-center"
        >
          <svg
            className="w-5 h-5 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
          </svg>
          {limitMessage}
        </div>
      )}
    </>
  );
}
