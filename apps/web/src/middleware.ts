import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const host = request.headers.get('host') || '';
  const pathname = request.nextUrl.pathname;

  // In local development or preview testing on IP, bypass domain-based routing
  if (
    host.includes('localhost') ||
    host.includes('127.0.0.1') ||
    process.env.NODE_ENV !== 'production'
  ) {
    return NextResponse.next();
  }

  // Handle dedicated public QR menu subdomain: menu.ordino.autonextechnologies.in
  if (host.startsWith('menu.')) {
    // Allow customer dining table session paths and static assets
    if (
      pathname.startsWith('/t/') ||
      pathname.startsWith('/_next') ||
      pathname.startsWith('/branding') ||
      pathname.startsWith('/uploads') ||
      pathname === '/favicon.ico' ||
      pathname === '/manifest.json' ||
      pathname === '/privacy' ||
      pathname === '/terms'
    ) {
      return NextResponse.next();
    }

    // If an operator visits root or dashboard on the menu subdomain, redirect to main portal
    const targetUrl = request.nextUrl.clone();
    targetUrl.host = host.replace(/^menu\./, '');
    return NextResponse.redirect(targetUrl, 308);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};

