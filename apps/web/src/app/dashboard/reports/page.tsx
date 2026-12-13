'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { formatInrFromPaise, StaffRole } from '@autonex/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '@autonex/ui';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpDown,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CreditCard,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  IndianRupee,
  Info,
  Lock,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Tag,
  TrendingDown,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
const DailySalesChart = dynamic(
  () => import('@/features/reports/components/report-charts').then((m) => m.DailySalesChart),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-xl bg-slate-100" /> },
);
const CategoryShareBars = dynamic(
  () => import('@/features/reports/components/report-charts').then((m) => m.CategoryShareBars),
  { ssr: false, loading: () => <div className="h-52 animate-pulse rounded-xl bg-slate-100" /> },
);
const HourlyActivityChart = dynamic(
  () => import('@/features/reports/components/report-charts').then((m) => m.HourlyActivityChart),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-xl bg-slate-100" /> },
);
const PaymentMixBar = dynamic(
  () => import('@/features/reports/components/report-charts').then((m) => m.PaymentMixBar),
  { ssr: false, loading: () => <div className="h-10 animate-pulse rounded-xl bg-slate-100" /> },
);
import {
  buildDailyPaymentSummary,
  getTopDishesByQuantity,
} from '@/features/reports/lib/daily-sales-helpers';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  downloadReportExport,
  getDiscountsRefundsReport,
  getGstTaxReport,
  getHourlyTrendReport,
  getItemPerformanceReport,
  getOwnerOverviewReport,
  getSalesReport,
  getStoredSession,
  listOutlets,
  DiscountsRefundsReportDto,
  GstTaxReportDto,
  HourlyReportDto,
  ItemPerformanceReportDto,
  OutletRecordDto,
  OwnerOverviewReportDto,
  ReportDatePreset,
  SalesReportDto,
} from '@/lib/api-client';

type TabKey = 'overview' | 'sales' | 'items' | 'hourly' | 'gst' | 'discounts-refunds';
type SalesSortKey = 'date' | 'ordersCount' | 'grossSalesPaise' | 'netSalesPaise';
type ItemSortKey = 'quantitySold' | 'totalSalesPaise';
type AuditFilterKey = 'ALL' | 'DISCOUNT' | 'REFUND' | 'CANCELLATION';

const TABLE_PAGE_SIZE = 10;

function formatReadableDate(iso: string): string {
  const dt = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatPeriodRange(from?: string, to?: string): string {
  if (!from || !to) return '';
  const f = formatReadableDate(from);
  const t = formatReadableDate(to);
  return f === t ? f : `${f} – ${t}`;
}

export default function OwnerReportsPage() {
  const [userRole, setUserRole] = useState<string | null>(null);
  const [roleChecked, setRoleChecked] = useState(false);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [preset, setPreset] = useState<ReportDatePreset>('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [outlets, setOutlets] = useState<OutletRecordDto[]>([]);
  const [showDefinitions, setShowDefinitions] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Table sorting & pagination states
  const [salesSortKey, setSalesSortKey] = useState<SalesSortKey>('date');
  const [salesSortDir, setSalesSortDir] = useState<'asc' | 'desc'>('desc');
  const [salesPage, setSalesPage] = useState(1);

  const [itemSortKey, setItemSortKey] = useState<ItemSortKey>('quantitySold');
  const [auditFilter, setAuditFilter] = useState<AuditFilterKey>('ALL');
  const [auditPage, setAuditPage] = useState(1);

  // Report API payloads
  const [overview, setOverview] = useState<OwnerOverviewReportDto | null>(null);
  const [sales, setSales] = useState<SalesReportDto | null>(null);
  const [items, setItems] = useState<ItemPerformanceReportDto | null>(null);
  const [hourly, setHourly] = useState<HourlyReportDto | null>(null);
  const [gst, setGst] = useState<GstTaxReportDto | null>(null);
  const [discountsRefunds, setDiscountsRefunds] = useState<DiscountsRefundsReportDto | null>(null);

  // Resolve current staff role & assigned outlet on mount
  useEffect(() => {
    const sess = getStoredSession('tenant');
    const role = sess?.user?.role ?? null;
    setUserRole(role);
    if (role === StaffRole.MANAGER) {
      const assignedOutlet = sess?.outlet?.id ?? sess?.user?.outletId ?? '';
      if (assignedOutlet) setSelectedOutletId(assignedOutlet);
    }
    setRoleChecked(true);
  }, []);

  const canViewReports = userRole === StaffRole.OWNER || userRole === StaffRole.MANAGER;

  // Load available outlets for filter
  useEffect(() => {
    if (!roleChecked || !canViewReports) return;
    listOutlets()
      .then((res) => {
        setOutlets(Array.isArray(res) ? res : []);
      })
      .catch(() => {});
  }, [roleChecked, canViewReports]);

  const loadReports = useCallback(
    async (isSilent = false) => {
      if (!canViewReports) {
        setLoading(false);
        return;
      }
      if (preset === 'custom' && (!customFrom || !customTo)) {
        return;
      }
      if (!isSilent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      const params = {
        preset,
        from: preset === 'custom' && customFrom ? customFrom : undefined,
        to: preset === 'custom' && customTo ? customTo : undefined,
        outletId: selectedOutletId || undefined,
      };

      try {
        if (activeTab === 'overview' || activeTab === 'sales' || activeTab === 'items') {
          const [ov, sl, it] = await Promise.all([
            getOwnerOverviewReport(params),
            getSalesReport(params),
            getItemPerformanceReport(params),
          ]);
          setOverview(ov);
          setSales(sl);
          setItems(it);
        } else if (activeTab === 'hourly') {
          const [ov, hr] = await Promise.all([
            overview ? Promise.resolve(overview) : getOwnerOverviewReport(params),
            getHourlyTrendReport(params),
          ]);
          setOverview(ov);
          setHourly(hr);
        } else if (activeTab === 'gst') {
          const [ov, tx] = await Promise.all([
            overview ? Promise.resolve(overview) : getOwnerOverviewReport(params),
            getGstTaxReport(params),
          ]);
          setOverview(ov);
          setGst(tx);
        } else if (activeTab === 'discounts-refunds') {
          const [ov, drf] = await Promise.all([
            overview ? Promise.resolve(overview) : getOwnerOverviewReport(params),
            getDiscountsRefundsReport(params),
          ]);
          setOverview(ov);
          setDiscountsRefunds(drf);
        }
        setSalesPage(1);
        setAuditPage(1);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load analytics reports';
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canViewReports, preset, customFrom, customTo, selectedOutletId, activeTab],
  );

  useEffect(() => {
    if (roleChecked) {
      loadReports();
    }
  }, [roleChecked, loadReports]);

  useRealtimeSync({
    events: ['payment.updated', 'order.updated', 'session.closed'],
    enabled: roleChecked && canViewReports && preset !== 'custom',
    onSync: () => {
      void loadReports(true);
    },
    fallbackIntervalMs: 60_000,
  });

  const handleExport = async (format: 'csv' | 'pdf') => {
    setExportingFormat(format);
    setError(null);
    try {
      await downloadReportExport({
        preset,
        from: preset === 'custom' && customFrom ? customFrom : undefined,
        to: preset === 'custom' && customTo ? customTo : undefined,
        outletId: selectedOutletId || undefined,
        format,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()} report`;
      setError(msg);
    } finally {
      setExportingFormat(null);
    }
  };

  const selectedOutletName = useMemo(() => {
    if (!selectedOutletId) return 'All Outlets';
    return outlets.find((o) => o.id === selectedOutletId)?.name ?? 'Selected Outlet';
  }, [outlets, selectedOutletId]);

  const paymentSummary = useMemo(() => buildDailyPaymentSummary(overview), [overview]);

  const paymentMethodCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of sales?.byPaymentMethod ?? []) {
      map.set(row.method, (map.get(row.method) ?? 0) + row.count);
    }
    return {
      cash: map.get('CASH') ?? 0,
      upi: (map.get('UPI_MANUAL') ?? 0) + (map.get('UPI_GATEWAY') ?? 0),
      card: map.get('CARD') ?? 0,
    };
  }, [sales]);

  const top5Dishes = useMemo(() => getTopDishesByQuantity(items, 5), [items]);

  const sortedDailySales = useMemo(() => {
    const rows = [...(sales?.dailySales ?? [])];
    rows.sort((a, b) => {
      const mul = salesSortDir === 'asc' ? 1 : -1;
      if (salesSortKey === 'date') return a.date.localeCompare(b.date) * mul;
      return (a[salesSortKey] - b[salesSortKey]) * mul;
    });
    return rows;
  }, [sales, salesSortKey, salesSortDir]);

  const totalSalesPages = Math.max(1, Math.ceil(sortedDailySales.length / TABLE_PAGE_SIZE));
  const pagedDailySales = sortedDailySales.slice(
    (salesPage - 1) * TABLE_PAGE_SIZE,
    salesPage * TABLE_PAGE_SIZE,
  );

  const sortedTopItems = useMemo(() => {
    return [...(items?.topSellingItems ?? [])].sort((a, b) => b[itemSortKey] - a[itemSortKey]);
  }, [items, itemSortKey]);

  const filteredAuditEvents = useMemo(() => {
    const list = discountsRefunds?.auditEvents ?? [];
    if (auditFilter === 'ALL') return list;
    return list.filter((e) => e.type === auditFilter);
  }, [discountsRefunds, auditFilter]);

  const totalAuditPages = Math.max(1, Math.ceil(filteredAuditEvents.length / TABLE_PAGE_SIZE));
  const pagedAuditEvents = filteredAuditEvents.slice(
    (auditPage - 1) * TABLE_PAGE_SIZE,
    auditPage * TABLE_PAGE_SIZE,
  );

  const toggleSalesSort = (key: SalesSortKey) => {
    if (salesSortKey === key) {
      setSalesSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSalesSortKey(key);
      setSalesSortDir('desc');
    }
    setSalesPage(1);
  };

  return (
    <DashboardShell
      title="Analytics & Reports"
      subtitle="Real-time sales performance, payment reconciliation, dish velocity, and GST tax summaries."
      fullWidth
      hideSubscriptionBanner
      onOutletChanged={(newOutletId) => {
        setSelectedOutletId(newOutletId ?? '');
      }}
      actions={
        canViewReports ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={exportingFormat !== null || loading}
              onClick={() => handleExport('csv')}
              data-testid="reports-export-csv-btn"
              className="h-9 gap-1.5 bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span>{exportingFormat === 'csv' ? 'Exporting…' : 'CSV'}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={exportingFormat !== null || loading}
              onClick={() => handleExport('pdf')}
              data-testid="reports-export-pdf-btn"
              className="h-9 gap-1.5 bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            >
              <FileText className="h-4 w-4 text-rose-600" />
              <span>{exportingFormat === 'pdf' ? 'Exporting…' : 'PDF'}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadReports(true)}
              disabled={refreshing || loading}
              data-testid="reports-refresh-btn"
              className="h-9 gap-1.5 bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        ) : undefined
      }
    >
      {roleChecked && !canViewReports ? (
        <Card
          className="border-slate-200 bg-white shadow-sm max-w-xl"
          data-testid="reports-access-restricted"
        >
          <CardContent className="p-6 flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">Restricted to Owner & Manager</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Analytics & Financial Reports require Owner or Manager permissions. Your current
                role ({userRole ?? 'Staff'}) does not have access to business-wide revenue and GST
                summaries.
              </p>
              <div className="pt-2">
                <Link
                  href="/dashboard/billing"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 hover:underline"
                >
                  Go to Billing & Payments
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5 pb-12">
          {/* Compact Control & Filter Bar */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Date Range Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                  <Calendar className="h-3.5 w-3.5" /> Period
                </span>
                {(
                  [
                    { key: 'today', label: 'Today' },
                    { key: 'yesterday', label: 'Yesterday' },
                    { key: 'last_7_days', label: 'Last 7 Days' },
                    { key: 'this_month', label: 'This Month' },
                    { key: 'custom', label: 'Custom' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    data-testid={`reports-preset-${p.key}`}
                    onClick={() => setPreset(p.key)}
                    className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                      preset === p.key
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Outlet Filter + Active Window + Definitions Toggle */}
              <div className="flex flex-wrap items-center gap-2.5">
                {overview?.period && (
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                    {formatPeriodRange(overview.period.from, overview.period.to)}
                  </span>
                )}

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="reports-outlet-filter"
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-500"
                  >
                    Outlet
                  </label>
                  <select
                    id="reports-outlet-filter"
                    data-testid="reports-outlet-filter"
                    disabled={userRole === StaffRole.MANAGER && outlets.length <= 1}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-orange-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                    value={selectedOutletId}
                    onChange={(e) => setSelectedOutletId(e.target.value)}
                  >
                    {userRole !== StaffRole.MANAGER && <option value="">All Outlets</option>}
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDefinitions((v) => !v)}
                  data-testid="reports-definitions-toggle"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
                  <span>Metric Guide</span>
                  {showDefinitions ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Custom Date Pickers */}
            {preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-medium text-slate-600">Custom range:</span>
                <Input
                  type="date"
                  aria-label="Start date"
                  data-testid="reports-custom-from"
                  className="h-8 text-xs w-36"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                />
                <span className="text-xs text-slate-400">to</span>
                <Input
                  type="date"
                  aria-label="End date"
                  data-testid="reports-custom-to"
                  className="h-8 text-xs w-36"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                />
                {(!customFrom || !customTo) && (
                  <span className="text-[11px] text-amber-700 font-medium">
                    Select both start and end dates to load report.
                  </span>
                )}
              </div>
            )}

            {/* Collapsible Financial Definitions (hidden by default to keep workspace clean) */}
            {showDefinitions && (
              <div
                data-testid="reports-definitions-panel"
                className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs text-slate-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <div>
                  <p className="font-bold text-slate-900">Gross Sales</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Menu value of food & beverages ordered before discounts and refunds.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-900">Discounts & Refunds</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Authorized bill waivers and refunded payments returned to guests.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-900">Net Sales</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Realized pre-GST revenue (Gross Sales − Discounts − Refunds).
                  </p>
                </div>
                <div>
                  <p className="font-bold text-rose-700">Revenue ≠ Profit</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Net sales is revenue, not profit. Profit excludes food cost, staff, rent, and
                    utilities.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Tab Navigation (Ordino Navy & Orange Accent) */}
          <div className="border-b border-slate-200">
            <nav
              className="-mb-px flex gap-1 sm:gap-2 overflow-x-auto"
              aria-label="Analytics sections"
            >
              {(
                [
                  { key: 'overview', label: 'Executive Overview', icon: BarChart3 },
                  { key: 'sales', label: 'Sales Reports', icon: TrendingUp },
                  { key: 'items', label: 'Item & Category', icon: Utensils },
                  { key: 'hourly', label: 'Hourly Trends', icon: Clock },
                  { key: 'gst', label: 'GST & Tax', icon: IndianRupee },
                  { key: 'discounts-refunds', label: 'Discounts & Refunds', icon: Tag },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    data-testid={`reports-tab-${t.key}`}
                    onClick={() => setActiveTab(t.key)}
                    className={`flex items-center gap-1.5 border-b-2 py-2.5 px-3 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'border-orange-500 text-slate-900'
                        : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${isActive ? 'text-orange-500' : 'text-slate-400'}`}
                    />
                    {t.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading && (
            <div className="space-y-4" data-testid="reports-loading-skeleton">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          )}

          {/* TAB 1: EXECUTIVE OVERVIEW */}
          {!loading && activeTab === 'overview' && overview && (
            <div className="space-y-5">
              {/* Primary 4 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Gross Sales
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <IndianRupee className="h-4 w-4" />
                      </div>
                    </div>
                    <p
                      className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900"
                      data-testid="reports-kpi-gross-sales"
                    >
                      {formatInrFromPaise(overview.grossSalesPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Menu value before discounts & refunds
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Net Sales
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
                        <TrendingUp className="h-4 w-4" />
                      </div>
                    </div>
                    <p
                      className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900"
                      data-testid="reports-daily-total-sales"
                    >
                      {formatInrFromPaise(overview.netSalesPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Realized revenue (pre-GST, not profit)
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Total Settled Orders
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <ShoppingBag className="h-4 w-4" />
                      </div>
                    </div>
                    <p
                      className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900"
                      data-testid="reports-kpi-settled-orders"
                    >
                      {overview.totalOrdersCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Completed bills · {selectedOutletName}
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Average Order Value
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                        <Receipt className="h-4 w-4" />
                      </div>
                    </div>
                    <p
                      className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900"
                      data-testid="reports-kpi-aov"
                    >
                      {formatInrFromPaise(overview.averageOrderValuePaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Average net spend per settled order
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Secondary 3 KPI Cards: Discounts, Refunds, Pending Balance */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Discounts
                      </span>
                      <p
                        className="mt-1 text-xl font-extrabold tabular-nums text-amber-700"
                        data-testid="reports-kpi-discounts"
                      >
                        {formatInrFromPaise(overview.discountsPaise)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Authorized waivers on bills
                      </p>
                    </div>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                      <Tag className="h-4 w-4" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Refunds
                      </span>
                      <p
                        className="mt-1 text-xl font-extrabold tabular-nums text-rose-700"
                        data-testid="reports-kpi-refunds"
                      >
                        {formatInrFromPaise(overview.refundsPaise)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Returned payments to guests
                      </p>
                    </div>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                      <RotateCcw className="h-4 w-4" />
                    </div>
                  </CardContent>
                </Card>

                <Card
                  className={`shadow-sm ${
                    paymentSummary.pendingPaise > 0
                      ? 'border-amber-200 bg-amber-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Pending Balance
                      </span>
                      <p
                        className={`mt-1 text-xl font-extrabold tabular-nums ${
                          paymentSummary.pendingPaise > 0 ? 'text-amber-700' : 'text-slate-900'
                        }`}
                        data-testid="reports-kpi-pending"
                      >
                        {formatInrFromPaise(paymentSummary.pendingPaise)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {paymentSummary.pendingPaise > 0
                          ? 'Open / partially settled bills'
                          : 'All period bills fully settled'}
                      </p>
                    </div>
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        paymentSummary.pendingPaise > 0
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-50 text-emerald-600'
                      }`}
                    >
                      <Wallet className="h-4 w-4" />
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Sales Waterfall & Payment Reconciliation */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Sales Waterfall */}
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-bold text-slate-900">
                      Revenue Waterfall
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Gross menu sales to realized net sales & GST collected
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5 pt-0">
                    <div className="flex justify-between items-center py-2 border-b border-slate-100 text-sm">
                      <span className="text-slate-700 font-medium">Gross Menu Sales</span>
                      <span className="font-bold tabular-nums text-slate-900">
                        {formatInrFromPaise(overview.grossSalesPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b border-slate-100 text-sm text-amber-700">
                      <span className="flex items-center gap-1.5">
                        <ArrowDownRight className="h-4 w-4" /> Discounts Applied
                      </span>
                      <span className="font-semibold tabular-nums">
                        − {formatInrFromPaise(overview.discountsPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b border-slate-100 text-sm text-rose-700">
                      <span className="flex items-center gap-1.5">
                        <ArrowDownRight className="h-4 w-4" /> Refunds Processed
                      </span>
                      <span className="font-semibold tabular-nums">
                        − {formatInrFromPaise(overview.refundsPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-2.5 px-3 rounded-lg bg-slate-900 text-white">
                      <span className="text-sm font-bold">Net Sales Revenue</span>
                      <span className="text-base font-extrabold tabular-nums">
                        {formatInrFromPaise(overview.netSalesPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-1.5 text-xs text-slate-600">
                      <span>GST Collected (CGST + SGST)</span>
                      <span className="font-bold tabular-nums text-slate-800">
                        {formatInrFromPaise(overview.taxSummary.totalTaxPaise)}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                {/* Payment Reconciliation */}
                <Card
                  className="border-slate-200 bg-white shadow-sm"
                  data-testid="reports-payment-reconciliation"
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base font-bold text-slate-900">
                          Payment Reconciliation
                        </CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                          Collections by tender method · split payments counted once per tender
                        </CardDescription>
                      </div>
                      <CreditCard className="h-4 w-4 text-slate-400 shrink-0" />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 pt-0">
                    <PaymentMixBar
                      cashPaise={paymentSummary.cashPaise}
                      upiPaise={paymentSummary.upiPaise}
                      cardPaise={paymentSummary.cardPaise}
                      otherPaise={paymentSummary.otherPaise}
                    />

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center py-1.5 border-b border-slate-100 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                          <span className="text-slate-700 font-medium">Cash</span>
                          {paymentMethodCounts.cash > 0 && (
                            <span className="text-[11px] text-slate-400">
                              ({paymentMethodCounts.cash} txns)
                            </span>
                          )}
                        </div>
                        <span
                          className="font-bold tabular-nums text-slate-900"
                          data-testid="reports-payment-cash"
                        >
                          {formatInrFromPaise(paymentSummary.cashPaise)}
                        </span>
                      </div>

                      <div className="flex justify-between items-center py-1.5 border-b border-slate-100 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                          <span className="text-slate-700 font-medium">UPI</span>
                          {paymentMethodCounts.upi > 0 && (
                            <span className="text-[11px] text-slate-400">
                              ({paymentMethodCounts.upi} txns)
                            </span>
                          )}
                        </div>
                        <span
                          className="font-bold tabular-nums text-slate-900"
                          data-testid="reports-payment-upi"
                        >
                          {formatInrFromPaise(paymentSummary.upiPaise)}
                        </span>
                      </div>

                      <div className="flex justify-between items-center py-1.5 border-b border-slate-100 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
                          <span className="text-slate-700 font-medium">Card</span>
                          {paymentMethodCounts.card > 0 && (
                            <span className="text-[11px] text-slate-400">
                              ({paymentMethodCounts.card} txns)
                            </span>
                          )}
                        </div>
                        <span
                          className="font-bold tabular-nums text-slate-900"
                          data-testid="reports-payment-card"
                        >
                          {formatInrFromPaise(paymentSummary.cardPaise)}
                        </span>
                      </div>

                      {paymentSummary.otherPaise > 0 && (
                        <div className="flex justify-between items-center py-1.5 border-b border-slate-100 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                            <span className="text-slate-700 font-medium">Other</span>
                          </div>
                          <span className="font-bold tabular-nums text-slate-900">
                            {formatInrFromPaise(paymentSummary.otherPaise)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between items-center py-2.5 px-3 rounded-lg bg-slate-100 text-sm">
                      <span className="font-bold text-slate-900">Total Collected</span>
                      <span className="text-base font-extrabold tabular-nums text-slate-900">
                        {formatInrFromPaise(paymentSummary.totalCollectedPaise)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-0.5">
                      <span>
                        Refunds:{' '}
                        <strong className="text-rose-700 tabular-nums">
                          {formatInrFromPaise(overview.refundsPaise)}
                        </strong>
                      </span>
                      <span>
                        Pending Balance:{' '}
                        <strong
                          className={`tabular-nums ${
                            paymentSummary.pendingPaise > 0 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatInrFromPaise(paymentSummary.pendingPaise)}
                        </strong>
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Top 5 Dishes by Quantity Sold */}
              <Card
                className="border-slate-200 bg-white shadow-sm"
                data-testid="reports-top-5-dishes"
              >
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Utensils className="h-4 w-4 text-orange-500" />
                    Top 5 Dishes by Quantity Sold
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Highest-volume menu items for {selectedOutletName}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {top5Dishes.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                      No dishes sold in this period yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {top5Dishes.map((dish, idx) => {
                        const maxQty = top5Dishes[0]?.quantitySold || 1;
                        const barPct = Math.max(8, (dish.quantitySold / maxQty) * 100);
                        return (
                          <div
                            key={`${dish.menuItemId ?? dish.name}-${idx}`}
                            className="flex items-center justify-between gap-4 py-2.5 text-sm"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold text-slate-900">{dish.name}</p>
                                <div className="mt-1 flex items-center gap-2">
                                  <span className="text-[11px] text-slate-500 shrink-0">
                                    {dish.categoryName}
                                  </span>
                                  <div className="hidden sm:block h-1.5 flex-1 max-w-[160px] rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                      style={{ width: `${barPct}%` }}
                                      className="h-full rounded-full bg-orange-500"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                            <div className="text-right tabular-nums shrink-0">
                              <p className="font-bold text-slate-900">{dish.quantitySold} sold</p>
                              <p className="text-xs text-slate-500">
                                {formatInrFromPaise(dish.totalSalesPaise)}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 2: SALES REPORTS */}
          {!loading && activeTab === 'sales' && sales && (
            <div className="space-y-5">
              {/* Interactive Daily Sales Chart */}
              <Card className="border-slate-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-bold text-slate-900">
                    Daily Net Sales Trend
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Hover or focus any day bar to inspect orders, gross sales, net sales, and GST
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <DailySalesChart rows={sales.dailySales} />
                </CardContent>
              </Card>

              {/* Daily Sales History Table with Sort & Pagination */}
              <Card className="border-slate-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-bold text-slate-900">
                    Daily Sales History
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Click column headers to sort · {sortedDailySales.length} day(s) in range
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-y border-slate-200 uppercase font-semibold">
                        <tr>
                          <th className="py-2.5 px-4">
                            <button
                              type="button"
                              onClick={() => toggleSalesSort('date')}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              Date <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="py-2.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => toggleSalesSort('ordersCount')}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              Orders <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => toggleSalesSort('grossSalesPaise')}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              Gross Sales <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="py-2.5 px-4 text-right">Discounts</th>
                          <th className="py-2.5 px-4 text-right">Refunds</th>
                          <th className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => toggleSalesSort('netSalesPaise')}
                              className="inline-flex items-center gap-1 hover:text-slate-900"
                            >
                              Net Sales <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="py-2.5 px-4 text-right">GST</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {pagedDailySales.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              No settled orders recorded in this date range.
                            </td>
                          </tr>
                        ) : (
                          pagedDailySales.map((d) => (
                            <tr key={d.date} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-semibold text-slate-900">
                                {formatReadableDate(d.date)}
                              </td>
                              <td className="py-2.5 px-4 text-center font-semibold text-slate-700">
                                {d.ordersCount}
                              </td>
                              <td className="py-2.5 px-4 text-right font-medium text-slate-900">
                                {formatInrFromPaise(d.grossSalesPaise)}
                              </td>
                              <td className="py-2.5 px-4 text-right text-amber-700">
                                {d.discountsPaise > 0
                                  ? `− ${formatInrFromPaise(d.discountsPaise)}`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right text-rose-700">
                                {d.refundsPaise > 0
                                  ? `− ${formatInrFromPaise(d.refundsPaise)}`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right font-bold text-emerald-700">
                                {formatInrFromPaise(d.netSalesPaise)}
                              </td>
                              <td className="py-2.5 px-4 text-right text-slate-600">
                                {formatInrFromPaise(d.taxPaise)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  {totalSalesPages > 1 && (
                    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs text-slate-600">
                      <span>
                        Page {salesPage} of {totalSalesPages}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={salesPage <= 1}
                          onClick={() => setSalesPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft className="h-3.5 w-3.5" /> Prev
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={salesPage >= totalSalesPages}
                          onClick={() => setSalesPage((p) => Math.min(totalSalesPages, p + 1))}
                        >
                          Next <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Outlets & Order Source Distribution */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-bold text-slate-900">
                      Sales by Outlet
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 pt-0">
                    {sales.byOutlet.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                        No outlet sales recorded in this period.
                      </p>
                    ) : (
                      sales.byOutlet.map((o) => {
                        const pct = Math.min(100, Math.max(0, o.percentageBps / 100));
                        return (
                          <div key={o.outletId} className="space-y-1 text-xs">
                            <div className="flex justify-between items-center gap-2">
                              <div>
                                <p className="font-semibold text-slate-900">{o.outletName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {o.ordersCount} orders · {pct.toFixed(1)}%
                                </p>
                              </div>
                              <span className="font-bold tabular-nums text-slate-900">
                                {formatInrFromPaise(o.netSalesPaise)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                style={{ width: `${Math.max(pct, 2)}%` }}
                                className="h-full rounded-full bg-slate-900"
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-bold text-slate-900">
                      Sales by Order Channel
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 pt-0">
                    {sales.byOrderType.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                        No order channel activity recorded in this period.
                      </p>
                    ) : (
                      sales.byOrderType.map((ot) => {
                        const pct = Math.min(100, Math.max(0, ot.percentageBps / 100));
                        const label =
                          ot.orderSource === 'QR_CUSTOMER' || ot.orderSource === 'CUSTOMER_QR'
                            ? 'Guest QR Menu'
                            : ot.orderSource === 'WAITER_APP' || ot.orderSource === 'STAFF_WAITER'
                              ? 'Waiter Station'
                              : 'Counter / Staff POS';
                        return (
                          <div key={ot.orderSource} className="space-y-1 text-xs">
                            <div className="flex justify-between items-center gap-2">
                              <div>
                                <p className="font-semibold text-slate-900">{label}</p>
                                <p className="text-[11px] text-slate-500">
                                  {ot.ordersCount} rounds · {pct.toFixed(1)}%
                                </p>
                              </div>
                              <span className="font-bold tabular-nums text-slate-900">
                                {formatInrFromPaise(ot.totalPaise)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                style={{ width: `${Math.max(pct, 2)}%` }}
                                className="h-full rounded-full bg-orange-500"
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* TAB 3: ITEM & CATEGORY PERFORMANCE */}
          {!loading && activeTab === 'items' && items && (
            <div className="space-y-5">
              {/* Category Contribution Chart */}
              <Card className="border-slate-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-bold text-slate-900">
                    Category Revenue Share
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    {items.totalItemsSold} total portions sold ·{' '}
                    {formatInrFromPaise(items.totalItemSalesPaise)} item sales
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <CategoryShareBars categories={items.categorySales} />
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Top Selling Items */}
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                          <TrendingUp className="h-4 w-4 text-emerald-600" /> Top-Selling Dishes
                        </CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                          Best performers in selected period
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setItemSortKey('quantitySold')}
                          className={`rounded-md px-2 py-1 font-semibold ${
                            itemSortKey === 'quantitySold'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          Qty
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemSortKey('totalSalesPaise')}
                          className={`rounded-md px-2 py-1 font-semibold ${
                            itemSortKey === 'totalSalesPaise'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          Revenue
                        </button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {sortedTopItems.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">
                        No dish sales recorded in this period.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {sortedTopItems.map((it, idx) => (
                          <div
                            key={`${it.menuItemId ?? it.name}-${idx}`}
                            className="flex justify-between items-center py-2.5 px-4 hover:bg-slate-50/70"
                          >
                            <div className="min-w-0 pr-3">
                              <p className="font-semibold text-slate-900 truncate">
                                {idx + 1}. {it.name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {it.categoryName} · {formatInrFromPaise(it.currentPricePaise)}
                              </p>
                            </div>
                            <div className="text-right tabular-nums shrink-0">
                              <p className="font-bold text-slate-900">{it.quantitySold} sold</p>
                              <p className="text-[11px] text-emerald-700 font-semibold">
                                {formatInrFromPaise(it.totalSalesPaise)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Slow Selling Items */}
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                      <TrendingDown className="h-4 w-4 text-amber-600" /> Slow-Moving Dishes
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Lowest-volume menu items for review or promotion
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    {items.slowSellingItems.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">
                        No slow-moving dish data available for this period.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {items.slowSellingItems.map((it, idx) => (
                          <div
                            key={`${it.menuItemId ?? it.name}-${idx}`}
                            className="flex justify-between items-center py-2.5 px-4 hover:bg-slate-50/70"
                          >
                            <div className="min-w-0 pr-3">
                              <p className="font-semibold text-slate-900 truncate">{it.name}</p>
                              <p className="text-[11px] text-slate-500">{it.categoryName}</p>
                            </div>
                            <div className="text-right tabular-nums shrink-0">
                              <p className="font-bold text-amber-700">{it.quantitySold} sold</p>
                              <p className="text-[11px] text-slate-500">
                                {formatInrFromPaise(it.totalSalesPaise)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* TAB 4: HOURLY BUSINESS TRENDS */}
          {!loading && activeTab === 'hourly' && hourly && (
            <div className="space-y-5">
              {/* Peak & Quiet Hours Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card className="border-orange-200/80 bg-orange-50/40 shadow-sm">
                  <CardContent className="p-4">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-orange-500" /> Peak Business Hours
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Busiest rush windows for kitchen and floor staffing
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {hourly.peakHours.length === 0 ? (
                        <span className="text-xs text-slate-500">No peak hours recorded yet.</span>
                      ) : (
                        hourly.peakHours.map((p) => (
                          <Badge
                            key={p.hour}
                            variant="default"
                            className="bg-slate-900 text-white text-xs tabular-nums"
                          >
                            {p.label} · {p.orderCount} ord ({formatInrFromPaise(p.salesPaise)})
                          </Badge>
                        ))
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-slate-500" /> Quiet Prep Windows
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Low-traffic windows suitable for kitchen prep and restocking
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {hourly.quietHours.length === 0 ? (
                        <span className="text-xs text-slate-500">No quiet windows recorded.</span>
                      ) : (
                        hourly.quietHours.map((q) => (
                          <Badge
                            key={q.hour}
                            variant="outline"
                            className="text-slate-700 border-slate-300 text-xs tabular-nums"
                          >
                            {q.label} · {q.orderCount} ord
                          </Badge>
                        ))
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* 24-Hour Interactive Bar Chart */}
              <Card className="border-slate-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-bold text-slate-900">
                    24-Hour Order & Revenue Distribution
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Orange bars mark peak traffic hours · hover any hour for exact figures
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <HourlyActivityChart
                    buckets={hourly.hourlyBuckets}
                    peakHours={hourly.peakHours}
                  />
                </CardContent>
              </Card>

              {/* Weekday vs Weekend Comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Weekday Average (Mon – Thu)
                    </p>
                    <p className="text-2xl font-extrabold tabular-nums text-slate-900 mt-1.5">
                      {formatInrFromPaise(hourly.weekdayVsWeekend.weekdaySalesAvgPaise)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {hourly.weekdayVsWeekend.weekdayOrdersAvg} weekday orders
                    </p>
                  </CardContent>
                </Card>
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-orange-600">
                      Weekend Average (Fri – Sun)
                    </p>
                    <p className="text-2xl font-extrabold tabular-nums text-slate-900 mt-1.5">
                      {formatInrFromPaise(hourly.weekdayVsWeekend.weekendSalesAvgPaise)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {hourly.weekdayVsWeekend.weekendOrdersAvg} weekend orders
                    </p>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* TAB 5: GST & TAX SUMMARY */}
          {!loading && activeTab === 'gst' && gst && (
            <div className="space-y-5">
              {/* GST KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Taxable Sales Value
                    </span>
                    <p className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900">
                      {formatInrFromPaise(gst.taxableSalesPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Base invoice value subject to GST
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Central GST (CGST)
                    </span>
                    <p className="mt-1.5 text-xl font-extrabold tabular-nums text-blue-700">
                      {formatInrFromPaise(gst.cgstPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Intra-state Central Tax share</p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      State GST (SGST)
                    </span>
                    <p className="mt-1.5 text-xl font-extrabold tabular-nums text-blue-700">
                      {formatInrFromPaise(gst.sgstPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Intra-state State Tax share</p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Total GST Collected
                    </span>
                    <p className="mt-1.5 text-xl font-extrabold tabular-nums text-emerald-700">
                      {formatInrFromPaise(gst.totalTaxPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Combined CGST + SGST total</p>
                  </CardContent>
                </Card>
              </div>

              {/* Rate-Wise Breakdown Table */}
              <Card className="border-slate-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-bold text-slate-900">
                    GST Rate-Wise Invoice Breakdown
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Invoice snapshots grouped by applicable GST slab
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-y border-slate-200 uppercase font-semibold">
                      <tr>
                        <th className="py-2.5 px-4">GST Slab</th>
                        <th className="py-2.5 px-4 text-right">Taxable Amount</th>
                        <th className="py-2.5 px-4 text-right">CGST</th>
                        <th className="py-2.5 px-4 text-right">SGST</th>
                        <th className="py-2.5 px-4 text-right">Total Tax</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {gst.rateWiseBreakdown.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-400">
                            No taxable invoices recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        gst.rateWiseBreakdown.map((r) => (
                          <tr key={r.gstRateBps} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-bold text-slate-900">
                              {r.ratePercent}% GST
                            </td>
                            <td className="py-2.5 px-4 text-right font-medium text-slate-900">
                              {formatInrFromPaise(r.taxableAmountPaise)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-slate-600">
                              {formatInrFromPaise(r.cgstPaise)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-slate-600">
                              {formatInrFromPaise(r.sgstPaise)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-bold text-emerald-700">
                              {formatInrFromPaise(r.totalTaxPaise)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              {/* Subtle Statutory Note */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600 flex items-start gap-2">
                <Info className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                <span>{gst.statutoryDisclaimer}</span>
              </div>
            </div>
          )}

          {/* TAB 6: DISCOUNTS & REFUNDS */}
          {!loading && activeTab === 'discounts-refunds' && discountsRefunds && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Total Discounts
                    </span>
                    <p className="mt-1.5 text-xl font-extrabold tabular-nums text-amber-700">
                      {formatInrFromPaise(discountsRefunds.totalDiscountsPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Manual bill waivers & discounts
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Refunds Processed
                    </span>
                    <p className="mt-1.5 text-xl font-extrabold tabular-nums text-rose-700">
                      {formatInrFromPaise(discountsRefunds.totalRefundsPaise)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Settled payments returned to guests
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm">
                  <CardContent className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Cancelled Orders
                    </span>
                    <p className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900">
                      {discountsRefunds.cancelledOrdersCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Kitchen rounds cancelled before serving
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Chronological Audit Log with Filter & Pagination */}
              <Card className="border-slate-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-base font-bold text-slate-900">
                        Deductions & Adjustments Audit Log
                      </CardTitle>
                      <CardDescription className="text-xs text-slate-500">
                        Chronological record of discounts, refunds, and cancellations
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { key: 'ALL', label: 'All' },
                          { key: 'DISCOUNT', label: 'Discounts' },
                          { key: 'REFUND', label: 'Refunds' },
                          { key: 'CANCELLATION', label: 'Cancellations' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => {
                            setAuditFilter(f.key);
                            setAuditPage(1);
                          }}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            auditFilter === f.key
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-y border-slate-200 uppercase font-semibold">
                      <tr>
                        <th className="py-2.5 px-4">Event Type</th>
                        <th className="py-2.5 px-4">Reference</th>
                        <th className="py-2.5 px-4">Reason / Notes</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                        <th className="py-2.5 px-4 text-right">Date & Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {pagedAuditEvents.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-400">
                            No matching discount, refund, or cancellation events in this period.
                          </td>
                        </tr>
                      ) : (
                        pagedAuditEvents.map((ev) => (
                          <tr key={ev.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4">
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-bold ${
                                  ev.type === 'DISCOUNT'
                                    ? 'border-amber-300 text-amber-700 bg-amber-50'
                                    : ev.type === 'REFUND'
                                      ? 'border-rose-300 text-rose-700 bg-rose-50'
                                      : 'border-slate-300 text-slate-700 bg-slate-50'
                                }`}
                              >
                                {ev.type}
                              </Badge>
                            </td>
                            <td className="py-2.5 px-4 font-semibold text-slate-900">
                              {ev.referenceNumber}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">{ev.reason || '—'}</td>
                            <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                              {ev.amountPaise > 0 ? formatInrFromPaise(ev.amountPaise) : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right text-slate-500">
                              {formatDateTime(ev.timestamp)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                  {totalAuditPages > 1 && (
                    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs text-slate-600">
                      <span>
                        Page {auditPage} of {totalAuditPages}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={auditPage <= 1}
                          onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft className="h-3.5 w-3.5" /> Prev
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={auditPage >= totalAuditPages}
                          onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                        >
                          Next <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
