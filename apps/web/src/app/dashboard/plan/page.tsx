'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { formatInrFromPaise } from '@autonex/shared';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  LifeBuoy,
  MessageSquarePlus,
  Printer,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  ApiError,
  apiRequest,
  PlanDto,
  RestaurantUsageTelemetryDto,
  subscribeWorkspaceSync,
  SubscriptionInvoiceDto,
  SubscriptionSummaryDto,
  SupportCaseCategory,
  SupportCaseDto,
  SupportCasePriority,
  TenantStatus,
} from '@/lib/api-client';

interface OwnerSubscriptionResponse {
  tenant: {
    id: string;
    name: string;
    status: TenantStatus;
    pendingSuspensionAfterService: boolean;
    suspensionReason: string | null;
  };
  subscription: SubscriptionSummaryDto | null;
  telemetry: RestaurantUsageTelemetryDto;
  openSupportCasesCount: number;
  invoices: SubscriptionInvoiceDto[];
  availablePlans: PlanDto[];
}

interface DailySummaryResponse {
  exportedAt: string;
  date: string;
  restaurantName: string;
  tenantStatus: string;
  totals: {
    ordersToday: number;
    sessionsToday: number;
    billsGenerated: number;
    billsPaid: number;
    grossSubtotalPaise: number;
    totalDiscountPaise: number;
    totalGstPaise: number;
    totalBilledPaise: number;
    totalCollectedPaise: number;
  };
  paymentMethodTotalsPaise: Record<string, number>;
  bills: Array<{
    billNumber: string;
    status: string;
    subtotalPaise: number;
    discountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    totalPaise: number;
    paidPaise: number;
    createdAt: string;
  }>;
}

interface InvoiceReceiptData {
  receiptNumber: string;
  invoiceDate: string;
  status: string;
  paidAt: string | null;
  paymentRef: string | null;
  hsnSacCode: string;
  billingPeriod: {
    start: string;
    end: string;
    cycle: string;
  };
  issuer: {
    company: string;
    product: string;
    address: string;
    supportEmail: string;
  };
  billTo: {
    restaurantName: string;
    gstin: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  lineItems: Array<{
    description: string;
    period: string;
    amountPaise: number;
    amountINR: number;
  }>;
  taxDetails: {
    gstRatePercent: number;
    cgstPaise: number;
    sgstPaise: number;
    totalTaxPaise: number;
    totalTaxINR: number;
  };
  summary: {
    subtotalPaise: number;
    subtotalINR: number;
    totalPaise: number;
    totalINR: number;
  };
  notes: string | null;
}

export default function OwnerPlanAndSupportPage() {
  const [data, setData] = useState<OwnerSubscriptionResponse | null>(null);
  const [cases, setCases] = useState<SupportCaseDto[]>([]);
  const [dailySummary, setDailySummary] = useState<DailySummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Billing interval toggle: MONTHLY vs YEARLY
  const [cycleTab, setCycleTab] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [changingPlanId, setChangingPlanId] = useState<string | null>(null);
  const [changePlanMessage, setChangePlanMessage] = useState<string | null>(null);

  // Receipt modal state
  const [receiptData, setReceiptData] = useState<InvoiceReceiptData | null>(null);

  // Auto-renew cancel state
  const [cancellingSub, setCancellingSub] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Support ticket form
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<SupportCaseCategory>(SupportCaseCategory.TECHNICAL);
  const [priority, setPriority] = useState<SupportCasePriority>(SupportCasePriority.MEDIUM);
  const [submittingCase, setSubmittingCase] = useState(false);

  // Support reply state per caseId
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingReplyFor, setSendingReplyFor] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [subRes, caseRes, summaryRes] = await Promise.all([
        apiRequest<OwnerSubscriptionResponse>('/subscriptions/current'),
        apiRequest<SupportCaseDto[]>('/subscriptions/support-cases'),
        apiRequest<DailySummaryResponse>('/subscriptions/daily-summary'),
      ]);
      setData(subRes);
      setCases(caseRes);
      setDailySummary(summaryRes);
      if (subRes.subscription?.billingCycle) {
        setCycleTab(subRes.subscription.billingCycle as 'MONTHLY' | 'YEARLY');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load plan and support details');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    return subscribeWorkspaceSync(() => {
      void loadAll();
    });
  }, [loadAll]);

  const handleDownloadCsv = () => {
    if (!dailySummary) return;
    const header = [
      'Bill Number',
      'Status',
      'Subtotal (INR)',
      'Discount (INR)',
      'CGST+SGST (INR)',
      'Total (INR)',
      'Paid (INR)',
      'Created At',
    ];
    const rows = dailySummary.bills.map((b) => [
      b.billNumber,
      b.status,
      (b.subtotalPaise / 100).toFixed(2),
      (b.discountPaise / 100).toFixed(2),
      ((b.cgstPaise + b.sgstPaise) / 100).toFixed(2),
      (b.totalPaise / 100).toFixed(2),
      (b.paidPaise / 100).toFixed(2),
      b.createdAt,
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ordino-settlement-summary-${dailySummary.date}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handlePlanChange = async (plan: PlanDto) => {
    setChangingPlanId(plan.id);
    setError(null);
    setNotice(null);
    setChangePlanMessage(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        action: string;
        message?: string;
        invoice?: SubscriptionInvoiceDto;
        checkoutSession?: {
          message?: string;
          provider?: string;
          invoiceNumber?: string;
          totalPaise?: number;
        };
      }>('/subscriptions/change-plan', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.id,
          billingCycle: cycleTab,
        }),
      });

      if (res.action === 'PLAN_SWITCHED') {
        setNotice(res.message || `Switched plan to ${plan.name}.`);
      } else {
        const msg =
          res.checkoutSession?.message ||
          `Plan change requested for ${plan.name}. Invoice #${res.invoice?.invoiceNumber ?? ''} generated. Please complete payment to activate.`;
        setChangePlanMessage(msg);
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to request plan change');
    } finally {
      setChangingPlanId(null);
    }
  };

  const handleCancelAutoRenew = async () => {
    setCancellingSub(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/subscriptions/cancel', {
        method: 'POST',
        body: JSON.stringify({
          reason: cancelReason.trim() || 'Owner requested non-renewal via dashboard',
          cancelImmediately: false,
        }),
      });
      setNotice(
        'Auto-renew disabled. Your subscription will remain operational until the end of the current billing cycle.',
      );
      setShowCancelConfirm(false);
      setCancelReason('');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to disable auto-renew');
    } finally {
      setCancellingSub(false);
    }
  };

  const handleViewReceipt = async (invoiceId: string) => {
    setError(null);
    try {
      const receipt = await apiRequest<InvoiceReceiptData>(
        `/subscriptions/invoices/${invoiceId}/receipt`,
      );
      setReceiptData(receipt);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load tax invoice receipt');
    }
  };

  const handleCreateCase = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingCase(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<SupportCaseDto>('/subscriptions/support-cases', {
        method: 'POST',
        body: JSON.stringify({ subject, description, category, priority }),
      });
      setSubject('');
      setDescription('');
      setNotice(
        'Support case submitted. ORDINO support team (AutoNex Technologies) will respond shortly.',
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create support case');
    } finally {
      setSubmittingCase(false);
    }
  };

  const handleReplyCase = async (caseId: string) => {
    const body = replyDrafts[caseId]?.trim();
    if (!body) return;
    setSendingReplyFor(caseId);
    setError(null);
    try {
      await apiRequest(`/subscriptions/support-cases/${caseId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
      setReplyDrafts((prev) => ({ ...prev, [caseId]: '' }));
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send reply');
    } finally {
      setSendingReplyFor(null);
    }
  };

  const sub = data?.subscription;
  const telemetry = data?.telemetry;

  const isExpiredOrLocked = sub?.status === 'EXPIRED' || sub?.evaluation?.isReadOnlyLocked;
  const isInGrace = sub?.status === 'GRACE' || sub?.evaluation?.inGracePeriod;
  const isPastDue = sub?.status === 'PAST_DUE';

  return (
    <DashboardShell
      title="SaaS Subscription & Billing"
      subtitle="Manage your ORDINO software license, billing interval, official tax invoices, and platform support."
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-600 hover:text-rose-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Access Control & Lifecycle Notices */}
      {isExpiredOrLocked && (
        <div className="mb-6 rounded-2xl border border-rose-300 bg-rose-50/90 p-5 text-rose-950 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-bold text-base text-rose-900">
                ORDINO Subscription Expired — Read-Only Mode Active
              </h3>
              <p className="text-sm text-rose-800">
                Your software license has expired. To safeguard diner experience, any in-flight
                meals can be completed and settled normally. You can export today&apos;s settlement
                CSV anytime. To resume live table ordering and kitchen tickets, select a plan below
                or contact AutoNex billing.
              </p>
            </div>
          </div>
        </div>
      )}

      {isInGrace && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50/90 p-5 text-amber-950 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-6 w-6 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-bold text-base text-amber-900">
                Grace Period Active — {sub?.evaluation?.graceDaysRemaining ?? 3} Days Remaining
              </h3>
              <p className="text-sm text-amber-800">
                Your billing period has concluded. Full live ordering and KDS features remain
                operational during the grace window. Please renew your plan below to prevent
                transition to read-only mode.
              </p>
            </div>
          </div>
        </div>
      )}

      {isPastDue && (
        <div className="mb-6 rounded-2xl border border-orange-300 bg-orange-50/90 p-5 text-orange-950 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-6 w-6 text-orange-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-bold text-base text-orange-900">Renewal Payment Past Due</h3>
              <p className="text-sm text-orange-800">
                A pending renewal payment is awaiting reconciliation. Please review your invoice
                below or contact AutoNex support to record your UTR/Reference.
              </p>
            </div>
          </div>
        </div>
      )}

      {changePlanMessage && (
        <div className="mb-6 rounded-2xl border border-sky-300 bg-sky-50 p-5 text-sky-950 shadow-sm flex items-start justify-between">
          <div className="flex items-start gap-3">
            <CreditCard className="h-6 w-6 text-sky-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-bold text-base text-sky-900">Invoice Generated & Next Steps</h3>
              <p className="text-sm text-sky-800">{changePlanMessage}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setChangePlanMessage(null)}
            className="text-sky-600 hover:text-sky-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading subscription and usage summary...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Current Plan Overview + Daily Summary Export */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 px-3 py-1 text-xs font-semibold text-orange-700">
                      <Sparkles className="h-3.5 w-3.5 text-orange-600" />
                      {sub ? `ORDINO ${sub.plan.name}` : 'Trial Pending'}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        sub?.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : sub?.status === 'TRIAL'
                            ? 'bg-sky-100 text-sky-800'
                            : sub?.status === 'GRACE'
                              ? 'bg-amber-100 text-amber-800'
                              : sub?.status === 'PAST_DUE'
                                ? 'bg-orange-100 text-orange-800'
                                : sub?.status === 'CANCELLED'
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {sub?.status || 'PENDING'}
                    </span>
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-slate-900">{data?.tenant.name}</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {sub?.plan.description ||
                      'Full-stack table ordering, Gujarat & Hindi KDS, and GST billing.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadAll()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </button>
                  {sub?.autoRenew && (
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(true)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Disable Auto-Renew
                    </button>
                  )}
                </div>
              </div>

              {sub && (
                <div className="mt-5 grid gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">Billing Interval</p>
                    <p className="mt-1 text-base font-bold text-slate-900">
                      {sub.billingCycle}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        (
                        {formatInrFromPaise(
                          sub.billingCycle === 'YEARLY'
                            ? sub.plan.yearlyPricePaise
                            : sub.plan.monthlyPricePaise,
                        )}
                        )
                      </span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">Expiry / Next Renewal</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">
                      {sub.currentPeriodEnd
                        ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })
                        : sub.trialEndsAt
                          ? new Date(sub.trialEndsAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">Remaining Window</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">
                      {sub.evaluation.inGracePeriod
                        ? `${sub.evaluation.graceDaysRemaining} grace days left`
                        : `${sub.evaluation.daysRemaining} days left`}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">Auto-Renewal</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">
                      {sub.autoRenew ? (
                        <span className="text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Active (ON)
                        </span>
                      ) : (
                        <span className="text-slate-500">Disabled (OFF)</span>
                      )}
                    </p>
                  </div>
                </div>
              )}

              {telemetry && sub && (
                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">Tables Used</p>
                    <p className="text-sm font-bold text-slate-900">
                      {telemetry.tablesCount} / {sub.plan.maxTables}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Active Staff</p>
                    <p className="text-sm font-bold text-slate-900">
                      {telemetry.staffCount} / {sub.plan.maxStaff}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">30d Orders</p>
                    <p className="text-sm font-bold text-slate-900">{telemetry.ordersLast30Days}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">30d Revenue</p>
                    <p className="text-sm font-bold text-slate-900">
                      {formatInrFromPaise(telemetry.revenueLast30DaysPaise)}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Daily Summary Settlement Export Card (Always active even when locked) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-slate-900">
                  <FileText className="h-5 w-5 text-orange-600" />
                  <h3 className="font-bold">Today&apos;s Settlement Export</h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Unrestricted access: download your counter accounts and daily payment
                  reconciliation anytime.
                </p>

                {dailySummary && (
                  <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Date</span>
                      <span className="font-semibold text-slate-900">{dailySummary.date}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Bills Paid</span>
                      <span className="font-semibold text-slate-900">
                        {dailySummary.totals.billsPaid} of {dailySummary.totals.billsGenerated}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Collected Total</span>
                      <span className="font-bold text-emerald-700">
                        {formatInrFromPaise(dailySummary.totals.totalCollectedPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Cash / UPI</span>
                      <span className="font-medium text-slate-800">
                        {formatInrFromPaise(dailySummary.paymentMethodTotalsPaise.CASH ?? 0)} /{' '}
                        {formatInrFromPaise(dailySummary.paymentMethodTotalsPaise.UPI_MANUAL ?? 0)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={!dailySummary}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                Download Settlement CSV
              </button>
            </div>
          </div>

          {/* Configurable Plans Section */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Available ORDINO Subscription Plans
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Select a plan tailored to your restaurant floor layout and staff volume. Prices
                  are transparent & configurable.
                </p>
              </div>

              {/* Monthly / Annual Toggle */}
              <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setCycleTab('MONTHLY')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                    cycleTab === 'MONTHLY'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Monthly Billing
                </button>
                <button
                  type="button"
                  onClick={() => setCycleTab('YEARLY')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 ${
                    cycleTab === 'YEARLY'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Annual Billing
                  <span className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.2 rounded font-semibold">
                    Save 17%
                  </span>
                </button>
              </div>
            </div>

            {/* Plan Cards Grid */}
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {data?.availablePlans.map((plan) => {
                const isCurrent = sub?.plan.id === plan.id;
                const isBusy = changingPlanId === plan.id;
                const pricePaise =
                  cycleTab === 'YEARLY' ? plan.yearlyPricePaise : plan.monthlyPricePaise;

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border p-5 flex flex-col justify-between transition-shadow hover:shadow-md ${
                      isCurrent
                        ? 'border-orange-500 bg-orange-50/20 ring-1 ring-orange-500'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-lg text-slate-900">{plan.name}</span>
                        {isCurrent && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800">
                            <CheckCircle2 className="h-3 w-3" /> Current
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-slate-600 min-h-[32px]">{plan.description}</p>

                      <div className="mt-4 pt-3 border-t border-slate-100">
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-extrabold text-slate-900">
                            {formatInrFromPaise(pricePaise)}
                          </span>
                          <span className="text-xs text-slate-500">
                            /{cycleTab === 'YEARLY' ? 'year' : 'month'} + 18% GST
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 space-y-2 text-xs text-slate-700">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>
                            Up to <strong>{plan.maxTables}</strong> dining tables
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>
                            Up to <strong>{plan.maxStaff}</strong> staff logins
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>
                            <strong>{plan.graceDays}</strong>-day safety grace period
                          </span>
                        </div>
                        {plan.features?.map((feat, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-100">
                      {isCurrent ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-500 cursor-not-allowed"
                        >
                          Current Active Plan
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePlanChange(plan)}
                          className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                        >
                          {isBusy ? (
                            'Processing...'
                          ) : (
                            <>
                              Switch to {plan.name}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Billing & Invoice History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Subscription Invoices & Payment Receipts
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Official GST-compliant tax invoices for your ORDINO SaaS software subscriptions.
                </p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              {data?.invoices.length ? (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Invoice #</th>
                      <th className="py-2.5 pr-4 font-semibold">Billing Period</th>
                      <th className="py-2.5 pr-4 font-semibold">Plan & Cycle</th>
                      <th className="py-2.5 pr-4 font-semibold">Base + GST</th>
                      <th className="py-2.5 pr-4 font-semibold">Total Amount</th>
                      <th className="py-2.5 pr-4 font-semibold">Status</th>
                      <th className="py-2.5 pr-4 font-semibold">Reference</th>
                      <th className="py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-mono font-bold text-slate-900">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">
                          {new Date(inv.periodStart).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                          })}{' '}
                          –{' '}
                          {new Date(inv.periodEnd).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-3 pr-4 text-slate-800 font-medium">
                          {inv.planName || 'Standard'} ({inv.billingCycle})
                        </td>
                        <td className="py-3 pr-4 text-slate-500">
                          {formatInrFromPaise(inv.amountPaise)} + {formatInrFromPaise(inv.taxPaise)}
                        </td>
                        <td className="py-3 pr-4 font-bold text-slate-900">
                          {formatInrFromPaise(inv.totalPaise)}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              inv.status === 'PAID'
                                ? 'bg-emerald-100 text-emerald-800'
                                : inv.status === 'FAILED'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-mono text-[11px] text-slate-500">
                          {inv.paymentRef || '—'}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleViewReceipt(inv.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <FileText className="h-3 w-3 text-orange-600" />
                            Tax Receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">
                  No subscription invoices recorded yet. You are currently on an active Free Trial.
                </p>
              )}
            </div>
          </div>

          {/* Support Desk Integration */}
          <div className="grid gap-6 lg:grid-cols-3">
            <form
              onSubmit={handleCreateCase}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="h-5 w-5 text-orange-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Raise Support / Billing Request
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Reach AutoNex platform engineers for plan upgrades, hardware setup or billing
                questions.
              </p>
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportCaseCategory)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {Object.values(SupportCaseCategory).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as SupportCasePriority)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {Object.values(SupportCasePriority).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Subject</label>
                  <input
                    required
                    minLength={4}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g., Request Pro plan annual renewal via NEFT"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Details</label>
                  <textarea
                    required
                    minLength={10}
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Provide details of your request or billing reference..."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingCase}
                  className="w-full rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {submittingCase ? 'Submitting...' : 'Submit Support Request'}
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
              <div className="flex items-center gap-2">
                <LifeBuoy className="h-5 w-5 text-orange-600" />
                <h3 className="text-base font-bold text-slate-900">Your Support Cases</h3>
              </div>

              <div className="mt-4 space-y-4">
                {cases.length === 0 ? (
                  <p className="text-sm text-slate-500">No support cases raised yet.</p>
                ) : (
                  cases.map((sc) => (
                    <div key={sc.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-mono font-bold text-slate-500">
                            {sc.caseNumber}
                          </span>{' '}
                          <span className="font-bold text-slate-900">{sc.subject}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            {sc.priority}
                          </span>
                          <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-700">
                            {sc.status}
                          </span>
                        </div>
                      </div>
                      <p className="mt-2 text-sm text-slate-700">{sc.description}</p>
                      {sc.resolutionNotes && (
                        <div className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                          <span className="font-semibold">Resolution:</span> {sc.resolutionNotes}
                        </div>
                      )}

                      {sc.notes && sc.notes.length > 0 && (
                        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                          {sc.notes.map((n) => (
                            <div
                              key={n.id}
                              className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700"
                            >
                              <span className="font-semibold text-slate-900">
                                {n.authorName || n.authorRole}
                              </span>{' '}
                              <span className="text-slate-400">
                                ({new Date(n.createdAt).toLocaleString()})
                              </span>
                              <p className="mt-1">{n.body}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {sc.status !== 'CLOSED' && (
                        <div className="mt-3 flex gap-2">
                          <input
                            value={replyDrafts[sc.id] ?? ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [sc.id]: e.target.value }))
                            }
                            placeholder="Add follow-up note..."
                            className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={sendingReplyFor === sc.id}
                            onClick={() => handleReplyCase(sc.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Send className="h-3 w-3" /> Send
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Official Tax Invoice Receipt Modal */}
      {receiptData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-orange-600 px-2 py-0.5 text-xs font-bold text-white tracking-wide">
                    ORDINO
                  </span>
                  <span className="text-xs text-slate-500">Tax Invoice / Receipt</span>
                </div>
                <h3 className="mt-1 text-xl font-bold text-slate-900">
                  {receiptData.receiptNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 text-xs text-slate-600 sm:grid-cols-2 sm:gap-6">
              <div>
                <p className="font-bold uppercase tracking-wider text-slate-400">Issued By</p>
                <p className="mt-1 font-bold text-slate-900">{receiptData.issuer.company}</p>
                <p className="text-slate-700">{receiptData.issuer.product}</p>
                <p>{receiptData.issuer.address}</p>
                <p>Email: {receiptData.issuer.supportEmail}</p>
                <p className="mt-1 font-semibold text-slate-700">
                  SAC Code: {receiptData.hsnSacCode}
                </p>
              </div>
              <div>
                <p className="font-bold uppercase tracking-wider text-slate-400">Billed To</p>
                <p className="mt-1 font-bold text-slate-900">{receiptData.billTo.restaurantName}</p>
                {receiptData.billTo.gstin && <p>GSTIN: {receiptData.billTo.gstin}</p>}
                {receiptData.billTo.address && <p>{receiptData.billTo.address}</p>}
                {receiptData.billTo.phone && <p>Phone: {receiptData.billTo.phone}</p>}
                {receiptData.billTo.email && <p>Email: {receiptData.billTo.email}</p>}
              </div>
            </div>

            <div className="mt-6 overflow-x-auto border-t border-slate-100 pt-4">
              <table className="w-full min-w-[440px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Description</th>
                    <th className="py-2 pr-4 font-semibold">Service Period</th>
                    <th className="py-2 text-right font-semibold">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receiptData.lineItems.map((item, i) => (
                    <tr key={i}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{item.description}</td>
                      <td className="py-2.5 pr-4 text-slate-500">{item.period}</td>
                      <td className="py-2.5 text-right font-bold text-slate-900">
                        {formatInrFromPaise(item.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-right text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span>{formatInrFromPaise(receiptData.summary.subtotalPaise)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>CGST (9%):</span>
                  <span>{formatInrFromPaise(receiptData.taxDetails.cgstPaise)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>SGST (9%):</span>
                  <span>{formatInrFromPaise(receiptData.taxDetails.sgstPaise)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                  <span>Total (INR):</span>
                  <span>{formatInrFromPaise(receiptData.summary.totalPaise)}</span>
                </div>
              </div>

              {receiptData.paymentRef && (
                <div className="mt-4 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 flex justify-between">
                  <span>Payment Reference:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {receiptData.paymentRef}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Disable Subscription Auto-Renew?</h3>
            <p className="mt-2 text-xs text-slate-600">
              Disabling auto-renew will allow your restaurant to continue operating until your
              current period ends (
              {sub?.currentPeriodEnd
                ? new Date(sub.currentPeriodEnd).toLocaleDateString()
                : 'period end'}
              ). After that, the workspace will enter the safety grace period.
            </p>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">
                Reason (Optional)
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Let us know how we can improve..."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Keep Auto-Renew
              </button>
              <button
                type="button"
                disabled={cancellingSub}
                onClick={handleCancelAutoRenew}
                className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {cancellingSub ? 'Updating...' : 'Confirm Disable'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
