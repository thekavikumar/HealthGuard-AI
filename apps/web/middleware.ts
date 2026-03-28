import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@auth0/nextjs-auth0/edge';

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const session = await getSession(req, res);

  if (!session) {
    const loginUrl = new URL('/api/auth/login', req.url);
    loginUrl.searchParams.set('returnTo', req.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return res;
}

export const config = {
  matcher: [
    '/chat/:path*',
    '/dashboard/:path*',
    '/connections/:path*',
    '/alerts/:path*',
    '/briefs/:path*',
    '/share/create',
    '/audit/:path*',
    '/api/proxy/:path*',
  ],
};
