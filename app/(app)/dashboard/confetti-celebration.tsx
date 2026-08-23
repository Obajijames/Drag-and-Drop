'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Lottie from 'lottie-react';
import confettiData from '@/public/animations/confetti.json';

export default function ConfettiCelebration() {
  const router = useRouter();
  const [show, setShow] = useState(true);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const id = window.setTimeout(() => {
        setShow(false);
        router.replace('/dashboard');
      }, 0);
      return () => window.clearTimeout(id);
    }

    const safety = window.setTimeout(() => {
      setShow(false);
      router.replace('/dashboard');
    }, 8000);
    return () => window.clearTimeout(safety);
  }, [router]);

  if (!show) return null;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none" aria-hidden="true">
      <Lottie
        animationData={confettiData}
        loop={false}
        autoplay
        className="w-full h-full"
        style={{ width: '100%', height: '100%' }}
        rendererSettings={{ preserveAspectRatio: 'xMidYMid slice' }}
        onComplete={() => {
          setShow(false);
          router.replace('/dashboard');
        }}
      />
    </div>
  );
}
