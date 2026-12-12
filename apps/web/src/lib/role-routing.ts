import { StaffRole } from '@autonex/shared';

const ROLE_ALLOWED_PREFIXES: Record<string, string[]> = {
  [StaffRole.OWNER]: ['/dashboard'],
  [StaffRole.MANAGER]: ['/dashboard'],
  [StaffRole.CASHIER]: [
    '/dashboard',
    '/dashboard/floor',
    '/dashboard/tables',
    '/dashboard/waiter',
    '/dashboard/kds',
    '/dashboard/billing',
    '/dashboard/menu',
  ],
  [StaffRole.WAITER]: ['/dashboard/floor', '/dashboard/waiter', '/dashboard/kds'],
  [StaffRole.KITCHEN]: ['/dashboard/kds', '/dashboard/menu'],
};

const AUTH_LOOP_PATHS = new Set(['/login', '/register', '/invite', '/super-admin/login']);

export function getDefaultRouteForRole(role?: string | null, isSuperAdmin = false): string {
  if (isSuperAdmin || role === 'SUPER_ADMIN') {
    return '/super-admin/dashboard';
  }
  switch (role) {
    case StaffRole.KITCHEN:
      return '/dashboard/kds';
    case StaffRole.WAITER:
      return '/dashboard/floor';
    case StaffRole.OWNER:
    case StaffRole.MANAGER:
    case StaffRole.CASHIER:
    default:
      return '/dashboard';
  }
}

export function isRouteAllowedForRole(pathname: string, role?: string | null): boolean {
  if (!role) return false;
  if (role === StaffRole.OWNER || role === StaffRole.MANAGER) {
    return pathname === '/dashboard' || pathname.startsWith('/dashboard/');
  }
  const allowed = ROLE_ALLOWED_PREFIXES[role] ?? [];
  return allowed.some((prefix) =>
    prefix === '/dashboard'
      ? pathname === '/dashboard'
      : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function resolvePostLoginRedirect(opts: {
  role?: string | null;
  isSuperAdmin?: boolean;
  returnUrl?: string | null;
}): string {
  const fallback = getDefaultRouteForRole(opts.role, Boolean(opts.isSuperAdmin));
  const raw = opts.returnUrl?.trim();
  if (!raw) return fallback;

  // Reject protocol-relative URLs, external origins, or non-root paths
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return fallback;
  }

  const pathname = raw.split('?')[0]?.split('#')[0] ?? '';
  if (!pathname || AUTH_LOOP_PATHS.has(pathname)) {
    return fallback;
  }

  if (opts.isSuperAdmin || opts.role === 'SUPER_ADMIN') {
    return pathname.startsWith('/super-admin') ? raw : fallback;
  }

  if (!isRouteAllowedForRole(pathname, opts.role)) {
    return fallback;
  }

  return raw;
}
