'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import Link from 'next/link';

const testimonials = [
  {
    name: 'Amara O.',
    role: 'University Student',
    text: 'NotesToBook turned my scattered lecture notes into a clean study guide in minutes. I use it before every exam now.',
  },
  {
    name: 'Tunde K.',
    role: 'Self-Learner',
    text: 'I had notebooks full of ideas from different courses. This tool organized everything into chapters automatically. Incredible.',
  },
  {
    name: 'Chidinma E.',
    role: 'Medical Student',
    text: 'The AI transcription is surprisingly accurate even on my messy handwriting. Saved me hours of retyping.',
  },
];

function HomeContent() {
  const searchParams = useSearchParams();
  const section = searchParams.get('section') || 'home';

  useEffect(() => {
    const titles: Record<string, string> = {
      home: 'NotesToBook – Turn Handwritten Notes into Digital Books',
      testimonials: 'Testimonials | NotesToBook',
      contact: 'Contact | NotesToBook',
    };
    document.title = titles[section] || titles.home;
  }, [section]);

  if (section === 'testimonials') {
    return (
      <div className="flex-1 flex flex-col relative overflow-hidden">
        <div className="absolute inset-0 bg-slate-50 dark:bg-slate-950 -z-20" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] opacity-20 dark:opacity-10 pointer-events-none -z-10 bg-gradient-to-b from-blue-500/50 to-transparent blur-3xl" />
        <section className="flex-1 flex items-center justify-center py-24 px-4 md:px-8" aria-label="Testimonials">
          <div className="container max-w-5xl mx-auto text-center">
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-4">
              Loved by <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400">students</span>
            </h1>
            <p className="text-lg md:text-xl text-slate-600 dark:text-slate-400 mb-16 max-w-2xl mx-auto">
              Real feedback from people who turned their notes into books.
            </p>
            <div className="grid md:grid-cols-3 gap-8 text-left" role="list" aria-label="Customer testimonials">
              {testimonials.map((t) => (
                <div key={t.name} className="bg-white dark:bg-slate-900 p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm" role="listitem">
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed mb-6">
                    &ldquo;{t.text}&rdquo;
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm shrink-0" aria-hidden="true">
                      {t.name.charAt(0)}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{t.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t.role}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (section === 'contact') {
    return (
      <div className="flex-1 flex flex-col relative overflow-hidden">
        <div className="absolute inset-0 bg-slate-50 dark:bg-slate-950 -z-20" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] opacity-20 dark:opacity-10 pointer-events-none -z-10 bg-gradient-to-b from-blue-500/50 to-transparent blur-3xl" />
        <section className="flex-1 flex items-center justify-center py-24 px-4 md:px-8" aria-label="Contact us">
          <div className="container max-w-lg mx-auto text-center">
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-4">
              Get in <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400">touch</span>
            </h1>
            <p className="text-lg text-slate-600 dark:text-slate-400 mb-12">
              Have a question or feedback? Fill out the form below.
            </p>
            <form className="bg-white dark:bg-slate-900 p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm text-left space-y-5" aria-label="Contact form">
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Name
                </label>
                <input
                  id="name"
                  name="name"
                  type="text"
                  required
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  placeholder="Your name"
                />
              </div>
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <label htmlFor="message" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Message
                </label>
                <textarea
                  id="message"
                  name="message"
                  rows={4}
                  required
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all resize-none"
                  placeholder="Your message..."
                />
              </div>
              <button
                type="submit"
                aria-label="Send contact message"
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-medium hover:shadow-lg hover:shadow-blue-500/25 hover:-translate-y-0.5 transition-all duration-300"
              >
                Send Message
              </button>
            </form>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col">
      <section className="relative overflow-hidden pt-24 pb-32 lg:pt-36 lg:pb-48" aria-label="Hero">
        <div className="absolute inset-0 bg-slate-50 dark:bg-slate-950 -z-20" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[500px] opacity-30 dark:opacity-20 pointer-events-none -z-10 bg-gradient-to-b from-blue-500/50 to-transparent blur-3xl" />
        <div className="container mx-auto px-4 md:px-8 max-w-7xl text-center">
           <h1 className="text-[clamp(3rem,2rem+2vw,4.5rem)] font-extrabold tracking-[clamp(-0.01em,-0.03em+1vw,-0.03em)] text-slate-900 dark:text-white mb-[var(--spacing-collection-small-spacing)] leading-[3.625rem]">
            Turn your messy notes <br className="hidden md:block" />
            into a <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400">structured digital book</span>
          </h1>
          <p className="text-xl md:text-2xl text-slate-600 dark:text-slate-400 max-w-3xl mx-auto mb-10 leading-[1.3]">
            Upload photos of your handwritten notes. Our AI transcribes, organizes into chapters, and gives you a clean PDF to study from.
          </p>
          <div className="flex items-center justify-center">
            <Link href="/auth?mode=signup" aria-label="Get started for free" className="w-full sm:w-auto px-8 py-4 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold text-lg shadow-xl shadow-blue-500/25 hover:shadow-blue-500/40 hover:-translate-y-1 transition-all duration-300">
              Get Started for Free
            </Link>
          </div>
        </div>
      </section>

      <section id="features" className="py-24 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800" aria-label="Features">
        <div className="container mx-auto px-4 md:px-8 max-w-7xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-slate-900 dark:text-white mb-4">From paper to PDF in minutes</h2>
            <p className="text-lg text-slate-600 dark:text-slate-400">Everything you need to digitize your study material</p>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="bg-slate-50 dark:bg-slate-800/50 p-8 rounded-3xl border border-slate-200 dark:border-slate-700">
              <div className="w-14 h-14 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-2xl flex items-center justify-center mb-6 shadow-sm">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3">Bulk Upload</h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Snap photos of your entire notebook and upload them all at once. We handle the heavy lifting.
              </p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/50 p-8 rounded-3xl border border-slate-200 dark:border-slate-700">
              <div className="w-14 h-14 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-2xl flex items-center justify-center mb-6 shadow-sm">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3">AI Transcription</h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Our advanced vision models read messy handwriting and accurately convert it to structured digital text.
              </p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/50 p-8 rounded-3xl border border-slate-200 dark:border-slate-700">
              <div className="w-14 h-14 bg-purple-100 dark:bg-purple-900/50 text-purple-600 dark:text-purple-400 rounded-2xl flex items-center justify-center mb-6 shadow-sm">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3">Auto-Chapters</h3>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                We automatically group your notes by topic and generate chapters, creating a coherent book structure.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense>
      <HomeContent />
    </Suspense>
  );
}
