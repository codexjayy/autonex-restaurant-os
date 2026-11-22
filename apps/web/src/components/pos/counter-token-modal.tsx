'use client';

import { formatInrFromPaise } from '@autonex/shared';
import { Check, CheckCircle2, Hash, Printer, User, Utensils, X } from 'lucide-react';

interface CounterTokenModalProps {
  tokenNumber: string;
  orderNumber?: number;
  customerName?: string;
  customerPhone?: string;
  totalPaise: number;
  itemsCount: number;
  onPrintSlip: () => void;
  onClose: () => void;
}

export function CounterTokenModal({
  tokenNumber,
  orderNumber,
  customerName,
  customerPhone,
  totalPaise,
  itemsCount,
  onPrintSlip,
  onClose,
}: CounterTokenModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <span className="font-bold text-white">Order Confirmed</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="my-6 text-center">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Daily Pickup Token
          </span>
          <div className="mt-2 flex items-center justify-center gap-1">
            <div className="rounded-2xl border-2 border-brand-500/50 bg-brand-950/40 px-6 py-3 shadow-inner">
              <span className="font-mono text-4xl font-extrabold tracking-widest text-brand-400 sm:text-5xl">
                {tokenNumber}
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Call out or display this token for customer pickup
          </p>
        </div>

        <div className="space-y-2 rounded-xl bg-slate-800/60 p-3.5 text-xs">
          {orderNumber && (
            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Hash className="h-3.5 w-3.5" /> KOT Number
              </span>
              <span className="font-semibold text-white">#{orderNumber}</span>
            </div>
          )}
          {customerName && (
            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center gap-1.5 text-slate-400">
                <User className="h-3.5 w-3.5" /> Customer
              </span>
              <span className="font-semibold text-white">
                {customerName} {customerPhone ? `(${customerPhone})` : ''}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5 text-slate-400">
              <Utensils className="h-3.5 w-3.5" /> Total Items
            </span>
            <span className="font-semibold text-white">{itemsCount} items</span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-700/60 pt-2 text-sm font-bold text-white">
            <span>Total Amount</span>
            <span className="text-emerald-400">{formatInrFromPaise(totalPaise)}</span>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={onPrintSlip}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-slate-800 font-semibold text-white transition-colors hover:bg-slate-700 active:scale-[0.99]"
          >
            <Printer className="h-4 w-4" />
            Print Token Slip
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 font-semibold text-white transition-colors hover:bg-brand-500 active:scale-[0.99]"
          >
            <Check className="h-4 w-4" />
            Done / Next Order
          </button>
        </div>
      </div>
    </div>
  );
}
