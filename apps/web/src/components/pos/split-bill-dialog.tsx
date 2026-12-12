'use client';

import { formatInrFromPaise } from '@autonex/shared';
import { Check, Divide, ListOrdered, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';

export interface BillItemLine {
  id: string;
  orderItemId?: string | null;
  name: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

interface SplitBillDialogProps {
  billNumber: string;
  totalPaise: number;
  items: BillItemLine[];
  onEqualSplit: (splitCount: number) => Promise<void>;
  onItemSplit: (
    splitCount: number,
    assignments: Array<{ billIndex: number; orderItemId: string; quantity: number }>,
  ) => Promise<void>;
  onClose: () => void;
}

export function SplitBillDialog({
  billNumber,
  totalPaise,
  items,
  onEqualSplit,
  onItemSplit,
  onClose,
}: SplitBillDialogProps) {
  const [splitMode, setSplitMode] = useState<'EQUAL' | 'ITEM'>('EQUAL');
  const [equalCount, setEqualCount] = useState<number>(2);
  const [itemSplitCount, setItemSplitCount] = useState<number>(2);
  const [itemAssignments, setItemAssignments] = useState<Record<string, number>>(() => {
    // Default all items to billIndex 0
    const initial: Record<string, number> = {};
    for (const it of items) initial[it.id] = 0;
    return initial;
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Equal split share preview
  const equalSharePaise = Math.floor(totalPaise / equalCount);
  const remainderPaise = totalPaise - equalSharePaise * equalCount;

  // Item split shares calculation
  const itemSplitTotals = useMemo(() => {
    const totals: number[] = Array.from({ length: itemSplitCount }, () => 0);
    for (const it of items) {
      const assignedIndex = itemAssignments[it.id] ?? 0;
      if (assignedIndex < itemSplitCount && typeof totals[assignedIndex] === 'number') {
        totals[assignedIndex] = (totals[assignedIndex] ?? 0) + it.lineTotalPaise;
      }
    }
    return totals;
  }, [items, itemAssignments, itemSplitCount]);

  const handleEqualSubmit = async () => {
    try {
      setSubmitting(true);
      setError(null);
      await onEqualSplit(equalCount);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Equal split failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleItemSubmit = async () => {
    try {
      setSubmitting(true);
      setError(null);
      const assignments = items.map((it) => ({
        billIndex: itemAssignments[it.id] ?? 0,
        orderItemId: it.orderItemId ?? it.id,
        quantity: it.quantity,
      }));
      await onItemSplit(itemSplitCount, assignments);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Item split failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
              <Divide className="h-5 w-5" />
            </div>
            <div>
              <span className="font-bold text-white">Split Bill — {billNumber}</span>
              <p className="text-xs text-slate-400">
                Total: {formatInrFromPaise(totalPaise)} across guests
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg bg-red-950/60 border border-red-800/80 p-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* Mode Toggle */}
        <div className="my-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-800/60 p-1">
          <button
            type="button"
            onClick={() => setSplitMode('EQUAL')}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-all ${
              splitMode === 'EQUAL'
                ? 'bg-brand-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="h-4 w-4" />
            Equal Split ({equalCount} Ways)
          </button>
          <button
            type="button"
            onClick={() => setSplitMode('ITEM')}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-all ${
              splitMode === 'ITEM'
                ? 'bg-brand-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListOrdered className="h-4 w-4" />
            Item-by-Item Split
          </button>
        </div>

        {splitMode === 'EQUAL' ? (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                <span>Number of Guest Shares</span>
                <span className="text-base font-bold text-brand-400">{equalCount} Parts</span>
              </div>
              <input
                type="range"
                min={2}
                max={8}
                value={equalCount}
                onChange={(e) => setEqualCount(Number(e.target.value))}
                className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-brand-500"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>2</span>
                <span>3</span>
                <span>4</span>
                <span>5</span>
                <span>6</span>
                <span>7</span>
                <span>8</span>
              </div>
            </div>

            {/* Shares Preview Cards */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Array.from({ length: equalCount }).map((_, idx) => {
                const isFirst = idx === 0 && remainderPaise > 0;
                const shareAmount = equalSharePaise + (isFirst ? remainderPaise : 0);
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-800 bg-slate-800/40 p-3 text-center"
                  >
                    <span className="text-[11px] font-semibold text-slate-400">
                      Share #{idx + 1}
                    </span>
                    <div className="mt-1 text-sm font-bold text-emerald-400">
                      {formatInrFromPaise(shareAmount)}
                    </div>
                    {isFirst && (
                      <span className="text-[9px] text-slate-500">
                        +{remainderPaise}p round-off
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleEqualSubmit}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 font-semibold text-white transition-colors hover:bg-brand-500"
            >
              <Check className="h-4 w-4" />
              {submitting ? 'Generating...' : `Create ${equalCount} Equal Sub-Bills`}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Split into sub-bills:</span>
              <div className="flex gap-1">
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setItemSplitCount(count)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${
                      itemSplitCount === count
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            {/* Running Subtotals */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {itemSplitTotals.slice(0, itemSplitCount).map((total, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-800 bg-slate-800/50 p-2 text-center"
                >
                  <span className="text-[10px] text-slate-400">Bill #{idx + 1}</span>
                  <div className="text-xs font-bold text-white">{formatInrFromPaise(total)}</div>
                </div>
              ))}
            </div>

            {/* Item Allocation Checklist */}
            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {items.map((it) => {
                const assigned = itemAssignments[it.id] ?? 0;
                return (
                  <div
                    key={it.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-800/40 p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-white">
                        {it.quantity}x {it.name}
                      </span>
                      <div className="text-[11px] text-slate-400">
                        {formatInrFromPaise(it.lineTotalPaise)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: itemSplitCount }).map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setItemAssignments((prev) => ({ ...prev, [it.id]: idx }))}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold transition-all ${
                            assigned === idx
                              ? 'bg-emerald-600 text-white ring-1 ring-emerald-400'
                              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                          }`}
                        >
                          B{idx + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleItemSubmit}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 font-semibold text-white transition-colors hover:bg-brand-500"
            >
              <Check className="h-4 w-4" />
              {submitting ? 'Generating...' : `Generate ${itemSplitCount} Item-Split Bills`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
