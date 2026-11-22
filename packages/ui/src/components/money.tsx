import * as React from 'react';
import { cn } from '../lib/utils';

export interface MoneyProps extends React.HTMLAttributes<HTMLSpanElement> {
  amountPaise: number;
  currencySymbol?: string;
  compact?: boolean;
  signDisplay?: 'auto' | 'always' | 'never';
}

/**
 * High-performance tabular INR currency component.
 * Uses font-variant-numeric: tabular-nums for vertical alignment in POS receipts and tables.
 */
export function Money({
  amountPaise,
  currencySymbol = '₹',
  compact = false,
  signDisplay = 'auto',
  className,
  ...props
}: MoneyProps) {
  const isNegative = amountPaise < 0;
  const absPaise = Math.abs(amountPaise);
  const rupees = absPaise / 100;

  let formattedValue: string;
  if (compact && absPaise >= 10000000) {
    formattedValue = `${(rupees / 100000).toFixed(1)}L`;
  } else if (compact && absPaise >= 100000) {
    formattedValue = `${(rupees / 1000).toFixed(1)}k`;
  } else {
    formattedValue = rupees.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  const sign = isNegative ? '-' : signDisplay === 'always' ? '+' : '';

  return (
    <span
      className={cn(
        'tabular-nums font-semibold tracking-tight inline-flex items-baseline',
        className,
      )}
      {...props}
    >
      {sign && <span className="mr-0.5">{sign}</span>}
      <span className="font-sans mr-0.5 text-[0.9em] opacity-80">{currencySymbol}</span>
      <span>{formattedValue}</span>
    </span>
  );
}
