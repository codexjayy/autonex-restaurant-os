'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  Select,
} from '@autonex/ui';
import { updateOutletSchema, updateTenantSchema } from '@autonex/validation';
import { ArrowLeft, ArrowRight, CheckCircle2, Store, UtensilsCrossed } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  ApiError,
  getCurrentTenant,
  getUsersMe,
  getWorkspaceOverview,
  listOutlets,
  updateCurrentTenant,
  updateOutlet,
  WorkspaceOverviewResponse,
} from '@/lib/api-client';

const STEPS = [
  { id: 1, title: 'Restaurant & Brand' },
  { id: 2, title: 'Outlet & GST Setup' },
  { id: 3, title: 'Review & Finish' },
] as const;

export default function OnboardingWizardPage() {
  const router = useRouter();
  const [step, setStep] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  // Step 1: Restaurant & Brand
  const [restaurantName, setRestaurantName] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [locale, setLocale] = useState('en-IN');
  const [defaultTimezone, setDefaultTimezone] = useState('Asia/Kolkata');
  const [logoUrl, setLogoUrl] = useState('');

  // Step 2: Outlet & GST
  const [outletName, setOutletName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [gstRateBps, setGstRateBps] = useState('500');
  const [taxMode, setTaxMode] = useState<'EXCLUSIVE' | 'INCLUSIVE' | 'NONE'>('EXCLUSIVE');
  const [kdsLanguage, setKdsLanguage] = useState<'en' | 'gu' | 'hi'>('en');
  const [receiptFooter, setReceiptFooter] = useState('');

  const [activeOutletId, setActiveOutletId] = useState<string>('');
  const [tenantStatus, setTenantStatus] = useState<string>('');
  const [checklist, setChecklist] = useState<WorkspaceOverviewResponse['checklist'] | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [me, tenant, outlets, overview] = await Promise.all([
        getUsersMe(),
        getCurrentTenant(),
        listOutlets(),
        getWorkspaceOverview(),
      ]);

      setRestaurantName(tenant.name);
      setTenantStatus(tenant.status);
      setCurrency(tenant.settings?.currency ?? 'INR');
      setLocale(tenant.settings?.locale ?? 'en-IN');
      setDefaultTimezone(tenant.settings?.defaultTimezone ?? 'Asia/Kolkata');
      setCompleted(Boolean(tenant.settings?.onboardingCompleted));

      const resumeStep = tenant.settings?.onboardingStep ?? 1;
      setStep(Math.min(3, Math.max(1, resumeStep)));

      const currentOutlet = outlets.find((o) => o.id === me.outletId) ?? outlets[0] ?? null;
      if (currentOutlet) {
        setActiveOutletId(currentOutlet.id);
        setLogoUrl(currentOutlet.logoUrl ?? '');
        setOutletName(currentOutlet.name ?? '');
        setContactPhone(currentOutlet.contactPhone ?? '');
        setAddress(currentOutlet.address ?? '');
        setGstin(currentOutlet.gstin ?? '');
        setGstRateBps(String(currentOutlet.gstRateBps ?? 500));
        setTaxMode(currentOutlet.taxMode ?? 'EXCLUSIVE');
        setKdsLanguage(
          (currentOutlet.settings?.kdsLanguage as 'en' | 'gu' | 'hi' | undefined) ?? 'en',
        );
        setReceiptFooter(currentOutlet.settings?.receiptFooter ?? '');
      }
      setChecklist(overview.checklist);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load onboarding details');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleSaveStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsedTenant = updateTenantSchema.safeParse({
      name: restaurantName,
      currency,
      locale,
      defaultTimezone,
      onboardingStep: 2,
    });
    if (!parsedTenant.success) {
      setError(parsedTenant.error.issues[0]?.message ?? 'Invalid restaurant settings');
      return;
    }

    const trimmedLogo = logoUrl.trim();
    if (trimmedLogo) {
      const parsedLogo = updateOutletSchema.safeParse({ logoUrl: trimmedLogo });
      if (!parsedLogo.success) {
        setError(parsedLogo.error.issues[0]?.message ?? 'Enter a valid logo URL');
        return;
      }
    }

    setSaving(true);
    try {
      await updateCurrentTenant(parsedTenant.data);
      if (trimmedLogo && activeOutletId) {
        await updateOutlet(activeOutletId, { logoUrl: trimmedLogo });
      }
      setStep(2);
      setSuccess('Step 1 saved. Continue with outlet address and GST configuration.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save Step 1');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsedOutlet = updateOutletSchema.safeParse({
      name: outletName,
      contactPhone,
      address: address.trim(),
      gstin: gstin.trim() || undefined,
      gstRateBps: Number(gstRateBps),
      taxMode,
      kdsLanguage,
      receiptFooter: receiptFooter.trim() || undefined,
    });

    if (!parsedOutlet.success) {
      setError(parsedOutlet.error.issues[0]?.message ?? 'Please check outlet & GST fields');
      return;
    }

    if (!activeOutletId) {
      setError('No active outlet found. Please create an outlet first.');
      return;
    }

    setSaving(true);
    try {
      await updateOutlet(activeOutletId, parsedOutlet.data);
      await updateCurrentTenant({ onboardingStep: 3 });
      const overview = await getWorkspaceOverview();
      setChecklist(overview.checklist);
      setStep(3);
      setSuccess('Step 2 saved. Review your setup and complete onboarding.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save outlet details');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      await updateCurrentTenant({ onboardingCompleted: true, onboardingStep: 3 });
      setCompleted(true);
      setSuccess('Restaurant onboarding complete! Redirecting to your dashboard...');
      setTimeout(() => {
        router.push('/dashboard');
      }, 900);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete onboarding');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell
      title="Restaurant Setup Wizard"
      subtitle="Configure your restaurant identity, outlet address, and GST billing defaults."
      onOutletChanged={() => void loadState()}
    >
      <div className="mx-auto max-w-3xl space-y-6 pb-12">
        {/* Branded Onboarding Header */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card px-6 py-5 text-center shadow-sm">
          <BrandLogo
            variant="light-background"
            className="h-16 w-auto max-w-[160px] object-contain dark:hidden"
            alt="ORDINO — Powered by AutoNex Technologies"
          />
          <BrandLogo
            variant="dark-background"
            className="hidden h-16 w-auto max-w-[160px] object-contain dark:block"
            alt="ORDINO — Powered by AutoNex Technologies"
          />
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            Complete your restaurant profile, outlet details, and GST setup to launch ORDINO.
          </p>
        </div>

        {/* Progress Stepper */}
        <div className="grid grid-cols-3 gap-3">
          {STEPS.map((s) => {
            const isCurrent = step === s.id;
            const isDone = completed || step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => !loading && setStep(s.id)}
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-3 text-left text-xs font-semibold transition ${
                  isCurrent
                    ? 'border-primary bg-primary/10 text-primary'
                    : isDone
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-border bg-card text-muted-foreground'
                }`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-bold">
                  {isDone ? <CheckCircle2 className="h-4 w-4" /> : s.id}
                </span>
                <span className="truncate">{s.title}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {success && (
          <Alert variant="success">
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        )}

        {completed && (
          <Card className="border-emerald-200 bg-emerald-50/70">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                Initial restaurant onboarding is complete. You can update settings anytime.
              </div>
              <Link href="/dashboard">
                <Button size="sm" variant="outline">
                  Go to Dashboard
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {loading ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
              <BrandLogo
                variant="icon-only"
                className="h-10 w-auto animate-pulse object-contain"
                alt="ORDINO"
              />
              <span>Loading your restaurant setup...</span>
            </CardContent>
          </Card>
        ) : step === 1 ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Store className="h-5 w-5 text-primary" />
                Step 1: Restaurant & Brand Identity
              </CardTitle>
              <CardDescription>
                Verify your brand name, regional defaults, and optional restaurant logo URL.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveStep1} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="onb-restaurant-name">Restaurant Name</Label>
                  <Input
                    id="onb-restaurant-name"
                    value={restaurantName}
                    onChange={(e) => setRestaurantName(e.target.value)}
                    required
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-currency">Currency</Label>
                    <Input
                      id="onb-currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-locale">Locale</Label>
                    <Input
                      id="onb-locale"
                      value={locale}
                      onChange={(e) => setLocale(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-timezone">Timezone</Label>
                    <Input
                      id="onb-timezone"
                      value={defaultTimezone}
                      onChange={(e) => setDefaultTimezone(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-logo">Restaurant Logo URL (Optional)</Label>
                  <Input
                    id="onb-logo"
                    type="url"
                    placeholder="https://cdn.example.com/logo.png"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={saving} className="gap-2">
                    {saving ? 'Saving...' : 'Save & Continue'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : step === 2 ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UtensilsCrossed className="h-5 w-5 text-primary" />
                Step 2: Outlet Address & GST Setup
              </CardTitle>
              <CardDescription>
                Configure your branch contact details, address, and Indian GST tax mode.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveStep2} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-outlet-name">Outlet Name</Label>
                    <Input
                      id="onb-outlet-name"
                      value={outletName}
                      onChange={(e) => setOutletName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-outlet-phone">Outlet Contact Phone</Label>
                    <Input
                      id="onb-outlet-phone"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-outlet-address">Full Outlet Address</Label>
                  <Input
                    id="onb-outlet-address"
                    placeholder="Shop 4, Ground Floor, MG Road, Pune"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-gstin">GSTIN (Optional)</Label>
                    <Input
                      id="onb-gstin"
                      placeholder="24ABCDE1234F1Z5"
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-gst-rate">GST Rate</Label>
                    <Select
                      id="onb-gst-rate"
                      value={gstRateBps}
                      onChange={(e) => setGstRateBps(e.target.value)}
                    >
                      <option value="0">0% (No GST)</option>
                      <option value="500">5% (2.5% CGST + 2.5% SGST)</option>
                      <option value="1200">12% (6% CGST + 6% SGST)</option>
                      <option value="1800">18% (9% CGST + 9% SGST)</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-tax-mode">Tax Mode</Label>
                    <Select
                      id="onb-tax-mode"
                      value={taxMode}
                      onChange={(e) =>
                        setTaxMode(e.target.value as 'EXCLUSIVE' | 'INCLUSIVE' | 'NONE')
                      }
                    >
                      <option value="EXCLUSIVE">Tax Exclusive</option>
                      <option value="INCLUSIVE">Tax Inclusive</option>
                      <option value="NONE">No Tax</option>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-kds-lang">KDS Display Language</Label>
                    <Select
                      id="onb-kds-lang"
                      value={kdsLanguage}
                      onChange={(e) => setKdsLanguage(e.target.value as 'en' | 'gu' | 'hi')}
                    >
                      <option value="en">English</option>
                      <option value="hi">Hindi (हिन्दी)</option>
                      <option value="gu">Gujarati (ગુજરાતી)</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-footer">Receipt Footer Note (Optional)</Label>
                    <Input
                      id="onb-footer"
                      placeholder="Thank you for dining with us!"
                      value={receiptFooter}
                      onChange={(e) => setReceiptFooter(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(1)}
                    className="gap-2"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>
                  <Button type="submit" disabled={saving} className="gap-2">
                    {saving ? 'Saving...' : 'Save & Review'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Step 3: Review & Complete Setup</CardTitle>
              <CardDescription>
                Confirm your restaurant and outlet profile before continuing to your dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 rounded-xl border border-border bg-secondary/30 p-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">Restaurant</p>
                  <p className="font-semibold text-foreground">{restaurantName}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Primary Outlet</p>
                  <p className="font-semibold text-foreground">{outletName}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Contact Phone</p>
                  <p className="font-medium text-foreground">{contactPhone}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">GST Configuration</p>
                  <p className="font-medium text-foreground">
                    {(Number(gstRateBps) / 100).toFixed(0)}% ({taxMode}){gstin ? ` • ${gstin}` : ''}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground">Address</p>
                  <p className="font-medium text-foreground">{address || '—'}</p>
                </div>
              </div>

              {checklist && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant={checklist.steps.profileComplete ? 'success' : 'warning'}>
                    {checklist.steps.profileComplete ? 'Profile Complete' : 'Profile Incomplete'}
                  </Badge>
                  <Badge variant={checklist.steps.adminApproved ? 'success' : 'secondary'}>
                    Status: {tenantStatus || 'PENDING_APPROVAL'}
                  </Badge>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(2)}
                  className="gap-2"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button type="button" onClick={handleComplete} disabled={saving} className="gap-2">
                  <CheckCircle2 className="h-4 w-4" />
                  {saving ? 'Completing...' : 'Complete Onboarding'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardShell>
  );
}
