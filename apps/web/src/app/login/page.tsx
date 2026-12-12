'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@autonex/ui';
import { loginSchema, staffPinLoginSchema } from '@autonex/validation';
import { ApiError, apiRequest, setStoredSession } from '@/lib/api-client';
import { resolvePostLoginRedirect } from '@/lib/role-routing';
import { BrandLogo } from '@/components/brand-logo';

interface PasswordLoginResponse {
  accessToken: string;
  user: {
    id: string;
    name: string;
    email?: string | null;
    phone: string;
    role: string;
    isSuperAdmin?: boolean;
    tenantId?: string;
    outletId?: string;
    tenantStatus?: string;
  };
}

interface PinLoginResponse {
  accessToken: string;
  membership: {
    id: string;
    tenantId: string;
    outletId: string;
    outletName: string;
    role: string;
    userName: string;
  };
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'password' | 'pin'>('password');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [outletId, setOutletId] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    const params = new URLSearchParams(window.location.search);
    const sensitiveKeys = [
      'username',
      'password',
      'pin',
      'staffPin',
      'token',
      'identifier',
      'phone',
      'outletId',
    ];
    let removed = false;
    for (const key of sensitiveKeys) {
      if (params.has(key)) {
        params.delete(key);
        removed = true;
      }
    }
    if (removed) {
      const nextSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState(null, '', cleanUrl);
    }
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<PasswordLoginResponse>('/auth/login', {
        method: 'POST',
        auth: false,
        body: JSON.stringify(parsed.data),
      });

      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const requestedReturnUrl =
        params?.get('next') ?? params?.get('returnUrl') ?? params?.get('redirect') ?? null;

      if (res.user.isSuperAdmin || res.user.role === 'SUPER_ADMIN') {
        setStoredSession(
          {
            accessToken: res.accessToken,
            user: res.user,
          },
          'super-admin',
        );
        router.push(
          resolvePostLoginRedirect({
            role: res.user.role,
            isSuperAdmin: true,
            returnUrl: requestedReturnUrl,
          }),
        );
      } else {
        setStoredSession(
          {
            accessToken: res.accessToken,
            user: res.user,
          },
          'tenant',
        );
        router.push(
          resolvePostLoginRedirect({
            role: res.user.role,
            returnUrl: requestedReturnUrl,
          }),
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = staffPinLoginSchema.safeParse({ outletId, phone, pin });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<PinLoginResponse>('/auth/staff-pin', {
        method: 'POST',
        auth: false,
        body: JSON.stringify(parsed.data),
      });

      setStoredSession({
        accessToken: res.accessToken,
        user: {
          id: res.membership.id,
          name: res.membership.userName,
          email: null,
          phone,
          role: res.membership.role,
          tenantId: res.membership.tenantId,
          outletId: res.membership.outletId,
        },
      });
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const requestedReturnUrl =
        params?.get('next') ?? params?.get('returnUrl') ?? params?.get('redirect') ?? null;
      router.push(
        resolvePostLoginRedirect({
          role: res.membership.role,
          returnUrl: requestedReturnUrl,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in with PIN');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="flex items-center justify-center mb-2">
            <BrandLogo
              variant="primary-horizontal"
              className="h-12 w-auto max-w-[220px] object-contain dark:hidden"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
            <BrandLogo
              variant="dark-background"
              className="hidden h-12 w-auto max-w-[220px] object-contain dark:block"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
          </div>
          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest mb-2">
            Powered by AutoNex Technologies
          </p>
          <Badge variant="outline" className="text-xs font-medium">
            Dine-In Restaurant OS
          </Badge>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-foreground">
            Sign in to ORDINO
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Access your restaurant workspace, POS, and kitchen operations.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary p-1">
              <button
                type="button"
                data-testid="tab-password-login"
                onClick={() => {
                  setMode('password');
                  setError(null);
                  setFieldErrors({});
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'password'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Owner / Manager
              </button>
              <button
                type="button"
                data-testid="tab-pin-login"
                onClick={() => {
                  setMode('pin');
                  setError(null);
                  setFieldErrors({});
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'pin'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Staff PIN
              </button>
            </div>
            <CardTitle className="pt-3 text-base">
              {mode === 'password' ? 'Owner & Manager Sign In' : 'Staff PIN Sign In'}
            </CardTitle>
            <CardDescription>
              {mode === 'password'
                ? 'Sign in with your registered email or phone number.'
                : 'Quick sign in for Cashiers, Waiters, and Kitchen staff.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive" data-testid="login-error">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {mode === 'password' ? (
              <form
                method="post"
                onSubmit={handlePasswordSubmit}
                className="space-y-4"
                noValidate
                autoComplete="on"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="login-identifier">Email or Phone</Label>
                  <Input
                    id="login-identifier"
                    name="username"
                    data-testid="login-identifier"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Email address or 10-digit mobile"
                    autoComplete="username"
                  />
                  {fieldErrors.identifier && (
                    <p className="text-xs text-destructive">{fieldErrors.identifier}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="login-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="login-password"
                      name="password"
                      data-testid="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p className="text-xs text-destructive">{fieldErrors.password}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  data-testid="login-submit"
                  disabled={loading}
                  className="w-full"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                </Button>
              </form>
            ) : (
              <form
                method="post"
                onSubmit={handlePinSubmit}
                className="space-y-4"
                noValidate
                autoComplete="off"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="pin-outlet-id">Outlet ID</Label>
                  <Input
                    id="pin-outlet-id"
                    name="outletId"
                    data-testid="pin-outlet-id"
                    autoComplete="off"
                    value={outletId}
                    onChange={(e) => setOutletId(e.target.value)}
                    placeholder="Outlet identifier"
                  />
                  {fieldErrors.outletId && (
                    <p className="text-xs text-destructive">{fieldErrors.outletId}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pin-phone">Phone Number</Label>
                  <Input
                    id="pin-phone"
                    name="staffPhone"
                    data-testid="pin-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Registered mobile number"
                  />
                  {fieldErrors.phone && (
                    <p className="text-xs text-destructive">{fieldErrors.phone}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pin-code">4–6 Digit PIN</Label>
                  <Input
                    id="pin-code"
                    name="staffPin"
                    data-testid="pin-code"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    data-lpignore="true"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Enter 4–6 digit counter PIN"
                  />
                  {fieldErrors.pin && <p className="text-xs text-destructive">{fieldErrors.pin}</p>}
                </div>

                <Button
                  type="submit"
                  data-testid="pin-submit"
                  disabled={loading}
                  className="w-full"
                >
                  {loading ? 'Verifying PIN...' : 'Sign In with PIN'}
                </Button>
              </form>
            )}

            <p className="pt-2 text-center text-xs text-muted-foreground">
              New restaurant on ORDINO?{' '}
              <Link href="/register" className="font-semibold text-primary hover:underline">
                Register your restaurant
              </Link>
            </p>
          </CardContent>
        </Card>

        <footer className="pt-4 text-center text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} ORDINO — Powered by AutoNex Technologies.</p>
          <div className="mt-2 flex items-center justify-center gap-4">
            <Link href="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <span>•</span>
            <Link href="/terms" className="hover:underline">
              Terms of Service
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
