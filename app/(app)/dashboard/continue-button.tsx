'use client';

import { CLOSE_DRAWERS_EVENT } from './drawer-events';

// "Continue" on a book card: kills any drawer open on screen, then navigates
// within the dashboard to the book's full-page view (SPA, no separate route).
export default function ContinueButton({
  className,
  'aria-label': ariaLabel,
  bookId,
  children,
}: {
  className?: string;
  'aria-label'?: string;
  bookId?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className={className}
      onClick={() => {
        if (!bookId) return;
        window.dispatchEvent(new CustomEvent(CLOSE_DRAWERS_EVENT));
        window.dispatchEvent(new CustomEvent('notestobook:open-book', { detail: { bookId } }));
      }}
    >
      {children}
    </button>
  );
}
