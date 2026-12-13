'use client';

import * as React from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Printer,
  RefreshCw,
  UtensilsCrossed,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  DietaryType,
  formatTableDisplayName,
  KdsEventEnvelope,
  KdsTicketPayload,
  KitchenStation,
  KitchenStatus,
  OrderSource,
} from '@autonex/shared';
import {
  Badge,
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  cn,
  useToast,
} from '@autonex/ui';
import { DashboardShell } from '../../../components/dashboard-shell';
import { KotPrintModal } from '../../../components/kot-print-modal';
import { KdsHeader, useKdsAudio } from '../../../features/kds';
import {
  canManageKitchenStock,
  claimKdsEventId,
  computeElapsedMinutes,
  formatKdsElapsedDuration,
  formatTicketReceivedTime,
  getPermittedKdsActions,
  mergeKdsTickets,
  shouldChimeForTicket,
} from '../../../features/kds/lib/kds-sync';
import {
  ApiError,
  WS_BASE_URL,
  acknowledgeKdsOrder,
  ensureFreshAccessToken,
  fetchKdsBoard,
  getStoredSession,
  transitionKdsOrderStatus,
} from '../../../lib/api-client';

type ConnectionState = 'CONNECTING' | 'CONNECTED' | 'DEGRADED' | 'OFFLINE';
type StatusFilter = 'OPEN' | 'NEW' | 'PREPARING' | 'READY';

const STATUS_META: Record<
  KitchenStatus,
  { label: string; helper: string; badgeClass: string; stripClass: string; buttonClass: string }
> = {
  [KitchenStatus.NEW]: {
    label: 'NEW',
    helper: 'New order received by kitchen',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200',
    stripClass: 'bg-sky-500',
    buttonClass: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700',
  },
  [KitchenStatus.ACKNOWLEDGED]: {
    label: 'ACKNOWLEDGED',
    helper: 'Confirmed by kitchen · ready to start cooking',
    badgeClass:
      'border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200',
    stripClass: 'bg-indigo-500',
    buttonClass: 'bg-primary text-primary-foreground hover:bg-primary/90',
  },
  [KitchenStatus.PREPARING]: {
    label: 'PREPARING',
    helper: 'Kitchen is preparing the order',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200',
    stripClass: 'bg-amber-500',
    buttonClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
  },
  [KitchenStatus.READY]: {
    label: 'READY',
    helper: 'Food is ready for pickup at kitchen pass',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200',
    stripClass: 'bg-emerald-500',
    buttonClass:
      'bg-slate-900 text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700',
  },
  [KitchenStatus.SERVED]: {
    label: 'SERVED',
    helper: 'Handed over to service staff',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
    stripClass: 'bg-slate-400',
    buttonClass: '',
  },
  [KitchenStatus.CANCELLED]: {
    label: 'CANCELLED',
    helper: 'Order cancelled',
    badgeClass: 'border-rose-300 bg-rose-50 text-rose-800',
    stripClass: 'bg-rose-500',
    buttonClass: '',
  },
};

function dietaryPill(dietary: DietaryType) {
  if (dietary === DietaryType.VEG) {
    return (
      <span className="inline-flex shrink-0 items-center rounded border border-emerald-600/60 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
        VEG
      </span>
    );
  }
  if (dietary === DietaryType.NON_VEG) {
    return (
      <span className="inline-flex shrink-0 items-center rounded border border-rose-600/60 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
        NV
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded border border-amber-600/60 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
      EGG
    </span>
  );
}

function sourceLabel(source: OrderSource): string {
  switch (source) {
    case OrderSource.CUSTOMER_QR:
      return 'QR Order';
    case OrderSource.STAFF_POS:
      return 'Waiter';
    default:
      return String(source);
  }
}

export default function KdsBoardPage() {
  const { toast } = useToast();
  const { audioEnabled, toggleAudio, playChime } = useKdsAudio(true);

  const [selectedStation, setSelectedStation] = React.useState<string>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('OPEN');
  const [themeMode, setThemeMode] = React.useState<'dark' | 'light' | 'high-contrast'>('light');
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [isRecallOpen, setIsRecallOpen] = React.useState(false);
  const [showGuide, setShowGuide] = React.useState(false);
  const [wakeLockSupported, setWakeLockSupported] = React.useState(false);
  const [wakeLockActive, setWakeLockActive] = React.useState(false);

  const [tickets, setTickets] = React.useState<KdsTicketPayload[]>([]);
  const [servedTickets, setServedTickets] = React.useState<KdsTicketPayload[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [connectionState, setConnectionState] = React.useState<ConnectionState>('CONNECTING');
  const [lastSyncedAt, setLastSyncedAt] = React.useState<string | null>(null);
  const [pendingOrderIds, setPendingOrderIds] = React.useState<Record<string, boolean>>({});
  const [printTicket, setPrintTicket] = React.useState<KdsTicketPayload | null>(null);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const [outletGeneration, setOutletGeneration] = React.useState(0);

  const cursorRef = React.useRef<string | undefined>(undefined);
  const seenEventIdsRef = React.useRef<Set<string>>(new Set());
  const chimedOrderIdsRef = React.useRef<Set<string>>(new Set());
  const socketRef = React.useRef<Socket | null>(null);
  const inFlightSyncRef = React.useRef(false);
  const activeOutletIdRef = React.useRef<string | undefined>(undefined);
  const wakeLockSentinelRef = React.useRef<{ release: () => Promise<void> } | null>(null);
  const playChimeRef = React.useRef(playChime);
  const syncBoardRef = React.useRef<
    ((opts?: { full?: boolean; allowChime?: boolean }) => Promise<void>) | null
  >(null);
  const hasSocketConnectedOnceRef = React.useRef(false);

  React.useEffect(() => {
    playChimeRef.current = playChime;
  }, [playChime]);

  const session = typeof window !== 'undefined' ? getStoredSession('tenant') : null;
  const userRole = session?.user?.role;
  const outletName = 'ORDINO Kitchen';
  const currentOutletId = session?.user?.outletId;
  const allowStock = canManageKitchenStock(userRole);

  React.useEffect(() => {
    activeOutletIdRef.current = currentOutletId;
  }, [currentOutletId]);

  React.useEffect(() => {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      setWakeLockSupported(true);
    }
    return () => {
      void wakeLockSentinelRef.current?.release().catch(() => {});
      wakeLockSentinelRef.current = null;
    };
  }, []);

  const handleToggleWakeLock = async () => {
    if (wakeLockActive && wakeLockSentinelRef.current) {
      await wakeLockSentinelRef.current.release().catch(() => {});
      wakeLockSentinelRef.current = null;
      setWakeLockActive(false);
      toast.info('Screen wake lock turned off');
      return;
    }
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (!nav.wakeLock) return;
      const sentinel = await nav.wakeLock.request('screen');
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      toast.success('Screen will stay awake during kitchen service');
    } catch {
      toast.error('Screen wake lock could not be enabled in this browser');
    }
  };

  // Apply KDS theme mode
  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'high-contrast');
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else if (themeMode === 'high-contrast') {
      root.classList.add('dark', 'high-contrast');
    }
    return () => {
      root.classList.remove('dark', 'high-contrast');
    };
  }, [themeMode]);

  // Refresh elapsed timers every 15s
  React.useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const syncBoard = React.useCallback(
    async (opts: { full?: boolean; allowChime?: boolean } = {}) => {
      if (inFlightSyncRef.current) return;
      inFlightSyncRef.current = true;
      const syncOutletId = activeOutletIdRef.current;

      try {
        const useIncremental = !opts.full && Boolean(cursorRef.current);
        const res = await fetchKdsBoard({
          since: useIncremental ? cursorRef.current : undefined,
          includeServed: Boolean(opts.full),
        });

        // Ignore stale response if outlet switched mid-flight
        if (
          syncOutletId &&
          activeOutletIdRef.current &&
          syncOutletId !== activeOutletIdRef.current
        ) {
          return;
        }

        const filteredOrders = syncOutletId
          ? res.orders.filter((o) => o.outletId === syncOutletId)
          : res.orders;

        if (opts.full && !opts.allowChime) {
          for (const t of filteredOrders) {
            if (t.kitchenStatus === KitchenStatus.NEW) {
              chimedOrderIdsRef.current.add(t.id);
            }
          }
        } else if (opts.allowChime) {
          let shouldRing = false;
          for (const t of filteredOrders) {
            if (shouldChimeForTicket(chimedOrderIdsRef.current, t, 'order.created')) {
              shouldRing = true;
            }
          }
          if (shouldRing) playChime();
        }

        setTickets((prevActive) => {
          const merged = mergeKdsTickets({
            existingActive: prevActive,
            existingServed: [],
            incoming: filteredOrders,
            incremental: res.incremental,
          });
          return merged.active;
        });

        setServedTickets((prevServed) => {
          const merged = mergeKdsTickets({
            existingActive: [],
            existingServed: prevServed,
            incoming: filteredOrders,
            incremental: res.incremental,
          });
          return merged.served;
        });

        cursorRef.current = res.syncCursor;
        setLastSyncedAt(res.serverTime);
        setLoadError(null);
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : 'Unable to fetch kitchen orders from server.';
        setLoadError(msg);
      } finally {
        setLoading(false);
        inFlightSyncRef.current = false;
      }
    },
    [playChime],
  );

  React.useEffect(() => {
    syncBoardRef.current = syncBoard;
  }, [syncBoard]);

  // Initial board load + outlet change reset
  React.useEffect(() => {
    cursorRef.current = undefined;
    hasSocketConnectedOnceRef.current = false;
    seenEventIdsRef.current.clear();
    chimedOrderIdsRef.current.clear();
    setTickets([]);
    setServedTickets([]);
    setLoading(true);
    setLoadError(null);
    void syncBoardRef.current?.({ full: true, allowChime: false });
  }, [outletGeneration]);

  // Socket.IO `/kds` connection scoped to authenticated staff JWT
  React.useEffect(() => {
    let cancelled = false;
    let socket: Socket | null = null;

    async function connectSocket() {
      const stored = getStoredSession('tenant');
      const token = stored?.accessToken ?? (await ensureFreshAccessToken('tenant'));
      if (cancelled) return;

      if (!token) {
        setConnectionState('OFFLINE');
        return;
      }

      setConnectionState('CONNECTING');
      socket = io(`${WS_BASE_URL}/kds`, {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
      });
      socketRef.current = socket;

      socket.on('kds:connected', () => {
        if (cancelled) return;
        setConnectionState('CONNECTED');
        // Avoid duplicate full fetch immediately on first mount; always resync on reconnects
        if (hasSocketConnectedOnceRef.current) {
          void syncBoardRef.current?.({
            full: !cursorRef.current,
            allowChime: Boolean(cursorRef.current),
          });
        }
        hasSocketConnectedOnceRef.current = true;
      });

      socket.on('kds:error', (payload: { code?: string; message?: string }) => {
        if (cancelled) return;
        setConnectionState('DEGRADED');
        if (payload?.message) {
          setLoadError(payload.message);
        }
      });

      socket.on('kds.event', (envelope: KdsEventEnvelope) => {
        if (cancelled || !envelope?.ticket) return;
        const expectedOutlet = activeOutletIdRef.current;
        if (expectedOutlet && envelope.outletId !== expectedOutlet) {
          return;
        }
        if (!claimKdsEventId(seenEventIdsRef.current, envelope.eventId)) {
          return;
        }

        const ticket = envelope.ticket;
        if (shouldChimeForTicket(chimedOrderIdsRef.current, ticket, envelope.topic)) {
          playChime();
        }

        setTickets((prevActive) => {
          const merged = mergeKdsTickets({
            existingActive: prevActive,
            existingServed: [],
            incoming: [ticket],
            incremental: true,
          });
          return merged.active;
        });

        setServedTickets((prevServed) => {
          const merged = mergeKdsTickets({
            existingActive: [],
            existingServed: prevServed,
            incoming: [ticket],
            incremental: true,
          });
          return merged.served;
        });

        if (!cursorRef.current || ticket.updatedAt > cursorRef.current) {
          cursorRef.current = ticket.updatedAt;
        }
        setLastSyncedAt(new Date().toISOString());
      });

      socket.on('disconnect', () => {
        if (cancelled) return;
        setConnectionState(navigator.onLine ? 'DEGRADED' : 'OFFLINE');
      });

      socket.on('connect_error', () => {
        if (cancelled) return;
        setConnectionState(navigator.onLine ? 'DEGRADED' : 'OFFLINE');
      });
    }

    void connectSocket();

    const handleOnline = () => {
      if (socket && !socket.connected) {
        socket.connect();
      }
      void syncBoard({ full: !cursorRef.current, allowChime: true });
    };
    const handleOffline = () => setConnectionState('OFFLINE');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      socket?.disconnect();
      socketRef.current = null;
    };
  }, [outletGeneration]);

  // 4-second cursor polling fallback whenever realtime WS is not CONNECTED (plus 30s reconciliation)
  React.useEffect(() => {
    const intervalMs = connectionState === 'CONNECTED' ? 30_000 : 4_000;
    const timer = window.setInterval(() => {
      void syncBoard({ full: !cursorRef.current, allowChime: true });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [connectionState, syncBoard]);

  const handleCycleTheme = () => {
    setThemeMode((prev) => {
      if (prev === 'light') return 'dark';
      if (prev === 'dark') return 'high-contrast';
      return 'light';
    });
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleTicketAction = async (
    ticket: KdsTicketPayload,
    kind: 'ACKNOWLEDGE' | 'STATUS',
    targetStatus: KitchenStatus,
  ) => {
    if (pendingOrderIds[ticket.id]) return;
    setPendingOrderIds((prev) => ({ ...prev, [ticket.id]: true }));

    try {
      const updated =
        kind === 'ACKNOWLEDGE'
          ? (await acknowledgeKdsOrder(ticket.id)).order
          : (await transitionKdsOrderStatus(ticket.id, targetStatus)).order;

      setTickets((prevActive) => {
        const merged = mergeKdsTickets({
          existingActive: prevActive,
          existingServed: [],
          incoming: [updated],
          incremental: true,
        });
        return merged.active;
      });
      setServedTickets((prevServed) => {
        const merged = mergeKdsTickets({
          existingActive: [],
          existingServed: prevServed,
          incoming: [updated],
          incremental: true,
        });
        return merged.served;
      });

      const statusLabel = STATUS_META[updated.kitchenStatus]?.label ?? updated.kitchenStatus;
      toast.success(`KOT #${updated.kotNumber} marked ${statusLabel}`);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : `Failed to update KOT #${ticket.kotNumber}`;
      toast.error(msg);
      void syncBoard({ full: true, allowChime: false });
    } finally {
      setPendingOrderIds((prev) => {
        const next = { ...prev };
        delete next[ticket.id];
        return next;
      });
    }
  };

  // Station-scoped tickets first so status counts always match the selected station
  const stationTickets = React.useMemo(() => {
    if (selectedStation === 'ALL') return tickets;
    return tickets.filter(
      (ticket) =>
        ticket.stations?.includes(selectedStation as KitchenStation) ||
        ticket.items.some((item) => item.kitchenStation === selectedStation),
    );
  }, [tickets, selectedStation]);

  const countsByFilter = React.useMemo(() => {
    let newCount = 0;
    let prepCount = 0;
    let readyCount = 0;
    for (const t of stationTickets) {
      if (t.kitchenStatus === KitchenStatus.NEW || t.kitchenStatus === KitchenStatus.ACKNOWLEDGED) {
        newCount += 1;
      } else if (t.kitchenStatus === KitchenStatus.PREPARING) {
        prepCount += 1;
      } else if (t.kitchenStatus === KitchenStatus.READY) {
        readyCount += 1;
      }
    }
    return {
      OPEN: stationTickets.length,
      NEW: newCount,
      PREPARING: prepCount,
      READY: readyCount,
    };
  }, [stationTickets]);

  const visibleTickets = React.useMemo(() => {
    return stationTickets.filter((ticket) => {
      if (statusFilter === 'NEW') {
        return (
          ticket.kitchenStatus === KitchenStatus.NEW ||
          ticket.kitchenStatus === KitchenStatus.ACKNOWLEDGED
        );
      }
      if (statusFilter === 'PREPARING') {
        return ticket.kitchenStatus === KitchenStatus.PREPARING;
      }
      if (statusFilter === 'READY') {
        return ticket.kitchenStatus === KitchenStatus.READY;
      }
      return true;
    });
  }, [stationTickets, statusFilter]);

  // Count how many open KOTs exist per table so related rounds show a clear visual connection
  const openCountByTableId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const t of stationTickets) {
      map.set(t.tableId, (map.get(t.tableId) ?? 0) + 1);
    }
    return map;
  }, [stationTickets]);

  return (
    <DashboardShell
      title="Kitchen Display (KDS)"
      subtitle="Live kitchen order queue — acknowledge new orders, prepare dishes, and mark ready for pickup"
      fullWidth
      hideSubscriptionBanner
      onOutletChanged={() => setOutletGeneration((g) => g + 1)}
    >
      <div className="flex min-h-[calc(100vh-8rem)] w-full flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-sm select-none">
        <KdsHeader
          selectedStation={selectedStation}
          onSelectStation={setSelectedStation}
          activeCount={stationTickets.length}
          servedCount={servedTickets.length}
          audioEnabled={audioEnabled}
          onToggleAudio={toggleAudio}
          onTestChime={() => {
            playChime();
            toast.info('New-order sound chime played');
          }}
          onOpenRecall={() => setIsRecallOpen(true)}
          canManageStock={allowStock}
          wakeLockSupported={wakeLockSupported}
          wakeLockActive={wakeLockActive}
          onToggleWakeLock={() => void handleToggleWakeLock()}
          themeMode={themeMode}
          onCycleTheme={handleCycleTheme}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          showGuide={showGuide}
          onToggleGuide={() => setShowGuide((g) => !g)}
        />

        {/* Status Filter Bar & Live Connection Status */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-muted/40 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'OPEN', label: 'All Open' },
                { id: 'NEW', label: 'New Orders' },
                { id: 'PREPARING', label: 'Preparing' },
                { id: 'READY', label: 'Ready' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`kds-status-filter-${tab.id.toLowerCase()}`}
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  'min-h-[36px] rounded-lg border px-3.5 py-1.5 text-xs font-bold transition-colors',
                  statusFilter === tab.id
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-primary dark:bg-primary dark:text-primary-foreground'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label} ({countsByFilter[tab.id]})
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              data-testid="kds-connection-badge"
              className={cn(
                'inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 font-bold',
                connectionState === 'CONNECTED'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-300',
              )}
            >
              {connectionState === 'CONNECTED' ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Live Connected
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300" />
                  {connectionState === 'OFFLINE'
                    ? 'Offline · 4s Polling'
                    : 'Reconnecting · 4s Polling'}
                </>
              )}
            </span>

            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="kds-sync-btn"
              onClick={() => void syncBoard({ full: true, allowChime: false })}
              className="min-h-[34px] px-3 text-xs font-bold"
              title="Refresh kitchen queue now"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Sync
            </Button>
          </div>
        </div>

        {/* Collapsible Kitchen Workflow Guide */}
        {showGuide && (
          <div
            data-testid="kds-workflow-guide"
            className="border-b border-border bg-card px-4 py-3 text-xs text-muted-foreground"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <div>
                <span className="font-bold text-foreground">NEW</span>
                <p>New order received by kitchen.</p>
              </div>
              <div>
                <span className="font-bold text-foreground">ACKNOWLEDGE</span>
                <p>Confirm kitchen has seen the ticket.</p>
              </div>
              <div>
                <span className="font-bold text-foreground">PREPARING</span>
                <p>Kitchen is currently cooking the order.</p>
              </div>
              <div>
                <span className="font-bold text-foreground">MARK READY</span>
                <p>Cooking done; alerts waiters for pickup.</p>
              </div>
              <div>
                <span className="font-bold text-foreground">READY</span>
                <p>Food is waiting at the kitchen pass.</p>
              </div>
              <div>
                <span className="font-bold text-foreground">MARK SERVED</span>
                <p>Order handed to service staff (moves to Recall).</p>
              </div>
            </div>
          </div>
        )}

        {/* Offline / Degraded Connectivity Banner */}
        {connectionState !== 'CONNECTED' && (
          <div
            data-testid="kds-offline-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Live connection interrupted — automatic 4-second polling is active so no orders are
              missed.
            </span>
            {lastSyncedAt && (
              <span className="shrink-0 text-[11px] opacity-80">
                Last sync: {new Date(lastSyncedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        )}

        {/* API Error Banner */}
        {loadError && (
          <div
            data-testid="kds-error-banner"
            className="flex items-center justify-between gap-3 border-b border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <span>{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="kds-retry-btn"
              onClick={() => void syncBoard({ full: true, allowChime: false })}
              className="h-7 text-xs font-bold"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Main KDS Ticket Grid */}
        <main className="flex-1 overflow-y-auto bg-muted/30 p-4">
          {loading && tickets.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-2xl border border-border bg-card p-4"
                />
              ))}
            </div>
          ) : visibleTickets.length === 0 ? (
            <div
              data-testid="kds-empty-state"
              className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card py-20 text-center text-muted-foreground"
            >
              <UtensilsCrossed className="mb-3 h-12 w-12 text-primary/60" />
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                {stationTickets.length === 0
                  ? 'All Kitchen Orders Cleared'
                  : `No ${statusFilter === 'NEW' ? 'New' : statusFilter === 'PREPARING' ? 'Preparing' : 'Ready'} Orders`}
              </h2>
              <p className="mt-1 max-w-md text-xs sm:text-sm">
                {stationTickets.length === 0
                  ? 'New orders from guest QR menus and waiters will appear here automatically with a sound chime.'
                  : 'Switch back to All Open to see tickets in other stages.'}
              </p>
              {statusFilter !== 'OPEN' && stationTickets.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setStatusFilter('OPEN')}
                  className="mt-4 text-xs font-bold"
                >
                  Show All Open ({stationTickets.length})
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleTickets.map((ticket) => {
                const elapsedMinutes = computeElapsedMinutes(ticket.createdAt, nowMs);
                const duration = formatKdsElapsedDuration(elapsedMinutes);
                const receivedAt = formatTicketReceivedTime(ticket.createdAt);
                const agingLevel =
                  elapsedMinutes >= 20 ? 'CRITICAL' : elapsedMinutes >= 10 ? 'WARNING' : 'NORMAL';

                const timerColorClass = {
                  NORMAL:
                    'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
                  WARNING:
                    'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40',
                  CRITICAL:
                    'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-500/25 dark:text-rose-200 dark:border-rose-500/50',
                }[agingLevel];

                const statusMeta = STATUS_META[ticket.kitchenStatus];
                const actions = getPermittedKdsActions(userRole, ticket.kitchenStatus);
                const isBusy = Boolean(pendingOrderIds[ticket.id]);
                const tableOpenCount = openCountByTableId.get(ticket.tableId) ?? 1;
                const displayTable = formatTableDisplayName(ticket.tableNumber);

                return (
                  <article
                    key={ticket.id}
                    data-testid={`kds-ticket-${ticket.id}`}
                    className="flex min-h-[270px] flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div>
                      {/* Status Color Accent Strip */}
                      <div className={cn('h-1.5 w-full', statusMeta.stripClass)} />

                      <div className="p-4">
                        {/* Ticket Header */}
                        <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xl font-black tracking-tight text-foreground tabular-nums">
                                KOT #{ticket.kotNumber}
                              </span>
                              {ticket.isAddOn ? (
                                <Badge className="bg-primary text-[10px] font-bold text-primary-foreground">
                                  ADD-ON · R{ticket.roundNumber}
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] font-semibold">
                                  Round {ticket.roundNumber}
                                </Badge>
                              )}
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm font-bold text-foreground">
                              <span>{displayTable}</span>
                              {tableOpenCount > 1 && (
                                <span
                                  title={`${tableOpenCount} open kitchen tickets for ${displayTable}`}
                                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-slate-700"
                                >
                                  <Layers className="h-2.5 w-2.5 text-primary" />
                                  {tableOpenCount} KOTs
                                </span>
                              )}
                            </div>

                            <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
                              {sourceLabel(ticket.source)} · Received {receivedAt}
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <span
                              title={
                                duration.isStale
                                  ? 'Ticket has been open for over 12 hours — verify with service staff'
                                  : 'Time since order was sent to kitchen'
                              }
                              className={cn(
                                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums',
                                timerColorClass,
                              )}
                            >
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              <span>{duration.label}</span>
                            </span>
                            <span
                              title={statusMeta.helper}
                              className={cn(
                                'rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide',
                                statusMeta.badgeClass,
                              )}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                        </div>

                        {/* Ordered Items — High Contrast & Prominent Quantities */}
                        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-0.5">
                          {ticket.items.map((item) => (
                            <div
                              key={item.id}
                              className="rounded-xl border border-border/80 bg-muted/30 px-3 py-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-start gap-2.5">
                                  <span className="flex h-7 min-w-[30px] shrink-0 items-center justify-center rounded-lg bg-slate-900 px-1.5 text-sm font-black text-white tabular-nums dark:bg-primary dark:text-primary-foreground">
                                    {item.quantity}×
                                  </span>
                                  <span className="text-[15px] font-bold leading-snug text-foreground">
                                    {item.itemNameSnapshot}
                                  </span>
                                </div>
                                {dietaryPill(item.dietaryTypeSnapshot)}
                              </div>

                              {item.modifiersSnapshotJson?.length > 0 && (
                                <p className="mt-1 pl-10 text-xs font-medium text-muted-foreground">
                                  + {item.modifiersSnapshotJson.map((m) => m.optionName).join(', ')}
                                </p>
                              )}

                              {item.prepNotes && (
                                <div className="mt-1.5 ml-10 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200">
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                  {item.prepNotes}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        {ticket.notes && (
                          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200">
                            <span className="font-bold">Note:</span> {ticket.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Touch-Friendly Ticket Actions */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/20 px-4 py-3">
                      {actions.map((action, idx) => (
                        <Button
                          key={`${action.kind}-${action.targetStatus}`}
                          type="button"
                          size="sm"
                          variant={idx === 0 && actions.length > 1 ? 'outline' : 'default'}
                          disabled={isBusy}
                          data-testid={`kds-action-${action.targetStatus.toLowerCase()}-${ticket.id}`}
                          onClick={() =>
                            void handleTicketAction(ticket, action.kind, action.targetStatus)
                          }
                          className={cn(
                            'min-h-[44px] flex-1 text-xs font-bold sm:text-sm',
                            !(idx === 0 && actions.length > 1) && statusMeta.buttonClass,
                          )}
                        >
                          <CheckCircle2 className="mr-1.5 h-4 w-4 shrink-0" />
                          {isBusy ? 'Updating...' : action.label}
                        </Button>
                      ))}

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`kds-print-btn-${ticket.id}`}
                        onClick={() => setPrintTicket(ticket)}
                        className="min-h-[44px] px-3 text-xs font-bold"
                        title="Print Thermal KOT"
                        aria-label={`Print KOT #${ticket.kotNumber}`}
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>

        {/* Compact Footer Status Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-2 text-xs text-muted-foreground shrink-0">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                connectionState === 'CONNECTED' ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse',
              )}
            />
            <span className="font-semibold text-foreground">
              {connectionState === 'CONNECTED'
                ? 'Live Kitchen Updates Active'
                : '4-Second Polling Fallback Active'}
            </span>
            {lastSyncedAt && (
              <span className="hidden sm:inline">
                · Last synced {new Date(lastSyncedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
          <span className="text-[11px] text-muted-foreground">
            {outletName} · Tap Display for Theme, Fullscreen &amp; Guide
          </span>
        </footer>

        {/* Recently Served Tickets Drawer (Recall) */}
        <Sheet open={isRecallOpen} onOpenChange={setIsRecallOpen} side="right">
          <SheetHeader>
            <SheetTitle>Recently Served Tickets</SheetTitle>
          </SheetHeader>
          <SheetContent className="space-y-3">
            {servedTickets.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                No tickets marked served in the last 45 minutes.
              </div>
            ) : (
              servedTickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-xs"
                >
                  <div>
                    <div className="text-sm font-bold text-foreground">
                      KOT #{ticket.kotNumber} · {formatTableDisplayName(ticket.tableNumber)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {ticket.items.reduce((sum, i) => sum + i.quantity, 0)} items · Received{' '}
                      {formatTicketReceivedTime(ticket.createdAt)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPrintTicket(ticket)}
                    className="h-9 text-xs font-bold"
                  >
                    <Printer className="mr-1.5 h-3.5 w-3.5" />
                    Reprint
                  </Button>
                </div>
              ))
            )}
          </SheetContent>
        </Sheet>

        {/* Thermal KOT Print Modal */}
        {printTicket && (
          <KotPrintModal
            ticket={printTicket}
            outletName={outletName}
            onClose={() => setPrintTicket(null)}
          />
        )}
      </div>
    </DashboardShell>
  );
}
