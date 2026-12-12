'use client';

import * as React from 'react';
import { Badge, Button, Input, Money } from '@autonex/ui';
import { PaymentStatus, RefundStatus } from '@autonex/shared';
import { History, RotateCcw, ShieldCheck } from 'lucide-react';
import type { BillAuditEntryDto, BillSummaryDto } from '../../../lib/api-client';
import {
  formatPaiseToRupeesInput,
  formatPaymentMethodLabel,
  parseRupeesInputToPaise,
} from '../lib/billing-helpers';
import {
  doesRefundRequireApprovalPin,
  executeApprovalProtectedAction,
} from '../lib/billing-approval';

export interface BillAuditPaymentsPanelProps {
  bill: BillSummaryDto;
  userRole?: string;
  canManageBilling: boolean;
  auditLogs: BillAuditEntryDto[];
  auditLoading: boolean;
  auditError: string | null;
  onRefreshAudit: () => void;
  onIssueRefund: (payload: {
    paymentAttemptId: string;
    amountPaise?: number;
    reason: string;
    managerPin?: string;
  }) => Promise<void>;
  refundSubmitting: boolean;
}

export function BillAuditPaymentsPanel({
  bill,
  userRole,
  canManageBilling,
  auditLogs,
  auditLoading,
  auditError,
  onRefreshAudit,
  onIssueRefund,
  refundSubmitting,
}: BillAuditPaymentsPanelProps) {
  const [activeTab, setActiveTab] = React.useState<'PAYMENTS' | 'AUDIT'>('PAYMENTS');
  const [refundTargetId, setRefundTargetId] = React.useState<string | null>(null);
  const [refundAmountStr, setRefundAmountStr] = React.useState('');
  const [refundReason, setRefundReason] = React.useState('');
  const [refundManagerPin, setRefundManagerPin] = React.useState('');
  const [refundForcePinPrompt, setRefundForcePinPrompt] = React.useState(false);
  const [refundError, setRefundError] = React.useState<string | null>(null);

  const refundPinRequired = doesRefundRequireApprovalPin(userRole) || refundForcePinPrompt;

  React.useEffect(() => {
    setRefundTargetId(null);
    setRefundAmountStr('');
    setRefundReason('');
    setRefundManagerPin('');
    setRefundForcePinPrompt(false);
    setRefundError(null);
  }, [bill.id]);

  const handleRefundSubmit = async (paymentAttemptId: string, maxRefundablePaise: number) => {
    setRefundError(null);
    const trimmedReason = refundReason.trim();
    if (trimmedReason.length < 3) {
      setRefundManagerPin('');
      setRefundError('Enter a refund reason (at least 3 characters).');
      return;
    }

    const parsedPaise = parseRupeesInputToPaise(refundAmountStr);
    if (!parsedPaise || parsedPaise > maxRefundablePaise) {
      setRefundManagerPin('');
      setRefundError(
        `Enter a valid refund amount up to ₹${formatPaiseToRupeesInput(maxRefundablePaise)}.`,
      );
      return;
    }

    const outcome = await executeApprovalProtectedAction({
      pinRequired: refundPinRequired,
      approverLabel: 'Manager',
      rawPin: refundManagerPin,
      clearPin: () => setRefundManagerPin(''),
      action: (validatedPin) =>
        onIssueRefund({
          paymentAttemptId,
          amountPaise: parsedPaise,
          reason: trimmedReason,
          ...(validatedPin ? { managerPin: validatedPin } : {}),
        }),
      fallbackError: 'Unable to process refund.',
    });

    if (!outcome.ok) {
      if (outcome.revealPinPrompt) setRefundForcePinPrompt(true);
      setRefundError(outcome.error);
      return;
    }

    setRefundTargetId(null);
    setRefundForcePinPrompt(false);
    setRefundReason('');
    setRefundAmountStr('');
  };

  const netPaidPaise = Math.max(0, bill.paidPaise - bill.refundedPaise);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 mb-3">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={activeTab === 'PAYMENTS' ? 'default' : 'outline'}
            onClick={() => setActiveTab('PAYMENTS')}
            className="text-xs font-semibold h-8"
          >
            <History className="h-3.5 w-3.5 mr-1.5" />
            Payment History ({bill.paymentAttempts.length})
          </Button>
          {canManageBilling && (
            <Button
              type="button"
              size="sm"
              variant={activeTab === 'AUDIT' ? 'default' : 'outline'}
              onClick={() => {
                setActiveTab('AUDIT');
                onRefreshAudit();
              }}
              className="text-xs font-semibold h-8"
            >
              <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
              Audit Trail ({auditLogs.length})
            </Button>
          )}
        </div>
      </div>

      {activeTab === 'PAYMENTS' ? (
        <div className="space-y-3">
          {bill.paymentAttempts.length === 0 ? (
            <div className="py-5 text-center text-xs text-muted-foreground">
              No payment attempts recorded yet for {bill.billNumber}.
            </div>
          ) : (
            <div className="space-y-2">
              {bill.paymentAttempts.map((attempt) => {
                const refundedOnAttempt = bill.refunds
                  .filter(
                    (r) => r.paymentAttemptId === attempt.id && r.status !== RefundStatus.FAILED,
                  )
                  .reduce((sum, r) => sum + r.amountPaise, 0);
                const maxRefundable = Math.min(
                  Math.max(0, attempt.amountPaise - refundedOnAttempt),
                  netPaidPaise,
                );
                const canRefundThis =
                  canManageBilling &&
                  attempt.status === PaymentStatus.SUCCEEDED &&
                  maxRefundable > 0;

                return (
                  <div
                    key={attempt.id}
                    className="rounded-xl border border-border bg-background/60 p-3 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-bold text-[11px]">
                          {formatPaymentMethodLabel(attempt.method)}
                        </Badge>
                        <Badge
                          variant={
                            attempt.status === PaymentStatus.SUCCEEDED
                              ? 'success'
                              : attempt.status === PaymentStatus.FAILED
                                ? 'destructive'
                                : 'warning'
                          }
                          className="text-[10px]"
                        >
                          {attempt.status}
                        </Badge>
                        {attempt.receiptRef && (
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Ref: {attempt.receiptRef}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Money
                          amountPaise={attempt.amountPaise}
                          className="font-bold tabular-nums"
                        />
                        {canRefundThis && refundTargetId !== attempt.id && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRefundTargetId(attempt.id);
                              setRefundAmountStr(formatPaiseToRupeesInput(maxRefundable));
                              setRefundReason('');
                              setRefundManagerPin('');
                              setRefundForcePinPrompt(false);
                              setRefundError(null);
                            }}
                            className="h-7 px-2 text-[11px]"
                          >
                            <RotateCcw className="h-3 w-3 mr-1" />
                            Refund
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>{attempt.provider}</span>
                      <span>
                        {new Date(attempt.completedAt || attempt.createdAt).toLocaleString(
                          'en-IN',
                          {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          },
                        )}
                      </span>
                    </div>

                    {attempt.failureReason && (
                      <div className="text-[11px] text-amber-600 font-medium">
                        Note: {attempt.failureReason}
                      </div>
                    )}

                    {refundTargetId === attempt.id && (
                      <div className="mt-2 rounded-lg border border-border bg-card p-3 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                              Refund Amount (₹ · max ₹{formatPaiseToRupeesInput(maxRefundable)})
                            </label>
                            <Input
                              type="number"
                              min="1"
                              step="0.01"
                              value={refundAmountStr}
                              disabled={refundSubmitting}
                              onChange={(e) => setRefundAmountStr(e.target.value)}
                              className="h-8 text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                              Refund Reason (Required)
                            </label>
                            <Input
                              type="text"
                              maxLength={200}
                              placeholder="e.g. Duplicate swipe / guest cancellation"
                              value={refundReason}
                              disabled={refundSubmitting}
                              onChange={(e) => setRefundReason(e.target.value)}
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>
                        {refundPinRequired && (
                          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-1">
                            <label
                              htmlFor={`refund-manager-pin-${attempt.id}`}
                              className="block text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                            >
                              Manager Approval PIN Required (Cashier Refund)
                            </label>
                            <Input
                              id={`refund-manager-pin-${attempt.id}`}
                              data-testid="refund-manager-pin-input"
                              type="password"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              maxLength={6}
                              placeholder="Enter Manager PIN (4–6 digits)"
                              value={refundManagerPin}
                              disabled={refundSubmitting}
                              onChange={(e) => setRefundManagerPin(e.target.value)}
                              className="h-8 text-xs tracking-widest"
                            />
                          </div>
                        )}
                        {refundError && (
                          <div
                            data-testid="refund-error-message"
                            className="text-[11px] text-destructive font-medium"
                          >
                            {refundError}
                          </div>
                        )}
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={refundSubmitting}
                            onClick={() => {
                              setRefundTargetId(null);
                              setRefundManagerPin('');
                              setRefundForcePinPrompt(false);
                              setRefundError(null);
                            }}
                            className="h-7 text-xs"
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={refundSubmitting}
                            onClick={() => handleRefundSubmit(attempt.id, maxRefundable)}
                            className="h-7 text-xs"
                          >
                            {refundSubmitting ? 'Processing...' : 'Confirm Refund'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {bill.refunds.length > 0 && (
            <div className="border-t border-border pt-3 space-y-1.5">
              <div className="text-xs font-bold text-foreground">Refunds Issued</div>
              {bill.refunds.map((refund) => (
                <div
                  key={refund.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-foreground">{refund.reason}</span>
                    <div className="text-[11px] text-muted-foreground">
                      {new Date(refund.processedAt || refund.createdAt).toLocaleString('en-IN', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px]">
                      {refund.status}
                    </Badge>
                    <Money
                      amountPaise={refund.amountPaise}
                      className="font-bold text-amber-600 tabular-nums"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {auditLoading ? (
            <div className="py-5 text-center text-xs text-muted-foreground">
              Loading billing audit trail...
            </div>
          ) : auditError ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {auditError}
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="py-5 text-center text-xs text-muted-foreground">
              No audit entries recorded for this bill.
            </div>
          ) : (
            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {auditLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-foreground">{entry.action}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {entry.entityType} · Role: {entry.actorRole}
                    </div>
                  </div>
                  <div className="text-[11px] text-muted-foreground shrink-0">
                    {new Date(entry.createdAt).toLocaleString('en-IN', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
