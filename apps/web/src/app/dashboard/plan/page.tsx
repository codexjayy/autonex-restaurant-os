'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { formatInrFromPaise } from '@autonex/shared';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Info,
  LifeBuoy,
  MessageSquarePlus,
  Printer,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  ApiError,
  apiRequest,
  fetchAuthenticatedBlob,
  PlanDto,
  PlatformPaymentConfigDto,
  resolveApiAssetUrl,
  RestaurantUsageTelemetryDto,
  submitOwnerUpiPaymentProof,
  subscribeWorkspaceSync,
  SubscriptionInvoiceDto,
  SubscriptionInvoiceLatestSubmissionDto,
  SubscriptionSummaryDto,
  SupportCaseCategory,
  SupportCaseDto,
  SupportCasePriority,
  TenantStatus,
} from '@/lib/api-client';

type EnrichedSubscriptionInvoiceDto = SubscriptionInvoiceDto & {
  paymentMethod?: string;
  latestSubmission?: SubscriptionInvoiceLatestSubmissionDto | null;
};

interface OwnerSubscriptionResponse {
  tenant: {
    id: string;
    name: string;
    status: TenantStatus;
    pendingSuspensionAfterService: boolean;
    suspensionReason: string | null;
  };
  subscription: SubscriptionSummaryDto | null;
  renewalMode?: 'RAZORPAY_AUTO' | 'MANUAL_UPI';
  paymentConfig?: PlatformPaymentConfigDto;
  telemetry: RestaurantUsageTelemetryDto;
  openSupportCasesCount: number;
  invoices: EnrichedSubscriptionInvoiceDto[];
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

function toLocalDateTimeInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function invoiceStatusBadge(status: string) {
  switch (status) {
    case 'PAID':
      return {
        label: 'PAID (VERIFIED)',
        cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'SUBMITTED':
      return { label: 'PENDING VERIFICATION', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
    case 'UNDER_REVIEW':
      return { label: 'UNDER REVIEW', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
    case 'REJECTED':
      return { label: 'REJECTED', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
    case 'FAILED':
    case 'VOID':
      return { label: status, cls: 'bg-slate-200 text-slate-700 border-slate-300' };
    default:
      return { label: 'PENDING PAYMENT', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
  }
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
  const [confirmPlanTarget, setConfirmPlanTarget] = useState<PlanDto | null>(null);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);

  // Static UPI Payment Modal state
  const [upiModalInvoice, setUpiModalInvoice] = useState<EnrichedSubscriptionInvoiceDto | null>(
    null,
  );
  const [utrReference, setUtrReference] = useState('');
  const [amountPaidInr, setAmountPaidInr] = useState('');
  const [paidAtInput, setPaidAtInput] = useState(() => toLocalDateTimeInputValue(new Date()));
  const [upiApp, setUpiApp] = useState('Google Pay');
  const [payerName, setPayerName] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Receipt modal state
  const [receiptData, setReceiptData] = useState<InvoiceReceiptData | null>(null);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);

  // Auto-renew cancel state (only when Razorpay auto-renew is active)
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

  const openUpiModalForInvoice = (inv: EnrichedSubscriptionInvoiceDto) => {
    setUpiModalInvoice(inv);
    setUtrReference('');
    setAmountPaidInr((inv.totalPaise / 100).toFixed(2));
    setPaidAtInput(toLocalDateTimeInputValue(new Date()));
    setUpiApp('Google Pay');
    setPayerName(data?.tenant?.name ?? '');
    setScreenshotFile(null);
    setError(null);
  };

  const handleConfirmGenerateInvoice = async () => {
    if (!confirmPlanTarget) return;
    setGeneratingInvoice(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        action: string;
        message?: string;
        invoice?: EnrichedSubscriptionInvoiceDto;
      }>('/subscriptions/change-plan', {
        method: 'POST',
        body: JSON.stringify({
          planId: confirmPlanTarget.id,
          billingCycle: cycleTab,
          initiatePayment: true,
        }),
      });

      setConfirmPlanTarget(null);
      await loadAll();

      if (res.invoice) {
        setNotice(
          `Invoice ${res.invoice.invoiceNumber} generated for ${confirmPlanTarget.name} (${cycleTab}). Complete UPI payment and submit your UTR below.`,
        );
        openUpiModalForInvoice(res.invoice);
      } else {
        setNotice(res.message || `Plan updated to ${confirmPlanTarget.name}.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate subscription invoice');
    } finally {
      setGeneratingInvoice(false);
    }
  };

  const handleSubmitUpiProof = async (e: FormEvent) => {
    e.preventDefault();
    if (!upiModalInvoice || submittingProof) return;

    const cleanedUtr = utrReference.trim().toUpperCase();
    if (!/^[A-Z0-9-]{6,64}$/.test(cleanedUtr)) {
      setError('Please enter a valid 6–64 character UTR / UPI reference number.');
      return;
    }

    const parsedInr = Number.parseFloat(amountPaidInr);
    if (!Number.isFinite(parsedInr) || parsedInr <= 0) {
      setError('Please enter a valid payment amount.');
      return;
    }
    const submittedAmountPaise = Math.round(parsedInr * 100);
    if (submittedAmountPaise !== upiModalInvoice.totalPaise) {
      setError(
        `Amount paid (${formatInrFromPaise(submittedAmountPaise)}) must match the exact invoice payable total (${formatInrFromPaise(upiModalInvoice.totalPaise)}).`,
      );
      return;
    }

    const parsedDate = new Date(paidAtInput);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Please provide a valid payment date and time.');
      return;
    }

    setSubmittingProof(true);
    setError(null);
    setNotice(null);
    try {
      const res = await submitOwnerUpiPaymentProof(upiModalInvoice.id, {
        utrReference: cleanedUtr,
        submittedAmountPaise,
        paidAt: parsedDate.toISOString(),
        upiApp,
        payerName: payerName.trim() || undefined,
        screenshot: screenshotFile,
      });
      setUpiModalInvoice(null);
      setNotice(
        res.message ||
          'Payment details submitted. Your subscription will activate after AutoNex verifies the payment.',
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit UPI payment details');
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleCopyUpiId = async (upiId: string) => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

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

  const handleDownloadInvoicePdf = async (inv: EnrichedSubscriptionInvoiceDto) => {
    setDownloadingPdfId(inv.id);
    setError(null);
    try {
      const blob = await fetchAuthenticatedBlob(`/subscriptions/invoices/${inv.id}/receipt/pdf`);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv.invoiceNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to download PDF receipt');
    } finally {
      setDownloadingPdfId(null);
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
  const paymentConfig = data?.paymentConfig;
  const gstRateBps = paymentConfig?.saasGstRateBps ?? 1800;
  const gstPercent = gstRateBps / 100;
  const isManualRenewalMode = (data?.renewalMode ?? 'MANUAL_UPI') === 'MANUAL_UPI';

  const isExpiredOrLocked = sub?.status === 'EXPIRED' || sub?.evaluation?.isReadOnlyLocked;
  const isInGrace =
    !isExpiredOrLocked && (sub?.status === 'GRACE' || sub?.evaluation?.inGracePeriod);
  const isPastDue = !isExpiredOrLocked && !isInGrace && sub?.status === 'PAST_DUE';

  const billingSummary = useMemo(() => {
    const invoices = data?.invoices ?? [];
    let paidPaise = 0;
    let outstandingPaise = 0;
    let pendingVerificationCount = 0;
    for (const inv of invoices) {
      if (inv.status === 'PAID') {
        paidPaise += inv.totalPaise;
      } else if (
        inv.status === 'PENDING' ||
        inv.status === 'SUBMITTED' ||
        inv.status === 'UNDER_REVIEW' ||
        inv.status === 'REJECTED'
      ) {
        outstandingPaise += inv.totalPaise;
        if (inv.status === 'SUBMITTED' || inv.status === 'UNDER_REVIEW') {
          pendingVerificationCount += 1;
        }
      }
    }
    return { paidPaise, outstandingPaise, pendingVerificationCount };
  }, [data?.invoices]);

  const upiDeepLink = useMemo(() => {
    if (!upiModalInvoice || !paymentConfig?.isConfigured || !paymentConfig.upiId) return null;
    const params = new URLSearchParams({
      pa: paymentConfig.upiId,
      pn: paymentConfig.upiMerchantName || 'AutoNex Technologies',
      am: (upiModalInvoice.totalPaise / 100).toFixed(2),
      cu: 'INR',
      tn: `ORDINO ${upiModalInvoice.invoiceNumber}`,
    });
    return `upi://pay?${params.toString()}`;
  }, [upiModalInvoice, paymentConfig]);

  return (
    <DashboardShell
      title="Plan & Support"
      subtitle="Manage your ORDINO software subscription, UPI billing invoices, and AutoNex platform support."
      hideSubscriptionBanner
    >
      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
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
        <div
          role="status"
          className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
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

      {/* Single consolidated lifecycle status banner (no duplicates!) */}
      {isExpiredOrLocked && (
        <div className="mb-6 rounded-2xl border border-rose-300 bg-rose-50/90 p-5 text-rose-950 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
            <div className="space-y-1">
              <h3 className="text-base font-bold text-rose-900">
                ORDINO Subscription Expired — Read-Only Mode Active
              </h3>
              <p className="text-sm text-rose-800">
                Your software license has expired. Active dine-in sessions can still be settled
                normally and daily reports remain downloadable. Select a plan below and submit your
                UPI payment reference to reactivate live ordering and KDS.
              </p>
            </div>
          </div>
        </div>
      )}

      {isInGrace && (
        <div
          data-testid="plan-grace-banner"
          className="mb-6 rounded-2xl border border-amber-300 bg-amber-50/90 p-5 text-amber-950 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <h3 className="text-base font-bold text-amber-900">
                Grace Period Active — {sub?.evaluation?.graceDaysRemaining ?? 3} Days Remaining
              </h3>
              <p className="text-sm text-amber-800">
                Your billing period has ended, and full operations remain available during the
                safety grace window. Renew your plan via UPI below so AutoNex can verify and extend
                your subscription without interruption.
              </p>
            </div>
          </div>
        </div>
      )}

      {isPastDue && (
        <div className="mb-6 rounded-2xl border border-orange-300 bg-orange-50/90 p-5 text-orange-950 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-orange-600" />
            <div className="space-y-1">
              <h3 className="text-base font-bold text-orange-900">Renewal Payment Past Due</h3>
              <p className="text-sm text-orange-800">
                Please pay your pending invoice below via AutoNex UPI QR and submit your UTR
                reference for verification.
              </p>
            </div>
          </div>
        </div>
      )}

      {billingSummary.pendingVerificationCount > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/90 p-4 text-sky-950">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
          <div className="text-sm">
            <span className="font-semibold text-sky-900">
              {billingSummary.pendingVerificationCount} UPI payment submission
              {billingSummary.pendingVerificationCount > 1 ? 's' : ''} awaiting AutoNex
              verification.
            </span>{' '}
            Your subscription activates automatically as soon as AutoNex verifies the UTR against
            bank settlement.
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading subscription and billing details...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Current Subscription Overview + Today's Settlement Export */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                      <Sparkles className="h-3.5 w-3.5 text-orange-600" />
                      {sub ? `ORDINO ${sub.plan.name}` : 'Trial Pending'}
                    </span>
                    <span
                      data-testid="current-subscription-status"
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
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                      {isManualRenewalMode ? 'Manual renewal (UPI)' : 'Automated renewal'}
                    </span>
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-slate-900">{data?.tenant.name}</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {sub?.plan.description ||
                      'QR table ordering, live Kitchen Display (KDS), waiter floor ops, and GST billing.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadAll()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </button>
                  {!isManualRenewalMode && sub?.autoRenew && (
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
                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">Billing Interval</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">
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
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      {sub.status === 'TRIAL' ? 'Trial Ends' : 'Period Expiry / Next Due'}
                    </p>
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
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {sub.evaluation.inGracePeriod
                        ? `${sub.evaluation.graceDaysRemaining} grace days left`
                        : `${sub.evaluation.daysRemaining} days remaining`}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">Renewal Mode</p>
                    <p
                      data-testid="subscription-renewal-mode"
                      className="mt-1 text-sm font-bold text-slate-900"
                    >
                      {isManualRenewalMode ? (
                        <span className="text-slate-800">Manual renewal</span>
                      ) : sub.autoRenew ? (
                        <span className="flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Auto-Renew ON
                        </span>
                      ) : (
                        <span className="text-slate-500">Manual renewal</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {isManualRenewalMode
                        ? 'Pay via AutoNex UPI QR before due date'
                        : 'Managed via payment mandate'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">Paid / Outstanding</p>
                    <p className="mt-1 text-sm font-bold text-emerald-700">
                      {formatInrFromPaise(billingSummary.paidPaise)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Due:{' '}
                      <span
                        className={
                          billingSummary.outstandingPaise > 0
                            ? 'font-semibold text-amber-700'
                            : 'text-slate-500'
                        }
                      >
                        {formatInrFromPaise(billingSummary.outstandingPaise)}
                      </span>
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

            {/* Today's Settlement Export Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div>
                <div className="flex items-center gap-2 text-slate-900">
                  <FileText className="h-5 w-5 text-orange-600" />
                  <h3 className="font-bold">Today&apos;s Settlement Export</h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Always available even in read-only mode: download today&apos;s counter accounts
                  and reconciliation CSV.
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

          {/* Available Plans Section */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Available ORDINO Subscription Plans
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Choose your plan and billing interval. Payments are made directly to AutoNex via
                  official UPI QR and activated after verification.
                </p>
              </div>

              <div className="flex items-center gap-2 self-start rounded-xl bg-slate-100 p-1 sm:self-auto">
                <button
                  type="button"
                  onClick={() => setCycleTab('MONTHLY')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    cycleTab === 'MONTHLY'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setCycleTab('YEARLY')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    cycleTab === 'YEARLY'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Yearly
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                    Save ~17%
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {data?.availablePlans.map((plan) => {
                const isCurrentPlan = sub?.plan.id === plan.id && sub?.status === 'ACTIVE';
                const basePaise =
                  cycleTab === 'YEARLY' ? plan.yearlyPricePaise : plan.monthlyPricePaise;
                const taxPaise = Math.round((basePaise * gstRateBps) / 10000);
                const totalPaise = basePaise + taxPaise;

                return (
                  <div
                    key={plan.id}
                    data-testid={`plan-card-${plan.code.toLowerCase()}`}
                    className={`flex flex-col justify-between rounded-2xl border p-5 transition-shadow hover:shadow-md ${
                      isCurrentPlan
                        ? 'border-orange-500 bg-orange-50/20 ring-1 ring-orange-500'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-lg font-bold text-slate-900">{plan.name}</span>
                        {isCurrentPlan && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800">
                            <CheckCircle2 className="h-3 w-3" /> Active
                          </span>
                        )}
                      </div>

                      <p className="mt-1 min-h-[32px] text-xs text-slate-600">{plan.description}</p>

                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-extrabold text-slate-900">
                            {formatInrFromPaise(basePaise)}
                          </span>
                          <span className="text-xs text-slate-500">
                            /{cycleTab === 'YEARLY' ? 'year' : 'month'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          + {gstPercent}% GST ({formatInrFromPaise(taxPaise)}) ={' '}
                          <strong className="text-slate-800">
                            {formatInrFromPaise(totalPaise)} total payable
                          </strong>
                        </p>
                      </div>

                      <div className="mt-4 space-y-2 text-xs text-slate-700">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          <span>
                            Up to <strong>{plan.maxTables}</strong> dining tables
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          <span>
                            Up to <strong>{plan.maxStaff}</strong> staff logins
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          <span>
                            <strong>{plan.graceDays}</strong>-day safety grace period
                          </span>
                        </div>
                        {plan.features?.map((feat, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-6 border-t border-slate-100 pt-4">
                      <button
                        type="button"
                        onClick={() => setConfirmPlanTarget(plan)}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-colors ${
                          isCurrentPlan
                            ? 'border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100'
                            : 'bg-orange-600 text-white hover:bg-orange-700'
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        {isCurrentPlan
                          ? `Renew ${plan.name} via UPI`
                          : `Subscribe to ${plan.name} via UPI`}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Invoice & Payment History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Subscription Invoices & Payment History
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Official GST-compliant invoices. Submit UPI payment proof for pending invoices or
                  download verified receipts.
                </p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              {data?.invoices.length ? (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Invoice #</th>
                      <th className="py-2.5 pr-4 font-semibold">Period</th>
                      <th className="py-2.5 pr-4 font-semibold">Plan & Cycle</th>
                      <th className="py-2.5 pr-4 font-semibold">Base + GST</th>
                      <th className="py-2.5 pr-4 font-semibold">Total</th>
                      <th className="py-2.5 pr-4 font-semibold">Status</th>
                      <th className="py-2.5 pr-4 font-semibold">UTR / Ref</th>
                      <th className="py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.invoices.map((inv) => {
                      const badge = invoiceStatusBadge(inv.status);
                      const canSubmitUpi =
                        inv.status === 'PENDING' ||
                        inv.status === 'REJECTED' ||
                        inv.status === 'UNDER_REVIEW';
                      const subInfo = inv.latestSubmission;

                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 align-top font-mono font-bold text-slate-900">
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-3 pr-4 align-top text-slate-600">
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
                          <td className="py-3 pr-4 align-top font-medium text-slate-800">
                            {inv.planName || 'Standard'} ({inv.billingCycle})
                          </td>
                          <td className="py-3 pr-4 align-top text-slate-500">
                            {formatInrFromPaise(inv.amountPaise)} +{' '}
                            {formatInrFromPaise(inv.taxPaise)}
                          </td>
                          <td className="py-3 pr-4 align-top font-bold text-slate-900">
                            {formatInrFromPaise(inv.totalPaise)}
                          </td>
                          <td className="py-3 pr-4 align-top">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            {subInfo?.rejectionReason && inv.status === 'REJECTED' && (
                              <p className="mt-1 max-w-[220px] text-[11px] text-rose-700">
                                <XCircle className="mr-1 inline h-3 w-3" />
                                {subInfo.rejectionReason}
                              </p>
                            )}
                            {subInfo?.infoRequestMessage && inv.status === 'UNDER_REVIEW' && (
                              <p className="mt-1 max-w-[220px] text-[11px] text-indigo-700">
                                <Info className="mr-1 inline h-3 w-3" />
                                {subInfo.infoRequestMessage}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-4 align-top font-mono text-[11px] text-slate-600">
                            {inv.paymentRef || subInfo?.utrReference || '—'}
                          </td>
                          <td className="py-3 align-top text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {canSubmitUpi && (
                                <button
                                  type="button"
                                  data-testid={`pay-upi-btn-${inv.invoiceNumber}`}
                                  onClick={() => openUpiModalForInvoice(inv)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-orange-700"
                                >
                                  <QrCode className="h-3 w-3" />
                                  {inv.status === 'REJECTED' ? 'Resubmit UPI' : 'Pay via UPI'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleViewReceipt(inv.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <FileText className="h-3 w-3 text-orange-600" />
                                Receipt
                              </button>
                              <button
                                type="button"
                                disabled={downloadingPdfId === inv.id}
                                onClick={() => void handleDownloadInvoicePdf(inv)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                <FileDown className="h-3 w-3 text-slate-600" />
                                {downloadingPdfId === inv.id ? '...' : 'PDF'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">
                  No subscription invoices generated yet. Select a plan above to generate an invoice
                  and pay via AutoNex UPI QR.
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
                Contact AutoNex Technologies ({paymentConfig?.supportEmail ?? 'support@autonex.in'})
                for plan questions, billing help, or technical support.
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
                    placeholder="e.g., Clarification on annual subscription GST invoice"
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
                    placeholder="Provide details of your request or invoice reference..."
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
                          <span className="font-mono text-xs font-bold text-slate-500">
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
                            onClick={() => void handleReplyCase(sc.id)}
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

      {/* Plan Confirmation Modal (before generating invoice) */}
      {confirmPlanTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Confirm Subscription Plan</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Review your pricing and tax breakdown before generating your invoice.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmPlanTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const basePaise =
                cycleTab === 'YEARLY'
                  ? confirmPlanTarget.yearlyPricePaise
                  : confirmPlanTarget.monthlyPricePaise;
              const taxPaise = Math.round((basePaise * gstRateBps) / 10000);
              const totalPaise = basePaise + taxPaise;
              return (
                <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Plan</span>
                    <span className="font-bold text-slate-900">
                      ORDINO {confirmPlanTarget.name}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Billing Cycle</span>
                    <span className="font-semibold text-slate-900">{cycleTab}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Renewal Mode</span>
                    <span className="font-semibold text-slate-900">Manual renewal (UPI)</span>
                  </div>
                  <div className="my-2 border-t border-slate-200" />
                  <div className="flex justify-between">
                    <span className="text-slate-600">Base Subscription</span>
                    <span className="font-medium text-slate-900">
                      {formatInrFromPaise(basePaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">GST ({gstPercent}%)</span>
                    <span className="font-medium text-slate-900">
                      {formatInrFromPaise(taxPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                    <span>Total Payable</span>
                    <span>{formatInrFromPaise(totalPaise)}</span>
                  </div>
                </div>
              );
            })()}

            <p className="mt-3 text-[11px] text-slate-500">
              Your subscription will activate after you complete UPI payment to AutoNex and our team
              verifies your UTR reference.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmPlanTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-generate-invoice-btn"
                disabled={generatingInvoice}
                onClick={() => void handleConfirmGenerateInvoice()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                <CreditCard className="h-3.5 w-3.5" />
                {generatingInvoice ? 'Generating Invoice...' : 'Generate Invoice & Pay via UPI'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Static UPI QR Payment & UTR Submission Modal */}
      {upiModalInvoice && (
        <div
          data-testid="upi-payment-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    AUTONEX UPI
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-600">
                    {upiModalInvoice.invoiceNumber}
                  </span>
                </div>
                <h3 className="mt-1 text-lg font-bold text-slate-900">
                  Pay {formatInrFromPaise(upiModalInvoice.totalPaise)} & Submit UTR Reference
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUpiModalInvoice(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!paymentConfig?.isConfigured ? (
              <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold">AutoNex UPI Payment Configuration Pending</p>
                    <p className="mt-1 text-xs text-amber-800">
                      The platform owner has not finished configuring the official AutoNex UPI QR
                      details yet. Please contact AutoNex Billing Support (
                      {paymentConfig?.supportEmail ?? 'support@autonex.in'}) for assisted invoicing.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-5 grid gap-6 md:grid-cols-2">
                {/* Left: Official AutoNex UPI QR */}
                <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/70 p-5 text-center">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Official AutoNex Platform Payment QR
                  </div>

                  {paymentConfig.upiQrImageUrl && (
                    <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveApiAssetUrl(paymentConfig.upiQrImageUrl) ?? ''}
                        alt="AutoNex Official UPI QR Code"
                        className="h-56 w-56 object-contain"
                      />
                    </div>
                  )}

                  <div className="mt-3 w-full space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-left text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Recipient Name</span>
                      <span className="font-bold text-slate-900">
                        {paymentConfig.upiMerchantName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">UPI ID</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-900">
                          {paymentConfig.upiId}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyUpiId(paymentConfig.upiId!)}
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                          title="Copy UPI ID"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    {copiedUpi && (
                      <p className="text-right text-[10px] font-semibold text-emerald-700">
                        UPI ID copied!
                      </p>
                    )}
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                      <span className="text-slate-500">Exact Payable Amount</span>
                      <span className="text-sm font-extrabold text-orange-700">
                        {formatInrFromPaise(upiModalInvoice.totalPaise)}
                      </span>
                    </div>
                  </div>

                  {upiDeepLink && (
                    <div className="mt-3 w-full">
                      <a
                        href={upiDeepLink}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open in UPI App (Mobile)
                      </a>
                      <p className="mt-1 text-[10px] text-slate-500">
                        Always verify recipient name ({paymentConfig.upiMerchantName}) and exact
                        amount before authorizing payment.
                      </p>
                    </div>
                  )}

                  {paymentConfig.upiPaymentInstructions && (
                    <p className="mt-3 text-left text-[11px] leading-relaxed text-slate-600">
                      {paymentConfig.upiPaymentInstructions}
                    </p>
                  )}
                </div>

                {/* Right: Submit UTR Proof Form */}
                <form onSubmit={handleSubmitUpiProof} className="space-y-3.5">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                    <strong>Important:</strong> Submitting UTR does not instantly activate your
                    plan. AutoNex verifies every transaction before marking the invoice{' '}
                    <strong>PAID</strong> and activating your subscription.
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      UTR / UPI Reference Number *
                    </label>
                    <input
                      required
                      minLength={6}
                      maxLength={64}
                      data-testid="upi-utr-input"
                      value={utrReference}
                      onChange={(e) => setUtrReference(e.target.value.toUpperCase())}
                      placeholder="e.g. 434512345678"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Amount Paid (INR) *
                      </label>
                      <input
                        required
                        type="number"
                        step="0.01"
                        data-testid="upi-amount-input"
                        value={amountPaidInr}
                        onChange={(e) => setAmountPaidInr(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Payment Date & Time *
                      </label>
                      <input
                        required
                        type="datetime-local"
                        data-testid="upi-paid-at-input"
                        value={paidAtInput}
                        onChange={(e) => setPaidAtInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        UPI App (Optional)
                      </label>
                      <select
                        value={upiApp}
                        onChange={(e) => setUpiApp(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                      >
                        <option value="Google Pay">Google Pay</option>
                        <option value="PhonePe">PhonePe</option>
                        <option value="Paytm">Paytm</option>
                        <option value="BHIM">BHIM</option>
                        <option value="Amazon Pay">Amazon Pay</option>
                        <option value="Bank UPI">Bank UPI</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Payer Name (Optional)
                      </label>
                      <input
                        maxLength={120}
                        value={payerName}
                        onChange={(e) => setPayerName(e.target.value)}
                        placeholder="Account holder name"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Payment Screenshot (Optional — PNG/JPG/WebP, max 5 MB)
                    </label>
                    <label className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs text-slate-600 hover:bg-slate-100">
                      <Upload className="h-4 w-4 text-slate-500" />
                      <span>
                        {screenshotFile
                          ? `${screenshotFile.name} (${(screenshotFile.size / 1024).toFixed(0)} KB)`
                          : 'Click to upload payment screenshot'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => setScreenshotFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setUpiModalInvoice(null)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-testid="submit-upi-proof-btn"
                      disabled={submittingProof}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {submittingProof ? 'Submitting...' : 'Submit Payment Proof'}
                    </button>
                  </div>
                </form>
              </div>
            )}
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
                  <span className="rounded bg-orange-600 px-2 py-0.5 text-xs font-bold tracking-wide text-white">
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
                <div className="mt-4 flex justify-between rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                  <span>Payment Reference / UTR:</span>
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
                Print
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

      {/* Cancel Auto-Renew Modal (only reachable when Razorpay auto-renew is active) */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Disable Subscription Auto-Renew?</h3>
            <p className="mt-2 text-xs text-slate-600">
              Disabling auto-renew will allow your restaurant to continue operating until your
              current period ends.
            </p>
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">
                Reason (Optional)
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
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
                onClick={() => void handleCancelAutoRenew()}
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
