import type { Metadata } from 'next';
import OnboardingClient from './onboarding-client';

export const metadata: Metadata = {
  title: 'Welcome',
  description:
    'A quick tour of NotesToBook — turn your handwritten notes into digital books you can revise anywhere.',
};

export default function OnboardingPage() {
  return <OnboardingClient />;
}
