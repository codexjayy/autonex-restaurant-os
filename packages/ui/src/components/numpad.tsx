'use client';

import * as React from 'react';
import { Delete, CornerDownLeft, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { Button } from './button';

export interface NumpadProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  onClear?: () => void;
  allowDecimal?: boolean;
  maxLength?: number;
  quickCashChips?: number[]; // e.g. [100, 200, 500, 2000]
  onQuickCashSelect?: (amount: number) => void;
  exactAmount?: number;
  className?: string;
}

/**
 * POS-grade touch numeric keypad.
 * Large touch targets >= 48px, haptic/click responsive, with quick cash shortcut chips.
 */
export function Numpad({
  value,
  onChange,
  onSubmit,
  onClear,
  allowDecimal = true,
  maxLength = 8,
  quickCashChips = [100, 200, 500, 2000],
  onQuickCashSelect,
  exactAmount,
  className,
}: NumpadProps) {
  const handleDigit = (digit: string) => {
    if (value.length >= maxLength) return;
    if (digit === '.') {
      if (!allowDecimal || value.includes('.')) return;
      onChange(value === '' ? '0.' : value + '.');
      return;
    }
    // Prevent multiple leading zeroes
    if (value === '0' && digit === '0') return;
    if (value === '0' && digit !== '0') {
      onChange(digit);
      return;
    }
    onChange(value + digit);
  };

  const handleBackspace = () => {
    if (value.length === 0) return;
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    onChange('');
    onClear?.();
  };

  return (
    <div className={cn('flex flex-col gap-2.5 select-none w-full max-w-sm', className)}>
      {/* Quick Cash Chips */}
      {quickCashChips.length > 0 && (
        <div className="grid grid-cols-4 gap-1.5">
          {exactAmount !== undefined && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onQuickCashSelect?.(exactAmount)}
              className="h-10 text-xs font-bold border-primary/40 text-primary hover:bg-primary/10"
            >
              Exact
            </Button>
          )}
          {quickCashChips.map((chip) => (
            <Button
              key={chip}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onQuickCashSelect?.(chip)}
              className="h-10 text-xs font-bold tabular-nums"
            >
              ₹{chip}
            </Button>
          ))}
        </div>
      )}

      {/* Grid Keypad */}
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => handleDigit(digit)}
            className="flex h-14 items-center justify-center rounded-xl bg-card border border-border text-2xl font-bold tabular-nums text-foreground shadow-sm active:bg-muted active:scale-[0.98] transition-all focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {digit}
          </button>
        ))}

        {allowDecimal ? (
          <button
            type="button"
            onClick={() => handleDigit('.')}
            className="flex h-14 items-center justify-center rounded-xl bg-card border border-border text-2xl font-bold text-foreground shadow-sm active:bg-muted transition-all focus:outline-none focus:ring-2 focus:ring-primary"
          >
            .
          </button>
        ) : (
          <button
            type="button"
            onClick={handleClear}
            className="flex h-14 items-center justify-center rounded-xl bg-muted/60 border border-border text-sm font-semibold text-muted-foreground shadow-sm active:bg-muted transition-all focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <X className="h-5 w-5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => handleDigit('0')}
          className="flex h-14 items-center justify-center rounded-xl bg-card border border-border text-2xl font-bold tabular-nums text-foreground shadow-sm active:bg-muted active:scale-[0.98] transition-all focus:outline-none focus:ring-2 focus:ring-primary"
        >
          0
        </button>

        <button
          type="button"
          onClick={handleBackspace}
          className="flex h-14 items-center justify-center rounded-xl bg-muted/60 border border-border text-muted-foreground shadow-sm active:bg-muted transition-all focus:outline-none focus:ring-2 focus:ring-primary"
          aria-label="Backspace"
        >
          <Delete className="h-6 w-6" />
        </button>
      </div>

      {onSubmit && (
        <Button
          type="button"
          onClick={onSubmit}
          size="lg"
          className="h-12 w-full text-base font-bold shadow-md"
        >
          <CornerDownLeft className="h-5 w-5 mr-1" />
          Enter
        </Button>
      )}
    </div>
  );
}
