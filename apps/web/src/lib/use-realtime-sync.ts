'use client';

import { useEffect, useRef } from 'react';
import {
  getStoredSession,
  PlatformRealtimeEvent,
  PlatformRealtimeEventType,
  subscribeWorkspaceSync,
} from './api-client';

export interface UseRealtimeSyncOptions {
  /**
   * Realtime event types that should trigger a silent resync on this screen.
   */
  events: PlatformRealtimeEventType[];
  /**
   * Callback invoked to refresh data silently (must not wipe user input or modals).
   */
  onSync: (event?: PlatformRealtimeEvent) => void;
  /**
   * Enable/disable sync (e.g. false while unauthenticated or unauthorized).
   */
  enabled?: boolean;
  /**
   * Coalesce burst events within this window (ms) into a single silent refresh.
   * Defaults to 150ms.
   */
  debounceMs?: number;
  /**
   * Optional calm fallback polling interval (ms) when tab is visible.
   * Set to 0 to disable interval polling. Defaults to 30000ms.
   */
  fallbackIntervalMs?: number;
}

/**
 * Shared real-time synchronization hook for Ordino dashboard screens.
 *
 * Reuses the single `DashboardShell` SSE stream (`autonex:realtime`), cross-tab
 * `BroadcastChannel` sync, reconnect snapshot resync (`autonex:realtime-resync`),
 * and tab visibility recovery — with bounded event-ID deduplication and burst coalescing.
 */
export function useRealtimeSync({
  events,
  onSync,
  enabled = true,
  debounceMs = 150,
  fallbackIntervalMs = 30_000,
}: UseRealtimeSyncOptions): void {
  const onSyncRef = useRef(onSync);
  const eventsRef = useRef(new Set<PlatformRealtimeEventType>(events));

  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  useEffect(() => {
    eventsRef.current = new Set(events);
  }, [events]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const seenIds = new Set<string>();
    let debounceTimer: number | null = null;
    let pendingEvent: PlatformRealtimeEvent | undefined;

    const scheduleSync = (evt?: PlatformRealtimeEvent) => {
      pendingEvent = evt;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        const latest = pendingEvent;
        pendingEvent = undefined;
        onSyncRef.current(latest);
      }, debounceMs);
    };

    const handleRealtimeEvent = (raw: Event) => {
      const detail = (raw as CustomEvent<PlatformRealtimeEvent>).detail;
      if (!detail || !eventsRef.current.has(detail.type)) return;

      // Outlet filter: ignore events for another outlet when user has an active outlet
      const stored = getStoredSession('tenant');
      const activeOutletId = stored?.outlet?.id ?? stored?.user?.outletId ?? null;
      if (detail.outletId && activeOutletId && detail.outletId !== activeOutletId) {
        return;
      }

      if (detail.id) {
        if (seenIds.has(detail.id)) return;
        if (seenIds.size >= 500) {
          const oldest = seenIds.values().next().value;
          if (oldest) seenIds.delete(oldest);
        }
        seenIds.add(detail.id);
      }

      scheduleSync(detail);
    };

    const handleResync = () => {
      scheduleSync(undefined);
    };

    window.addEventListener('autonex:realtime', handleRealtimeEvent);
    window.addEventListener('autonex:realtime-resync', handleResync);
    const unsubBroadcast = subscribeWorkspaceSync(() => {
      scheduleSync(undefined);
    });

    const intervalId =
      fallbackIntervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible') {
              onSyncRef.current(undefined);
            }
          }, fallbackIntervalMs)
        : null;

    return () => {
      window.removeEventListener('autonex:realtime', handleRealtimeEvent);
      window.removeEventListener('autonex:realtime-resync', handleResync);
      unsubBroadcast();
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [enabled, debounceMs, fallbackIntervalMs]);
}
