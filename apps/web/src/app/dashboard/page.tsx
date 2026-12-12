'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  formatInrFromPaise,
  formatTableDisplayName,
  KitchenStatus,
  KdsTicketPayload,
} from '@autonex/shared';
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
  Skeleton,
} from '@autonex/ui';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  ChefHat,
  Circle,
  Clock,
  ConciergeBell,
  Eye,
  Flame,
  IndianRupee,
  QrCode,
  ReceiptIndianRupee,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  ApiError,
  ensureFreshAccessToken,
  fetchFloorSessionTables,
  fetchKdsBoard,
  FloorSessionTableDto,
  getCurrentTenant,
  getItemPerformanceReport,
  getOwnerOverviewReport,
  getStoredSession,
  getUsersMe,
  getWorkspaceOverview,
  ItemPerformanceReportDto,
  listOutlets,
  OutletRecordDto,
  OwnerOverviewReportDto,
  setStoredSession,
  TenantCurrentDto,
  UserMeProfileDto,
  WorkspaceOverviewResponse,
} from '@/lib/api-client';
import { getDefaultRouteForRole } from '@/lib/role-routing';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  buildDailyPaymentSummary,
  getTopDishesByQuantity,
} from '@/features/reports/lib/daily-sales-helpers';

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatActivityLabel(action: string): string {
  return action
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function displayTenantStatus(status?: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'APPROVED';
    case 'TRIAL':
      return 'APPROVED (TRIAL)';
    case 'PENDING_APPROVAL':
      return 'PENDING_APPROVAL';
    case 'REJECTED':
      return 'REJECTED';
    case 'SUSPENDED':
      return 'SUSPENDED';
    case 'LOCKED':
      return 'SUSPENDED (LOCKED)';
    case 'GRACE':
      return 'APPROVED (GRACE)';
    default:
      return status ?? 'UNAVAILABLE';
  }
}

export default function DashboardOverviewPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tenant, setTenant] = useState<TenantCurrentDto | null>(null);
  const [me, setMe] = useState<UserMeProfileDto | null>(null);
  const [outlets, setOutlets] = useState<OutletRecordDto[]>([]);
  const [overview, setOverview] = useState<WorkspaceOverviewResponse | null>(null);
  const [dailyReport, setDailyReport] = useState<OwnerOverviewReportDto | null>(null);
  const [dailyItemsReport, setDailyItemsReport] = useState<ItemPerformanceReportDto | null>(null);
  const [floorTables, setFloorTables] = useState<FloorSessionTableDto[]>([]);
  const [kdsTickets, setKdsTickets] = useState<KdsTicketPayload[]>([]);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [restrictedStatus, setRestrictedStatus] = useState<'SUSPENDED' | 'REJECTED' | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        let stored = getStoredSession('tenant');
        if (!stored?.accessToken) {
          const refreshed = await ensureFreshAccessToken('tenant');
          if (!refreshed) {
            setLoading(false);
            setRefreshing(false);
            return;
          }
          stored = getStoredSession('tenant');
        }
        if (!stored?.user?.tenantId || stored.user?.isSuperAdmin) {
          setLoading(false);
          setRefreshing(false);
          return;
        }

        if (stored.user.role === 'KITCHEN' || stored.user.role === 'WAITER') {
          router.replace(getDefaultRouteForRole(stored.user.role));
          return;
        }

        if (stored.user.tenantStatus === 'SUSPENDED' || stored.user.tenantStatus === 'REJECTED') {
          setRestrictedStatus(stored.user.tenantStatus);
        }

        const canViewOwnerReports = stored.user.role === 'OWNER' || stored.user.role === 'MANAGER';
        const activeOutletFilter = stored.user.outletId || undefined;

        const [
          meRes,
          tenantRes,
          outletRes,
          overviewRes,
          dailyReportRes,
          dailyItemsRes,
          floorRes,
          kdsRes,
        ] = await Promise.allSettled([
          getUsersMe(),
          getCurrentTenant(),
          listOutlets(),
          getWorkspaceOverview(),
          canViewOwnerReports
            ? getOwnerOverviewReport({ preset: 'today', outletId: activeOutletFilter })
            : Promise.resolve(null),
          canViewOwnerReports
            ? getItemPerformanceReport({ preset: 'today', outletId: activeOutletFilter })
            : Promise.resolve(null),
          fetchFloorSessionTables(),
          fetchKdsBoard({ includeServed: false }),
        ]);

        const errors: string[] = [];
        let detectedRestricted: 'SUSPENDED' | 'REJECTED' | null = null;

        const inspectRestricted = (reason: unknown) => {
          if (reason instanceof ApiError) {
            if (reason.code === 'TENANT_SUSPENDED') detectedRestricted = 'SUSPENDED';
            else if (reason.code === 'TENANT_REJECTED') detectedRestricted = 'REJECTED';
          }
        };

        if (meRes.status === 'fulfilled') {
          setMe(meRes.value);
        } else {
          inspectRestricted(meRes.reason);
          errors.push(
            meRes.reason instanceof ApiError ? meRes.reason.message : 'Unable to load user profile',
          );
        }

        if (tenantRes.status === 'fulfilled') {
          setTenant(tenantRes.value);
          if (stored.user.tenantStatus !== tenantRes.value.status) {
            setStoredSession(
              {
                ...stored,
                user: { ...stored.user, tenantStatus: tenantRes.value.status },
                tenant: {
                  id: tenantRes.value.id,
                  name: tenantRes.value.name,
                  slug: tenantRes.value.slug,
                  status: tenantRes.value.status,
                },
              },
              'tenant',
            );
          }
        } else {
          inspectRestricted(tenantRes.reason);
          errors.push(
            tenantRes.reason instanceof ApiError
              ? tenantRes.reason.message
              : 'Unable to load restaurant account status',
          );
        }

        if (outletRes.status === 'fulfilled') {
          setOutlets(outletRes.value);
        } else {
          inspectRestricted(outletRes.reason);
          errors.push(
            outletRes.reason instanceof ApiError
              ? outletRes.reason.message
              : 'Unable to load outlets',
          );
        }

        if (overviewRes.status === 'fulfilled') {
          setOverview(overviewRes.value);
        } else if (overviewRes.reason instanceof ApiError) {
          inspectRestricted(overviewRes.reason);
          errors.push(overviewRes.reason.message);
        }

        setDailyReport(dailyReportRes.status === 'fulfilled' ? dailyReportRes.value : null);
        setDailyItemsReport(dailyItemsRes.status === 'fulfilled' ? dailyItemsRes.value : null);
        setFloorTables(floorRes.status === 'fulfilled' ? floorRes.value : []);
        if (kdsRes.status === 'fulfilled') {
          const filtered = activeOutletFilter
            ? kdsRes.value.orders.filter((o) => o.outletId === activeOutletFilter)
            : kdsRes.value.orders;
          setKdsTickets(filtered);
        } else {
          setKdsTickets([]);
        }

        if (detectedRestricted) {
          setRestrictedStatus(detectedRestricted);
        } else if (overviewRes.status === 'fulfilled' || tenantRes.status === 'fulfilled') {
          setRestrictedStatus(null);
        }

        if (errors.length > 0) {
          setError(errors[0] ?? 'Unable to load dashboard workspace');
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to load dashboard workspace');
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [router],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useRealtimeSync({
    events: [
      'order.created',
      'order.updated',
      'session.updated',
      'session.closed',
      'payment.updated',
      'menu.updated',
    ],
    onSync: () => {
      void loadData(true);
    },
    fallbackIntervalMs: 30_000,
  });

  const liveTenantStatus =
    restrictedStatus ?? overview?.tenant?.status ?? tenant?.status ?? me?.tenantStatus;

  useEffect(() => {
    if (liveTenantStatus !== 'PENDING_APPROVAL') return;
    const timer = window.setInterval(() => {
      void loadData(true);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [liveTenantStatus, loadData]);

  const activeOutlet =
    outlets.find((o) => o.id === me?.outletId) ?? outlets[0] ?? overview?.activeOutlet;
  const outletsCount = overview?.outletsCount ?? outlets.length;

  const checklist = overview?.checklist;
  const checklistItems = checklist
    ? [
        {
          label: 'Complete restaurant & outlet profile',
          done: checklist.steps.profileComplete,
          href: '/dashboard/settings',
        },
        {
          label: 'ORDINO platform approval',
          done: checklist.steps.adminApproved,
          onClick: () => setStatusModalOpen(true),
        },
        {
          label: 'Configure menu categories & dishes',
          done: checklist.steps.menuConfigured,
          href: '/dashboard/menu',
        },
        {
          label: 'Add dining floor tables',
          done: checklist.steps.tablesConfigured,
          href: '/dashboard/floor',
        },
        {
          label: 'Generate permanent table QR codes',
          done: checklist.steps.qrGenerated,
          href: '/dashboard/tables',
        },
        {
          label: 'Invite & activate floor/kitchen staff',
          done: checklist.steps.staffAdded,
          href: '/dashboard/team',
        },
      ]
    : [];

  const sub = overview?.subscription;
  const metrics = overview?.metrics;
  const recentActivity = overview?.recentActivity ?? [];
  const dailyPayments = buildDailyPaymentSummary(dailyReport);
  const topFiveDishes = getTopDishesByQuantity(dailyItemsReport, 5);
  const showDailySalesSummary =
    me?.role === 'OWNER' || me?.role === 'MANAGER' || dailyReport !== null;

  const activeFloorSessions = useMemo(
    () => floorTables.filter((t) => Boolean(t.activeSession)),
    [floorTables],
  );
  const billRequestedTablesCount = useMemo(
    () => activeFloorSessions.filter((t) => t.activeSession?.status === 'BILL_REQUESTED').length,
    [activeFloorSessions],
  );
  const liveUnpaidRunningPaise = useMemo(
    () =>
      activeFloorSessions.reduce(
        (sum, t) => sum + Math.max(0, t.activeSession?.runningTotalPaise ?? 0),
        0,
      ),
    [activeFloorSessions],
  );

  const kdsBreakdown = useMemo(() => {
    let queued = 0;
    let preparing = 0;
    let ready = 0;
    for (const t of kdsTickets) {
      if (t.kitchenStatus === KitchenStatus.NEW || t.kitchenStatus === KitchenStatus.ACKNOWLEDGED) {
        queued += 1;
      } else if (t.kitchenStatus === KitchenStatus.PREPARING) {
        preparing += 1;
      } else if (t.kitchenStatus === KitchenStatus.READY) {
        ready += 1;
      }
    }
    return { queued, preparing, ready, totalActive: queued + preparing + ready };
  }, [kdsTickets]);

  const statusBadgeVariant =
    liveTenantStatus === 'ACTIVE' || liveTenantStatus === 'TRIAL'
      ? ('success' as const)
      : liveTenantStatus === 'REJECTED' ||
          liveTenantStatus === 'SUSPENDED' ||
          liveTenantStatus === 'LOCKED'
        ? ('destructive' as const)
        : liveTenantStatus
          ? ('warning' as const)
          : ('secondary' as const);

  const totalMixPaise = Math.max(
    1,
    dailyPayments.cashPaise + dailyPayments.upiPaise + dailyPayments.cardPaise,
  );
  const cashPct = Math.round((dailyPayments.cashPaise / totalMixPaise) * 100);
  const upiPct = Math.round((dailyPayments.upiPaise / totalMixPaise) * 100);
  const cardPct = Math.max(0, 100 - cashPct - upiPct);
  const hasAnyMix = dailyPayments.cashPaise + dailyPayments.upiPaise + dailyPayments.cardPaise > 0;

  return (
    <DashboardShell
      title="Overview"
      subtitle="Real-time sales, kitchen throughput, floor occupancy, and branch readiness."
      onOutletChanged={() => void loadData(false)}
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            data-testid="overview-view-status-top"
            onClick={() => setStatusModalOpen(true)}
          >
            <Eye className="mr-1.5 h-3.5 w-3.5" />
            Account Status
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={loading || refreshing}
            onClick={() => void loadData(true)}
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      }
    >
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {liveTenantStatus === 'PENDING_APPROVAL' && (
        <div
          data-testid="pending-approval-banner"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-sm font-semibold">
                Your restaurant registration is under ORDINO verification.
              </p>
              <p className="text-xs opacity-90">
                You can configure outlets, menu items, tables, and staff while an ORDINO
                administrator reviews your account. Status updates automatically upon approval.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            data-testid="view-status-btn"
            onClick={() => setStatusModalOpen(true)}
            className="border-amber-400 bg-white text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/60 dark:text-amber-100"
          >
            <Eye className="mr-1.5 h-3.5 w-3.5" />
            View Status
          </Button>
        </div>
      )}

      {(liveTenantStatus === 'REJECTED' ||
        liveTenantStatus === 'SUSPENDED' ||
        liveTenantStatus === 'LOCKED') && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-950 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="text-sm font-semibold">
                Account Status: {displayTenantStatus(liveTenantStatus)}
              </p>
              <p className="text-xs opacity-90">
                {overview?.tenant?.rejectionReason ||
                  overview?.tenant?.suspensionReason ||
                  'Access is currently restricted by ORDINO administration.'}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            data-testid="view-status-btn"
            onClick={() => setStatusModalOpen(true)}
            className="border-rose-300 bg-white text-rose-900 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-900/60 dark:text-rose-100"
          >
            View Status
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-5">
          <Skeleton className="h-28 w-full rounded-xl" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-xl" />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-12">
            <Skeleton className="h-64 w-full rounded-xl lg:col-span-7" />
            <Skeleton className="h-64 w-full rounded-xl lg:col-span-5" />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Welcome & Operational Command Header */}
          <Card className="overflow-hidden border-border bg-card shadow-sm">
            <div className="flex flex-col justify-between gap-4 border-l-4 border-l-primary p-5 lg:flex-row lg:items-center">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    {getGreeting()}, {me?.name ?? 'Team'}
                  </span>
                  <span className="text-muted-foreground/50">•</span>
                  <span
                    className="text-xs font-semibold text-foreground"
                    data-testid="overview-active-outlet"
                  >
                    {activeOutlet?.name ?? 'Primary Branch'}
                  </span>
                  <Badge data-testid="overview-tenant-status" variant={statusBadgeVariant}>
                    {displayTenantStatus(liveTenantStatus)}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <h2
                    className="truncate text-xl font-bold tracking-tight text-foreground sm:text-2xl"
                    data-testid="overview-tenant-name"
                  >
                    {overview?.tenant?.name ?? tenant?.name ?? 'Your Restaurant'}
                  </h2>
                  {sub && (
                    <Badge variant="outline" className="text-[11px] font-medium">
                      {sub.planName}
                      {sub.daysRemaining !== null ? ` • ${sub.daysRemaining}d left` : ''}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {outletsCount} outlet{outletsCount === 1 ? '' : 's'} active • Role:{' '}
                  <span className="font-semibold text-foreground">{me?.role ?? 'OWNER'}</span> (
                  {me?.permissions?.length ?? 0} permissions)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" asChild>
                  <Link href="/dashboard/floor">
                    <Building2 className="mr-1.5 h-3.5 w-3.5" />
                    Dining Floor
                  </Link>
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/dashboard/waiter">
                    <ConciergeBell className="mr-1.5 h-3.5 w-3.5" />
                    Waiter
                  </Link>
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/dashboard/kds">
                    <ChefHat className="mr-1.5 h-3.5 w-3.5" />
                    Kitchen KDS
                  </Link>
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/dashboard/billing">
                    <ReceiptIndianRupee className="mr-1.5 h-3.5 w-3.5" />
                    Billing
                  </Link>
                </Button>
              </div>
            </div>
          </Card>

          {/* Primary KPI Strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <Card className="border-border bg-card shadow-sm transition-shadow hover:shadow-md">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                  Today&apos;s Revenue
                </CardDescription>
                <span className="rounded-md bg-emerald-500/10 p-1.5 text-emerald-600 dark:text-emerald-400">
                  <IndianRupee className="h-3.5 w-3.5" />
                </span>
              </CardHeader>
              <CardContent>
                <div
                  className="text-2xl font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400"
                  data-testid="kpi-revenue-today"
                >
                  {formatInrFromPaise(metrics?.revenueTodayPaise ?? 0)}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{metrics?.sessionsTodayCount ?? 0} sessions</span>
                  <Link
                    href="/dashboard/billing"
                    className="font-semibold text-primary hover:underline"
                  >
                    Billing
                  </Link>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-card shadow-sm transition-shadow hover:shadow-md">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                  Today&apos;s Orders
                </CardDescription>
                <span className="rounded-md bg-primary/10 p-1.5 text-primary">
                  <ShoppingBag className="h-3.5 w-3.5" />
                </span>
              </CardHeader>
              <CardContent>
                <div
                  className="text-2xl font-bold tracking-tight text-foreground tabular-nums"
                  data-testid="kpi-orders-today"
                >
                  {metrics?.ordersTodayCount ?? 0}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{metrics?.activeKitchenOrdersCount ?? 0} active in kitchen</span>
                  <Link
                    href="/dashboard/kds"
                    className="font-semibold text-primary hover:underline"
                  >
                    KDS
                  </Link>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-card shadow-sm transition-shadow hover:shadow-md">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                  Floor Occupancy
                </CardDescription>
                <span className="rounded-md bg-sky-500/10 p-1.5 text-sky-600 dark:text-sky-400">
                  <Building2 className="h-3.5 w-3.5" />
                </span>
              </CardHeader>
              <CardContent>
                <div
                  className="text-2xl font-bold tracking-tight text-foreground tabular-nums"
                  data-testid="kpi-tables-count"
                >
                  {metrics?.totalTables ?? 0}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {metrics?.occupiedTables ?? 0} busy • {metrics?.activeQrCount ?? 0} QR
                  </span>
                  <Link
                    href="/dashboard/tables"
                    className="font-semibold text-primary hover:underline"
                  >
                    Tables
                  </Link>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-card shadow-sm transition-shadow hover:shadow-md">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                  Menu Catalogue
                </CardDescription>
                <span className="rounded-md bg-primary/10 p-1.5 text-primary">
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                </span>
              </CardHeader>
              <CardContent>
                <div
                  className="text-2xl font-bold tracking-tight text-foreground tabular-nums"
                  data-testid="kpi-menu-count"
                >
                  {metrics?.menuItemsCount ?? 0}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{metrics?.categoriesCount ?? 0} categories</span>
                  <Link
                    href="/dashboard/menu"
                    className="font-semibold text-primary hover:underline"
                  >
                    Menu
                  </Link>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-card shadow-sm transition-shadow hover:shadow-md sm:col-span-2 lg:col-span-1">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <CardDescription className="text-[11px] font-semibold uppercase tracking-wider">
                  Active Team
                </CardDescription>
                <span className="rounded-md bg-secondary p-1.5 text-foreground">
                  <Users className="h-3.5 w-3.5" />
                </span>
              </CardHeader>
              <CardContent>
                <div
                  className="text-2xl font-bold tracking-tight text-foreground tabular-nums"
                  data-testid="kpi-staff-count"
                >
                  {metrics?.staffCount ?? 1}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{metrics?.pendingInvitationsCount ?? 0} pending invite(s)</span>
                  <Link
                    href="/dashboard/team"
                    className="font-semibold text-primary hover:underline"
                  >
                    Team
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Financials + Live Floor & Kitchen Status */}
          <div className="grid gap-5 lg:grid-cols-12">
            {showDailySalesSummary ? (
              <Card
                className="border-border bg-card shadow-sm lg:col-span-7"
                data-testid="owner-daily-sales-section"
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base font-semibold">
                        <BarChart3 className="h-4 w-4 text-primary" />
                        Today&apos;s Sales &amp; Payment Mix
                      </CardTitle>
                      <CardDescription>
                        Collected tender breakdown for {activeOutlet?.name ?? 'current outlet'}.
                      </CardDescription>
                    </div>
                    <Button size="sm" variant="outline" asChild>
                      <Link href="/dashboard/reports">
                        Full Reports <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                        Daily Net Sales
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {dailyReport?.totalOrdersCount ?? 0} bill(s) • Collected{' '}
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatInrFromPaise(dailyPayments.totalCollectedPaise)}
                        </span>
                      </div>
                    </div>
                    <div
                      className="text-2xl font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400"
                      data-testid="daily-sales-total"
                    >
                      {formatInrFromPaise(dailyReport?.netSalesPaise ?? 0)}
                    </div>
                  </div>

                  {/* Proportional Payment Breakdown Bar (real values only) */}
                  <div className="space-y-2">
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                      {hasAnyMix ? (
                        <>
                          {cashPct > 0 && (
                            <div
                              className="bg-emerald-500 transition-all"
                              style={{ width: `${cashPct}%` }}
                              title={`Cash: ${cashPct}%`}
                            />
                          )}
                          {upiPct > 0 && (
                            <div
                              className="bg-primary transition-all"
                              style={{ width: `${upiPct}%` }}
                              title={`UPI: ${upiPct}%`}
                            />
                          )}
                          {cardPct > 0 && (
                            <div
                              className="bg-sky-600 transition-all"
                              style={{ width: `${cardPct}%` }}
                              title={`Card: ${cardPct}%`}
                            />
                          )}
                        </>
                      ) : (
                        <div className="w-full bg-secondary" />
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border bg-secondary/30 p-3">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <span>Cash</span>
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      </div>
                      <div
                        className="mt-1 text-base font-bold text-foreground tabular-nums"
                        data-testid="daily-sales-cash"
                      >
                        {formatInrFromPaise(dailyPayments.cashPaise)}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-secondary/30 p-3">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <span>UPI</span>
                        <span className="h-2 w-2 rounded-full bg-primary" />
                      </div>
                      <div
                        className="mt-1 text-base font-bold text-foreground tabular-nums"
                        data-testid="daily-sales-upi"
                      >
                        {formatInrFromPaise(dailyPayments.upiPaise)}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-secondary/30 p-3">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <span>Card</span>
                        <span className="h-2 w-2 rounded-full bg-sky-600" />
                      </div>
                      <div
                        className="mt-1 text-base font-bold text-foreground tabular-nums"
                        data-testid="daily-sales-card"
                      >
                        {formatInrFromPaise(dailyPayments.cardPaise)}
                      </div>
                    </div>
                  </div>

                  {(dailyPayments.hasPartialPayments || liveUnpaidRunningPaise > 0) && (
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200"
                      data-testid="daily-sales-pending"
                    >
                      <span className="font-medium">
                        {dailyPayments.hasPartialPayments
                          ? 'Pending balance on partially paid bills'
                          : 'Unbilled / pending active floor balance'}
                      </span>
                      <span className="font-bold tabular-nums">
                        {formatInrFromPaise(
                          dailyPayments.hasPartialPayments
                            ? dailyPayments.pendingPaise
                            : liveUnpaidRunningPaise,
                        )}
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {/* Live Floor & Kitchen Throughput */}
            <Card
              className={`border-border bg-card shadow-sm ${
                showDailySalesSummary ? 'lg:col-span-5' : 'lg:col-span-12'
              }`}
              data-testid="overview-live-service-card"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base font-semibold">
                      <Flame className="h-4 w-4 text-primary" />
                      Live Floor &amp; Kitchen
                    </CardTitle>
                    <CardDescription>
                      Active dining tables and live KOT prep status.
                    </CardDescription>
                  </div>
                  <Link
                    href="/dashboard/kds"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Open KDS
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                      Queued
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                      {kdsBreakdown.queued}
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      Cooking
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                      {kdsBreakdown.preparing}
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                      Ready
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                      {kdsBreakdown.ready}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">
                      Active Dining Sessions ({activeFloorSessions.length})
                    </span>
                    {billRequestedTablesCount > 0 && (
                      <Badge variant="warning" className="text-[10px]">
                        {billRequestedTablesCount} Bill Requested
                      </Badge>
                    )}
                  </div>

                  {activeFloorSessions.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      No occupied dining tables right now.
                    </div>
                  ) : (
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {activeFloorSessions.slice(0, 4).map((t) => (
                        <Link
                          key={t.id}
                          href="/dashboard/floor"
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs transition hover:bg-secondary/40"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-semibold text-foreground">
                              {formatTableDisplayName(t.tableNumber)}
                            </span>
                            <Badge
                              variant={
                                t.activeSession?.status === 'BILL_REQUESTED' ? 'warning' : 'info'
                              }
                              className="text-[10px]"
                            >
                              {t.activeSession?.status === 'BILL_REQUESTED' ? 'Bill Req' : 'Active'}
                            </Badge>
                          </div>
                          <span className="shrink-0 font-bold text-foreground tabular-nums">
                            {formatInrFromPaise(t.activeSession?.runningTotalPaise ?? 0)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Top 5 Dishes + Recent Activity & Onboarding Readiness */}
          <div className="grid gap-5 lg:grid-cols-12">
            {showDailySalesSummary && (
              <Card className="border-border bg-card shadow-sm lg:col-span-5">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold">
                    <UtensilsCrossed className="h-4 w-4 text-primary" />
                    Top 5 Dishes Today
                  </CardTitle>
                  <CardDescription>
                    Ranked by quantity sold across settled &amp; partially paid bills.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {topFiveDishes.length === 0 ? (
                    <div
                      className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground"
                      data-testid="daily-top-dishes-empty"
                    >
                      No dishes sold yet today. Sales appear here automatically as bills are paid.
                    </div>
                  ) : (
                    <div className="space-y-3" data-testid="daily-top-dishes-list">
                      {topFiveDishes.map((dish, idx) => {
                        const maxQty = Math.max(1, topFiveDishes[0]?.quantitySold ?? 1);
                        const ratio = Math.max(8, Math.round((dish.quantitySold / maxQty) * 100));
                        return (
                          <div key={`${dish.menuItemId ?? dish.name}-${idx}`} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                                  {idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-foreground">
                                    {dish.name}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {dish.categoryName}
                                  </div>
                                </div>
                              </div>
                              <div className="shrink-0 text-right tabular-nums">
                                <div className="font-bold text-foreground">
                                  {dish.quantitySold} sold
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {formatInrFromPaise(dish.totalSalesPaise)}
                                </div>
                              </div>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                              <div
                                className="h-full rounded-full bg-primary/80"
                                style={{ width: `${ratio}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <div
              className={`space-y-5 ${showDailySalesSummary ? 'lg:col-span-7' : 'lg:col-span-12'}`}
            >
              {/* Setup & Launch Checklist (only shown until outlet setup is complete) */}
              {(!checklist || !checklist.goLiveReady) && (
                <Card className="border-border bg-card shadow-sm">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-base font-semibold">
                          <ShieldCheck className="h-4 w-4 text-primary" />
                          Launch Readiness Checklist
                        </CardTitle>
                        <CardDescription>
                          Restaurant onboarding milestones synced with live database telemetry.
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-2">
                        {checklist && (
                          <Badge variant={checklist.goLiveReady ? 'success' : 'warning'}>
                            {checklist.completedCount}/{checklist.totalCount} (
                            {checklist.progressPercent}%)
                          </Badge>
                        )}
                        <Button variant="outline" size="sm" asChild>
                          <Link href="/dashboard/onboarding">Setup Wizard</Link>
                        </Button>
                      </div>
                    </div>
                    {checklist && (
                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-300"
                          style={{ width: `${checklist.progressPercent}%` }}
                        />
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="grid gap-2 sm:grid-cols-2">
                    {checklistItems.length === 0 ? (
                      <p className="text-xs text-muted-foreground sm:col-span-2">
                        Checklist metrics will appear once an active outlet is selected.
                      </p>
                    ) : (
                      checklistItems.map((item) => {
                        const rowInner = (
                          <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs transition hover:border-primary/40 hover:bg-secondary/40">
                            <span className="flex min-w-0 items-center gap-2">
                              {item.done ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                              )}
                              <span
                                className={`truncate ${
                                  item.done
                                    ? 'font-medium text-foreground'
                                    : 'text-muted-foreground'
                                }`}
                              >
                                {item.label}
                              </span>
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          </div>
                        );
                        return item.href ? (
                          <Link key={item.label} href={item.href} className="block">
                            {rowInner}
                          </Link>
                        ) : (
                          <button
                            key={item.label}
                            type="button"
                            onClick={item.onClick}
                            className="block w-full text-left"
                          >
                            {rowInner}
                          </button>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Recent Activity + Shortcuts */}
              <div className="grid gap-5 md:grid-cols-2">
                <Card className="border-border bg-card shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-base font-semibold">
                      <Activity className="h-4 w-4 text-primary" />
                      Recent Activity
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {recentActivity.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        No workspace activity recorded yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-border" data-testid="recent-activity-list">
                        {recentActivity.slice(0, 5).map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-col gap-0.5 py-2 text-xs first:pt-0 last:pb-0"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-semibold text-foreground">
                                {formatActivityLabel(item.action)}
                              </span>
                              <span className="shrink-0 text-[10px] text-muted-foreground">
                                {formatDateTime(item.createdAt)}
                              </span>
                            </div>
                            <span className="truncate text-[11px] text-muted-foreground">
                              {item.actorName} ({item.actorRole})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="border-border bg-card shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-semibold">Workspace Shortcuts</CardTitle>
                  </CardHeader>
                  <CardContent className="grid min-w-0 gap-2 sm:grid-cols-2">
                    <Button
                      variant="outline"
                      className="h-auto w-full min-w-0 justify-start gap-2.5 p-3"
                      asChild
                    >
                      <Link href="/dashboard/menu">
                        <UtensilsCrossed className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0 text-left">
                          <div className="truncate text-xs font-semibold">Menu</div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            Dishes & stock
                          </div>
                        </div>
                      </Link>
                    </Button>

                    <Button
                      variant="outline"
                      className="h-auto w-full min-w-0 justify-start gap-2.5 p-3"
                      asChild
                    >
                      <Link href="/dashboard/tables">
                        <QrCode className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0 text-left">
                          <div className="truncate text-xs font-semibold">Tables & QR</div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            Print QR tags
                          </div>
                        </div>
                      </Link>
                    </Button>

                    <Button
                      variant="outline"
                      className="h-auto w-full min-w-0 justify-start gap-2.5 p-3"
                      asChild
                    >
                      <Link href="/dashboard/outlets">
                        <Store className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0 text-left">
                          <div className="truncate text-xs font-semibold">Outlets</div>
                          <div className="truncate text-[11px] text-muted-foreground">Branches</div>
                        </div>
                      </Link>
                    </Button>

                    <Button
                      variant="outline"
                      className="h-auto w-full min-w-0 justify-start gap-2.5 p-3"
                      asChild
                    >
                      <Link href="/dashboard/settings">
                        <Settings className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0 text-left">
                          <div className="truncate text-xs font-semibold">Settings & GST</div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            Tax & rules
                          </div>
                        </div>
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW APPROVAL STATUS MODAL */}
      {statusModalOpen && (
        <div
          data-testid="status-details-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <Card className="w-full max-w-lg border-border bg-card shadow-2xl">
            <CardHeader className="flex flex-row items-start justify-between gap-2 border-b border-border pb-4">
              <div>
                <CardTitle>Restaurant Verification &amp; Approval Status</CardTitle>
                <CardDescription>
                  Live account governance state for{' '}
                  {overview?.tenant?.name ?? tenant?.name ?? 'your restaurant'}.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Close modal"
                onClick={() => setStatusModalOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5 text-sm">
              <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/40 p-3.5">
                <span className="font-medium text-muted-foreground">Current Status</span>
                <Badge variant={statusBadgeVariant}>{displayTenantStatus(liveTenantStatus)}</Badge>
              </div>

              {liveTenantStatus === 'PENDING_APPROVAL' && (
                <Alert variant="warning">
                  <AlertDescription className="text-xs">
                    <strong>Your restaurant registration is under ORDINO verification.</strong> The
                    ORDINO onboarding team will verify and approve your account. This dashboard
                    refreshes automatically once verification completes.
                  </AlertDescription>
                </Alert>
              )}

              {(overview?.tenant?.rejectionReason || overview?.tenant?.suspensionReason) && (
                <Alert variant="destructive">
                  <AlertDescription className="text-xs">
                    {overview?.tenant?.rejectionReason || overview?.tenant?.suspensionReason}
                  </AlertDescription>
                </Alert>
              )}

              <div className="grid gap-2.5 rounded-lg border border-border p-3.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Registered At</span>
                  <span className="font-medium">{formatDateTime(overview?.tenant?.createdAt)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Approved At</span>
                  <span className="font-medium">
                    {formatDateTime(overview?.tenant?.approvedAt ?? tenant?.approvedAt)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Subscription Plan</span>
                  <span className="font-medium">
                    {sub ? `${sub.planName} (${sub.status})` : 'Starter Trial'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Plan Expiry</span>
                  <span className="font-medium">{formatShortDate(sub?.expiryDate)}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadData(true)}
                  disabled={refreshing}
                >
                  <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  Check Latest Status
                </Button>
                <Button size="sm" onClick={() => setStatusModalOpen(false)}>
                  Close
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </DashboardShell>
  );
}
