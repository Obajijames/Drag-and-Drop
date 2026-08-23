'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

function HeaderContent() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const section = searchParams.get('section') || 'home';
  const isAuthPage = pathname === '/auth';
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (isAuthPage) return;
    const titles: Record<string, string> = {
      home: 'NotesToBook – Turn Handwritten Notes into Digital Books',
      testimonials: 'Testimonials | NotesToBook',
      contact: 'Contact | NotesToBook',
    };
    document.title = titles[section] || titles.home;
  }, [section, isAuthPage]);

  return (
    <header className="sticky top-0 z-50 w-full bg-white/80 dark:bg-slate-950/80 backdrop-blur-md transition-all duration-300" aria-label="Site header">
      <div className="container mx-auto flex h-16 items-center justify-between px-4 md:px-8 max-w-7xl">
        <Link href="/#" className="flex items-center gap-2 group shrink-0 rounded-lg p-1 -ml-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500" aria-label="NotesToBook home">
          <Image
            src="/icon.svg"
            alt="NotesToBook logo"
            width={32}
            height={32}
            className="rounded-lg group-hover:scale-105 transition-transform"
            priority
          />
          <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400">
            NotesToBook
          </span>
        </Link>
        {!isAuthPage && (
          <>
            <nav className="hidden md:flex items-center gap-8 absolute left-1/2 -translate-x-1/2" aria-label="Main navigation">
              <Link href="/?section=testimonials" className="text-sm font-medium text-slate-600 dark:text-slate-300 border-b-2 border-transparent hover:border-blue-600 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                Testimonials
              </Link>
              <Link href="/?section=contact" className="text-sm font-medium text-slate-600 dark:text-slate-300 border-b-2 border-transparent hover:border-blue-600 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                Contact
              </Link>
            </nav>
            <div className="hidden md:flex items-center gap-4 shrink-0" role="group" aria-label="Account actions">
              <Link href="/auth" className="text-sm font-medium text-slate-600 dark:text-slate-300 border-b-2 border-transparent hover:border-blue-600 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                Sign in
              </Link>
              <Link href="/auth" className="text-sm font-medium bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-5 py-2.5 rounded-full hover:shadow-[var(--effect-medium-shadow)] hover:-translate-y-0.5 transition-all duration-[1000ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                Get Started
              </Link>
            </div>
            <button
              type="button"
              className="md:hidden flex flex-col justify-center items-center w-10 h-10 gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 rounded-lg"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
            >
              <span className={`block w-5 h-0.5 bg-slate-600 dark:bg-slate-300 transition-transform duration-300 ${mobileOpen ? 'translate-y-2 rotate-45' : ''}`} />
              <span className={`block w-5 h-0.5 bg-slate-600 dark:bg-slate-300 transition-opacity duration-300 ${mobileOpen ? 'opacity-0' : ''}`} />
              <span className={`block w-5 h-0.5 bg-slate-600 dark:bg-slate-300 transition-transform duration-300 ${mobileOpen ? '-translate-y-2 -rotate-45' : ''}`} />
            </button>
          </>
        )}
      </div>
      {!isAuthPage && mobileOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
          <nav className="flex flex-col items-center gap-2 py-4 px-4" aria-label="Mobile navigation">
            <Link href="/?section=testimonials" onClick={() => setMobileOpen(false)} className="w-full text-center text-sm font-medium text-slate-600 dark:text-slate-300 border-b-2 border-transparent hover:border-blue-600 px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
              Testimonials
            </Link>
            <Link href="/?section=contact" onClick={() => setMobileOpen(false)} className="w-full text-center text-sm font-medium text-slate-600 dark:text-slate-300 border-b-2 border-transparent hover:border-blue-600 px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
              Contact
            </Link>
            <Link href="/auth" onClick={() => setMobileOpen(false)} className="w-full text-center text-sm font-medium text-slate-600 dark:text-slate-300 border-b-2 border-transparent hover:border-blue-600 px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
              Sign in
            </Link>
            <Link href="/auth" onClick={() => setMobileOpen(false)} className="w-full text-center text-sm font-medium bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-5 py-2.5 rounded-full hover:shadow-[var(--effect-medium-shadow)] hover:-translate-y-0.5 transition-all duration-[1000ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
              Get Started
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}

export default function MarketingHeader() {
  return (
    <Suspense>
      <HeaderContent />
    </Suspense>
  );
}
