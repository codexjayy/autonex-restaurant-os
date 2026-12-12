'use client';

import * as React from 'react';
import { AlertTriangle, Minus, Plus, Trash2, X } from 'lucide-react';
import { DiningSessionStatus, formatInrFromPaise, formatTableDisplayName } from '@autonex/shared';
import { Badge, Button } from '@autonex/ui';
import {
  computeOrderEditDiff,
  getOrderEditEligibility,
  validateOrderEditDraft,
} from '../features/sessions/lib/order-edit';
import { ApiError, modifySessionOrderItems, OrderDto } from '../lib/api-client';

export function OrderEditCancelModal({
  sessionId,
  tableNumber,
  sessionStatus,
  order,
  userRole,
  onClose,
  onModified,
}: {
  sessionId: string;
  tableNumber: string;
  sessionStatus: DiningSessionStatus;
  order: OrderDto;
  userRole: string | undefined;
  onClose: () => void;
  onModified: (result: { order: OrderDto; cancelledWholeOrder: boolean }) => Promise<void> | void;
}) {
  const [step, setStep] = React.useState<'EDIT' | 'REVIEW'>('EDIT');
  const [draftQtyById, setDraftQtyById] = React.useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const item of order.items) {
      map[item.id] = item.status === 'CANCELLED' ? 0 : item.quantity;
    }
    return map;
  });
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const eligibility = React.useMemo(
    () => getOrderEditEligibility(userRole, sessionStatus, order.kitchenStatus),
    [userRole, sessionStatus, order.kitchenStatus],
  );

  const diff = React.useMemo(
    () => computeOrderEditDiff(order.items, draftQtyById),
    [order.items, draftQtyById],
  );

  const setItemQty = (itemId: string, nextQty: number) => {
    setError(null);
    setDraftQtyById((prev) => ({
      ...prev,
      [itemId]: Math.max(0, Math.min(50, nextQty)),
    }));
  };

  const handleCancelAllToReview = () => {
    setError(null);
    const next: Record<string, number> = {};
    for (const item of order.items) {
      next[item.id] = 0;
    }
    setDraftQtyById(next);
    if (!eligibility.requiresOverrideReason || reason.trim().length >= 3) {
      setStep('REVIEW');
    }
  };

  const handleGoToReview = () => {
    const validationErr = validateOrderEditDraft(eligibility, diff, reason);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);
    setStep('REVIEW');
  };

  const handleConfirmSubmit = async () => {
    if (submitting) return;
    const validationErr = validateOrderEditDraft(eligibility, diff, reason);
    if (validationErr) {
      setError(validationErr);
      setStep('EDIT');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await modifySessionOrderItems(sessionId, order.id, {
        items: diff.changedLines.map((line) => ({
          orderItemId: line.orderItemId,
          quantity: line.toQty,
        })),
        reason: reason.trim() || undefined,
      });
      await onModified(res);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not apply order modification. Please refresh and retry.',
      );
      setStep('EDIT');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="order-edit-modal"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-black text-slate-900">
                Modify {formatTableDisplayName(tableNumber)} · KOT #{order.kotNumber}
              </h3>
              <Badge variant="outline" className="text-[10px] font-bold">
                Round {order.roundNumber} · {order.kitchenStatus}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {step === 'EDIT'
                ? 'Adjust quantities or cancel items before kitchen preparation completes.'
                : 'Review before/after changes before updating the kitchen KOT.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order edit modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Eligibility / Override Warning */}
        {!eligibility.canEdit && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800">
            {eligibility.lockReason}
          </div>
        )}

        {eligibility.canEdit && eligibility.requiresOverrideReason && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Kitchen is already <strong>PREPARING</strong> this KOT. An override reason (min 3
              characters) is required and logged to the audit trail.
            </span>
          </div>
        )}

        {error && (
          <div
            data-testid="order-edit-error"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
          >
            {error}
          </div>
        )}

        {step === 'EDIT' ? (
          <div className="mt-4 space-y-3">
            <div className="space-y-2">
              {order.items.map((item) => {
                const alreadyCancelled = item.status === 'CANCELLED' || item.quantity === 0;
                const currentQty = draftQtyById[item.id] ?? 0;

                return (
                  <div
                    key={item.id}
                    data-testid={`order-edit-item-${item.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-bold ${
                          alreadyCancelled || currentQty === 0
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900'
                        }`}
                      >
                        {item.itemNameSnapshot}
                      </p>
                      {item.modifiersSnapshotJson?.length > 0 && (
                        <p className="text-[11px] text-slate-500">
                          + {item.modifiersSnapshotJson.map((m) => m.optionName).join(', ')}
                        </p>
                      )}
                      {item.prepNotes && (
                        <p className="text-[11px] font-medium text-amber-700">
                          Note: {item.prepNotes}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs font-semibold text-slate-600">
                        {formatInrFromPaise(item.unitPricePaise)} each · Original: {item.quantity}
                      </p>
                    </div>

                    {alreadyCancelled ? (
                      <Badge variant="outline" className="text-[10px] font-bold text-slate-500">
                        Cancelled
                      </Badge>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!eligibility.canEdit || currentQty <= 0}
                          data-testid={`order-edit-dec-${item.id}`}
                          onClick={() => setItemQty(item.id, currentQty - 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span
                          data-testid={`order-edit-qty-${item.id}`}
                          className="w-7 text-center text-sm font-black tabular-nums"
                        >
                          {currentQty}
                        </span>
                        <button
                          type="button"
                          disabled={!eligibility.canEdit || currentQty >= 50}
                          data-testid={`order-edit-inc-${item.id}`}
                          onClick={() => setItemQty(item.id, currentQty + 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!eligibility.canEdit || currentQty === 0}
                          data-testid={`order-edit-remove-${item.id}`}
                          onClick={() => setItemQty(item.id, 0)}
                          title="Remove item"
                          className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {eligibility.canEdit && (
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  {eligibility.requiresOverrideReason
                    ? 'Override Reason (Required)'
                    : 'Modification / Cancellation Reason (Optional)'}
                </label>
                <input
                  type="text"
                  data-testid="order-edit-reason-input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={200}
                  placeholder="e.g. Guest changed mind before cooking"
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-medium text-slate-900 outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              {eligibility.canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="order-edit-cancel-all-btn"
                  onClick={handleCancelAllToReview}
                  className="border-rose-300 text-xs font-bold text-rose-700 hover:bg-rose-50"
                >
                  Cancel Entire KOT
                </Button>
              )}

              <div className="ml-auto flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  Close
                </Button>
                {eligibility.canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="order-edit-review-btn"
                    onClick={handleGoToReview}
                    className="bg-brand-600 text-xs font-bold text-white hover:bg-brand-700"
                  >
                    Review Changes →
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div data-testid="order-edit-review-panel" className="mt-4 space-y-3">
            {diff.willCancelWholeOrder && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-900">
                All items are set to 0 — confirming will CANCEL KOT #{order.kotNumber} in Kitchen &
                remove it from the running bill.
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-bold uppercase tracking-wide text-slate-500">
                Before → After Summary
              </div>
              {diff.changedLines.map((line) => (
                <div
                  key={line.orderItemId}
                  className="flex items-center justify-between border-b border-slate-200/70 pb-1.5 last:border-0 last:pb-0"
                >
                  <span className="font-bold text-slate-900">{line.itemName}</span>
                  <span className="font-mono font-bold text-slate-700">
                    {line.fromQty} → {line.toQty} (
                    {formatInrFromPaise(line.unitPricePaise * line.toQty)})
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between pt-1.5 font-black text-slate-900">
                <span>Order Subtotal</span>
                <span>
                  {formatInrFromPaise(diff.previousSubtotalPaise)} →{' '}
                  {formatInrFromPaise(diff.nextSubtotalPaise)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => setStep('EDIT')}
              >
                ← Back
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={submitting}
                data-testid="order-edit-confirm-btn"
                onClick={() => void handleConfirmSubmit()}
                className={
                  diff.willCancelWholeOrder
                    ? 'bg-rose-600 text-xs font-bold text-white hover:bg-rose-700'
                    : 'bg-brand-600 text-xs font-bold text-white hover:bg-brand-700'
                }
              >
                {submitting
                  ? 'Applying...'
                  : diff.willCancelWholeOrder
                    ? `Confirm Cancel KOT #${order.kotNumber}`
                    : 'Confirm Changes'}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
