'use client';

import { useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import type { Book } from '@prisma/client';
import HomeView, { HomeViewProps } from './views/home-view';
import BookView from './views/book-view';
import CheckoutView from './views/checkout-view';
import { OPEN_BOOK_EVENT } from './drawer-events';

export default function DashboardContent({
  books,
  homeViewProps,
  pricing,
}: {
  books: Book[];
  homeViewProps: Omit<HomeViewProps, 'books'>;
  pricing: { proMonthlyMinor: number; proYearlyMinor: number };
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [bookEventId, setBookEventId] = useState<string | null>(null);

  useEffect(() => {
    const handleOpenBook = (e: CustomEvent<{ bookId: string }>) => {
      setBookEventId(e.detail.bookId);
      router.push('/dashboard?view=book');
    };
    window.addEventListener(OPEN_BOOK_EVENT, handleOpenBook as EventListener);
    return () => window.removeEventListener(OPEN_BOOK_EVENT, handleOpenBook as EventListener);
  }, [router]);

  const view = searchParams.get('view');
  const planParam = searchParams.get('plan');
  const plan = planParam === 'yearly' ? 'yearly' : 'monthly';
  const processing = searchParams.get('status') === 'processing';

  // The book id is only trusted while the view says we are on it; leaving the
  // book view (checkout, home) falls back to HomeView regardless of stale id.
  const activeBook =
    view === 'book' && bookEventId ? books.find((b) => b.id === bookEventId) : null;

  if (activeBook) {
    return <BookView bookId={activeBook.id} bookTitle={activeBook.title} />;
  }

  if (view === 'checkout') {
    return (
      <CheckoutView
        plan={plan}
        proMonthlyMinor={pricing.proMonthlyMinor}
        proYearlyMinor={pricing.proYearlyMinor}
        processing={processing}
      />
    );
  }

  return <HomeView books={books} {...homeViewProps} />;
}
