'use client';

import { Check, GitMerge, Layers, X } from 'lucide-react';
import { useState } from 'react';
import { ManagerPinDialog } from './manager-pin-dialog';
import { TableItem } from './table-transfer-modal';

interface TableMergeModalProps {
  occupiedTables: TableItem[];
  onConfirmMerge: (
    sourceTableIds: string[],
    targetTableId: string,
    reason: string,
    managerPin?: string,
  ) => Promise<void>;
  onClose: () => void;
  requireManagerPin?: boolean;
}

export function TableMergeModal({
  occupiedTables,
  onConfirmMerge,
  onClose,
  requireManagerPin = false,
}: TableMergeModalProps) {
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [targetTableId, setTargetTableId] = useState<string>('');
  const [reason, setReason] = useState('Party combined seating');
  const [showPinModal, setShowPinModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSourceTable = (tableId: string) => {
    setError(null);
    setSelectedSourceIds((prev) => {
      if (prev.includes(tableId)) {
        const next = prev.filter((id) => id !== tableId);
        if (targetTableId === tableId) setTargetTableId('');
        return next;
      } else {
        const next = [...prev, tableId];
        if (!targetTableId) setTargetTableId(tableId);
        return next;
      }
    });
  };

  const handleInitialClick = () => {
    if (selectedSourceIds.length < 2) {
      setError('Select at least 2 occupied tables to merge');
      return;
    }
    if (!targetTableId || !selectedSourceIds.includes(targetTableId)) {
      setError('Select which of the tables will be the primary billing table');
      return;
    }
    if (requireManagerPin) {
      setShowPinModal(true);
    } else {
      executeMerge();
    }
  };

  const executeMerge = async (pin?: string) => {
    try {
      setSubmitting(true);
      setError(null);
      const otherSourceIds = selectedSourceIds.filter((id) => id !== targetTableId);
      await onConfirmMerge(otherSourceIds, targetTableId, reason, pin);
      setShowPinModal(false);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Table merge failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
                <GitMerge className="h-5 w-5" />
              </div>
              <div>
                <span className="font-bold text-white">Merge Tables</span>
                <p className="text-xs text-slate-400">
                  Combine orders from multiple tables into one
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

          {/* Select Occupied Tables to Combine */}
          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              1. Select Tables to Merge (Choose 2 or more)
            </label>
            <div className="grid max-h-40 grid-cols-4 gap-2 overflow-y-auto p-1">
              {occupiedTables.map((tbl) => {
                const isSelected = selectedSourceIds.includes(tbl.id);
                return (
                  <button
                    key={tbl.id}
                    type="button"
                    onClick={() => toggleSourceTable(tbl.id)}
                    className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border p-2 text-center transition-all ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-600/30 text-white shadow-md ring-2 ring-indigo-500'
                        : 'border-slate-800 bg-slate-800/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-sm font-bold">{tbl.tableNumber}</span>
                    <span className="text-[10px] text-slate-400">
                      {isSelected ? 'Selected' : 'Occupied'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Select Primary Target Table */}
          {selectedSourceIds.length >= 2 && (
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                2. Choose Primary Retained Table (Bills & KOTs stay here)
              </label>
              <div className="flex flex-wrap gap-2">
                {selectedSourceIds.map((tblId) => {
                  const tbl = occupiedTables.find((t) => t.id === tblId);
                  const isPrimary = targetTableId === tblId;
                  return (
                    <button
                      key={tblId}
                      type="button"
                      onClick={() => setTargetTableId(tblId)}
                      className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                        isPrimary
                          ? 'border-emerald-500 bg-emerald-600/20 text-emerald-300 ring-2 ring-emerald-500/50'
                          : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-750'
                      }`}
                    >
                      <Layers className="h-4 w-4" />
                      Table {tbl?.tableNumber} {isPrimary ? '(Primary)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Merge Reason */}
          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-300">Merge Reason</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-slate-700 font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedSourceIds.length < 2 || !targetTableId || submitting}
              onClick={handleInitialClick}
              className={`flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl font-semibold text-white transition-all ${
                selectedSourceIds.length >= 2 && targetTableId && !submitting
                  ? 'bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98]'
                  : 'cursor-not-allowed bg-slate-800 text-slate-500'
              }`}
            >
              <Check className="h-4 w-4" />
              {submitting ? 'Merging...' : 'Confirm Merge'}
            </button>
          </div>
        </div>
      </div>

      {showPinModal && (
        <ManagerPinDialog
          actionDescription={`Authorize merging tables into primary Table ${
            occupiedTables.find((t) => t.id === targetTableId)?.tableNumber
          }`}
          onVerify={(pin) => executeMerge(pin)}
          onCancel={() => setShowPinModal(false)}
          isLoading={submitting}
        />
      )}
    </>
  );
}
