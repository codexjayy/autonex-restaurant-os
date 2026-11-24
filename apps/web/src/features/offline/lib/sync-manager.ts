/**
 * Offline Sync Manager for ORDINO POS / AutoNex Restaurant OS
 *
 * Orchestrates:
 * - Network status monitoring (online/offline events)
 * - Automatic background queue draining
 * - Batch dispatch with exponential backoff retry logic
 * - State broadcast to UI components
 */

import {
  calculateBackoffMs,
  generateClientMutationId,
  MutationExecutionResult,
  MutationSyncStatus,
  OfflineMutation,
  OfflineMutationType,
  SyncBatchResponse,
  SyncConnectionState,
} from '@autonex/shared';
import { offlineDb } from './indexed-db';

export interface SyncState {
  connectionState: SyncConnectionState;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  conflicts: MutationExecutionResult[];
  lastSyncTime: string | null;
}

type SyncStateListener = (state: SyncState) => void;

class SyncManager {
  private listeners: Set<SyncStateListener> = new Set();
  private isSyncing = false;
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private conflicts: MutationExecutionResult[] = [];
  private lastSyncTime: string | null = null;
  private syncInterval: any = null;
  private retryTimeout: any = null;
  private outletId: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.handleNetworkChange(true));
      window.addEventListener('offline', () => this.handleNetworkChange(false));
      window.addEventListener('message', (event) => {
        if (event.data?.type === 'TRIGGER_OUTBOX_SYNC') {
          this.triggerSync();
        }
      });
    }
  }

  setOutletId(outletId: string) {
    this.outletId = outletId;
  }

  startPeriodicSync(intervalMs = 15000) {
    if (this.syncInterval) clearInterval(this.syncInterval);
    this.syncInterval = setInterval(() => {
      if (this.isOnline && !this.isSyncing) {
        this.triggerSync();
      }
    }, intervalMs);
  }

  stopPeriodicSync() {
    if (this.syncInterval) clearInterval(this.syncInterval);
  }

  subscribe(listener: SyncStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  private emit() {
    const state = this.getState();
    this.listeners.forEach((fn) => fn(state));
  }

  getState(): SyncState {
    let connectionState: SyncConnectionState = 'ONLINE';
    if (!this.isOnline) {
      connectionState = 'OFFLINE';
    } else if (this.isSyncing) {
      connectionState = 'SYNCING';
    } else if (this.conflicts.length > 0) {
      connectionState = 'CONFLICT_DETECTED';
    }

    return {
      connectionState,
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      pendingCount: 0, // updated asynchronously
      conflicts: this.conflicts,
      lastSyncTime: this.lastSyncTime,
    };
  }

  private handleNetworkChange(online: boolean) {
    this.isOnline = online;
    this.emit();
    if (online) {
      this.triggerSync();
    }
  }

  /**
   * Enqueue a local action when offline or for optimistic execution
   */
  async enqueueAction(
    type: OfflineMutationType,
    payload: Record<string, unknown>,
    customIdempotencyKey?: string,
  ): Promise<OfflineMutation> {
    const mutation: OfflineMutation = {
      id: generateClientMutationId('mut'),
      outletId: this.outletId ?? 'default-outlet',
      type,
      payload,
      idempotencyKey: customIdempotencyKey ?? generateClientMutationId('idemp'),
      clientTimestamp: new Date().toISOString(),
      status: MutationSyncStatus.PENDING,
      retryCount: 0,
    };

    await offlineDb.enqueueMutation(mutation);
    this.emit();

    // Trigger immediate sync if currently online
    if (this.isOnline) {
      this.triggerSync();
    }

    return mutation;
  }

  /**
   * Drain pending outbox queue to server
   */
  async triggerSync(): Promise<void> {
    if (this.isSyncing || !this.isOnline) return;

    try {
      this.isSyncing = true;
      this.emit();

      const pending = await offlineDb.getPendingMutations();
      if (pending.length === 0) {
        this.isSyncing = false;
        this.lastSyncTime = new Date().toISOString();
        this.emit();
        return;
      }

      // Mark as syncing in IndexedDB
      for (const mut of pending) {
        await offlineDb.updateMutationStatus(mut.id, MutationSyncStatus.SYNCING);
      }

      // Call API
      const res = await fetch('/api/v1/sync/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(typeof window !== 'undefined' && localStorage.getItem('token')
            ? { Authorization: `Bearer ${localStorage.getItem('token')}` }
            : {}),
        },
        body: JSON.stringify({
          outletId: this.outletId ?? pending[0]?.outletId,
          mutations: pending,
        }),
      });

      if (!res.ok) {
        throw new Error(`Sync batch failed with HTTP status ${res.status}`);
      }

      const data: SyncBatchResponse = await res.json();
      this.lastSyncTime = new Date().toISOString();

      // Process response per mutation
      for (const result of data.results) {
        if (result.status === 'SUCCESS') {
          // Remove completed mutation from outbox
          await offlineDb.delete('outbox', result.mutationId);
        } else if (result.status === 'CONFLICT') {
          await offlineDb.updateMutationStatus(
            result.mutationId,
            MutationSyncStatus.CONFLICT,
            result.error,
          );
          this.conflicts.push(result);
        } else {
          // Failure: calculate backoff
          const targetMut = pending.find((m) => m.id === result.mutationId);
          const nextRetry = (targetMut?.retryCount ?? 0) + 1;
          await offlineDb.updateMutationStatus(
            result.mutationId,
            MutationSyncStatus.FAILED,
            result.error,
          );

          const delayMs = calculateBackoffMs(nextRetry);
          if (this.retryTimeout) clearTimeout(this.retryTimeout);
          this.retryTimeout = setTimeout(() => this.triggerSync(), delayMs);
        }
      }
    } catch (err: any) {
      console.warn('[SyncManager] Batch replay exception:', err?.message);
    } finally {
      this.isSyncing = false;
      this.emit();
    }
  }

  clearConflicts() {
    this.conflicts = [];
    this.emit();
  }

  /**
   * Hydrates client IndexedDB with server bootstrap snapshot
   */
  async hydrateBootstrap(outletId?: string): Promise<boolean> {
    const targetOutlet = outletId ?? this.outletId;
    if (!targetOutlet || !this.isOnline) return false;

    try {
      const res = await fetch(
        `/api/v1/sync/bootstrap?outletId=${encodeURIComponent(targetOutlet)}`,
        {
          headers: {
            ...(typeof window !== 'undefined' && localStorage.getItem('token')
              ? { Authorization: `Bearer ${localStorage.getItem('token')}` }
              : {}),
          },
        },
      );
      if (!res.ok) return false;
      const data = await res.json();
      await offlineDb.saveBootstrap(data);
      this.lastSyncTime = new Date().toISOString();
      this.emit();
      return true;
    } catch (err: any) {
      console.warn('[SyncManager] Bootstrap snapshot hydration exception:', err?.message);
      return false;
    }
  }
}

export const syncManager = new SyncManager();
