'use client';

import { usePathname } from 'next/navigation';
import MarketingHeader from './header';

export default function MarketingLayoutClient({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAuthPage = pathname === '/auth';

  return (
    <div className="h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-50 font-sans">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-blue-600 focus:text-white focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>
      <MarketingHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col focus:outline-none">
        {children}
      </main>
      {!isAuthPage && (
        <footer className="border-t border-slate-200 dark:border-slate-800 py-8 md:py-12 bg-white dark:bg-slate-950" aria-label="Site footer">
          <div className="container mx-auto px-4 md:px-8 max-w-7xl flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
            <p>© {new Date().getFullYear()} NotesToBook. All rights reserved.</p>
            <div className="flex gap-6" role="navigation" aria-label="Legal links">
              <span className="hover:text-slate-900 dark:hover:text-slate-50 transition-colors">Terms of Service</span>
              <span className="hover:text-slate-900 dark:hover:text-slate-50 transition-colors">Privacy Policy</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
