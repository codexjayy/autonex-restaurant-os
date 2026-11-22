'use client';

import { OrderType } from '@autonex/types';
import { Clock, PauseCircle, Play, Tag, User, X } from 'lucide-react';
import { useState } from 'react';

export interface HeldTicketItem {
  id: string;
  orderType: OrderType;
  tableId?: string;
  tableNumber?: string;
  customerName?: string;
  customerPhone?: string;
  holdReason: string;
  heldAt: string;
  itemsCount: number;
  subtotalPaise?: number;
  ticketSnapshot: Record<string, unknown>;
}

interface HoldRecallDrawerProps {
  isOpen: boolean;
  heldTickets: HeldTicketItem[];
  onHoldCurrent: (reason: string) => Promise<void>;
  onRecallTicket: (ticketId: string) => Promise<void>;
  onClose: () => void;
  canHoldCurrent?: boolean;
}

const PRESET_HOLD_REASONS = [
  'Customer stepped out',
  'Awaiting cash / card payment',
  'Customer deciding additional items',
  'Party table arriving shortly',
  'Phone inquiry hold',
];

export function HoldRecallDrawer({
  isOpen,
  heldTickets,
  onHoldCurrent,
  onRecallTicket,
  onClose,
  canHoldCurrent = true,
}: HoldRecallDrawerProps) {
  const [selectedPreset, setSelectedPreset] = useState(PRESET_HOLD_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [holding, setHolding] = useState(false);
  const [recallingId, setRecallingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleHoldSubmit = async () => {
    const finalReason = customReason.trim() || selectedPreset || 'Hold order';
    try {
      setHolding(true);
      await onHoldCurrent(finalReason);
      setCustomReason('');
    } finally {
      setHolding(false);
    }
  };

  const handleRecall = async (ticketId: string) => {
    try {
      setRecallingId(ticketId);
      await onRecallTicket(ticketId);
      onClose();
    } finally {
      setRecallingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
              <PauseCircle className="h-5 w-5" />
            </div>
            <div>
              <span className="font-bold text-white">Held Tickets & Orders</span>
              <p className="text-xs text-slate-400">
                {heldTickets.length} ticket{heldTickets.length === 1 ? '' : 's'} on hold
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

        {/* Hold Current Ticket Section */}
        {canHoldCurrent && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-850 p-3.5">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              Hold Current Active Ticket
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESET_HOLD_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => {
                    setSelectedPreset(reason);
                    setCustomReason('');
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    selectedPreset === reason && !customReason
                      ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-750'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Or enter custom hold reason..."
              className="mt-2.5 h-10 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={holding}
              onClick={handleHoldSubmit}
              className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-600 font-semibold text-white transition-colors hover:bg-amber-500 active:scale-[0.99]"
            >
              <PauseCircle className="h-4 w-4" />
              {holding ? 'Holding...' : 'Hold Current Ticket'}
            </button>
          </div>
        )}

        {/* List of Held Tickets */}
        <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1">
          <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
            Active Held Tickets
          </span>
          {heldTickets.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-10 text-center text-slate-500">
              <Clock className="mb-2 h-8 w-8 text-slate-600" />
              <p className="text-xs">No held tickets currently.</p>
            </div>
          ) : (
            heldTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-800/40 p-3.5 transition-all hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand-400">
                        {ticket.orderType}
                      </span>
                      {ticket.tableNumber && (
                        <span className="text-xs font-bold text-white">
                          Table {ticket.tableNumber}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-200">
                      <Tag className="h-3 w-3 shrink-0" />
                      {ticket.holdReason}
                    </p>
                    {ticket.customerName && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                        <User className="h-3 w-3 shrink-0" />
                        {ticket.customerName}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-500">
                    {new Date(ticket.heldAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                  <span className="text-xs text-slate-400">{ticket.itemsCount} items</span>
                  <button
                    type="button"
                    disabled={recallingId === ticket.id}
                    onClick={() => handleRecall(ticket.id)}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-xs font-bold text-white transition-colors hover:bg-brand-500 active:scale-[0.98]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {recallingId === ticket.id ? 'Recalling...' : 'Recall'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
