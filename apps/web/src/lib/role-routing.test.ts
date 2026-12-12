import assert from 'node:assert/strict';
import test from 'node:test';
import { StaffRole } from '@autonex/shared';
import {
  getDefaultRouteForRole,
  isRouteAllowedForRole,
  resolvePostLoginRedirect,
} from './role-routing';

test('getDefaultRouteForRole maps each V1 role to its operational landing route', () => {
  assert.equal(getDefaultRouteForRole(StaffRole.OWNER), '/dashboard');
  assert.equal(getDefaultRouteForRole(StaffRole.MANAGER), '/dashboard');
  assert.equal(getDefaultRouteForRole(StaffRole.CASHIER), '/dashboard');
  assert.equal(getDefaultRouteForRole(StaffRole.KITCHEN), '/dashboard/kds');
  assert.equal(getDefaultRouteForRole(StaffRole.WAITER), '/dashboard/floor');
  assert.equal(getDefaultRouteForRole('SUPER_ADMIN', true), '/super-admin/dashboard');
});

test('resolvePostLoginRedirect preserves safe authorized return URLs', () => {
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.KITCHEN, returnUrl: '/dashboard/menu' }),
    '/dashboard/menu',
  );
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.WAITER, returnUrl: '/dashboard/waiter?table=T4' }),
    '/dashboard/waiter?table=T4',
  );
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.OWNER, returnUrl: '/dashboard/reports' }),
    '/dashboard/reports',
  );
});

test('resolvePostLoginRedirect rejects external URLs, redirect loops, and unauthorized routes', () => {
  // Open redirect protection
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.OWNER, returnUrl: 'https://evil.example/phish' }),
    '/dashboard',
  );
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.OWNER, returnUrl: '//evil.example/phish' }),
    '/dashboard',
  );

  // Redirect loop prevention
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.KITCHEN, returnUrl: '/login' }),
    '/dashboard/kds',
  );

  // Role authorization enforcement
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.KITCHEN, returnUrl: '/dashboard/billing' }),
    '/dashboard/kds',
  );
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.WAITER, returnUrl: '/dashboard/settings' }),
    '/dashboard/floor',
  );
  assert.equal(
    resolvePostLoginRedirect({ role: StaffRole.CASHIER, returnUrl: '/dashboard/reports' }),
    '/dashboard',
  );
  assert.equal(isRouteAllowedForRole('/dashboard/menu', StaffRole.KITCHEN), true);
  assert.equal(isRouteAllowedForRole('/dashboard/billing', StaffRole.KITCHEN), false);
});
