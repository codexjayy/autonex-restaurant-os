import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary/10 text-primary hover:bg-primary/20',
        secondary:
          'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        success:
          'border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300',
        warning:
          'border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300',
        destructive:
          'border-rose-200 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300',
        info: 'border-sky-200 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:border-sky-800 dark:text-sky-300',
        outline: 'border-border text-foreground',
        highContrast:
          'border-white bg-black text-white font-bold tracking-wide dark:border-black dark:bg-white dark:text-black',
        veg: 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
        nonveg: 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
        egg: 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {
  vegIndicator?: 'veg' | 'nonveg' | 'egg';
}

export function Badge({ className, variant, vegIndicator, children, ...props }: BadgeProps) {
  let computedVariant = variant;
  if (vegIndicator && !variant) {
    computedVariant = vegIndicator;
  }

  return (
    <div className={cn(badgeVariants({ variant: computedVariant }), className)} {...props}>
      {vegIndicator && (
        <span
          className={cn(
            'inline-block h-2 w-2 rounded-full border',
            vegIndicator === 'veg' && 'border-emerald-600 bg-emerald-600',
            vegIndicator === 'nonveg' && 'border-rose-600 bg-rose-600',
            vegIndicator === 'egg' && 'border-amber-600 bg-amber-600',
          )}
          aria-hidden="true"
        />
      )}
      {children}
    </div>
  );
}

export { badgeVariants };
