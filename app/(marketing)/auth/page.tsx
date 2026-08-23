import type { Metadata } from 'next';
import AuthClient from './auth-client';

type Props = {
  searchParams: Promise<{ mode?: string }>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { mode } = await searchParams;
  const title =
    mode === 'signup'
      ? 'Create Account'
      : mode === 'reset'
        ? 'Reset Password'
        : 'Sign In';
  return {
    title,
    description:
      mode === 'signup'
        ? 'Create your NotesToBook account and start converting handwritten notes into digital books.'
        : mode === 'reset'
          ? 'Reset your NotesToBook password and regain access to your digital books.'
          : 'Sign in to NotesToBook to access your digital books.',
  };
}

export default function AuthPage() {
  return <AuthClient />;
}
