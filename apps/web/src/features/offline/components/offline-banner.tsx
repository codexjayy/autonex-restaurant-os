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
  const prevOnlineRef = React.useRef(isOnline);

  React.useEffect(() => {
    // When transitioning from offline to online, show a brief success indicator
    if (!prevOnlineRef.current && isOnline) {
      setShowResolved(true);
      const timer = setTimeout(() => setShowResolved(false), 4000);
      return () => clearTimeout(timer);
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline]);

  if (isOnline && pendingCount === 0 && conflicts.length === 0 && !showResolved) {
    return null;
  }

  if (showResolved && pendingCount === 0) {
    return (
      <div className="bg-emerald-600 text-white px-4 py-2 text-xs font-semibold flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top duration-200">
        <div className="flex items-center gap-2 max-w-7xl mx-auto w-full">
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
      <div className="bg-amber-600 text-white px-4 py-2.5 text-xs font-semibold shadow-md animate-in fade-in slide-in-from-top duration-200">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 max-w-7xl mx-auto w-full">
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-200 animate-pulse" />
            <div>
              <span className="font-bold uppercase tracking-wider text-[11px] bg-amber-700/80 px-2 py-0.5 rounded mr-2">
                Offline Mode
              </span>
              <span>
                Network disconnected. Counter POS, KOTs, and table operations are running in local
                offline storage.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pendingCount > 0 && (
              <span className="bg-amber-700/90 text-amber-100 px-2.5 py-1 rounded text-[11px] font-mono">
                {pendingCount} queued action{pendingCount === 1 ? '' : 's'}
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => triggerSync()}
              className="h-7 text-xs bg-white text-amber-900 hover:bg-amber-50 border-none font-bold"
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
      <div className="bg-sky-600 text-white px-4 py-2 text-xs font-semibold shadow-sm animate-in fade-in duration-200">
        <div className="flex items-center justify-between max-w-7xl mx-auto w-full">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 shrink-0 text-sky-200 animate-spin" />
            <span>Replaying offline mutations with server... ({pendingCount} remaining)</span>
          </div>
        </div>
      </div>
    );
  }

  if (conflicts.length > 0) {
    return (
      <div className="bg-rose-600 text-white px-4 py-2.5 text-xs font-semibold shadow-md animate-in fade-in duration-200">
        <div className="flex items-center justify-between max-w-7xl mx-auto w-full">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-200 animate-bounce" />
            <span>
              {conflicts.length} sync conflict{conflicts.length === 1 ? '' : 's'} detected during
              offline replay.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => clearConflicts()}
            className="h-7 text-xs bg-white text-rose-900 hover:bg-rose-50 border-none font-bold"
          >
            Dismiss
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
