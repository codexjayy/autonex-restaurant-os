'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatInrFromPaise } from '@autonex/shared';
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
  BarChart3,
  Clock,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Info,
  RefreshCw,
  Sparkles,
  Tag,
  TrendingDown,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  getCashDrawerReport,
  getDiscountsRefundsReport,
  getGstTaxReport,
  getHourlyTrendReport,
  getItemPerformanceReport,
  getOwnerOverviewReport,
  getReportExportUrl,
  getSalesReport,
  listOutlets,
  CashDrawerReconciliationReportDto,
  DiscountsRefundsReportDto,
  GstTaxReportDto,
  HourlyReportDto,
  ItemPerformanceReportDto,
  OutletRecordDto,
  OwnerOverviewReportDto,
  ReportDatePreset,
  SalesReportDto,
} from '@/lib/api-client';

type TabKey =
  'overview' | 'sales' | 'items' | 'hourly' | 'cash-drawer' | 'gst' | 'discounts-refunds';

export default function OwnerReportsPage() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [preset, setPreset] = useState<ReportDatePreset>('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [outlets, setOutlets] = useState<OutletRecordDto[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Report state data
  const [overview, setOverview] = useState<OwnerOverviewReportDto | null>(null);
  const [sales, setSales] = useState<SalesReportDto | null>(null);
  const [items, setItems] = useState<ItemPerformanceReportDto | null>(null);
  const [hourly, setHourly] = useState<HourlyReportDto | null>(null);
  const [drawer, setDrawer] = useState<CashDrawerReconciliationReportDto | null>(null);
  const [gst, setGst] = useState<GstTaxReportDto | null>(null);
  const [discountsRefunds, setDiscountsRefunds] = useState<DiscountsRefundsReportDto | null>(null);

  // Load available outlets for filter
  useEffect(() => {
    listOutlets()
      .then((res) => {
        setOutlets(Array.isArray(res) ? res : []);
      })
      .catch(() => {});
  }, []);

  const loadReports = useCallback(
    async (isSilent = false) => {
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
        const [ov, sl, it, hr, dr, tx, drf] = await Promise.all([
          getOwnerOverviewReport(params),
          getSalesReport(params),
          getItemPerformanceReport(params),
          getHourlyTrendReport(params),
          getCashDrawerReport(params),
          getGstTaxReport(params),
          getDiscountsRefundsReport(params),
        ]);

        setOverview(ov);
        setSales(sl);
        setItems(it);
        setHourly(hr);
        setDrawer(dr);
        setGst(tx);
        setDiscountsRefunds(drf);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load business reports';
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [preset, customFrom, customTo, selectedOutletId],
  );

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = (format: 'csv' | 'pdf') => {
    const url = getReportExportUrl({
      preset,
      from: preset === 'custom' && customFrom ? customFrom : undefined,
      to: preset === 'custom' && customTo ? customTo : undefined,
      outletId: selectedOutletId || undefined,
      format,
    });
    window.open(url, '_blank');
  };

  return (
    <DashboardShell title="Analytics & Reports">
      <div className="space-y-6 pb-12">
        {/* Page Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Business Analytics & Reports
              </h1>
              <Badge
                variant="outline"
                className="bg-emerald-50 text-emerald-700 border-emerald-200"
              >
                Making Small Cities Digital
              </Badge>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Clear restaurant performance metrics, sales breakdown, cash reconciliation, and GST
              tax summaries.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport('csv')}
              className="gap-1.5"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Download CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport('pdf')}
              className="gap-1.5"
            >
              <FileText className="h-4 w-4 text-rose-600" />
              Download PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadReports(true)}
              disabled={refreshing || loading}
              className="gap-1.5"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Filters Bar: Preset Selector, Custom Dates, Outlet */}
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="p-4">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              {/* Date Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-500 uppercase mr-1">Period:</span>
                {(
                  [
                    { key: 'today', label: 'Today' },
                    { key: 'yesterday', label: 'Yesterday' },
                    { key: 'last_7_days', label: 'Last 7 Days' },
                    { key: 'this_month', label: 'This Month' },
                    { key: 'custom', label: 'Custom' },
                  ] as const
                ).map((p) => (
                  <Button
                    key={p.key}
                    type="button"
                    size="sm"
                    variant={preset === p.key ? 'default' : 'outline'}
                    className={`h-8 text-xs ${
                      preset === p.key
                        ? 'bg-slate-900 text-white hover:bg-slate-800'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    onClick={() => setPreset(p.key)}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>

              {/* Custom Date Pickers (if custom selected) */}
              {preset === 'custom' && (
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    className="h-8 text-xs w-36"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                  <span className="text-xs text-slate-400">to</span>
                  <Input
                    type="date"
                    className="h-8 text-xs w-36"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </div>
              )}

              {/* Outlet Selector (for multi-outlet chains) */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 uppercase">Outlet:</span>
                <select
                  className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 shadow-sm focus:border-slate-400 focus:outline-none"
                  value={selectedOutletId}
                  onChange={(e) => setSelectedOutletId(e.target.value)}
                >
                  <option value="">All Outlets</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Educational Financial Definition Banner */}
        <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 text-xs text-blue-900">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold text-blue-950">
                Understanding Restaurant Financials (Revenue ≠ Profit)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-1 text-[11px] text-blue-800">
                <div>
                  <span className="font-semibold text-blue-900">Gross Sales:</span> Value of food &
                  beverages ordered before deductions.
                </div>
                <div>
                  <span className="font-semibold text-blue-900">Discounts & Refunds:</span> Price
                  waivers, promo coupons, and returned dish credits.
                </div>
                <div>
                  <span className="font-semibold text-blue-900">Net Sales:</span> Realized business
                  revenue (Gross Sales - Discounts - Refunds).
                </div>
                <div>
                  <span className="font-semibold text-rose-700">Profit Note:</span> Revenue is NOT
                  profit. Profit equals Net Sales minus ingredient food costs, staff salaries, rent,
                  and electricity.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="border-b border-slate-200">
          <nav className="-mb-px flex space-x-6 overflow-x-auto text-sm font-medium">
            {(
              [
                { key: 'overview', label: 'Executive Overview', icon: BarChart3 },
                { key: 'sales', label: 'Sales Reports', icon: TrendingUp },
                { key: 'items', label: 'Item & Category Performance', icon: Utensils },
                { key: 'hourly', label: 'Hourly Business Trends', icon: Clock },
                { key: 'cash-drawer', label: 'Payment & Cash Drawer', icon: Wallet },
                { key: 'gst', label: 'GST & Tax Summary', icon: IndianRupee },
                { key: 'discounts-refunds', label: 'Discounts & Refunds', icon: Tag },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`flex items-center gap-2 border-b-2 py-3 px-1 text-sm font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? 'border-emerald-600 text-emerald-700 font-semibold'
                      : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`} />
                  {t.label}
                </button>
              );
            })}
          </nav>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            {error}
          </div>
        )}

        {/* TAB 1: EXECUTIVE OVERVIEW */}
        {activeTab === 'overview' && overview && (
          <div className="space-y-6">
            {/* Top 4 KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Gross Sales
                  </CardDescription>
                  <CardTitle className="text-2xl font-bold text-slate-900">
                    {formatInrFromPaise(overview.grossSalesPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Total food & beverage orders at menu prices
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Net Sales (Realized)
                  </CardDescription>
                  <CardTitle className="text-2xl font-bold text-emerald-700">
                    {formatInrFromPaise(overview.netSalesPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Gross minus discounts & refunds (Pre-GST)
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Total Settled Orders
                  </CardDescription>
                  <CardTitle className="text-2xl font-bold text-slate-900">
                    {overview.totalOrdersCount}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Completed bills across all dining sessions
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Average Order Value (AOV)
                  </CardDescription>
                  <CardTitle className="text-2xl font-bold text-indigo-700">
                    {formatInrFromPaise(overview.averageOrderValuePaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Average spend per customer order
                </CardContent>
              </Card>
            </div>

            {/* Sales Waterfall & Payment Collection Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Sales Waterfall */}
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-slate-900">
                    Sales Waterfall Breakdown
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    How gross revenue transitions to net restaurant sales
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-0">
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <span className="text-sm text-slate-700 font-medium">1. Gross Menu Sales</span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatInrFromPaise(overview.grossSalesPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100 text-amber-700">
                    <span className="text-sm flex items-center gap-1.5">
                      <ArrowDownRight className="h-4 w-4" /> 2. Discounts Given (Manual & Coupons)
                    </span>
                    <span className="text-sm font-semibold">
                      - {formatInrFromPaise(overview.discountsPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100 text-rose-700">
                    <span className="text-sm flex items-center gap-1.5">
                      <ArrowDownRight className="h-4 w-4" /> 3. Refunds Processed
                    </span>
                    <span className="text-sm font-semibold">
                      - {formatInrFromPaise(overview.refundsPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 bg-emerald-50 px-3 rounded-md border border-emerald-100">
                    <span className="text-sm font-bold text-emerald-900">4. Net Sales Revenue</span>
                    <span className="text-base font-extrabold text-emerald-700">
                      {formatInrFromPaise(overview.netSalesPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 text-xs text-slate-500 pt-1">
                    <span>GST Collected (CGST + SGST):</span>
                    <span className="font-semibold text-slate-700">
                      {formatInrFromPaise(overview.taxSummary.totalTaxPaise)}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Payment Methods Collected */}
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-slate-900">
                    Payments Collected by Channel
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Digital bank credits vs physical cash collections
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-0">
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                      <span className="text-sm text-slate-700">Cash Collected (Physical)</span>
                    </div>
                    <span className="text-sm font-bold text-slate-900">
                      {formatInrFromPaise(overview.paymentBreakdown.cashPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                      <span className="text-sm text-slate-700">
                        UPI Collected (GPay, PhonePe, Paytm)
                      </span>
                    </div>
                    <span className="text-sm font-bold text-slate-900">
                      {formatInrFromPaise(overview.paymentBreakdown.upiPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 w-2.5 rounded-full bg-purple-500" />
                      <span className="text-sm text-slate-700">Card Collected (POS Swipe)</span>
                    </div>
                    <span className="text-sm font-bold text-slate-900">
                      {formatInrFromPaise(overview.paymentBreakdown.cardPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                      <span className="text-sm text-slate-700">Other / Credit</span>
                    </div>
                    <span className="text-sm font-bold text-slate-900">
                      {formatInrFromPaise(overview.paymentBreakdown.otherPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 bg-slate-100 px-3 rounded-md">
                    <span className="text-sm font-bold text-slate-900">
                      Total Payments Realized
                    </span>
                    <span className="text-base font-extrabold text-slate-900">
                      {formatInrFromPaise(overview.paymentBreakdown.totalCollectedPaise)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: SALES REPORTS */}
        {activeTab === 'sales' && sales && (
          <div className="space-y-6">
            {/* Daily Trends Table */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  Daily Sales History
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Daily order volume, gross sales, deductions, and tax in selected period
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-y border-slate-200 uppercase font-semibold">
                      <tr>
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4 text-center">Orders</th>
                        <th className="py-2.5 px-4 text-right">Gross Sales</th>
                        <th className="py-2.5 px-4 text-right">Discounts</th>
                        <th className="py-2.5 px-4 text-right">Refunds</th>
                        <th className="py-2.5 px-4 text-right">Net Sales</th>
                        <th className="py-2.5 px-4 text-right">GST Collected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sales.dailySales.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400">
                            No settled orders recorded in this date range.
                          </td>
                        </tr>
                      ) : (
                        sales.dailySales.map((d) => (
                          <tr key={d.date} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-medium text-slate-900">{d.date}</td>
                            <td className="py-2.5 px-4 text-center font-semibold text-slate-700">
                              {d.ordersCount}
                            </td>
                            <td className="py-2.5 px-4 text-right font-medium text-slate-900">
                              {formatInrFromPaise(d.grossSalesPaise)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-amber-700">
                              {d.discountsPaise > 0
                                ? `- ${formatInrFromPaise(d.discountsPaise)}`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right text-rose-700">
                              {d.refundsPaise > 0 ? `- ${formatInrFromPaise(d.refundsPaise)}` : '—'}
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
              </CardContent>
            </Card>

            {/* Outlets & Order Source Distribution */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Outlet Sales */}
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-slate-900">
                    Sales by Outlet Branch
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 pt-0">
                  {sales.byOutlet.map((o) => (
                    <div
                      key={o.outletId}
                      className="flex justify-between items-center py-2 border-b border-slate-100 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{o.outletName}</p>
                        <p className="text-[11px] text-slate-500">
                          {o.ordersCount} orders ({(o.percentageBps / 100).toFixed(1)}%)
                        </p>
                      </div>
                      <span className="font-bold text-emerald-700">
                        {formatInrFromPaise(o.netSalesPaise)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Order Source */}
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-slate-900">
                    Sales by Channel / Order Source
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 pt-0">
                  {sales.byOrderType.map((ot) => (
                    <div
                      key={ot.orderSource}
                      className="flex justify-between items-center py-2 border-b border-slate-100 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {ot.orderSource === 'QR_CUSTOMER'
                            ? 'Digital QR Menu'
                            : ot.orderSource === 'WAITER_APP'
                              ? 'Waiter Smartphone'
                              : 'Cashier POS Counter'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {ot.ordersCount} rounds ({(ot.percentageBps / 100).toFixed(1)}%)
                        </p>
                      </div>
                      <span className="font-bold text-slate-900">
                        {formatInrFromPaise(ot.totalPaise)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 3: ITEM & CATEGORY PERFORMANCE */}
        {activeTab === 'items' && items && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Top Selling Items */}
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-emerald-900 flex items-center gap-1.5">
                    <TrendingUp className="h-4 w-4 text-emerald-600" /> Top-Selling Dishes
                    (Bestsellers)
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Highest volume menu items ordered in selected period
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-slate-100 text-xs">
                    {items.topSellingItems.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between items-center py-2.5 px-4 hover:bg-slate-50"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {idx + 1}. {it.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {it.categoryName} • Menu Price:{' '}
                            {formatInrFromPaise(it.currentPricePaise)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-emerald-700">{it.quantitySold} portions</p>
                          <p className="text-[11px] text-slate-500">
                            {formatInrFromPaise(it.totalSalesPaise)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Slow Selling Items */}
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-amber-900 flex items-center gap-1.5">
                    <TrendingDown className="h-4 w-4 text-amber-600" /> Slow-Selling Dishes
                    (Underperformers)
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Items with low order volume that may need promotion or menu adjustment
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-slate-100 text-xs">
                    {items.slowSellingItems.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between items-center py-2.5 px-4 hover:bg-slate-50"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{it.name}</p>
                          <p className="text-[11px] text-slate-500">{it.categoryName}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-amber-700">{it.quantitySold} portions</p>
                          <p className="text-[11px] text-slate-500">
                            {formatInrFromPaise(it.totalSalesPaise)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Category Performance */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  Sales Contribution by Food Category
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-slate-100 text-xs">
                  {items.categorySales.map((cat, idx) => (
                    <div key={idx} className="flex justify-between items-center py-2.5 px-4">
                      <div>
                        <p className="font-semibold text-slate-900">{cat.categoryName}</p>
                        <p className="text-[11px] text-slate-500">
                          {cat.quantitySold} items ordered
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-slate-900">
                          {formatInrFromPaise(cat.totalSalesPaise)}
                        </p>
                        <p className="text-[11px] font-medium text-emerald-600">
                          {(cat.percentageBps / 100).toFixed(1)}% of total
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 4: HOURLY BUSINESS TRENDS */}
        {activeTab === 'hourly' && hourly && (
          <div className="space-y-6">
            {/* Peak Hours & Quiet Hours Banners */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
                <h3 className="text-sm font-bold text-emerald-950 flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-emerald-600" /> Peak Business Hours (High
                  Traffic)
                </h3>
                <p className="text-xs text-emerald-800 mt-1">
                  Schedule maximum kitchen and waiting staff during these busiest rush windows:
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {hourly.peakHours.map((p) => (
                    <Badge
                      key={p.hour}
                      variant="default"
                      className="bg-emerald-700 text-white text-xs"
                    >
                      {p.label} • {p.orderCount} orders ({formatInrFromPaise(p.salesPaise)})
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-slate-500" /> Quiet Periods (Prep & Restock)
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Ideal windows for kitchen mise en place, vegetable prep, and inventory checks:
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {hourly.quietHours.map((q) => (
                    <Badge
                      key={q.hour}
                      variant="outline"
                      className="text-slate-700 border-slate-300 text-xs"
                    >
                      {q.label} • {q.orderCount} orders
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            {/* Hourly 24-Hour Timeline Bar Grid */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  24-Hour Business Activity Breakdown
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Hourly order volume and sales distribution
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2 pt-2">
                  {hourly.hourlyBuckets.map((b) => (
                    <div
                      key={b.hour}
                      className={`rounded border p-2 text-center text-xs ${
                        b.orderCount > 0
                          ? 'border-emerald-200 bg-emerald-50/50 text-emerald-950 font-semibold'
                          : 'border-slate-100 bg-slate-50/50 text-slate-400'
                      }`}
                    >
                      <p className="text-[11px] font-medium text-slate-500">{b.label}</p>
                      <p className="text-sm font-bold mt-0.5">{b.orderCount} ord</p>
                      <p className="text-[10px] text-slate-600 mt-0.5">
                        {formatInrFromPaise(b.salesPaise)}
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Weekday vs Weekend Comparison */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  Weekday vs Weekend Dining Patterns
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-0">
                <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                  <p className="font-semibold text-slate-700">Weekday Average (Mon - Thu)</p>
                  <p className="text-lg font-bold text-slate-900 mt-1">
                    {formatInrFromPaise(hourly.weekdayVsWeekend.weekdaySalesAvgPaise)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {hourly.weekdayVsWeekend.weekdayOrdersAvg} total weekday orders
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-xs">
                  <p className="font-semibold text-emerald-900">Weekend Rush (Fri - Sun)</p>
                  <p className="text-lg font-bold text-emerald-700 mt-1">
                    {formatInrFromPaise(hourly.weekdayVsWeekend.weekendSalesAvgPaise)}
                  </p>
                  <p className="text-[11px] text-emerald-600 mt-0.5">
                    {hourly.weekdayVsWeekend.weekendOrdersAvg} total weekend orders
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 5: PAYMENT & CASH DRAWER RECONCILIATION */}
        {activeTab === 'cash-drawer' && drawer && (
          <div className="space-y-6">
            {/* Non-cash physical separation notice */}
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
              <div>
                <p className="font-bold text-amber-950">Cash Drawer Separation Audit Rule</p>
                <p className="text-amber-800 mt-0.5">{drawer.nonCashAuditMessage}</p>
              </div>
            </div>

            {/* Cash Drawer Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Physical Cash Sales
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-emerald-700">
                    {formatInrFromPaise(drawer.cashSalesPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Direct paper cash received from dining bills
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Cash In / Float Additions
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-blue-700">
                    + {formatInrFromPaise(drawer.cashAdditionsPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Owner float top-ups and change added
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Petty Cash Out / Expenses
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-rose-700">
                    - {formatInrFromPaise(drawer.cashExpensesPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Vendor payouts, ice/dairy petty cash expenses
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Net Cash Variance
                  </CardDescription>
                  <CardTitle
                    className={`text-xl font-bold ${
                      drawer.variancePaise === 0
                        ? 'text-emerald-700'
                        : drawer.variancePaise > 0
                          ? 'text-blue-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {drawer.variancePaise === 0
                      ? '₹0 (Balanced)'
                      : formatInrFromPaise(drawer.variancePaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Actual drawer cash vs expected balance
                </CardContent>
              </Card>
            </div>

            {/* Reconciliation Comparison Table */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  Drawer Shifts & Digital Reconciliation
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  {drawer.sessionsCount} cash drawer shifts tracked in this reporting period
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-0 text-xs">
                <div className="flex justify-between items-center py-2 border-b border-slate-100">
                  <span className="text-slate-700 font-medium">Opening Float Total</span>
                  <span className="font-semibold text-slate-900">
                    {formatInrFromPaise(drawer.totalOpeningFloatPaise)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-slate-100">
                  <span className="text-slate-700 font-medium">
                    Expected Closing Cash in Drawer
                  </span>
                  <span className="font-bold text-slate-900">
                    {formatInrFromPaise(drawer.expectedCashPaise)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-slate-100">
                  <span className="text-slate-700 font-medium">
                    Actual Cash Counted by Cashiers
                  </span>
                  <span className="font-bold text-emerald-700">
                    {formatInrFromPaise(drawer.actualCashPaise)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-slate-100">
                  <span className="text-slate-700 font-medium">
                    Digital UPI Collections (Bank Account)
                  </span>
                  <span className="font-semibold text-blue-700">
                    {formatInrFromPaise(drawer.upiSalesPaise)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-slate-100">
                  <span className="text-slate-700 font-medium">
                    Card EDC Machine Collections (Bank Account)
                  </span>
                  <span className="font-semibold text-purple-700">
                    {formatInrFromPaise(drawer.cardSalesPaise)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 6: GST & TAX SUMMARY */}
        {activeTab === 'gst' && gst && (
          <div className="space-y-6">
            {/* Statutory Disclaimer */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 flex items-start gap-2.5">
              <Info className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold text-slate-800">Operational GST Tax Summary</p>
                <p className="mt-0.5">{gst.statutoryDisclaimer}</p>
              </div>
            </div>

            {/* GST Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Taxable Sales Value
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-slate-900">
                    {formatInrFromPaise(gst.taxableSalesPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Base invoice value subject to GST
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Central GST (CGST)
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-blue-700">
                    {formatInrFromPaise(gst.cgstPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Intra-state Central Tax share
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    State GST (SGST)
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-blue-700">
                    {formatInrFromPaise(gst.sgstPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Intra-state State Tax share
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Total GST Collected
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-emerald-700">
                    {formatInrFromPaise(gst.totalTaxPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  CGST + SGST statutory total
                </CardContent>
              </Card>
            </div>

            {/* Rate-Wise Breakdown Table */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  GST Rate-Wise Invoice Breakdown
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Actual invoice snapshots grouped by applicable GST slab
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-y border-slate-200 uppercase font-semibold">
                    <tr>
                      <th className="py-2.5 px-4">GST Rate</th>
                      <th className="py-2.5 px-4 text-right">Taxable Amount</th>
                      <th className="py-2.5 px-4 text-right">CGST</th>
                      <th className="py-2.5 px-4 text-right">SGST</th>
                      <th className="py-2.5 px-4 text-right">Total Tax</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gst.rateWiseBreakdown.map((r) => (
                      <tr key={r.gstRateBps} className="hover:bg-slate-50">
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
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 7: DISCOUNTS, REFUNDS & CANCELLATIONS */}
        {activeTab === 'discounts-refunds' && discountsRefunds && (
          <div className="space-y-6">
            {/* Metric Summary Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Total Discounts
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-amber-700">
                    {formatInrFromPaise(discountsRefunds.totalDiscountsPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Manual waivers & coupons combined
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Promotional Coupons
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-indigo-700">
                    {formatInrFromPaise(discountsRefunds.couponDiscountsPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Customer loyalty & festive voucher redemptions
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Refunds Processed
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-rose-700">
                    {formatInrFromPaise(discountsRefunds.totalRefundsPaise)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Settled payments returned to patrons
                </CardContent>
              </Card>

              <Card className="border-slate-200 shadow-sm">
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs font-semibold uppercase text-slate-500">
                    Cancelled Orders
                  </CardDescription>
                  <CardTitle className="text-xl font-bold text-slate-900">
                    {discountsRefunds.cancelledOrdersCount} orders
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 text-xs text-slate-500">
                  Kitchen order rounds cancelled before serving
                </CardContent>
              </Card>
            </div>

            {/* Chronological Audit Log */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-slate-900">
                  Deductions & Adjustments Audit Log
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Chronological history of waivers, discounts, refunds, and cancellations
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-y border-slate-200 uppercase font-semibold">
                    <tr>
                      <th className="py-2.5 px-4">Event Type</th>
                      <th className="py-2.5 px-4">Reference</th>
                      <th className="py-2.5 px-4">Reason / Notes</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {discountsRefunds.auditEvents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400">
                          No discount, refund, or cancellation events in this period.
                        </td>
                      </tr>
                    ) : (
                      discountsRefunds.auditEvents.map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4">
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${
                                ev.type === 'DISCOUNT'
                                  ? 'border-amber-300 text-amber-700 bg-amber-50'
                                  : ev.type === 'COUPON'
                                    ? 'border-indigo-300 text-indigo-700 bg-indigo-50'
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
                            {new Date(ev.timestamp).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
