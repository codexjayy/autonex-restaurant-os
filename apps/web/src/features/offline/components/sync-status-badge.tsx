'use client';

import * as React from 'react';
import { Wifi, WifiOff, RefreshCw, AlertTriangle } from 'lucide-react';
import { Badge, Button, Dialog, DialogContent, DialogHeader, DialogTitle } from '@autonex/ui';
import { useOfflineSync } from '../hooks/use-offline-sync';

export interface SyncStatusBadgeProps {
  outletId?: string;
  className?: string;
}

export function SyncStatusBadge({ outletId, className }: SyncStatusBadgeProps) {
  const { isOnline, isSyncing, pendingCount, conflicts, triggerSync, clearConflicts } =
    useOfflineSync(outletId);
  const [conflictDialogOpen, setConflictDialogOpen] = React.useState(false);
  // Defer dynamic navigator/IndexedDB sync status until mount so SSR and initial hydration HTML match identically.
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (mounted && !isOnline) {
    return (
      <Badge
        variant="warning"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold select-none cursor-pointer ${className ?? ''}`}
        onClick={() => triggerSync()}
        title="Terminal offline. Changes queued in local outbox."
      >
        <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 animate-pulse" />
        <span>Offline {pendingCount > 0 ? `(${pendingCount} pending)` : ''}</span>
      </Badge>
    );
  }

  if (mounted && isSyncing) {
    return (
      <Badge
        variant="info"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold select-none ${className ?? ''}`}
      >
        <RefreshCw className="h-3.5 w-3.5 text-sky-500 animate-spin" />
        <span>Syncing {pendingCount > 0 ? `(${pendingCount})` : '...'}</span>
      </Badge>
    );
  }

  if (mounted && conflicts && conflicts.length > 0) {
    return (
      <>
        <Badge
          variant="destructive"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold select-none cursor-pointer ${className ?? ''}`}
          onClick={() => setConflictDialogOpen(true)}
        >
          <AlertTriangle className="h-3.5 w-3.5 text-rose-500 animate-bounce" />
          <span>
            {conflicts.length} Sync Conflict{conflicts.length > 1 ? 's' : ''}
          </span>
        </Badge>

        <Dialog open={conflictDialogOpen} onOpenChange={setConflictDialogOpen}>
          <DialogContent onClose={() => setConflictDialogOpen(false)} className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold text-rose-600">
                <AlertTriangle className="h-5 w-5" />
                Sync Conflicts Detected
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2 text-xs">
              <p className="text-muted-foreground">
                The following queued offline operations conflicted with current server state:
              </p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {conflicts.map((c, i) => (
                  <div key={i} className="p-3 rounded-lg border border-border bg-card space-y-1">
                    <div className="font-semibold text-foreground">Mutation: {c.mutationId}</div>
                    <div className="text-rose-600 dark:text-rose-400">
                      {c.error ?? 'Conflict occurred'}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    clearConflicts();
                    setConflictDialogOpen(false);
                  }}
                >
                  Dismiss Conflicts
                </Button>
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => {
                    triggerSync();
                    setConflictDialogOpen(false);
                  }}
                >
                  Retry Sync
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  // Pure Online State
  return (
    <Badge
      variant="outline"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5 select-none ${className ?? ''}`}
      onClick={() => triggerSync()}
      title="Terminal connected. Outbox synchronized."
    >
      <Wifi className="h-3.5 w-3.5 text-emerald-500" />
      <span>Online</span>
    </Badge>
  );
}
