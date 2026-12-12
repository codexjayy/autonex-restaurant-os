'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Percent,
  Printer,
  RefreshCw,
  Scissors,
} from 'lucide-react';
import { Badge, Button, Input, Money, useToast } from '@autonex/ui';
import { BillStatus } from '@autonex/shared';
import { DashboardShell } from '../../../components/dashboard-shell';
import { SplitBillDialog } from '../../../components/pos/split-bill-dialog';
import {
  BillAuditPaymentsPanel,
  BillItemisedTable,
  BillQueueSidebar,
  canManageBilling,
  extractBillableFloorSessions,
  extractBillingErrorMessage,
  filterBillsByCriteria,
  isLatestWorkspaceLoad,
  isSplitEligibleBill,
  mapBillLinesToSplitItems,
  parseRupeesInputToPaise,
  pickSessionBill,
  ReceiptModal,
  resolveDesiredBillId,
  TenderSettlementCard,
} from '../../../features/billing';
import {
  doesVoidRequireApprovalPin,
  executeApprovalProtectedAction,
  getDiscountApprovalRequirement,
} from '../../../features/billing/lib/billing-approval';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  applyBillDiscount,
  BillAuditEntryDto,
  BillSummaryDto,
  broadcastWorkspaceSync,
  createBillRefund,
  downloadBillReceiptPdf,
  equalSplitBill,
  fetchFloorSessionTables,
  FloorSessionTableDto,
  generateSessionBill,
  getBillAuditLogs,
  getBillById,
  getStoredSession,
  itemSplitBill,
  listBills,
  listOutlets,
  ManualPaymentMethod,
  OutletRecordDto,
  recordManualPayment,
  SplitBillChildSummaryDto,
  voidBill,
} from '../../../lib/api-client';

function BillingWorkspaceContent() {
  const searchParams = useSearchParams();
  const requestedBillId = searchParams.get('billId');
  const requestedSessionId = searchParams.get('sessionId');
  const { toast } = useToast();

  const [outletGeneration, setOutletGeneration] = React.useState(0);
  const [userRole, setUserRole] = React.useState<string>('');
  const [activeOutlet, setActiveOutlet] = React.useState<OutletRecordDto | null>(null);

  const [bills, setBills] = React.useState<BillSummaryDto[]>([]);
  const [floorTables, setFloorTables] = React.useState<FloorSessionTableDto[]>([]);
  const [selectedBill, setSelectedBill] = React.useState<BillSummaryDto | null>(null);
  const [recentSplitChildren, setRecentSplitChildren] = React.useState<SplitBillChildSummaryDto[]>(
    [],
  );

  const [statusFilter, setStatusFilter] = React.useState<BillStatus | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = React.useState('');

  const [loading, setLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);
  const [paymentError, setPaymentError] = React.useState<string | null>(null);

  const [generatingSessionId, setGeneratingSessionId] = React.useState<string | null>(null);
  const [paymentSubmitting, setPaymentSubmitting] = React.useState(false);
  const [refundSubmitting, setRefundSubmitting] = React.useState(false);
  const [downloadingPdf, setDownloadingPdf] = React.useState(false);

  // Discount inline panel state
  const [showDiscountForm, setShowDiscountForm] = React.useState(false);
  const [discountType, setDiscountType] = React.useState<'AMOUNT' | 'PERCENT'>('AMOUNT');
  const [discountValueStr, setDiscountValueStr] = React.useState('');
  const [discountReason, setDiscountReason] = React.useState('');
  const [discountManagerPin, setDiscountManagerPin] = React.useState('');
  const [discountForcePinPrompt, setDiscountForcePinPrompt] = React.useState(false);
  const [discountSubmitting, setDiscountSubmitting] = React.useState(false);
  const [discountError, setDiscountError] = React.useState<string | null>(null);

  // Void inline confirmation state
  const [showVoidForm, setShowVoidForm] = React.useState(false);
  const [voidReason, setVoidReason] = React.useState('');
  const [voidManagerPin, setVoidManagerPin] = React.useState('');
  const [voidForcePinPrompt, setVoidForcePinPrompt] = React.useState(false);
  const [voidSubmitting, setVoidSubmitting] = React.useState(false);
  const [voidError, setVoidError] = React.useState<string | null>(null);

  // Audit logs state
  const [auditLogs, setAuditLogs] = React.useState<BillAuditEntryDto[]>([]);
  const [auditLoading, setAuditLoading] = React.useState(false);
  const [auditError, setAuditError] = React.useState<string | null>(null);

  // Modals
  const [showSplitModal, setShowSplitModal] = React.useState(false);
  const [showReceiptModal, setShowReceiptModal] = React.useState(false);

  const selectedBillIdRef = React.useRef<string | null>(null);
  const workspaceLoadSeqRef = React.useRef(0);
  selectedBillIdRef.current = selectedBill?.id ?? selectedBillIdRef.current;

  const canManage = canManageBilling(userRole);

  const syncRoleFromSession = React.useCallback(() => {
    const sess = getStoredSession('tenant');
    if (sess?.user?.role) setUserRole(sess.user.role);
  }, []);

  const loadBillAudit = React.useCallback(
    async (billId: string) => {
      if (!canManage) return;
      setAuditLoading(true);
      setAuditError(null);
      try {
        const rows = await getBillAuditLogs(billId);
        setAuditLogs(rows);
      } catch (err) {
        setAuditError(extractBillingErrorMessage(err, 'Unable to load bill audit logs.'));
      } finally {
        setAuditLoading(false);
      }
    },
    [canManage],
  );

  const loadBillingWorkspace = React.useCallback(
    async (opts?: { preferredBillId?: string | null; ensureSessionId?: string | null }) => {
      const seq = ++workspaceLoadSeqRef.current;
      if (opts?.preferredBillId) {
        selectedBillIdRef.current = opts.preferredBillId;
      }

      syncRoleFromSession();
      const stored = getStoredSession('tenant');
      const currentOutletId = stored?.user?.outletId ?? stored?.outlet?.id;

      setIsRefreshing(true);
      setLoadError(null);
      try {
        const [billsData, tablesData, outletsData] = await Promise.all([
          listBills({ limit: 50 }),
          fetchFloorSessionTables().catch(() => [] as FloorSessionTableDto[]),
          listOutlets().catch(() => [] as OutletRecordDto[]),
        ]);

        if (!isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) return;

        const matchedOutlet =
          outletsData.find((o) => o.id === currentOutletId) ?? outletsData[0] ?? null;
        setActiveOutlet(matchedOutlet);
        setBills(billsData);
        setFloorTables(tablesData);

        let targetBill: BillSummaryDto | null = null;
        const desiredBillId = resolveDesiredBillId({
          preferredBillId: opts?.preferredBillId,
          currentSelectedBillId: selectedBillIdRef.current,
          requestedBillId,
        });

        if (desiredBillId) {
          targetBill =
            billsData.find((b) => b.id === desiredBillId) ??
            (await getBillById(desiredBillId).catch(() => null));
          if (!isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) return;
        }

        if (!targetBill && (opts?.ensureSessionId || requestedSessionId)) {
          const sid = opts?.ensureSessionId || requestedSessionId!;
          targetBill = pickSessionBill(billsData, sid);

          if (!targetBill) {
            const generated = await generateSessionBill(sid).catch(() => null);
            if (!isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) return;
            if (generated?.bill) {
              targetBill = generated.bill;
              setBills((prev) =>
                prev.some((b) => b.id === generated.bill.id) ? prev : [generated.bill, ...prev],
              );
            }
          }
        }

        if (!targetBill && billsData.length > 0) {
          targetBill =
            billsData.find(
              (b) => b.status === BillStatus.OPEN || b.status === BillStatus.PARTIALLY_PAID,
            ) ??
            billsData[0] ??
            null;
        }

        if (!isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) return;
        selectedBillIdRef.current = targetBill?.id ?? null;
        setSelectedBill(targetBill);
      } catch (err) {
        if (!isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) return;
        setLoadError(extractBillingErrorMessage(err, 'Unable to load billing workspace.'));
      } finally {
        if (isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [requestedBillId, requestedSessionId, syncRoleFromSession],
  );

  // Initial load + reset on outlet switch
  React.useEffect(() => {
    workspaceLoadSeqRef.current += 1;
    selectedBillIdRef.current = null;
    setBills([]);
    setFloorTables([]);
    setSelectedBill(null);
    setRecentSplitChildren([]);
    setAuditLogs([]);
    setPaymentError(null);
    setActionSuccess(null);
    setShowDiscountForm(false);
    setDiscountManagerPin('');
    setDiscountForcePinPrompt(false);
    setShowVoidForm(false);
    setVoidManagerPin('');
    setVoidForcePinPrompt(false);
    setLoading(true);
    void loadBillingWorkspace({
      preferredBillId: requestedBillId,
      ensureSessionId: requestedSessionId,
    });
  }, [outletGeneration, loadBillingWorkspace, requestedBillId, requestedSessionId]);

  // Listen to platform realtime events & cross-tab workspace updates via shared SSE stream
  useRealtimeSync({
    events: [
      'payment.updated',
      'order.created',
      'order.updated',
      'session.updated',
      'session.closed',
    ],
    onSync: () => {
      void loadBillingWorkspace();
    },
    fallbackIntervalMs: 30_000,
  });

  // Reset inline drawers when selected bill changes
  React.useEffect(() => {
    setPaymentError(null);
    setShowDiscountForm(false);
    setDiscountManagerPin('');
    setDiscountForcePinPrompt(false);
    setDiscountError(null);
    setShowVoidForm(false);
    setVoidManagerPin('');
    setVoidForcePinPrompt(false);
    setVoidError(null);
    setAuditLogs([]);
    setAuditError(null);
  }, [selectedBill?.id]);

  const applyUpdatedBill = React.useCallback((updated: BillSummaryDto) => {
    selectedBillIdRef.current = updated.id;
    setSelectedBill(updated);
    setBills((prev) => {
      const idx = prev.findIndex((b) => b.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const handleSelectBill = async (billId: string) => {
    const seq = ++workspaceLoadSeqRef.current;
    selectedBillIdRef.current = billId;
    setPaymentError(null);
    setActionSuccess(null);
    const local = bills.find((b) => b.id === billId);
    if (local) setSelectedBill(local);
    try {
      const fresh = await getBillById(billId);
      if (!isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) return;
      applyUpdatedBill(fresh);
    } catch (err) {
      if (!isLatestWorkspaceLoad(seq, workspaceLoadSeqRef.current)) return;
      toast.error(extractBillingErrorMessage(err, 'Failed to fetch bill details.'));
    }
  };

  const handleGenerateOrRefreshBill = async (sessionId: string, refresh = false) => {
    setGeneratingSessionId(sessionId);
    setActionSuccess(null);
    setPaymentError(null);
    try {
      const res = await generateSessionBill(sessionId, refresh ? { refresh: true } : {});
      applyUpdatedBill(res.bill);
      const msg = refresh
        ? `Refreshed bill ${res.bill.billNumber} from latest session orders.`
        : res.alreadyExisted
          ? `Loaded existing bill ${res.bill.billNumber}.`
          : `Generated bill ${res.bill.billNumber}.`;
      setActionSuccess(msg);
      toast.success(msg);
      broadcastWorkspaceSync();
      void loadBillingWorkspace({ preferredBillId: res.bill.id });
    } catch (err) {
      const msg = extractBillingErrorMessage(err, 'Unable to generate bill for session.');
      toast.error(msg);
    } finally {
      setGeneratingSessionId(null);
    }
  };

  const handleRecordManualPayment = async (payload: {
    method: ManualPaymentMethod;
    amountPaise: number;
    receiptRef?: string;
    idempotencyKey: string;
  }) => {
    if (!selectedBill) return;
    setPaymentSubmitting(true);
    setPaymentError(null);
    setActionSuccess(null);
    try {
      const res = await recordManualPayment(
        selectedBill.id,
        {
          method: payload.method,
          amountPaise: payload.amountPaise,
          receiptRef: payload.receiptRef,
        },
        payload.idempotencyKey,
      );
      applyUpdatedBill(res.bill);
      broadcastWorkspaceSync();
      const msg =
        res.bill.status === BillStatus.PAID
          ? `Payment settled for ${res.bill.billNumber}.`
          : `Partial payment recorded on ${res.bill.billNumber}.`;
      setActionSuccess(msg);
      toast.success(msg);
      if (res.bill.status === BillStatus.PAID) {
        setShowReceiptModal(true);
      }
      void loadBillingWorkspace({ preferredBillId: res.bill.id });
    } catch (err) {
      const msg = extractBillingErrorMessage(err, 'Payment recording failed.');
      setPaymentError(msg);
      toast.error(msg);
      throw err;
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const discountApproval = React.useMemo(
    () =>
      getDiscountApprovalRequirement({
        userRole,
        discountType,
        discountValueStr,
        subtotalPaise: selectedBill?.subtotalPaise ?? 0,
        cashierMaxPercent: activeOutlet?.settings?.maxCashierDiscountPercent,
        managerMaxPercent: activeOutlet?.settings?.maxManagerDiscountPercent,
      }),
    [
      userRole,
      discountType,
      discountValueStr,
      selectedBill?.subtotalPaise,
      activeOutlet?.settings?.maxCashierDiscountPercent,
      activeOutlet?.settings?.maxManagerDiscountPercent,
    ],
  );

  const discountPinRequired = discountApproval.required || discountForcePinPrompt;
  const voidPinRequired = doesVoidRequireApprovalPin(userRole) || voidForcePinPrompt;

  const handleApplyDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBill) return;
    setDiscountError(null);

    const trimmedReason = discountReason.trim();
    if (trimmedReason.length < 3) {
      setDiscountManagerPin('');
      setDiscountError('Discount reason must be at least 3 characters.');
      return;
    }

    const payload: {
      discountPaise?: number;
      discountPercentBps?: number;
      reason: string;
      managerPin?: string;
    } = {
      reason: trimmedReason,
    };

    if (discountType === 'AMOUNT') {
      const paise = parseRupeesInputToPaise(discountValueStr);
      if (paise === null || paise < 0) {
        setDiscountManagerPin('');
        setDiscountError('Enter a valid discount amount in ₹.');
        return;
      }
      payload.discountPaise = paise;
    } else {
      const pct = Number(discountValueStr);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        setDiscountManagerPin('');
        setDiscountError('Enter a valid discount percentage between 0 and 100.');
        return;
      }
      payload.discountPercentBps = Math.round(pct * 100);
    }

    setDiscountSubmitting(true);
    try {
      const outcome = await executeApprovalProtectedAction({
        pinRequired: discountPinRequired,
        approverLabel: discountApproval.approverLabel,
        rawPin: discountManagerPin,
        clearPin: () => setDiscountManagerPin(''),
        action: (validatedPin) =>
          applyBillDiscount(selectedBill.id, {
            ...payload,
            ...(validatedPin ? { managerPin: validatedPin } : {}),
          }),
        fallbackError: 'Unable to apply discount.',
      });

      if (!outcome.ok) {
        if (outcome.revealPinPrompt) setDiscountForcePinPrompt(true);
        setDiscountError(outcome.error);
        return;
      }

      applyUpdatedBill(outcome.data);
      setShowDiscountForm(false);
      setDiscountForcePinPrompt(false);
      setDiscountValueStr('');
      setDiscountReason('');
      setActionSuccess(`Discount applied to ${outcome.data.billNumber}.`);
      toast.success(`Discount applied to ${outcome.data.billNumber}.`);
      broadcastWorkspaceSync();
    } finally {
      setDiscountManagerPin('');
      setDiscountSubmitting(false);
    }
  };

  const handleVoidBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBill) return;
    setVoidError(null);
    const trimmed = voidReason.trim();
    if (trimmed.length < 3) {
      setVoidManagerPin('');
      setVoidError('Void reason must be at least 3 characters.');
      return;
    }
    setVoidSubmitting(true);
    try {
      const outcome = await executeApprovalProtectedAction({
        pinRequired: voidPinRequired,
        approverLabel: 'Manager',
        rawPin: voidManagerPin,
        clearPin: () => setVoidManagerPin(''),
        action: (validatedPin) => voidBill(selectedBill.id, trimmed, validatedPin),
        fallbackError: 'Unable to void bill.',
      });

      if (!outcome.ok) {
        if (outcome.revealPinPrompt) setVoidForcePinPrompt(true);
        setVoidError(outcome.error);
        return;
      }

      applyUpdatedBill(outcome.data);
      setShowVoidForm(false);
      setVoidForcePinPrompt(false);
      setVoidReason('');
      setActionSuccess(`Bill ${outcome.data.billNumber} marked as VOID.`);
      toast.success(`Bill ${outcome.data.billNumber} voided.`);
      broadcastWorkspaceSync();
    } finally {
      setVoidManagerPin('');
      setVoidSubmitting(false);
    }
  };

  const handleIssueRefund = async (payload: {
    paymentAttemptId: string;
    amountPaise?: number;
    reason: string;
    managerPin?: string;
  }) => {
    if (!selectedBill) return;
    setRefundSubmitting(true);
    try {
      const res = await createBillRefund(selectedBill.id, payload);
      applyUpdatedBill(res.bill);
      broadcastWorkspaceSync();
      setActionSuccess(`Refund processed on ${res.bill.billNumber}.`);
      toast.success(`Refund recorded on ${res.bill.billNumber}.`);
      void loadBillingWorkspace({ preferredBillId: res.bill.id });
    } finally {
      setRefundSubmitting(false);
    }
  };

  const handleEqualSplit = async (splitCount: number) => {
    if (!selectedBill) return;
    const res = await equalSplitBill(selectedBill.id, splitCount);
    setRecentSplitChildren(res.childBills);
    const firstChildId = res.childBills[0]?.id ?? selectedBill.id;
    selectedBillIdRef.current = firstChildId;
    toast.success(`Bill split into ${res.childBills.length} equal sub-bills.`);
    await loadBillingWorkspace({ preferredBillId: firstChildId });
    broadcastWorkspaceSync();
  };

  const handleItemSplit = async (
    splitCount: number,
    assignments: Array<{ billIndex: number; orderItemId: string; quantity: number }>,
  ) => {
    if (!selectedBill) return;
    const res = await itemSplitBill(selectedBill.id, { splitCount, assignments });
    setRecentSplitChildren(res.childBills);
    const firstChildId = res.childBills[0]?.id ?? selectedBill.id;
    selectedBillIdRef.current = firstChildId;
    toast.success(`Bill item-split into ${res.childBills.length} sub-bills.`);
    await loadBillingWorkspace({ preferredBillId: firstChildId });
    broadcastWorkspaceSync();
  };

  const handleDownloadPdf = async () => {
    if (!selectedBill) return;
    setDownloadingPdf(true);
    try {
      await downloadBillReceiptPdf(selectedBill.id, selectedBill.billNumber);
    } catch (err) {
      toast.error(extractBillingErrorMessage(err, 'Unable to download receipt PDF.'));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const filteredBills = React.useMemo(
    () => filterBillsByCriteria(bills, statusFilter, searchQuery),
    [bills, statusFilter, searchQuery],
  );
  const billableSessions = React.useMemo(
    () => extractBillableFloorSessions(floorTables),
    [floorTables],
  );
  const splitItems = React.useMemo(
    () => (selectedBill ? mapBillLinesToSplitItems(selectedBill) : []),
    [selectedBill],
  );

  const billingSummary = React.useMemo(() => {
    let unpaidCount = 0;
    let outstandingPaise = 0;
    let paidCount = 0;
    for (const b of bills) {
      if (b.status === BillStatus.PAID) {
        paidCount += 1;
      } else if (b.status === BillStatus.OPEN || b.status === BillStatus.PARTIALLY_PAID) {
        unpaidCount += 1;
        outstandingPaise += Math.max(0, b.duePaise);
      }
    }
    return { unpaidCount, outstandingPaise, paidCount };
  }, [bills]);

  return (
    <DashboardShell
      title="Billing & Settlement"
      subtitle="Generate consolidated bills, apply authorized discounts, split checks, and record Cash, UPI, or Card settlements."
      fullWidth
      hideSubscriptionBanner
      onOutletChanged={() => setOutletGeneration((g) => g + 1)}
    >
      <div className="space-y-4">
        {/* Compact Billing Overview & Refresh Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Active Sessions
              </span>
              <span className="text-base font-bold text-slate-900 tabular-nums">
                {billableSessions.length}
              </span>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Unpaid Bills
              </span>
              <span className="text-base font-bold text-amber-700 tabular-nums">
                {billingSummary.unpaidCount}
              </span>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Outstanding Due
              </span>
              <Money
                amountPaise={billingSummary.outstandingPaise}
                className="text-base font-bold text-primary tabular-nums"
              />
            </div>
            <div className="hidden h-7 w-px bg-slate-200 sm:block" />
            <div className="hidden sm:block">
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Paid Bills
              </span>
              <span className="text-base font-bold text-emerald-700 tabular-nums">
                {billingSummary.paidCount}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeOutlet && (
              <Badge variant="outline" className="hidden font-semibold sm:inline-flex">
                {activeOutlet.name}
              </Badge>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isRefreshing}
              onClick={() => void loadBillingWorkspace()}
              data-testid="refresh-billing-btn"
              className="h-8 text-xs font-semibold"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Refreshing...' : 'Refresh'}
            </Button>
          </div>
        </div>

        {loadError && (
          <div
            role="alert"
            data-testid="billing-load-error"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {loadError}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadBillingWorkspace()}
              className="h-7 text-xs"
            >
              Retry
            </Button>
          </div>
        )}

        {actionSuccess && (
          <div
            data-testid="billing-success-banner"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {actionSuccess}
          </div>
        )}

        {recentSplitChildren.length > 0 && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
            <div className="font-bold text-foreground mb-2">
              Generated Split Sub-Bills ({recentSplitChildren.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {recentSplitChildren.map((child, idx) => (
                <Button
                  key={child.id}
                  type="button"
                  size="sm"
                  variant={selectedBill?.id === child.id ? 'default' : 'outline'}
                  onClick={() => void handleSelectBill(child.id)}
                  className="h-8 text-xs font-bold"
                >
                  Share #{idx + 1} · {child.billNumber} (<Money amountPaise={child.totalPaise} />)
                </Button>
              ))}
            </div>
          </div>
        )}

        {/* Main 2-column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4">
            <BillQueueSidebar
              bills={filteredBills}
              billableSessions={billableSessions}
              selectedBillId={selectedBill?.id ?? null}
              statusFilter={statusFilter}
              searchQuery={searchQuery}
              loading={loading}
              generatingSessionId={generatingSessionId}
              onStatusFilterChange={setStatusFilter}
              onSearchQueryChange={setSearchQuery}
              onSelectBill={(id) => void handleSelectBill(id)}
              onGenerateSessionBill={(sid) => void handleGenerateOrRefreshBill(sid, false)}
            />
          </div>

          <div className="lg:col-span-8 space-y-4">
            {loading && !selectedBill ? (
              <div className="space-y-4">
                <div className="h-14 animate-pulse rounded-2xl border border-border bg-card/70" />
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <div className="h-72 animate-pulse rounded-2xl border border-border bg-card/70" />
                  <div className="h-72 animate-pulse rounded-2xl border border-border bg-card/70" />
                </div>
              </div>
            ) : !selectedBill ? (
              <div
                data-testid="no-bill-selected-state"
                className="rounded-2xl border border-border bg-card p-10 text-center space-y-2"
              >
                <div className="text-base font-bold text-foreground">No Bill Selected</div>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Select an active table session on the left to generate a bill, or pick an existing
                  bill from the outlet queue.
                </p>
              </div>
            ) : (
              <>
                {/* Selected Bill Controls Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                  <div className="text-xs font-medium text-slate-500">
                    Selected Invoice:{' '}
                    <span className="font-bold text-slate-900">{selectedBill.billNumber}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedBill.status === BillStatus.OPEN && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={generatingSessionId === selectedBill.sessionId}
                        onClick={() =>
                          void handleGenerateOrRefreshBill(selectedBill.sessionId, true)
                        }
                        className="h-8 text-xs font-semibold"
                      >
                        <RefreshCw className="mr-1 h-3.5 w-3.5" />
                        Sync Rounds
                      </Button>
                    )}

                    {canManage &&
                      (selectedBill.status === BillStatus.OPEN ||
                        selectedBill.status === BillStatus.PARTIALLY_PAID) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setShowVoidForm(false);
                            setVoidManagerPin('');
                            setVoidForcePinPrompt(false);
                            setShowDiscountForm((v) => {
                              if (v) {
                                setDiscountManagerPin('');
                                setDiscountForcePinPrompt(false);
                                setDiscountError(null);
                              }
                              return !v;
                            });
                          }}
                          data-testid="toggle-discount-btn"
                          className="h-8 text-xs font-semibold"
                        >
                          <Percent className="mr-1 h-3.5 w-3.5" />
                          Apply Discount
                        </Button>
                      )}

                    {canManage && isSplitEligibleBill(selectedBill) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowSplitModal(true)}
                        data-testid="open-split-bill-btn"
                        className="h-8 text-xs font-semibold"
                      >
                        <Scissors className="mr-1 h-3.5 w-3.5" />
                        Split Bill
                      </Button>
                    )}

                    {canManage &&
                      selectedBill.status !== BillStatus.VOID &&
                      selectedBill.netPaidPaise === 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setShowDiscountForm(false);
                            setDiscountManagerPin('');
                            setDiscountForcePinPrompt(false);
                            setShowVoidForm((v) => {
                              if (v) {
                                setVoidManagerPin('');
                                setVoidForcePinPrompt(false);
                                setVoidError(null);
                              }
                              return !v;
                            });
                          }}
                          data-testid="toggle-void-btn"
                          className="h-8 text-xs font-semibold text-destructive hover:text-destructive"
                        >
                          <Ban className="mr-1 h-3.5 w-3.5" />
                          Void Bill
                        </Button>
                      )}

                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setShowReceiptModal(true)}
                      data-testid="open-receipt-btn"
                      className="h-8 text-xs font-bold"
                    >
                      <Printer className="mr-1 h-3.5 w-3.5" />
                      Print / Receipt
                    </Button>
                  </div>
                </div>

                {/* Discount Form */}
                {showDiscountForm && (
                  <form
                    onSubmit={handleApplyDiscount}
                    className="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">
                        Apply Audited Discount
                      </span>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant={discountType === 'AMOUNT' ? 'default' : 'outline'}
                          onClick={() => setDiscountType('AMOUNT')}
                          className="h-7 text-[11px]"
                        >
                          Flat (₹)
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={discountType === 'PERCENT' ? 'default' : 'outline'}
                          onClick={() => setDiscountType('PERCENT')}
                          className="h-7 text-[11px]"
                        >
                          Percent (%)
                        </Button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder={discountType === 'AMOUNT' ? 'Amount in ₹' : 'Percent (0-100)'}
                        value={discountValueStr}
                        onChange={(e) => setDiscountValueStr(e.target.value)}
                        className="h-9 text-xs"
                      />
                      <Input
                        type="text"
                        maxLength={200}
                        placeholder="Mandatory discount reason (e.g. Regular guest)"
                        value={discountReason}
                        onChange={(e) => setDiscountReason(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                    {discountPinRequired && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                        <label
                          htmlFor="discount-manager-pin"
                          className="block text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                        >
                          {discountApproval.approverLabel} Approval PIN Required (above{' '}
                          {discountApproval.maxAllowedPercent}% ceiling)
                        </label>
                        <Input
                          id="discount-manager-pin"
                          data-testid="discount-manager-pin-input"
                          type="password"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          placeholder={`Enter ${discountApproval.approverLabel} PIN (4–6 digits)`}
                          value={discountManagerPin}
                          disabled={discountSubmitting}
                          onChange={(e) => setDiscountManagerPin(e.target.value)}
                          className="h-9 text-xs tracking-widest"
                        />
                      </div>
                    )}
                    {discountError && (
                      <div
                        data-testid="discount-error-message"
                        className="text-xs text-destructive font-medium"
                      >
                        {discountError}
                      </div>
                    )}
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={discountSubmitting}
                        onClick={() => {
                          setShowDiscountForm(false);
                          setDiscountManagerPin('');
                          setDiscountForcePinPrompt(false);
                          setDiscountError(null);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" disabled={discountSubmitting}>
                        {discountSubmitting ? 'Applying...' : 'Apply Discount'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* Void Bill Form */}
                {showVoidForm && (
                  <form
                    onSubmit={handleVoidBill}
                    className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 space-y-3"
                  >
                    <div className="text-xs font-bold text-destructive">
                      Void {selectedBill.billNumber} (Irreversible)
                    </div>
                    <Input
                      type="text"
                      maxLength={200}
                      placeholder="Mandatory reason for voiding bill..."
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      className="h-9 text-xs"
                    />
                    {voidPinRequired && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                        <label
                          htmlFor="void-manager-pin"
                          className="block text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                        >
                          Manager Approval PIN Required (Cashier Bill Void)
                        </label>
                        <Input
                          id="void-manager-pin"
                          data-testid="void-manager-pin-input"
                          type="password"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          placeholder="Enter Manager PIN (4–6 digits)"
                          value={voidManagerPin}
                          disabled={voidSubmitting}
                          onChange={(e) => setVoidManagerPin(e.target.value)}
                          className="h-9 text-xs tracking-widest"
                        />
                      </div>
                    )}
                    {voidError && (
                      <div
                        data-testid="void-error-message"
                        className="text-xs text-destructive font-medium"
                      >
                        {voidError}
                      </div>
                    )}
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={voidSubmitting}
                        onClick={() => {
                          setShowVoidForm(false);
                          setVoidManagerPin('');
                          setVoidForcePinPrompt(false);
                          setVoidError(null);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        variant="destructive"
                        disabled={voidSubmitting}
                      >
                        {voidSubmitting ? 'Voiding...' : 'Confirm Void Bill'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* Itemised Invoice + Payment Settlement (7/5 split on wide desktop for generous invoice readability) */}
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
                  <div className="xl:col-span-7">
                    <BillItemisedTable bill={selectedBill} />
                  </div>
                  <div className="xl:col-span-5">
                    <TenderSettlementCard
                      bill={selectedBill}
                      canRecordPayment={canManage}
                      submitting={paymentSubmitting}
                      errorMessage={paymentError}
                      onRecordManualPayment={handleRecordManualPayment}
                    />
                  </div>
                </div>

                {/* Payment History, Refunds & Audit Logs */}
                <BillAuditPaymentsPanel
                  bill={selectedBill}
                  userRole={userRole}
                  canManageBilling={canManage}
                  auditLogs={auditLogs}
                  auditLoading={auditLoading}
                  auditError={auditError}
                  onRefreshAudit={() => void loadBillAudit(selectedBill.id)}
                  onIssueRefund={handleIssueRefund}
                  refundSubmitting={refundSubmitting}
                />
              </>
            )}
          </div>
        </div>

        {/* Split Bill Modal */}
        {showSplitModal && selectedBill && (
          <SplitBillDialog
            billNumber={selectedBill.billNumber}
            totalPaise={selectedBill.totalPaise}
            items={splitItems}
            onEqualSplit={handleEqualSplit}
            onItemSplit={handleItemSplit}
            onClose={() => setShowSplitModal(false)}
          />
        )}

        {/* Receipt & PDF Modal */}
        <ReceiptModal
          open={showReceiptModal}
          bill={selectedBill}
          receiptFooter={activeOutlet?.settings?.receiptFooter ?? selectedBill?.receiptFooter}
          downloadingPdf={downloadingPdf}
          onDownloadPdf={selectedBill ? () => void handleDownloadPdf() : undefined}
          onClose={() => setShowReceiptModal(false)}
        />
      </div>
    </DashboardShell>
  );
}

export default function BillingCounterPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
          Loading Billing workspace...
        </div>
      }
    >
      <BillingWorkspaceContent />
    </React.Suspense>
  );
}
