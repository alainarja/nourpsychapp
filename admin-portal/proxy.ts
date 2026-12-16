import { NextResponse, type NextRequest } from 'next/server';

// Optimistic check only: no session cookie -> go to sign-in. The real check (session in the
// database, user still an active admin) happens in requireAdmin() next to every data access.
const SESSION_COOKIE = 'st_admin_session';

export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const url = new URL('/login', request.url);
  const path = request.nextUrl.pathname + request.nextUrl.search;
  if (path !== '/') url.searchParams.set('next', path);
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except sign-in, API routes, Next.js internals and static files.
  matcher: ['/((?!login|api|_next/static|_next/image|favicon.ico|icon.png|logo.png).*)'],
};
