'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, WifiOff, AlertTriangle, CheckCircle, Info, X } from 'lucide-react';
import { cn } from '../lib/utils';

const bannerVariants = cva(
  'relative flex w-full items-center justify-between gap-3 px-4 py-3 text-sm font-medium transition-all shadow-sm',
  {
    variants: {
      variant: {
        offline: 'bg-rose-600 text-white dark:bg-rose-700',
        danger: 'bg-destructive text-destructive-foreground',
        warning: 'bg-amber-500 text-white dark:bg-amber-600',
        info: 'bg-sky-600 text-white dark:bg-sky-700',
        success: 'bg-emerald-600 text-white dark:bg-emerald-700',
        neutral: 'bg-muted text-muted-foreground border-b border-border',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  },
);

export interface BannerProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof bannerVariants> {
  icon?: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
}

export function Banner({
  variant = 'info',
  icon,
  action,
  onDismiss,
  children,
  className,
  ...props
}: BannerProps) {
  const defaultIcon = React.useMemo(() => {
    switch (variant) {
      case 'offline':
        return <WifiOff className="h-5 w-5 shrink-0" />;
      case 'danger':
        return <AlertCircle className="h-5 w-5 shrink-0" />;
      case 'warning':
        return <AlertTriangle className="h-5 w-5 shrink-0" />;
      case 'success':
        return <CheckCircle className="h-5 w-5 shrink-0" />;
      case 'info':
      default:
        return <Info className="h-5 w-5 shrink-0" />;
    }
  }, [variant]);

  return (
    <div role="alert" className={cn(bannerVariants({ variant }), className)} {...props}>
      <div className="flex items-center gap-2.5 min-w-0">
        {icon ?? defaultIcon}
        <div className="truncate">{children}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10 transition-colors focus:outline-none focus:ring-2 focus:ring-white"
            aria-label="Dismiss banner"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
