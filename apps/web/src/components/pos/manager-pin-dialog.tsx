'use client';

import { Check, Delete, KeyRound, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';

interface ManagerPinDialogProps {
  title?: string;
  actionDescription: string;
  onVerify: (pin: string) => Promise<boolean | void> | boolean | void;
  onCancel: () => void;
  isLoading?: boolean;
}

export function ManagerPinDialog({
  title = 'Manager Authorization',
  actionDescription,
  onVerify,
  onCancel,
  isLoading = false,
}: ManagerPinDialogProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleDigit = (digit: string) => {
    if (pin.length < 6) {
      setPin((prev) => prev + digit);
      setError(null);
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  };

  const handleClear = () => {
    setPin('');
    setError(null);
  };

  const handleSubmit = async () => {
    if (pin.length < 4) {
      setError('Enter at least 4 digits');
      return;
    }
    try {
      const res = await onVerify(pin);
      if (res === false) {
        setError('Invalid Manager PIN');
        setPin('');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification failed');
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <span className="font-bold text-white">{title}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-center text-xs text-slate-400">{actionDescription}</p>

        {/* Masked PIN Display */}
        <div className="my-5 flex items-center justify-center gap-3">
          {[0, 1, 2, 3, 4, 5].map((index) => {
            const hasDigit = index < pin.length;
            return (
              <div
                key={index}
                className={`h-4 w-4 rounded-full border-2 transition-all ${
                  hasDigit
                    ? 'border-brand-500 bg-brand-500 shadow-[0_0_8px_rgba(249,115,22,0.6)]'
                    : 'border-slate-700 bg-slate-800/80'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <div className="mb-3 flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-rose-400">
            <ShieldAlert className="h-3.5 w-3.5" />
            {error}
          </div>
        )}

        {/* Touch Keypad */}
        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-800 bg-slate-800/60 text-lg font-bold text-white transition-colors hover:bg-slate-700 active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-800 bg-slate-800/40 text-xs font-semibold text-slate-400 hover:bg-slate-800 active:scale-95"
          >
            CLR
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-800 bg-slate-800/60 text-lg font-bold text-white hover:bg-slate-700 active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-800 bg-slate-800/40 text-slate-400 hover:bg-slate-800 hover:text-white active:scale-95"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-slate-700 font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pin.length < 4 || isLoading}
            onClick={handleSubmit}
            className={`flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl font-semibold text-white transition-all ${
              pin.length >= 4 && !isLoading
                ? 'bg-brand-600 hover:bg-brand-500 active:scale-[0.98]'
                : 'cursor-not-allowed bg-slate-800 text-slate-500'
            }`}
          >
            <Check className="h-4 w-4" />
            {isLoading ? 'Verifying...' : 'Authorize'}
          </button>
        </div>
      </div>
    </div>
  );
}
