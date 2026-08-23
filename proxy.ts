import { NextRequest, NextResponse } from 'next/server';
import { decrypt } from '@/src/lib/session';

// 1. Specify protected and public routes
const protectedRoutes = ['/dashboard', '/books', '/onboarding'];
const publicRoutes = ['/auth', '/'];

export async function proxy(req: NextRequest) {
  // 2. Check if the current route is protected or public
  const path = req.nextUrl.pathname;
  const isProtectedRoute = protectedRoutes.some((route) => path.startsWith(route));
  const isPublicRoute = publicRoutes.includes(path);

  // 3. Decrypt the session from the cookie
  const sessionCookie = req.cookies.get('session')?.value;
  const session = await decrypt(sessionCookie);

  // 4. Redirect to /auth if the user is not authenticated
  if (isProtectedRoute && !session?.userId) {
    return NextResponse.redirect(new URL('/auth', req.nextUrl));
  }

  // 5. Redirect to /dashboard if the user is authenticated
  if (isPublicRoute && session?.userId) {
    if (path !== '/') {
      return NextResponse.redirect(new URL('/dashboard', req.nextUrl));
    }
  }

  return NextResponse.next();
}

// Routes Middleware should not run on
export const config = {
  matcher: ['/((?!api|_next/static|_next/image|.*\\.png$|.*\\.svg$|favicon.ico).*)'],
};
