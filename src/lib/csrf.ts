import 'server-only';
import { cookies } from 'next/headers';
import { randomBytes, timingSafeEqual } from 'node:crypto';

const CSRF_COOKIE_NAME = 'csrf';
const CSRF_TTL_SECONDS = 60 * 60;

function safeTokenEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

// Generates a fresh token, persists it in an httpOnly cookie, and returns it so
// the form can echo it back as a hidden field. The cookie is httpOnly so page
// scripts cannot read it; the double-submit comparison happens server-side.
export async function issueCsrfToken(): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const cookieStore = await cookies();
  cookieStore.set(CSRF_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: CSRF_TTL_SECONDS,
  });
  return token;
}

// Compares the submitted token against the cookie in constant time. Both must
// be present and equal, or the request is rejected as a cross-site forgery.
export async function validateCsrfToken(
  submitted: string | null | undefined
): Promise<boolean> {
  if (!submitted) return false;
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(CSRF_COOKIE_NAME)?.value;
  if (!cookieToken) return false;
  return safeTokenEqual(cookieToken, submitted);
}

export async function clearCsrfToken(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(CSRF_COOKIE_NAME);
}
