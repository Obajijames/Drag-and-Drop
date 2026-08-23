import type { Book, BookStatus } from '@prisma/client';
import DeleteBookButton from '../delete-book-button';
import ContinueButton from '../continue-button';
import { NewBookButton } from '../new-book-modal';
import { UploadNotesButton } from '../upload-notes-drawer';

const BOOK_STATUS_LABELS: Record<BookStatus, string> = {
  DRAFT: 'Draft',
  PROCESSING: 'Processing',
  READY: 'Ready',
  ARCHIVED: 'Archived',
};

function formatBookDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function TrendPill({ value }: { value: number }) {
  const isUp = value > 0;
  return (
    <span
      className={`absolute top-4 right-4 font-numbers inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
        isUp
          ? 'bg-green-100 text-green-700'
          : 'bg-[var(--color-roles-surface-container)] text-[var(--color-roles-on-surface-variant)]'
      }`}
    >
      {isUp && (
        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
        </svg>
      )}
      {value}%
    </span>
  );
}

export type HomeViewProps = {
  books: Book[];
  booksCount: number;
  imagesThisMonth: number;
  bookImageCounts: Record<string, number>;
  freeLimits: { imagesPerMonth: number; booksTotal: number; perBookCap: number };
  planLimits: { imagesPerMonth: number; perBookCap: number };
  atBookLimit: boolean;
  userPlan?: string;
};

export default function HomeView({
  books,
  booksCount,
  imagesThisMonth,
  bookImageCounts,
  freeLimits,
  planLimits,
  atBookLimit,
  userPlan,
}: HomeViewProps) {
  const imagesPct = Math.round((imagesThisMonth / planLimits.imagesPerMonth) * 100);
  const booksPct = userPlan === 'PRO' ? 0 : Math.round((booksCount / freeLimits.booksTotal) * 100);
  const booksCapLabel = userPlan === 'PRO' ? 'Unlimited' : String(freeLimits.booksTotal);

  return (
    <>
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-4 mb-6">
        <NewBookButton
          aria-label="Create a new book"
          disabled={atBookLimit}
          className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-medium hover:shadow-lg hover:shadow-blue-500/25 transition-all duration-200 hover:-translate-y-0.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-none disabled:hover:translate-y-0"
        >
          + New Book
        </NewBookButton>
        <span className="rounded-full bg-[var(--color-roles-surface-container)] px-3 py-1.5 text-xs font-semibold text-[var(--color-roles-on-surface-variant)]">
          {userPlan === 'PRO' ? 'PRO' : 'Free'}
        </span>
      </div>

      <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="relative bg-[var(--color-roles-primary-container)] rounded-3xl px-6 pt-[calc(var(--spacing-collection-large-spacing)+var(--spacing-collection-small-spacing))] pb-[calc(var(--spacing-collection-very-large-spacing)+var(--spacing-collection-small-spacing))] border border-[var(--color-roles-primary-fixed-dim)] shadow-xl shadow-slate-200/20 dark:shadow-none">
          <TrendPill value={imagesPct} />
          <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">IMAGES THIS MONTH · {planLimits.imagesPerMonth}</p>
          <p className="mt-2 font-numbers text-[2.5rem] font-extrabold text-[var(--color-roles-on-primary-container)]">{imagesThisMonth}</p>
        </div>
        <div className="relative bg-[var(--color-roles-primary-container)] rounded-3xl px-6 pt-[calc(var(--spacing-collection-large-spacing)+var(--spacing-collection-small-spacing))] pb-[calc(var(--spacing-collection-very-large-spacing)+var(--spacing-collection-small-spacing))] border border-[var(--color-roles-primary-fixed-dim)] shadow-xl shadow-slate-200/20 dark:shadow-none">
          {userPlan !== 'PRO' && <TrendPill value={booksPct} />}
          <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">BOOKS · {booksCapLabel}</p>
          <p className="mt-2 font-numbers text-[2.5rem] font-extrabold text-[var(--color-roles-on-primary-container)]">{booksCount}</p>
        </div>
        <div className="bg-[var(--color-roles-primary-container)] rounded-3xl px-6 pt-[calc(var(--spacing-collection-large-spacing)+var(--spacing-collection-small-spacing))] pb-[calc(var(--spacing-collection-very-large-spacing)+var(--spacing-collection-small-spacing))] border border-[var(--color-roles-primary-fixed-dim)] shadow-xl shadow-slate-200/20 dark:shadow-none">
          <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">IMAGES PER BOOK · {planLimits.perBookCap}</p>
          <p className="mt-2 font-numbers text-[2.5rem] font-extrabold text-[var(--color-roles-on-primary-container)]">{planLimits.perBookCap}</p>
        </div>
      </div>

      <div className="shrink-0 mb-4">
        <h1 className="text-base font-bold uppercase tracking-[-1.25px] text-slate-900 dark:text-white">YOUR BOOKS</h1>
      </div>

      {booksCount === 0 ? (
        <div className="flex-1 min-h-0 bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center text-center shadow-xl shadow-slate-200/20 dark:shadow-none overflow-hidden">
          <div className="w-12 h-12 bg-blue-50 dark:bg-blue-900/20 rounded-2xl flex items-center justify-center mb-4 border border-blue-100 dark:border-blue-800/50 shadow-inner">
            <svg className="w-6 h-6 text-blue-500 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">No books yet</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mb-6 leading-relaxed">
            You haven&apos;t created any digital books yet. Upload some handwritten notes to get started.
          </p>
          <NewBookButton
            aria-label="Create your first book"
            className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 transition-all duration-200"
          >
            Create your first book
          </NewBookButton>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...books]
              .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
              .map((book) => (
                  <div
                    key={book.id}
                    className="bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-3xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col h-full"
                  >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white truncate" title={book.title}>
                      {book.title}
                    </h3>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-full bg-[var(--color-roles-surface-container)] px-2.5 py-1 text-xs font-medium text-[var(--color-roles-on-surface-variant)]">
                        {BOOK_STATUS_LABELS[book.status]}
                      </span>
                      <DeleteBookButton bookId={book.id} />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Created {formatBookDate(book.createdAt)}
                  </p>
                  <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {(bookImageCounts[book.id] ?? 0)} / {planLimits.perBookCap} images
                    </span>
                    {book.status === 'DRAFT' && (bookImageCounts[book.id] ?? 0) > 0 ? (
                      <ContinueButton
                        bookId={book.id}
                        aria-label={`Continue with ${book.title}`}
                        className="inline-flex items-center gap-1.5 p-1 rounded text-xs font-semibold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity"
                      >
                        Continue
                      </ContinueButton>
                    ) : (
                      <UploadNotesButton
                        bookId={book.id}
                        aria-label={`Upload notes to ${book.title}`}
                        className="inline-flex items-center gap-1.5 p-1 rounded text-xs font-semibold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity"
                      >
                        Upload Notes
                      </UploadNotesButton>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {atBookLimit && (
        <div className="shrink-0 mt-4 rounded-2xl bg-[var(--color-roles-error-container)] border border-[var(--color-roles-error)] px-5 py-4">
          <p className="text-sm font-bold text-[var(--color-roles-on-error-container)]">
            You&apos;ve reached the free plan limit of {freeLimits.booksTotal} books
          </p>
          <p className="text-xs text-[var(--color-roles-on-error-container)] mt-0.5">
            Upgrade to PRO to create more books and unlock higher caps.
          </p>
        </div>
      )}
    </>
  );
}
