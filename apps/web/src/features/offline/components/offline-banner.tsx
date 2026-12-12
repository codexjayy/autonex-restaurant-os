'use client';

import * as React from 'react';
import { WifiOff, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from '@autonex/ui';
import { useOfflineSync } from '../hooks/use-offline-sync';

export interface OfflineBannerProps {
  outletId?: string;
}

export function OfflineBanner({ outletId }: OfflineBannerProps) {
  const { isOnline, isSyncing, pendingCount, conflicts, triggerSync, clearConflicts } =
    useOfflineSync(outletId);
  const [showResolved, setShowResolved] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const prevOnlineRef = React.useRef(isOnline);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!mounted) return;
    // When transitioning from offline to online, show a brief success indicator
    if (!prevOnlineRef.current && isOnline) {
      setShowResolved(true);
      const timer = setTimeout(() => setShowResolved(false), 4000);
      return () => clearTimeout(timer);
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline, mounted]);

  if (!mounted || (isOnline && pendingCount === 0 && conflicts.length === 0 && !showResolved)) {
    return null;
  }

  if (showResolved && pendingCount === 0) {
    return (
      <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm">
        <div className="flex w-full items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-100" />
          <span>
            Connection restored. All local transactions and outbox mutations are synchronized.
          </span>
        </div>
      </div>
    );
  }

  if (!isOnline) {
    return (
      <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm">
        <div className="flex w-full flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-100 animate-pulse" />
            <div>
              <span className="mr-2 rounded bg-amber-800/70 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                Offline Mode
              </span>
              <span>
                Network disconnected. Counter POS, KOTs, and table operations are running in local
                offline storage.
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {pendingCount > 0 && (
              <span className="rounded bg-amber-800/70 px-2.5 py-1 font-mono text-[11px] text-amber-100">
                {pendingCount} queued action{pendingCount === 1 ? '' : 's'}
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => triggerSync()}
              className="h-7 border-none bg-white text-xs font-bold text-amber-900 hover:bg-amber-50"
            >
              Retry Connection
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (isSyncing) {
    return (
      <div className="mb-4 rounded-xl border border-sky-500/30 bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm">
        <div className="flex w-full items-center justify-between">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-sky-100" />
            <span>Replaying offline mutations with server... ({pendingCount} remaining)</span>
          </div>
        </div>
      </div>
    );
  }

  if (conflicts.length > 0) {
    return (
      <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm">
        <div className="flex w-full items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-100" />
            <span>
              {conflicts.length} sync conflict{conflicts.length === 1 ? '' : 's'} detected during
              offline replay.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => clearConflicts()}
            className="h-7 border-none bg-white text-xs font-bold text-rose-900 hover:bg-rose-50"
          >
            Dismiss
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
