'use client';

import { ArrowRight, Check, MoveRight, X } from 'lucide-react';
import { useState } from 'react';
import { ManagerPinDialog } from './manager-pin-dialog';

export interface TableItem {
  id: string;
  tableNumber: string;
  label?: string | null;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'BILL_REQUESTED';
  capacity?: number;
}

interface TableTransferModalProps {
  sourceTable: TableItem;
  availableTables: TableItem[];
  onConfirmTransfer: (toTableId: string, reason: string, managerPin?: string) => Promise<void>;
  onClose: () => void;
  requireManagerPin?: boolean;
}

export function TableTransferModal({
  sourceTable,
  availableTables,
  onConfirmTransfer,
  onClose,
  requireManagerPin = false,
}: TableTransferModalProps) {
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [reason, setReason] = useState('Customer table change request');
  const [showPinModal, setShowPinModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eligibleTables = availableTables.filter(
    (t) => t.id !== sourceTable.id && t.status === 'AVAILABLE',
  );

  const handleInitialClick = () => {
    if (!selectedTableId) {
      setError('Please select a destination table');
      return;
    }
    if (requireManagerPin) {
      setShowPinModal(true);
    } else {
      executeTransfer();
    }
  };

  const executeTransfer = async (pin?: string) => {
    try {
      setSubmitting(true);
      setError(null);
      await onConfirmTransfer(selectedTableId, reason, pin);
      setShowPinModal(false);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Table transfer failed');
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
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/20 text-blue-400">
                <MoveRight className="h-5 w-5" />
              </div>
              <div>
                <span className="font-bold text-white">Transfer Table Session</span>
                <p className="text-xs text-slate-400">
                  Move active guests and orders to another table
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

          {/* Transfer Visual Badge */}
          <div className="my-4 flex items-center justify-center gap-4 rounded-xl bg-slate-800/50 p-4">
            <div className="text-center">
              <span className="text-[11px] font-semibold uppercase text-slate-400">From Table</span>
              <div className="mt-1 flex h-14 w-20 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-950/30 text-lg font-bold text-amber-300">
                {sourceTable.tableNumber}
              </div>
            </div>
            <ArrowRight className="h-6 w-6 text-slate-500" />
            <div className="text-center">
              <span className="text-[11px] font-semibold uppercase text-slate-400">To Table</span>
              <div className="mt-1 flex h-14 w-20 items-center justify-center rounded-xl border border-blue-500/40 bg-blue-950/30 text-lg font-bold text-blue-300">
                {eligibleTables.find((t) => t.id === selectedTableId)?.tableNumber || '?'}
              </div>
            </div>
          </div>

          {error && (
            <div className="mb-3 rounded-lg bg-red-950/60 border border-red-800/80 p-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {/* Destination Table Selection */}
          <div className="mt-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Select Available Destination Table ({eligibleTables.length} available)
            </label>
            <div className="grid max-h-48 grid-cols-4 gap-2 overflow-y-auto p-1">
              {eligibleTables.map((tbl) => {
                const isSelected = tbl.id === selectedTableId;
                return (
                  <button
                    key={tbl.id}
                    type="button"
                    onClick={() => {
                      setSelectedTableId(tbl.id);
                      setError(null);
                    }}
                    className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border p-2 text-center transition-all ${
                      isSelected
                        ? 'border-brand-500 bg-brand-600/30 text-white shadow-md ring-2 ring-brand-500'
                        : 'border-slate-800 bg-slate-800/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-sm font-bold">{tbl.tableNumber}</span>
                    <span className="text-[10px] text-slate-400">
                      {tbl.capacity ? `${tbl.capacity}p` : 'Avail'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Transfer Reason */}
          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Transfer Reason
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. AC cooling issue / bigger party size"
              className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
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
              disabled={!selectedTableId || submitting}
              onClick={handleInitialClick}
              className={`flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl font-semibold text-white transition-all ${
                selectedTableId && !submitting
                  ? 'bg-brand-600 hover:bg-brand-500 active:scale-[0.98]'
                  : 'cursor-not-allowed bg-slate-800 text-slate-500'
              }`}
            >
              <Check className="h-4 w-4" />
              {submitting ? 'Transferring...' : 'Confirm Transfer'}
            </button>
          </div>
        </div>
      </div>

      {showPinModal && (
        <ManagerPinDialog
          actionDescription={`Authorize transfer of Table ${sourceTable.tableNumber} to Table ${
            eligibleTables.find((t) => t.id === selectedTableId)?.tableNumber
          }`}
          onVerify={(pin) => executeTransfer(pin)}
          onCancel={() => setShowPinModal(false)}
          isLoading={submitting}
        />
      )}
    </>
  );
}
