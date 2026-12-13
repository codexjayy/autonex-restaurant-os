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
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  ImageIcon,
  IndianRupee,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  AdminPaymentSubmissionRowDto,
  AdminPaymentSubmissionsResponse,
  AdminRevenueSummaryResponse,
  ApiError,
  approveAdminPaymentSubmission,
  fetchAuthenticatedBlob,
  getAdminPaymentConfig,
  getAdminRevenueSummary,
  listAdminPaymentSubmissions,
  markAdminSubmissionUnderReview,
  PlanDto,
  PlatformPaymentConfigDto,
  rejectAdminPaymentSubmission,
  resolveApiAssetUrl,
  updateAdminPaymentConfig,
  uploadAdminUpiQr,
} from '@/lib/api-client';

interface SuperAdminUpiWorkspaceProps {
  plans: PlanDto[];
  onDataChanged: () => Promise<void>;
}

export function SuperAdminUpiWorkspace({ plans, onDataChanged }: SuperAdminUpiWorkspaceProps) {
  const [subTab, setSubTab] = useState<'QUEUE' | 'REVENUE' | 'CONFIG'>('QUEUE');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Queue state
  const [statusFilter, setStatusFilter] = useState<string>('SUBMITTED');
  const [searchQuery, setSearchQuery] = useState('');
  const [queueData, setQueueData] = useState<AdminPaymentSubmissionsResponse | null>(null);

  // Action modal state
  const [rejectTarget, setRejectTarget] = useState<AdminPaymentSubmissionRowDto | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewTarget, setReviewTarget] = useState<AdminPaymentSubmissionRowDto | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [infoRequestMsg, setInfoRequestMsg] = useState('');
  const [approveNotesMap, setApproveNotesMap] = useState<Record<string, string>>({});

  // Screenshot preview modal
  const [screenshotModalUrl, setScreenshotModalUrl] = useState<string | null>(null);
  const [screenshotModalTitle, setScreenshotModalTitle] = useState<string>('');

  // Revenue state
  const [revFrom, setRevFrom] = useState('');
  const [revTo, setRevTo] = useState('');
  const [revPlanId, setRevPlanId] = useState('');
  const [revCycle, setRevCycle] = useState('');
  const [revMethod, setRevMethod] = useState('');
  const [revStatus, setRevStatus] = useState('');
  const [revenueData, setRevenueData] = useState<AdminRevenueSummaryResponse | null>(null);

  // Platform UPI config state
  const [paymentConfig, setPaymentConfig] = useState<PlatformPaymentConfigDto | null>(null);
  const [cfgUpiId, setCfgUpiId] = useState('');
  const [cfgMerchantName, setCfgMerchantName] = useState('');
  const [cfgInstructions, setCfgInstructions] = useState('');
  const [cfgSupportEmail, setCfgSupportEmail] = useState('');
  const [cfgSupportPhone, setCfgSupportPhone] = useState('');
  const [cfgRazorpayEnabled, setCfgRazorpayEnabled] = useState(false);

  const loadQueue = useCallback(async () => {
    const res = await listAdminPaymentSubmissions({
      status: statusFilter,
      search: searchQuery,
    });
    setQueueData(res);
  }, [statusFilter, searchQuery]);

  const loadRevenue = useCallback(async () => {
    const res = await getAdminRevenueSummary({
      from: revFrom || undefined,
      to: revTo || undefined,
      planId: revPlanId || undefined,
      billingCycle: revCycle || undefined,
      paymentMethod: revMethod || undefined,
      status: revStatus || undefined,
    });
    setRevenueData(res);
  }, [revFrom, revTo, revPlanId, revCycle, revMethod, revStatus]);

  const loadConfig = useCallback(async () => {
    const cfg = await getAdminPaymentConfig();
    setPaymentConfig(cfg);
    setCfgUpiId(cfg.upiId ?? '');
    setCfgMerchantName(cfg.upiMerchantName ?? '');
    setCfgInstructions(cfg.upiPaymentInstructions ?? '');
    setCfgSupportEmail(cfg.supportEmail ?? '');
    setCfgSupportPhone(cfg.supportPhone ?? '');
    setCfgRazorpayEnabled(Boolean(cfg.razorpaySubscriptionsEnabled));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([loadQueue(), loadRevenue(), loadConfig()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load UPI verification data');
    } finally {
      setLoading(false);
    }
  }, [loadQueue, loadRevenue, loadConfig]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const closeScreenshotModal = () => {
    if (screenshotModalUrl) {
      window.URL.revokeObjectURL(screenshotModalUrl);
    }
    setScreenshotModalUrl(null);
    setScreenshotModalTitle('');
  };

  const handleViewScreenshot = async (row: AdminPaymentSubmissionRowDto) => {
    setError(null);
    try {
      const blob = await fetchAuthenticatedBlob(`/admin/payment-submissions/${row.id}/screenshot`);
      const url = window.URL.createObjectURL(blob);
      setScreenshotModalUrl(url);
      setScreenshotModalTitle(
        `${row.invoiceNumber} — ${row.tenantName} (UTR: ${row.utrReference})`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load payment screenshot');
    }
  };

  const handleApprove = async (row: AdminPaymentSubmissionRowDto) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await approveAdminPaymentSubmission(row.id, approveNotesMap[row.id]);
      setNotice(
        `Approved UTR ${row.utrReference} for ${row.tenantName} (${row.invoiceNumber}). Invoice marked PAID and subscription activated.`,
      );
      await Promise.all([loadQueue(), loadRevenue(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to approve payment submission');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 5) {
      setError('Rejection reason must be at least 5 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await rejectAdminPaymentSubmission(rejectTarget.id, rejectReason);
      setNotice(
        `Rejected UTR ${rejectTarget.utrReference} for ${rejectTarget.tenantName}. Restaurant owner can now view the reason and resubmit.`,
      );
      setRejectTarget(null);
      setRejectReason('');
      await Promise.all([loadQueue(), loadRevenue(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reject payment submission');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkUnderReview = async () => {
    if (!reviewTarget) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await markAdminSubmissionUnderReview(reviewTarget.id, {
        reviewNotes: reviewNotes.trim() || undefined,
        infoRequestMessage: infoRequestMsg.trim() || undefined,
      });
      setNotice(`Marked ${reviewTarget.invoiceNumber} as UNDER REVIEW.`);
      setReviewTarget(null);
      setReviewNotes('');
      setInfoRequestMsg('');
      await Promise.all([loadQueue(), loadRevenue(), onDataChanged()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update submission status');
    } finally {
      setBusy(false);
    }
  };

  const handleExportRevenueCsv = async () => {
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (revFrom) qs.set('from', revFrom);
      if (revTo) qs.set('to', revTo);
      if (revPlanId) qs.set('planId', revPlanId);
      if (revCycle) qs.set('billingCycle', revCycle);
      if (revMethod) qs.set('paymentMethod', revMethod);
      if (revStatus) qs.set('status', revStatus);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const blob = await fetchAuthenticatedBlob(`/admin/revenue/export${suffix}`);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ordino-platform-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to export revenue CSV');
    }
  };

  const handleSavePaymentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateAdminPaymentConfig({
        upiId: cfgUpiId.trim() || undefined,
        upiMerchantName: cfgMerchantName.trim() || undefined,
        upiPaymentInstructions: cfgInstructions.trim() || undefined,
        supportEmail: cfgSupportEmail.trim() || undefined,
        supportPhone: cfgSupportPhone.trim() || undefined,
        razorpaySubscriptionsEnabled: cfgRazorpayEnabled,
      });
      setPaymentConfig(updated);
      setNotice('AutoNex platform UPI payment configuration saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save payment configuration');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await uploadAdminUpiQr(file);
      setPaymentConfig(updated);
      setNotice('Official AutoNex UPI QR image uploaded and activated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to upload UPI QR image');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const pendingBadgeCount =
    (queueData?.counts.SUBMITTED ?? 0) + (queueData?.counts.UNDER_REVIEW ?? 0);

  return (
    <div className="space-y-5" data-testid="sa-upi-workspace">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="sa-upi-tab-queue"
            onClick={() => setSubTab('QUEUE')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'QUEUE'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            UPI Verification Queue
            {pendingBadgeCount > 0 && (
              <span className="rounded-full bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingBadgeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            data-testid="sa-upi-tab-revenue"
            onClick={() => setSubTab('REVENUE')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'REVENUE'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <IndianRupee className="h-3.5 w-3.5" />
            Verified Platform Revenue
          </button>
          <button
            type="button"
            data-testid="sa-upi-tab-config"
            onClick={() => setSubTab('CONFIG')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'CONFIG'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            AutoNex UPI QR Settings
          </button>
        </div>

        <Button
          size="sm"
          variant="outline"
          disabled={loading || busy}
          onClick={() => void loadAll()}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: UPI PAYMENT VERIFICATION QUEUE */}
      {subTab === 'QUEUE' && (
        <Card className="border-slate-200 bg-white">
          <CardHeader>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Restaurant Subscription UPI Payment Verification
                </CardTitle>
                <CardDescription>
                  Verify submitted UTR references against AutoNex bank settlement before activating
                  subscriptions.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search UTR, invoice, restaurant..."
                    className="h-8 w-56 pl-8 text-xs"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
                >
                  <option value="SUBMITTED">Pending ({queueData?.counts.SUBMITTED ?? 0})</option>
                  <option value="UNDER_REVIEW">
                    Under Review ({queueData?.counts.UNDER_REVIEW ?? 0})
                  </option>
                  <option value="APPROVED">Approved ({queueData?.counts.APPROVED ?? 0})</option>
                  <option value="REJECTED">Rejected ({queueData?.counts.REJECTED ?? 0})</option>
                  <option value="ALL">All Submissions</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {!queueData?.submissions.length ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No UPI payment submissions matching the current filter.
              </p>
            ) : (
              <div className="space-y-3">
                {queueData.submissions.map((row) => {
                  const canDecide = row.status === 'SUBMITTED' || row.status === 'UNDER_REVIEW';
                  return (
                    <div
                      key={row.id}
                      data-testid={`upi-submission-row-${row.utrReference}`}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {row.invoiceNumber}
                            </span>
                            <Badge
                              variant={
                                row.status === 'APPROVED'
                                  ? 'success'
                                  : row.status === 'REJECTED'
                                    ? 'destructive'
                                    : 'warning'
                              }
                            >
                              {row.status}
                            </Badge>
                            <span className="font-bold text-slate-900">{row.tenantName}</span>
                            <Badge variant="outline">SUB: {row.subscriptionStatus}</Badge>
                          </div>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                            <span>
                              Plan: <strong>{row.planName}</strong> ({row.billingCycle})
                            </span>
                            <span>
                              Expected:{' '}
                              <strong>{formatInrFromPaise(row.expectedAmountPaise)}</strong>
                            </span>
                            <span>
                              Submitted:{' '}
                              <strong
                                className={row.amountMatches ? 'text-emerald-700' : 'text-rose-700'}
                              >
                                {formatInrFromPaise(row.submittedAmountPaise)}
                              </strong>
                            </span>
                            <span>
                              UTR:{' '}
                              <strong className="font-mono text-slate-900">
                                {row.utrReference}
                              </strong>
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                            <span>
                              Paid at: {new Date(row.paidAtClient).toLocaleString('en-IN')}
                            </span>
                            {row.upiApp && <span>App: {row.upiApp}</span>}
                            {row.payerName && <span>Payer: {row.payerName}</span>}
                            <span>
                              Submitted: {new Date(row.createdAt).toLocaleString('en-IN')}
                            </span>
                          </div>

                          {row.rejectionReason && (
                            <p className="rounded bg-rose-50 px-2.5 py-1 text-[11px] text-rose-700">
                              <strong>Rejection Reason:</strong> {row.rejectionReason}
                            </p>
                          )}
                          {row.infoRequestMessage && (
                            <p className="rounded bg-indigo-50 px-2.5 py-1 text-[11px] text-indigo-700">
                              <strong>Info Requested:</strong> {row.infoRequestMessage}
                            </p>
                          )}
                          {row.reviewedBy && row.reviewedAt && (
                            <p className="text-[11px] text-slate-500">
                              Reviewed by {row.reviewedBy.name || row.reviewedBy.email} on{' '}
                              {new Date(row.reviewedAt).toLocaleString('en-IN')}
                              {row.reviewNotes ? ` • Note: ${row.reviewNotes}` : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col items-start gap-2 lg:items-end">
                          <div className="flex flex-wrap items-center gap-2">
                            {row.hasScreenshot && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleViewScreenshot(row)}
                              >
                                <Eye className="mr-1 h-3.5 w-3.5" />
                                View Screenshot
                              </Button>
                            )}
                            {canDecide && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => {
                                    setReviewTarget(row);
                                    setReviewNotes(row.reviewNotes ?? '');
                                    setInfoRequestMsg(row.infoRequestMessage ?? '');
                                  }}
                                >
                                  <Clock className="mr-1 h-3.5 w-3.5" />
                                  Under Review
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={busy}
                                  onClick={() => {
                                    setRejectTarget(row);
                                    setRejectReason('');
                                  }}
                                >
                                  <XCircle className="mr-1 h-3.5 w-3.5" />
                                  Reject
                                </Button>
                              </>
                            )}
                          </div>

                          {canDecide && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Input
                                value={approveNotesMap[row.id] ?? ''}
                                onChange={(e) =>
                                  setApproveNotesMap((prev) => ({
                                    ...prev,
                                    [row.id]: e.target.value,
                                  }))
                                }
                                placeholder="Verification note (optional)"
                                className="h-8 w-44 text-xs"
                              />
                              <Button
                                size="sm"
                                data-testid={`approve-upi-btn-${row.utrReference}`}
                                disabled={busy || !row.amountMatches}
                                onClick={() => void handleApprove(row)}
                              >
                                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                Approve & Activate
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: VERIFIED PLATFORM REVENUE DASHBOARD */}
      {subTab === 'REVENUE' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900">
            <strong>Verified Accounting Policy:</strong> Collected revenue KPIs include{' '}
            <strong>only verified PAID invoices</strong>. Pending, submitted, under-review, and
            rejected payments are excluded from collected revenue.
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-slate-200 bg-white">
              <CardHeader className="pb-1">
                <CardDescription className="text-xs uppercase">
                  Total Verified Revenue
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-emerald-700">
                  {formatInrFromPaise(revenueData?.summary.totalCollectedPaise ?? 0)}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {revenueData?.summary.paidInvoicesCount ?? 0} verified invoices (incl.{' '}
                  {formatInrFromPaise(revenueData?.summary.totalTaxCollectedPaise ?? 0)} GST)
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white">
              <CardHeader className="pb-1">
                <CardDescription className="text-xs uppercase">
                  Monthly / Yearly Collected
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-slate-900">
                  {formatInrFromPaise(revenueData?.summary.monthlyCollectedPaise ?? 0)}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  YTD: {formatInrFromPaise(revenueData?.summary.yearlyCollectedPaise ?? 0)}
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white">
              <CardHeader className="pb-1">
                <CardDescription className="text-xs uppercase">Verification Queue</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-amber-700">
                  {revenueData?.summary.pendingVerificationCount ?? 0}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Under review: {revenueData?.summary.underReviewCount ?? 0} • Rejected:{' '}
                  {revenueData?.summary.rejectedPaymentsCount ?? 0}
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white">
              <CardHeader className="pb-1">
                <CardDescription className="text-xs uppercase">
                  Active / Renewals (7d)
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-slate-900">
                  {revenueData?.summary.activeSubscriptionsCount ?? 0}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Upcoming 7d: {revenueData?.summary.upcomingRenewalsCount ?? 0} • Expired/Grace:{' '}
                  {revenueData?.summary.expiredOrGraceCount ?? 0}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Plan-wise Breakdown */}
          <Card className="border-slate-200 bg-white">
            <CardHeader>
              <CardTitle className="text-base">Plan-Wise Revenue Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-4 font-semibold">Plan</th>
                      <th className="py-2 pr-4 font-semibold">Active Subscriptions</th>
                      <th className="py-2 pr-4 font-semibold">Verified Invoices</th>
                      <th className="py-2 text-right font-semibold">Collected Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(revenueData?.planBreakdown ?? []).map((p) => (
                      <tr key={p.planId}>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900">{p.planName}</td>
                        <td className="py-2.5 pr-4">{p.activeSubscriptions}</td>
                        <td className="py-2.5 pr-4">{p.paidInvoicesCount}</td>
                        <td className="py-2.5 text-right font-bold text-emerald-700">
                          {formatInrFromPaise(p.collectedPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Filters + CSV Export */}
          <Card className="border-slate-200 bg-white">
            <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <CardTitle className="text-base">Subscription Ledger & CSV Export</CardTitle>
                <CardDescription>
                  Filter platform subscription invoices by date, plan, billing cycle, method, or
                  status.
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => void handleExportRevenueCsv()}>
                <Download className="mr-1.5 h-3.5 w-3.5" />
                Export CSV
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Input
                  type="date"
                  value={revFrom}
                  onChange={(e) => setRevFrom(e.target.value)}
                  className="h-8 text-xs"
                />
                <Input
                  type="date"
                  value={revTo}
                  onChange={(e) => setRevTo(e.target.value)}
                  className="h-8 text-xs"
                />
                <select
                  value={revPlanId}
                  onChange={(e) => setRevPlanId(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="">All Plans</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={revCycle}
                  onChange={(e) => setRevCycle(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="">All Intervals</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="YEARLY">Yearly</option>
                </select>
                <select
                  value={revMethod}
                  onChange={(e) => setRevMethod(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="">All Methods</option>
                  <option value="STATIC_UPI">Static UPI</option>
                  <option value="ADMIN_ASSISTED">Admin Assisted</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="RAZORPAY">Razorpay</option>
                </select>
                <select
                  value={revStatus}
                  onChange={(e) => setRevStatus(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="PAID">PAID</option>
                  <option value="SUBMITTED">SUBMITTED</option>
                  <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                  <option value="PENDING">PENDING</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Invoice #</th>
                      <th className="py-2 pr-3 font-semibold">Restaurant</th>
                      <th className="py-2 pr-3 font-semibold">Plan</th>
                      <th className="py-2 pr-3 font-semibold">Method</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 pr-3 font-semibold">UTR / Ref</th>
                      <th className="py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(revenueData?.transactions ?? []).map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900">
                          {tx.invoiceNumber}
                        </td>
                        <td className="py-2 pr-3 font-medium text-slate-800">{tx.tenantName}</td>
                        <td className="py-2 pr-3 text-slate-600">
                          {tx.planName} ({tx.billingCycle})
                        </td>
                        <td className="py-2 pr-3 text-slate-600">{tx.paymentMethod}</td>
                        <td className="py-2 pr-3">
                          <Badge
                            variant={
                              tx.status === 'PAID'
                                ? 'success'
                                : tx.status === 'REJECTED' || tx.status === 'FAILED'
                                  ? 'destructive'
                                  : 'warning'
                            }
                          >
                            {tx.status}
                          </Badge>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">
                          {tx.paymentRef ?? '—'}
                        </td>
                        <td className="py-2 text-right font-bold text-slate-900">
                          {formatInrFromPaise(tx.totalPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: AUTONEX PLATFORM UPI QR & PAYMENT CONFIGURATION */}
      {subTab === 'CONFIG' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="border-slate-200 bg-white">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <QrCode className="h-4 w-4 text-primary" />
                Official AutoNex UPI QR
              </CardTitle>
              <CardDescription>
                Displayed to restaurant owners on /dashboard/plan for SaaS subscription payments.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center space-y-4 text-center">
              {paymentConfig?.upiQrImageUrl ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveApiAssetUrl(paymentConfig.upiQrImageUrl) ?? ''}
                    alt="Configured AutoNex UPI QR"
                    className="h-56 w-56 object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-56 w-56 flex-col items-center justify-center rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-amber-800">
                  <AlertTriangle className="mb-2 h-6 w-6" />
                  <p className="text-xs font-semibold">No UPI QR Uploaded</p>
                </div>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {busy ? 'Uploading...' : 'Upload / Replace UPI QR'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={busy}
                  onChange={(e) => void handleUploadQr(e)}
                />
              </label>
              <p className="text-[11px] text-slate-500">PNG, JPG, or WebP • Max 5 MB</p>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Platform Merchant UPI & Billing Settings</CardTitle>
              <CardDescription>
                Strictly Super Admin controlled. Restaurant owners have read-only access to public
                payment details.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleSavePaymentConfig(e)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Platform Merchant UPI ID
                    </label>
                    <Input
                      value={cfgUpiId}
                      onChange={(e) => setCfgUpiId(e.target.value)}
                      placeholder="e.g. mrjackk26@oksbi"
                      className="mt-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Merchant Display Name
                    </label>
                    <Input
                      value={cfgMerchantName}
                      onChange={(e) => setCfgMerchantName(e.target.value)}
                      placeholder="e.g. Jackk"
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Billing Support Email
                    </label>
                    <Input
                      value={cfgSupportEmail}
                      onChange={(e) => setCfgSupportEmail(e.target.value)}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Billing Support Phone
                    </label>
                    <Input
                      value={cfgSupportPhone}
                      onChange={(e) => setCfgSupportPhone(e.target.value)}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    UPI Payment Instructions (Shown to Restaurant Owners)
                  </label>
                  <textarea
                    rows={3}
                    value={cfgInstructions}
                    onChange={(e) => setCfgInstructions(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={cfgRazorpayEnabled}
                    onChange={(e) => setCfgRazorpayEnabled(e.target.checked)}
                  />
                  <span>
                    Enable Automated Razorpay Subscriptions (Keep OFF until Razorpay merchant KYC is
                    live)
                  </span>
                </label>

                <div className="flex justify-end">
                  <Button type="submit" disabled={busy}>
                    {busy ? 'Saving...' : 'Save Payment Configuration'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Reject Payment Submission</h3>
            <p className="mt-1 text-xs text-slate-600">
              Invoice <strong>{rejectTarget.invoiceNumber}</strong> • UTR{' '}
              <strong className="font-mono">{rejectTarget.utrReference}</strong>
            </p>
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">
                Mandatory Rejection Reason *
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., UTR not found in AutoNex bank statement or amount mismatch."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setRejectTarget(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy || rejectReason.trim().length < 5}
                onClick={() => void handleReject()}
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Under Review / Request Info Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Mark Under Review / Request Info</h3>
            <p className="mt-1 text-xs text-slate-600">
              Invoice <strong>{reviewTarget.invoiceNumber}</strong> • UTR{' '}
              <strong className="font-mono">{reviewTarget.utrReference}</strong>
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Message to Restaurant Owner (Optional)
                </label>
                <textarea
                  rows={2}
                  value={infoRequestMsg}
                  onChange={(e) => setInfoRequestMsg(e.target.value)}
                  placeholder="e.g., Please re-upload a clearer UPI transaction screenshot."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Internal Investigation Note (Optional)
                </label>
                <textarea
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setReviewTarget(null)}>
                Cancel
              </Button>
              <Button size="sm" disabled={busy} onClick={() => void handleMarkUnderReview()}>
                Save Under Review
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Protected Screenshot Preview Modal */}
      {screenshotModalUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ImageIcon className="h-4 w-4 text-primary" />
                {screenshotModalTitle}
              </div>
              <button
                type="button"
                onClick={closeScreenshotModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex justify-center bg-slate-50 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={screenshotModalUrl}
                alt="Submitted UPI payment proof screenshot"
                className="max-h-[70vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
