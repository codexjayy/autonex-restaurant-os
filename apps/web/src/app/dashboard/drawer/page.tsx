'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatInrFromPaise,
  type CashDrawerSessionSummaryDto,
  type ZReportSummaryDto,
} from '@autonex/shared';
import { Alert, AlertDescription, Badge, Button, Card, Input, Label, Separator } from '@autonex/ui';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  Lock,
  MinusCircle,
  PlusCircle,
  Printer,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Unlock,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  closeDrawerSession,
  downloadProtectedPdf,
  ensureFreshAccessToken,
  getCurrentDrawerSession,
  getZReportPdfUrl,
  listDrawerSessions,
  listZReports,
  openDrawerSession,
  recordCashMovement,
} from '@/lib/api-client';

type TabView = 'ledger' | 'zreports' | 'history';

export default function CashDrawerPage() {
  const [loading, setLoading] = useState(true);
  const [activeSession, setActiveSession] = useState<CashDrawerSessionSummaryDto | null>(null);
  const [zReports, setZReports] = useState<ZReportSummaryDto[]>([]);
  const [pastSessions, setPastSessions] = useState<CashDrawerSessionSummaryDto[]>([]);
  const [activeTab, setActiveTab] = useState<TabView>('ledger');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal States
  const [openModalVisible, setOpenModalVisible] = useState(false);
  const [openingFloatRupees, setOpeningFloatRupees] = useState('2000');
  const [openNotes, setOpenNotes] = useState('');

  const [movementModalVisible, setMovementModalVisible] = useState(false);
  const [movementType, setMovementType] = useState<
    'ADDITION' | 'EXPENSE' | 'VENDOR_PAYOUT' | 'WITHDRAWAL'
  >('EXPENSE');
  const [movementAmountRupees, setMovementAmountRupees] = useState('');
  const [movementReason, setMovementReason] = useState('');

  const [closeModalVisible, setCloseModalVisible] = useState(false);
  const [closingActualRupees, setClosingActualRupees] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  const [viewZReport, setViewZReport] = useState<ZReportSummaryDto | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchDrawerData = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await ensureFreshAccessToken();

      const [currentRes, zReportsRes, sessionsRes] = await Promise.all([
        getCurrentDrawerSession().catch(() => ({ active: false, session: null })),
        listZReports({ limit: 50 }).catch(() => ({ items: [], total: 0 })),
        listDrawerSessions({ limit: 50 }).catch(() => ({ items: [], total: 0 })),
      ]);

      setActiveSession(currentRes.session);
      setZReports(zReportsRes.items);
      setPastSessions(sessionsRes.items);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load cash drawer state';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDrawerData();
  }, [fetchDrawerData]);

  // Live closing variance preview
  const closingVariance = useMemo(() => {
    if (!activeSession) return 0;
    const actualPaise = Math.round((parseFloat(closingActualRupees) || 0) * 100);
    return actualPaise - activeSession.expectedCashPaise;
  }, [activeSession, closingActualRupees]);

  // Handlers
  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const floatPaise = Math.round((parseFloat(openingFloatRupees) || 0) * 100);
      if (floatPaise < 0) {
        setErrorMsg('Opening float must be at least ₹0');
        return;
      }
      await openDrawerSession({
        openingFloatPaise: floatPaise,
        notes: openNotes.trim() || undefined,
      });
      setSuccessMsg('Cash drawer shift opened successfully!');
      setOpenModalVisible(false);
      setOpeningFloatRupees('2000');
      setOpenNotes('');
      await fetchDrawerData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to open drawer shift');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const amountPaise = Math.round((parseFloat(movementAmountRupees) || 0) * 100);
      if (amountPaise <= 0) {
        setErrorMsg('Amount must be greater than ₹0');
        return;
      }
      if (!movementReason.trim()) {
        setErrorMsg('Reason or reference note is required');
        return;
      }
      await recordCashMovement({
        movementType,
        amountPaise,
        reason: movementReason.trim(),
      });
      setSuccessMsg(
        `Recorded cash ${movementType.toLowerCase().replace('_', ' ')} of ₹${(amountPaise / 100).toFixed(2)}`,
      );
      setMovementModalVisible(false);
      setMovementAmountRupees('');
      setMovementReason('');
      await fetchDrawerData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record cash movement');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const actualPaise = Math.round((parseFloat(closingActualRupees) || 0) * 100);
      if (actualPaise < 0) {
        setErrorMsg('Actual closing cash count must be non-negative');
        return;
      }
      const res = await closeDrawerSession({
        closingActualPaise: actualPaise,
        notes: closeNotes.trim() || undefined,
      });
      setSuccessMsg(`Shift closed successfully! Z-Report #${res.zReport.reportNumber} generated.`);
      setCloseModalVisible(false);
      setClosingActualRupees('');
      setCloseNotes('');
      setViewZReport(res.zReport);
      await fetchDrawerData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to close drawer shift');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = async (reportId: string, reportNumber: string) => {
    try {
      const url = getZReportPdfUrl(reportId);
      await downloadProtectedPdf(url, `z-report-${reportNumber}.pdf`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to download Z-Report PDF');
    }
  };

  return (
    <DashboardShell
      title="Cash Drawer & Shifts"
      subtitle="Track physical cash float, sales, drops, petty cash and generate end-of-shift Z-Reports."
      onOutletChanged={() => void fetchDrawerData()}
    >
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-5">
          <div>
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-primary/10 rounded-xl text-primary">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Cash Drawer & Shift Management
                </h1>
                <p className="text-sm text-slate-500">
                  Track physical cash float, sales, drops, petty cash and generate end-of-shift
                  Z-Reports.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchDrawerData()}
              disabled={loading}
              className="gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>

            {!activeSession ? (
              <Button
                variant="default"
                size="sm"
                onClick={() => setOpenModalVisible(true)}
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Unlock className="w-4 h-4" />
                Open Shift Float
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMovementType('EXPENSE');
                    setMovementModalVisible(true);
                  }}
                  className="gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50"
                >
                  <MinusCircle className="w-4 h-4" />
                  Cash In / Out
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setClosingActualRupees(String(activeSession.expectedCashPaise / 100));
                    setCloseModalVisible(true);
                  }}
                  className="gap-1.5"
                >
                  <Lock className="w-4 h-4" />
                  Close Shift & Z-Report
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Global Feedback Banners */}
        {errorMsg && (
          <Alert variant="destructive" className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <AlertDescription>{errorMsg}</AlertDescription>
            </div>
            <button
              onClick={() => setErrorMsg(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </Alert>
        )}

        {successMsg && (
          <Alert className="border-emerald-200 bg-emerald-50 text-emerald-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <AlertDescription className="text-emerald-800 font-medium">
                {successMsg}
              </AlertDescription>
            </div>
            <button
              onClick={() => setSuccessMsg(null)}
              className="text-emerald-600 hover:text-emerald-800"
            >
              <X className="w-4 h-4" />
            </button>
          </Alert>
        )}

        {/* Shift Status Header Card */}
        {activeSession ? (
          <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl p-6 shadow-md border border-slate-700">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-700/60 pb-5">
              <div className="flex items-center gap-3">
                <span className="flex h-3.5 w-3.5 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500"></span>
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      Active Shift In Progress
                    </span>
                    <Badge variant="outline" className="text-xs border-slate-600 text-slate-300">
                      ID: {activeSession.id.slice(0, 8)}
                    </Badge>
                  </div>
                  <h2 className="text-xl font-bold text-white mt-0.5">Cash Register Open</h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <div className="flex items-center gap-1.5">
                  <User className="w-4 h-4 text-slate-400" />
                  <span>
                    Opened by:{' '}
                    <strong className="text-white">
                      {activeSession.openedByStaffName || 'Staff'}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-400" />
                  <span>
                    Started:{' '}
                    {new Date(activeSession.openedAt).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            </div>

            {/* KPI Metrics Strip */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-6">
              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/50">
                <p className="text-xs text-slate-400 font-medium">Opening Float</p>
                <p className="text-xl font-bold text-white mt-1">
                  {formatInrFromPaise(activeSession.openingFloatPaise)}
                </p>
                <span className="text-[11px] text-slate-400">Shift starting cash</span>
              </div>

              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/50">
                <p className="text-xs text-emerald-400 font-medium flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5" /> Cash Sales
                </p>
                <p className="text-xl font-bold text-emerald-400 mt-1">
                  +{formatInrFromPaise(activeSession.cashSalesPaise)}
                </p>
                <span className="text-[11px] text-slate-400">From settled orders</span>
              </div>

              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/50">
                <p className="text-xs text-sky-400 font-medium flex items-center gap-1">
                  <PlusCircle className="w-3.5 h-3.5" /> Cash Additions
                </p>
                <p className="text-xl font-bold text-sky-400 mt-1">
                  +{formatInrFromPaise(activeSession.cashAdditionsPaise)}
                </p>
                <span className="text-[11px] text-slate-400">Float top-ups</span>
              </div>

              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/50">
                <p className="text-xs text-rose-400 font-medium flex items-center gap-1">
                  <ArrowDownRight className="w-3.5 h-3.5" /> Cash Out / Drops
                </p>
                <p className="text-xl font-bold text-rose-400 mt-1">
                  -
                  {formatInrFromPaise(
                    activeSession.cashExpensesPaise +
                      activeSession.vendorPayoutsPaise +
                      activeSession.cashWithdrawalsPaise,
                  )}
                </p>
                <span className="text-[11px] text-slate-400">Expenses & payouts</span>
              </div>

              <div className="bg-emerald-950/40 p-3.5 rounded-xl border border-emerald-500/30 col-span-2 md:col-span-1">
                <p className="text-xs text-emerald-300 font-medium flex items-center gap-1">
                  <Banknote className="w-3.5 h-3.5" /> Expected in Drawer
                </p>
                <p className="text-2xl font-extrabold text-emerald-400 mt-1">
                  {formatInrFromPaise(activeSession.expectedCashPaise)}
                </p>
                <span className="text-[11px] text-emerald-200/70">Calculated balance</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-8 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-amber-900">Cash Drawer is Currently Closed</h3>
            <p className="text-sm text-amber-700 max-w-md mx-auto mt-1 mb-5">
              No active cash shift is open for this branch. Manual counter cash payments are locked
              until an opening float is assigned.
            </p>
            <Button
              variant="default"
              size="default"
              onClick={() => setOpenModalVisible(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 font-semibold shadow"
            >
              <Unlock className="w-4 h-4" />
              Open Shift with Float
            </Button>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 gap-6">
          <button
            onClick={() => setActiveTab('ledger')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'ledger'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Banknote className="w-4 h-4" />
            Shift Cash Movements ({activeSession?.movementsCount ?? 0})
          </button>

          <button
            onClick={() => setActiveTab('zreports')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'zreports'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            Z-Reports & Daily Close ({zReports.length})
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'history'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-4 h-4" />
            Shift Sessions History ({pastSessions.length})
          </button>
        </div>

        {/* Tab 1: Active Shift Movements Ledger */}
        {activeTab === 'ledger' && (
          <Card className="p-0 overflow-hidden shadow-sm">
            <div className="p-4 border-b bg-slate-50/70 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Real-time Shift Cash Ledger</h3>
                <p className="text-xs text-slate-500">
                  Every cash sale, float addition, payout, and expense.
                </p>
              </div>

              {activeSession && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setMovementType('ADDITION');
                    setMovementModalVisible(true);
                  }}
                  className="gap-1.5 text-xs"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Add Movement
                </Button>
              )}
            </div>

            {activeSession &&
            activeSession.recentMovements &&
            activeSession.recentMovements.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-slate-100/70 text-slate-600 text-xs font-semibold">
                      <th className="py-2.5 px-4">Time</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Reason / Bill Reference</th>
                      <th className="py-2.5 px-4">Recorded By</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeSession.recentMovements.map((m) => {
                      const isPositive = m.movementType === 'SALE' || m.movementType === 'ADDITION';
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-2.5 px-4 text-xs text-slate-500">
                            {new Date(m.createdAt).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </td>
                          <td className="py-2.5 px-4">
                            <Badge
                              variant="outline"
                              className={`text-[11px] font-semibold ${
                                m.movementType === 'SALE'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : m.movementType === 'ADDITION'
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : m.movementType === 'VENDOR_PAYOUT'
                                      ? 'bg-purple-50 text-purple-700 border-purple-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {m.movementType.replace('_', ' ')}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-4 text-slate-800 font-medium text-xs">
                            {m.reason || 'Counter Transaction'}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-500">
                            {m.staffName || 'Staff'} {m.staffRole ? `(${m.staffRole})` : ''}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-bold text-sm ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}
                          >
                            {isPositive ? '+' : '-'}
                            {formatInrFromPaise(m.amountPaise)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400">
                <Banknote className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">No cash movements recorded in this shift yet.</p>
                <p className="text-xs text-slate-400 mt-1">
                  Cash payments on settled bills will automatically reflect here.
                </p>
              </div>
            )}
          </Card>
        )}

        {/* Tab 2: Z-Reports History */}
        {activeTab === 'zreports' && (
          <Card className="p-0 overflow-hidden shadow-sm">
            <div className="p-4 border-b bg-slate-50/70 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Official Z-Reports (End-of-Shift Audits)
                </h3>
                <p className="text-xs text-slate-500">
                  Outlet-specific financial closing receipts with tax & variance reconciliations.
                </p>
              </div>
            </div>

            {zReports.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-slate-100/70 text-slate-600 text-xs font-semibold">
                      <th className="py-2.5 px-4">Report Number</th>
                      <th className="py-2.5 px-4">Business Date</th>
                      <th className="py-2.5 px-4">Closed By</th>
                      <th className="py-2.5 px-4 text-right">Net Sales</th>
                      <th className="py-2.5 px-4 text-right">Cash Tendered</th>
                      <th className="py-2.5 px-4 text-right">Expected</th>
                      <th className="py-2.5 px-4 text-right">Actual Count</th>
                      <th className="py-2.5 px-4 text-right">Variance</th>
                      <th className="py-2.5 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {zReports.map((zr) => {
                      const isBalanced = zr.variancePaise === 0;
                      const isOver = zr.variancePaise > 0;
                      return (
                        <tr key={zr.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4 font-bold text-xs text-slate-900">
                            {zr.reportNumber}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 font-medium">
                            {zr.businessDate}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            {zr.generatedByName || 'Manager'}
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-xs text-slate-900">
                            {formatInrFromPaise(zr.netSalesPaise)}
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-xs text-emerald-600">
                            {formatInrFromPaise(zr.cashSalesPaise)}
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-xs text-slate-600">
                            {formatInrFromPaise(zr.expectedCashPaise)}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-xs text-slate-900">
                            {formatInrFromPaise(zr.actualCashPaise)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Badge
                              variant="outline"
                              className={`text-[11px] font-bold ${
                                isBalanced
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : isOver
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {isBalanced
                                ? 'BALANCED'
                                : isOver
                                  ? `+${formatInrFromPaise(zr.variancePaise)}`
                                  : formatInrFromPaise(zr.variancePaise)}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs gap-1"
                                onClick={() => setViewZReport(zr)}
                              >
                                <Eye className="w-3.5 h-3.5" /> View
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs gap-1 text-slate-700"
                                onClick={() => void handleDownloadPdf(zr.id, zr.reportNumber)}
                              >
                                <Printer className="w-3.5 h-3.5" /> 80mm PDF
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400">
                <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">No closed Z-Reports generated yet.</p>
                <p className="text-xs text-slate-400 mt-1">
                  Closing an active shift will archive and generate an official Z-Report.
                </p>
              </div>
            )}
          </Card>
        )}

        {/* Tab 3: Past Sessions History */}
        {activeTab === 'history' && (
          <Card className="p-0 overflow-hidden shadow-sm">
            <div className="p-4 border-b bg-slate-50/70">
              <h3 className="font-bold text-slate-900 text-sm">Shift Register Sessions</h3>
              <p className="text-xs text-slate-500">
                Audit log of all opened and closed drawer sessions.
              </p>
            </div>

            {pastSessions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-slate-100/70 text-slate-600 text-xs font-semibold">
                      <th className="py-2.5 px-4">Session ID</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Opened At</th>
                      <th className="py-2.5 px-4">Closed At</th>
                      <th className="py-2.5 px-4">Opened By</th>
                      <th className="py-2.5 px-4">Closed By</th>
                      <th className="py-2.5 px-4 text-right">Opening Float</th>
                      <th className="py-2.5 px-4 text-right">Closing Actual</th>
                      <th className="py-2.5 px-4 text-right">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pastSessions.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-2.5 px-4 text-xs font-mono font-medium text-slate-700">
                          {s.id.slice(0, 8)}
                        </td>
                        <td className="py-2.5 px-4">
                          <Badge
                            variant={s.status === 'OPEN' ? 'default' : 'secondary'}
                            className={`text-[10px] ${s.status === 'OPEN' ? 'bg-emerald-600' : ''}`}
                          >
                            {s.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500">
                          {new Date(s.openedAt).toLocaleString('en-IN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500">
                          {s.closedAt
                            ? new Date(s.closedAt).toLocaleString('en-IN', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700">
                          {s.openedByStaffName || 'Staff'}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700">
                          {s.closedByStaffName || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-medium">
                          {formatInrFromPaise(s.openingFloatPaise)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-medium">
                          {s.closingActualPaise !== null
                            ? formatInrFromPaise(s.closingActualPaise)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-bold">
                          {s.variancePaise !== null ? (
                            <span
                              className={
                                s.variancePaise === 0
                                  ? 'text-emerald-600'
                                  : s.variancePaise > 0
                                    ? 'text-sky-600'
                                    : 'text-rose-600'
                              }
                            >
                              {formatInrFromPaise(s.variancePaise)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400">
                <History className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">No past drawer sessions found.</p>
              </div>
            )}
          </Card>
        )}

        {/* MODAL 1: Open Shift */}
        {openModalVisible && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                  <Unlock className="w-5 h-5 text-emerald-600" />
                  <h3>Open Cash Drawer Shift</h3>
                </div>
                <button
                  onClick={() => setOpenModalVisible(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleOpenShift} className="space-y-4 mt-4">
                <div>
                  <Label htmlFor="openingFloat" className="text-xs font-semibold text-slate-700">
                    Opening Float Amount (₹)
                  </Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-sm">
                      ₹
                    </span>
                    <Input
                      id="openingFloat"
                      type="number"
                      step="1"
                      min="0"
                      value={openingFloatRupees}
                      onChange={(e) => setOpeningFloatRupees(e.target.value)}
                      className="pl-8 text-lg font-bold"
                      placeholder="2000"
                      required
                    />
                  </div>
                  <div className="flex gap-2 mt-2">
                    {[1000, 2000, 5000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setOpeningFloatRupees(String(preset))}
                        className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors"
                      >
                        ₹{preset.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <Label htmlFor="openNotes" className="text-xs font-semibold text-slate-700">
                    Shift Notes (Optional)
                  </Label>
                  <Input
                    id="openNotes"
                    type="text"
                    value={openNotes}
                    onChange={(e) => setOpenNotes(e.target.value)}
                    placeholder="e.g. Morning counter shift, cash float verified"
                    className="mt-1 text-sm"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setOpenModalVisible(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="default"
                    disabled={submitting}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    {submitting ? 'Opening...' : 'Confirm & Open Shift'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 2: Record Cash In / Out */}
        {movementModalVisible && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                  <Banknote className="w-5 h-5 text-amber-600" />
                  <h3>Record Cash Movement</h3>
                </div>
                <button
                  onClick={() => setMovementModalVisible(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleRecordMovement} className="space-y-4 mt-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Transaction Type</Label>
                  <div className="grid grid-cols-2 gap-2 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setMovementType('ADDITION')}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        movementType === 'ADDITION'
                          ? 'border-sky-500 bg-sky-50 text-sky-800 shadow-sm'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <PlusCircle className="w-4 h-4 text-sky-600" />
                      Cash In (Addition)
                    </button>

                    <button
                      type="button"
                      onClick={() => setMovementType('EXPENSE')}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        movementType === 'EXPENSE'
                          ? 'border-rose-500 bg-rose-50 text-rose-800 shadow-sm'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <MinusCircle className="w-4 h-4 text-rose-600" />
                      Petty Cash Expense
                    </button>

                    <button
                      type="button"
                      onClick={() => setMovementType('VENDOR_PAYOUT')}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        movementType === 'VENDOR_PAYOUT'
                          ? 'border-purple-500 bg-purple-50 text-purple-800 shadow-sm'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <ArrowDownRight className="w-4 h-4 text-purple-600" />
                      Vendor Payout
                    </button>

                    <button
                      type="button"
                      onClick={() => setMovementType('WITHDRAWAL')}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        movementType === 'WITHDRAWAL'
                          ? 'border-slate-700 bg-slate-100 text-slate-900 shadow-sm'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Lock className="w-4 h-4 text-slate-700" />
                      Safe Drop / Bank
                    </button>
                  </div>
                </div>

                <div>
                  <Label htmlFor="movementAmount" className="text-xs font-semibold text-slate-700">
                    Amount (₹)
                  </Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-sm">
                      ₹
                    </span>
                    <Input
                      id="movementAmount"
                      type="number"
                      step="0.01"
                      min="1"
                      value={movementAmountRupees}
                      onChange={(e) => setMovementAmountRupees(e.target.value)}
                      className="pl-8 text-lg font-bold"
                      placeholder="500"
                      required
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="movementReason" className="text-xs font-semibold text-slate-700">
                    Reason / Description (Required)
                  </Label>
                  <Input
                    id="movementReason"
                    type="text"
                    value={movementReason}
                    onChange={(e) => setMovementReason(e.target.value)}
                    placeholder="e.g. Paid ₹450 to milk supplier, voucher #12"
                    className="mt-1 text-sm"
                    required
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setMovementModalVisible(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="default"
                    disabled={submitting}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                  >
                    {submitting ? 'Recording...' : 'Record Transaction'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 3: Close Shift & Z-Report */}
        {closeModalVisible && activeSession && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                  <Lock className="w-5 h-5 text-rose-600" />
                  <h3>Close Shift & Generate Z-Report</h3>
                </div>
                <button
                  onClick={() => setCloseModalVisible(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCloseShift} className="space-y-4 mt-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Shift Opened At:</span>
                    <span className="font-semibold text-slate-900">
                      {new Date(activeSession.openedAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Opening Float:</span>
                    <span className="font-semibold">
                      {formatInrFromPaise(activeSession.openingFloatPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-emerald-700 font-medium">
                    <span>Total Cash Sales (+):</span>
                    <span>+{formatInrFromPaise(activeSession.cashSalesPaise)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-rose-700 font-medium">
                    <span>Net Cash Drops & Expenses (-):</span>
                    <span>
                      -
                      {formatInrFromPaise(
                        activeSession.cashExpensesPaise +
                          activeSession.vendorPayoutsPaise +
                          activeSession.cashWithdrawalsPaise -
                          activeSession.cashAdditionsPaise,
                      )}
                    </span>
                  </div>
                  <Separator />
                  <div className="flex justify-between text-sm font-bold text-slate-900 pt-1">
                    <span>System Expected Cash:</span>
                    <span className="text-emerald-700 text-base">
                      {formatInrFromPaise(activeSession.expectedCashPaise)}
                    </span>
                  </div>
                </div>

                <div>
                  <Label htmlFor="closingCount" className="text-xs font-semibold text-slate-700">
                    Physical Counted Cash in Drawer (₹)
                  </Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-sm">
                      ₹
                    </span>
                    <Input
                      id="closingCount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={closingActualRupees}
                      onChange={(e) => setClosingActualRupees(e.target.value)}
                      className="pl-8 text-xl font-bold"
                      placeholder="0.00"
                      required
                    />
                  </div>
                </div>

                {/* Live Variance Calculation Banner */}
                <div
                  className={`p-3.5 rounded-xl border flex items-center justify-between text-sm font-bold ${
                    closingVariance === 0
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : closingVariance > 0
                        ? 'bg-sky-50 text-sky-800 border-sky-300'
                        : 'bg-rose-50 text-rose-800 border-rose-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {closingVariance === 0 ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : closingVariance > 0 ? (
                      <TrendingUp className="w-5 h-5 text-sky-600" />
                    ) : (
                      <TrendingDown className="w-5 h-5 text-rose-600" />
                    )}
                    <span>
                      {closingVariance === 0
                        ? 'Drawer Perfectly Balanced!'
                        : closingVariance > 0
                          ? 'Cash Surplus / Over'
                          : 'Cash Shortage / Deficit'}
                    </span>
                  </div>
                  <span className="text-base font-extrabold">
                    {closingVariance === 0
                      ? '₹0.00'
                      : closingVariance > 0
                        ? `+${formatInrFromPaise(closingVariance)}`
                        : formatInrFromPaise(closingVariance)}
                  </span>
                </div>

                <div>
                  <Label htmlFor="closeNotes" className="text-xs font-semibold text-slate-700">
                    Handover & Closing Notes (Optional)
                  </Label>
                  <Input
                    id="closeNotes"
                    type="text"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="e.g. Handed over to evening cashier, float left ₹2000"
                    className="mt-1 text-sm"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCloseModalVisible(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={submitting}
                    className="font-semibold gap-1.5"
                  >
                    {submitting ? 'Closing & Generating...' : 'Close Shift & Generate Z-Report'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 4: Z-Report Thermal View */}
        {viewZReport && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                  <Printer className="w-5 h-5 text-primary" />
                  <h3>Z-Report Summary</h3>
                </div>
                <button
                  onClick={() => setViewZReport(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Thermal Tape View */}
              <div className="overflow-y-auto flex-1 my-4 p-4 bg-slate-50 border rounded-xl font-mono text-xs text-slate-800 space-y-3">
                <div className="text-center">
                  <p className="font-bold text-sm tracking-wider uppercase">ORDINO</p>
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider">
                    Powered by AutoNex Technologies
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {viewZReport.outletName || 'Main Branch'}
                  </p>
                  <p className="font-bold mt-1 text-slate-900">*** DAILY Z-REPORT ***</p>
                  <p className="text-[10px] text-slate-400">Report #{viewZReport.reportNumber}</p>
                  <p className="text-[10px] text-slate-400">Date: {viewZReport.businessDate}</p>
                </div>

                <Separator />

                <div className="space-y-1">
                  <p className="font-bold text-slate-700 uppercase text-[10px]">Sales Summary</p>
                  <div className="flex justify-between">
                    <span>Gross Sales:</span>
                    <span>{formatInrFromPaise(viewZReport.grossSalesPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Discounts:</span>
                    <span>-{formatInrFromPaise(viewZReport.discountPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Refunds:</span>
                    <span>-{formatInrFromPaise(viewZReport.refundPaise)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t pt-1">
                    <span>Net Sales:</span>
                    <span>{formatInrFromPaise(viewZReport.netSalesPaise)}</span>
                  </div>
                </div>

                <Separator />

                <div className="space-y-1">
                  <p className="font-bold text-slate-700 uppercase text-[10px]">
                    Tax Breakdown (GST)
                  </p>
                  <div className="flex justify-between">
                    <span>Taxable:</span>
                    <span>{formatInrFromPaise(viewZReport.taxablePaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>CGST:</span>
                    <span>{formatInrFromPaise(viewZReport.cgstPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST:</span>
                    <span>{formatInrFromPaise(viewZReport.sgstPaise)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t pt-1">
                    <span>Total Tax:</span>
                    <span>{formatInrFromPaise(viewZReport.cgstPaise + viewZReport.sgstPaise)}</span>
                  </div>
                </div>

                <Separator />

                <div className="space-y-1">
                  <p className="font-bold text-slate-700 uppercase text-[10px]">
                    Payment Settlement
                  </p>
                  <div className="flex justify-between">
                    <span>Cash Tendered:</span>
                    <span className="font-bold text-emerald-700">
                      {formatInrFromPaise(viewZReport.cashSalesPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>UPI:</span>
                    <span>{formatInrFromPaise(viewZReport.upiSalesPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Card:</span>
                    <span>{formatInrFromPaise(viewZReport.cardSalesPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Other:</span>
                    <span>{formatInrFromPaise(viewZReport.otherSalesPaise)}</span>
                  </div>
                </div>

                <Separator />

                <div className="space-y-1 bg-white p-2.5 rounded border">
                  <p className="font-bold text-slate-900 uppercase text-[10px]">
                    Cash Reconciliation
                  </p>
                  <div className="flex justify-between">
                    <span>Opening Float:</span>
                    <span>{formatInrFromPaise(viewZReport.openingFloatPaise)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Cash In / Sales (+):</span>
                    <span>
                      +
                      {formatInrFromPaise(
                        viewZReport.cashSalesPaise + viewZReport.cashAdditionsPaise,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>Cash Out / Drops (-):</span>
                    <span>-{formatInrFromPaise(viewZReport.cashExpensesPaise)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t pt-1">
                    <span>Expected Cash:</span>
                    <span>{formatInrFromPaise(viewZReport.expectedCashPaise)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Actual Count:</span>
                    <span>{formatInrFromPaise(viewZReport.actualCashPaise)}</span>
                  </div>
                  <div className="flex justify-between font-extrabold border-t pt-1">
                    <span>Variance:</span>
                    <span
                      className={
                        viewZReport.variancePaise === 0
                          ? 'text-emerald-700'
                          : viewZReport.variancePaise > 0
                            ? 'text-sky-700'
                            : 'text-rose-700'
                      }
                    >
                      {viewZReport.variancePaise === 0
                        ? 'BALANCED'
                        : formatInrFromPaise(viewZReport.variancePaise)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" size="sm" onClick={() => setViewZReport(null)}>
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => void handleDownloadPdf(viewZReport.id, viewZReport.reportNumber)}
                  className="gap-1.5"
                >
                  <Download className="w-4 h-4" /> Download 80mm PDF
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
