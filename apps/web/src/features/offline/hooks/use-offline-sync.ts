'use client';

import { useEffect, useState } from 'react';
import { OfflineMutationType } from '@autonex/shared';
import { syncManager, SyncState } from '../lib/sync-manager';
import { offlineDb } from '../lib/indexed-db';

export function useOfflineSync(outletId?: string) {
  const [state, setState] = useState<SyncState>(() => syncManager.getState());
  const [pendingCount, setPendingCount] = useState<number>(0);

  useEffect(() => {
    if (outletId) {
      syncManager.setOutletId(outletId);
      syncManager.startPeriodicSync(20000);
    }

    const refreshPending = async () => {
      try {
        const pending = await offlineDb.getPendingMutations();
        setPendingCount(pending.length);
      } catch {
        // IndexedDB unavailable in SSR
      }
    };

    refreshPending();

    const unsubscribe = syncManager.subscribe((nextState) => {
      setState(nextState);
      refreshPending();
    });

    return () => {
      unsubscribe();
      syncManager.stopPeriodicSync();
    };
  }, [outletId]);

  return {
    ...state,
    pendingCount,
    triggerSync: () => syncManager.triggerSync(),
    hydrateBootstrap: (targetOutletId?: string) =>
      syncManager.hydrateBootstrap(targetOutletId ?? outletId),
    enqueueAction: (
      type: OfflineMutationType,
      payload: Record<string, unknown>,
      customKey?: string,
    ) => syncManager.enqueueAction(type, payload, customKey),
    clearConflicts: () => syncManager.clearConflicts(),
  };
}
