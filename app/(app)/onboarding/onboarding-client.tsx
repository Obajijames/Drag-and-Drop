'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const STEPS = [
  { id: 'meet', label: 'Meet NotesToBook' },
  { id: 'how', label: 'How it works' },
  { id: 'yours', label: 'Make it yours' },
];

const GOALS = [
  {
    id: 'study',
    title: 'Study smarter',
    description: 'Handwritten notes → digital books you can revise anywhere.',
  },
  {
    id: 'organize',
    title: 'Organize everything',
    description: 'One searchable, chaptered home for all your notes.',
  },
  {
    id: 'share',
    title: 'Share with others',
    description: 'Export clean, presentable PDFs in a tap.',
  },
];

const PIPELINE = [
  {
    title: 'Snap your notes',
    description: 'Photo or scan — just upload.',
  },
  {
    title: 'AI reads your handwriting',
    description: 'Even messy handwriting becomes clean text.',
  },
  {
    title: 'Get a study-ready book',
    description: 'Auto-chaptered and ready to export as PDF.',
  },
];

export default function OnboardingClient() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<string | null>(null);
  const goalRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const initialRender = useRef(true);

  useEffect(() => {
    if (initialRender.current) {
      initialRender.current = false;
      return;
    }
    document.getElementById('onboarding-step-heading')?.focus();
  }, [step]);

  const goNext = () => {
    if (step === STEPS.length - 1) {
      router.push('/dashboard?celebrated=1');
      return;
    }
    setStep((s) => s + 1);
  };

  const goBack = () => {
    if (step === 0) {
      router.push('/dashboard');
      return;
    }
    setStep((s) => s - 1);
  };

  const handleGoalKeyDown = (event: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = GOALS.findIndex((g) => g.id === goal);
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % GOALS.length;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        nextIndex = currentIndex === -1 ? GOALS.length - 1 : (currentIndex - 1 + GOALS.length) % GOALS.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      default:
        nextIndex = GOALS.length - 1;
    }
    setGoal(GOALS[nextIndex].id);
    goalRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-16">
      <div className="mb-10">
        <div className="flex items-center justify-between mb-3" aria-label="Onboarding steps">
          {STEPS.map((s, i) => (
            <div key={s.id} className="flex items-center flex-1 last:flex-none">
              <button
                type="button"
                onClick={() => setStep(i)}
                disabled={i > step}
                aria-label={`Go to step ${i + 1}: ${s.label}`}
                aria-current={i === step ? 'step' : undefined}
                className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold shrink-0 transition-colors ${
                  i <= step
                    ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-slate-900'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 cursor-default'
                }`}
              >
                {i + 1}
              </button>
              {i < STEPS.length - 1 && (
                <div
                  className={`h-1 flex-1 mx-2 rounded-full ${
                    i < step
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600'
                      : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
              )}
            </div>
          ))}
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 text-center">
          Step {step + 1} of {STEPS.length} &middot; {STEPS[step].label}
        </p>
      </div>

      <div className="bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl p-8 sm:p-10 rounded-3xl border border-slate-200/50 dark:border-slate-800/50 shadow-[var(--effect-soft-shadow)]">
        {step === 0 && (
          <div>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-blue-500/30 mb-6" aria-hidden="true">
              N
            </div>
            <h1 id="onboarding-step-heading" tabIndex={-1} className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white focus:outline-none">
              Turn your notes into a book
            </h1>
            <p className="mt-4 text-base text-slate-500 dark:text-slate-400 leading-relaxed">
              Upload photos of your handwriting. Get a chaptered, exportable study guide.
            </p>
            <ul className="mt-6 space-y-3" aria-label="Key features">
              {[
                'Snap or upload your notes',
                'AI transcribes and organizes everything',
                'Export a neat, study-ready PDF',
              ].map((item) => (
                <li key={item} className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-300">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5 text-blue-500 dark:text-blue-400 shrink-0" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        {step === 1 && (
          <div>
            <h1 id="onboarding-step-heading" tabIndex={-1} className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white focus:outline-none">
              How it works
            </h1>
            <p className="mt-4 text-base text-slate-500 dark:text-slate-400 leading-relaxed">
              Paper → PDF in three steps.
            </p>
            <div className="mt-6 space-y-4" role="list" aria-label="How it works steps">
              {PIPELINE.map((p, i) => (
                <div
                  key={p.title}
                  className="flex items-start gap-4 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50"
                  role="listitem"
                >
                  <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-sm shrink-0 shadow-md shadow-blue-500/20" aria-hidden="true">
                    {i + 1}
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{p.title}</p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{p.description}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/50 text-sm text-slate-700 dark:text-slate-300">
              <span className="font-bold text-blue-600 dark:text-blue-400">Tip: </span>
              Flat, well-lit photos work best.
            </div>
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              First book done in minutes.
            </p>
          </div>
        )}

        {step === 2 && (
          <div>
            <h1 id="onboarding-step-heading" tabIndex={-1} className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white focus:outline-none">
              Make it yours
            </h1>
            <p className="mt-4 text-base text-slate-500 dark:text-slate-400 leading-relaxed">
              Pick a main goal (optional) — you can change it later.
            </p>
            <div
              className="mt-6 space-y-3"
              role="radiogroup"
              aria-label="Select your goal"
              onKeyDown={handleGoalKeyDown}
            >
              {GOALS.map((g, i) => (
                <button
                  key={g.id}
                  ref={(el) => {
                    goalRefs.current[i] = el;
                  }}
                  type="button"
                  onClick={() => setGoal(g.id)}
                  tabIndex={goal === g.id || (goal === null && i === 0) ? 0 : -1}
                  className={`w-full text-left p-5 rounded-2xl border-2 transition-all ${
                    goal === g.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-700'
                  }`}
                  role="radio"
                  aria-checked={goal === g.id}
                  aria-label={`${g.title}: ${g.description}`}
                >
                  <span className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white">{g.title}</span>
                    {goal === g.id && (
                      <span className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center text-white">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-3 h-3" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">{g.description}</span>
                </button>
              ))}
            </div>
            <div className="mt-6 flex items-center gap-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 text-sm text-slate-600 dark:text-slate-400">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 text-blue-500 dark:text-blue-400 shrink-0" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
              </svg>
              <span>
                You can change your main goal anytime from Settings.
              </span>
            </div>
          </div>
        )}

        <div className="mt-10 flex items-center justify-between">
          {step > 0 && (
            <button
              type="button"
              onClick={goBack}
              className="text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
              aria-label="Go back to previous step"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={goNext}
            className="ml-auto px-6 py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 transition-all duration-200"
          >
            {step === STEPS.length - 1 ? 'Finish & go to dashboard' : 'Continue'}
          </button>
        </div>

        <p className="mt-6 text-xs text-slate-600 dark:text-slate-400 text-center">
          By continuing you agree to our terms and privacy policy.
        </p>
      </div>

      {step < STEPS.length - 1 && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => router.push('/dashboard?celebrated=1')}
            className="text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            aria-label="Skip to dashboard"
          >
            Skip to dashboard
          </button>
        </div>
      )}
    </div>
  );
}
