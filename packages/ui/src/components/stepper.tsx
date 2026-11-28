'use client';

import * as React from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../lib/utils';

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 999,
  step = 1,
  disabled = false,
  size = 'md',
  className,
}: StepperProps) {
  const handleDecrement = () => {
    if (disabled || value <= min) return;
    onChange(Math.max(min, value - step));
  };

  const handleIncrement = () => {
    if (disabled || value >= max) return;
    onChange(Math.min(max, value + step));
  };

  const sizeClasses = {
    sm: {
      button: 'h-8 w-8 min-h-[32px] min-w-[32px]',
      input: 'h-8 w-10 text-xs',
      icon: 'h-3.5 w-3.5',
    },
    md: {
      button: 'h-11 w-11 min-h-[44px] min-w-[44px]', // 44px touch ergonomics
      input: 'h-11 w-12 text-sm',
      icon: 'h-4 w-4',
    },
    lg: {
      button: 'h-14 w-14 min-h-[56px] min-w-[56px]',
      input: 'h-14 w-16 text-base',
      icon: 'h-5 w-5',
    },
  }[size];

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-lg border border-border bg-background shadow-sm',
        className,
      )}
    >
      <button
        type="button"
        onClick={handleDecrement}
        disabled={disabled || value <= min}
        className={cn(
          'flex items-center justify-center rounded-l-lg text-foreground hover:bg-muted active:bg-muted/80 disabled:opacity-40 disabled:pointer-events-none transition-colors focus:outline-none focus:ring-2 focus:ring-ring',
          sizeClasses.button,
        )}
        aria-label="Decrease quantity"
      >
        <Minus className={sizeClasses.icon} />
      </button>

      <span
        className={cn(
          'flex items-center justify-center font-semibold tabular-nums text-foreground select-none border-x border-border/50',
          sizeClasses.input,
        )}
      >
        {value}
      </span>

      <button
        type="button"
        onClick={handleIncrement}
        disabled={disabled || value >= max}
        className={cn(
          'flex items-center justify-center rounded-r-lg text-foreground hover:bg-muted active:bg-muted/80 disabled:opacity-40 disabled:pointer-events-none transition-colors focus:outline-none focus:ring-2 focus:ring-ring',
          sizeClasses.button,
        )}
        aria-label="Increase quantity"
      >
        <Plus className={sizeClasses.icon} />
      </button>
    </div>
  );
}
