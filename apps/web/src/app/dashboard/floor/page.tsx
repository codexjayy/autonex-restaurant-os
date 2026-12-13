'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  HelpCircle,
  PlusCircle,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
  UtensilsCrossed,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  DiningSessionStatus,
  formatInrFromPaise,
  formatTableDisplayName,
  KdsEventEnvelope,
  KdsTicketPayload,
  KitchenStatus,
} from '@autonex/shared';
import { getOrderEditEligibility } from '../../../features/sessions/lib/order-edit';
import { Badge, Button, cn, useToast } from '@autonex/ui';
import { DashboardShell } from '../../../components/dashboard-shell';
import { OrderEditCancelModal } from '../../../components/order-edit-cancel-modal';
import {
  canAccessBilling,
  canMarkOrderServed,
  canPerformSessionOrderAction,
  canViewFloorAmounts,
  computeSessionElapsedMinutes,
  deriveReadyToServeAlerts,
  deriveTableVisualStatus,
  formatKitchenStatusLabel,
  formatReadableDuration,
  groupFloorSections,
  groupReadyToServeAlertsByTable,
  LiveFloorStatus,
} from '../../../features/floor/lib/floor-sync';
import { mergeKdsTickets } from '../../../features/kds/lib/kds-sync';
import {
  ApiError,
  WS_BASE_URL,
  closeDiningSession,
  ensureFreshAccessToken,
  fetchFloorSessionTables,
  fetchKdsBoard,
  FloorSessionTableDto,
  getStoredSession,
  openFloorSession,
  OrderDto,
  reopenDiningSession,
  requestDiningSessionBill,
  transitionKdsOrderStatus,
} from '../../../lib/api-client';

type ConnectionState = 'CONNECTING' | 'CONNECTED' | 'DEGRADED' | 'OFFLINE';
type StatusFilter = 'ALL' | LiveFloorStatus | 'READY_TO_SERVE';

const STATUS_STYLE: Record<
  LiveFloorStatus,
  { label: string; shortDesc: string; badge: string; card: string; dot: string }
> = {
  AVAILABLE: {
    label: 'Available',
    shortDesc: 'Table is free and ready to seat guests.',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    card: 'border-slate-200 bg-white hover:border-emerald-300',
    dot: 'bg-emerald-500',
  },
  OCCUPIED: {
    label: 'Occupied',
    shortDesc: 'Guests are currently seated and dining.',
    badge: 'border-sky-200 bg-sky-50 text-sky-800',
    card: 'border-sky-200 bg-sky-50/30 hover:border-sky-300',
    dot: 'bg-sky-500',
  },
  BILL_REQUESTED: {
    label: 'Bill Requested',
    shortDesc: 'Guest requested the bill; ordering is paused until payment or reopen.',
    badge: 'border-amber-300 bg-amber-50 text-amber-900',
    card: 'border-amber-300 bg-amber-50/40 hover:border-amber-400',
    dot: 'bg-amber-500',
  },
  SETTLED: {
    label: 'Settled',
    shortDesc: 'Payment completed; table can be reset to Available when guests leave.',
    badge: 'border-violet-200 bg-violet-50 text-violet-800',
    card: 'border-violet-200 bg-violet-50/30 hover:border-violet-300',
    dot: 'bg-violet-500',
  },
};

export default function LiveFloorPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [tables, setTables] = React.useState<FloorSessionTableDto[]>([]);
  const [kdsTickets, setKdsTickets] = React.useState<KdsTicketPayload[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [connectionState, setConnectionState] = React.useState<ConnectionState>('CONNECTING');
  const [lastSyncedAt, setLastSyncedAt] = React.useState<string | null>(null);

  const [selectedSection, setSelectedSection] = React.useState<string>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [showFloorGuide, setShowFloorGuide] = React.useState(false);
  const [pendingTableIds, setPendingTableIds] = React.useState<Record<string, boolean>>({});
  const [pendingOrderIds, setPendingOrderIds] = React.useState<Record<string, boolean>>({});
  const [editingSessionOrder, setEditingSessionOrder] = React.useState<{
    sessionId: string;
    tableNumber: string;
    sessionStatus: DiningSessionStatus;
    order: OrderDto;
  } | null>(null);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const [outletGeneration, setOutletGeneration] = React.useState(0);

  const activeOutletIdRef = React.useRef<string | undefined>(undefined);
  const inFlightRefreshRef = React.useRef(false);
  const kdsCursorRef = React.useRef<string | undefined>(undefined);
  const readySectionRef = React.useRef<HTMLElement | null>(null);
  const hasSocketConnectedOnceRef = React.useRef(false);

  const session = typeof window !== 'undefined' ? getStoredSession('tenant') : null;
  const userRole = session?.user?.role;
  const currentOutletId = session?.user?.outletId;

  React.useEffect(() => {
    activeOutletIdRef.current = currentOutletId;
  }, [currentOutletId]);

  // Keep elapsed session & ticket timers fresh every 15s
  React.useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const syncFloorAndKds = React.useCallback(async (opts: { fullKds?: boolean } = {}) => {
    if (inFlightRefreshRef.current) return;
    inFlightRefreshRef.current = true;
    const syncOutletId = activeOutletIdRef.current;

    try {
      const useIncremental = !opts.fullKds && Boolean(kdsCursorRef.current);
      const [floorData, kdsData] = await Promise.all([
        fetchFloorSessionTables(),
        fetchKdsBoard({
          since: useIncremental ? kdsCursorRef.current : undefined,
        }),
      ]);

      if (syncOutletId && activeOutletIdRef.current && syncOutletId !== activeOutletIdRef.current) {
        return;
      }

      const scopedOrders = syncOutletId
        ? kdsData.orders.filter((o) => o.outletId === syncOutletId)
        : kdsData.orders;

      setTables(floorData);
      setKdsTickets((prev) => {
        const merged = mergeKdsTickets({
          existingActive: prev,
          existingServed: [],
          incoming: scopedOrders,
          incremental: kdsData.incremental,
        });
        return merged.active;
      });
      kdsCursorRef.current = kdsData.syncCursor;
      setLastSyncedAt(kdsData.serverTime);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Unable to load live floor tables from server.',
      );
    } finally {
      setLoading(false);
      setIsRefreshing(false);
      inFlightRefreshRef.current = false;
    }
  }, []);

  // Initial load + outlet switch reset
  React.useEffect(() => {
    kdsCursorRef.current = undefined;
    hasSocketConnectedOnceRef.current = false;
    setTables([]);
    setKdsTickets([]);
    setSelectedSection('ALL');
    setStatusFilter('ALL');
    setLoading(true);
    setLoadError(null);
    void syncFloorAndKds({ fullKds: true });
  }, [outletGeneration, syncFloorAndKds]);

  // Single reusable Socket.IO `/kds` connection receiving both `floor.event` and `kds.event`
  React.useEffect(() => {
    let cancelled = false;
    let socket: Socket | null = null;
    let refreshTimer: number | null = null;

    const scheduleFloorSync = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void syncFloorAndKds({ fullKds: false });
      }, 150);
    };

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

      socket.on('kds:connected', () => {
        if (cancelled) return;
        setConnectionState('CONNECTED');
        // Avoid duplicate initial fetch on first mount; always resync on reconnects
        if (hasSocketConnectedOnceRef.current) {
          void syncFloorAndKds({ fullKds: !kdsCursorRef.current });
        }
        hasSocketConnectedOnceRef.current = true;
      });

      socket.on('kds:error', (payload: { message?: string }) => {
        if (cancelled) return;
        setConnectionState('DEGRADED');
        if (payload?.message) setLoadError(payload.message);
      });

      socket.on('floor.event', (envelope: { outletId?: string }) => {
        if (cancelled) return;
        const expectedOutlet = activeOutletIdRef.current;
        if (expectedOutlet && envelope?.outletId && envelope.outletId !== expectedOutlet) {
          return;
        }
        scheduleFloorSync();
      });

      socket.on('kds.event', (envelope: KdsEventEnvelope) => {
        if (cancelled || !envelope?.ticket) return;
        const expectedOutlet = activeOutletIdRef.current;
        if (expectedOutlet && envelope.outletId !== expectedOutlet) {
          return;
        }
        setKdsTickets((prev) => {
          const merged = mergeKdsTickets({
            existingActive: prev,
            existingServed: [],
            incoming: [envelope.ticket],
            incremental: true,
          });
          return merged.active;
        });
        if (!kdsCursorRef.current || envelope.ticket.updatedAt > kdsCursorRef.current) {
          kdsCursorRef.current = envelope.ticket.updatedAt;
        }
        scheduleFloorSync();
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
      if (socket && !socket.connected) socket.connect();
      void syncFloorAndKds({ fullKds: false });
    };
    const handleOffline = () => setConnectionState('OFFLINE');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      cancelled = true;
      if (refreshTimer) window.clearTimeout(refreshTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      socket?.disconnect();
    };
  }, [outletGeneration, syncFloorAndKds]);

  // 5-second polling fallback when WS is disconnected; 20-second reconciliation when connected
  React.useEffect(() => {
    const intervalMs = connectionState === 'CONNECTED' ? 20_000 : 5_000;
    const timer = window.setInterval(() => {
      void syncFloorAndKds({ fullKds: false });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [connectionState, syncFloorAndKds]);

  const readyAlerts = React.useMemo(
    () => deriveReadyToServeAlerts(tables, kdsTickets),
    [tables, kdsTickets],
  );

  const readyTableGroups = React.useMemo(
    () => groupReadyToServeAlertsByTable(readyAlerts),
    [readyAlerts],
  );

  const readyAlertsByTableId = React.useMemo(() => {
    const map = new Map<string, typeof readyAlerts>();
    for (const group of readyTableGroups) {
      map.set(group.tableId, group.alerts);
    }
    return map;
  }, [readyTableGroups]);

  const readyTableIds = React.useMemo(() => {
    const set = new Set<string>();
    for (const group of readyTableGroups) set.add(group.tableId);
    for (const t of tables) {
      if ((t.activeSession?.readyToServeCount ?? 0) > 0) set.add(t.id);
    }
    return set;
  }, [readyTableGroups, tables]);

  const sections = React.useMemo(() => groupFloorSections(tables), [tables]);

  const counts = React.useMemo(() => {
    let available = 0;
    let occupied = 0;
    let billRequested = 0;
    let settled = 0;
    let readyTables = 0;
    for (const t of tables) {
      const st = deriveTableVisualStatus(t);
      if (st === 'AVAILABLE') available += 1;
      else if (st === 'BILL_REQUESTED') billRequested += 1;
      else if (st === 'SETTLED') settled += 1;
      else occupied += 1;
      if (readyTableIds.has(t.id)) readyTables += 1;
    }
    return {
      ALL: tables.length,
      AVAILABLE: available,
      OCCUPIED: occupied,
      BILL_REQUESTED: billRequested,
      SETTLED: settled,
      READY_TO_SERVE: readyTables,
    };
  }, [tables, readyTableIds]);

  const filteredTables = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tables.filter((t) => {
      const secName = t.floorSection?.trim() || 'Main Floor';
      if (selectedSection !== 'ALL' && secName !== selectedSection) return false;

      const st = deriveTableVisualStatus(t);
      if (statusFilter === 'READY_TO_SERVE' && !readyTableIds.has(t.id)) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'READY_TO_SERVE' && st !== statusFilter) {
        return false;
      }

      if (q) {
        const display = formatTableDisplayName(t.tableNumber);
        const hay = `${t.tableNumber} ${display} ${t.label ?? ''} ${secName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tables, selectedSection, statusFilter, searchQuery, readyTableIds]);

  const runTableAction = async (
    tableId: string,
    fn: () => Promise<unknown>,
    successMsg: string,
  ) => {
    if (pendingTableIds[tableId]) return;
    setPendingTableIds((prev) => ({ ...prev, [tableId]: true }));
    try {
      await fn();
      toast.success(successMsg);
      await syncFloorAndKds({ fullKds: false });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Floor action failed.');
    } finally {
      setPendingTableIds((prev) => {
        const next = { ...prev };
        delete next[tableId];
        return next;
      });
    }
  };

  const handleMarkServed = async (orderId: string, kotNumber: number, tableNumber: string) => {
    if (pendingOrderIds[orderId]) return;
    setPendingOrderIds((prev) => ({ ...prev, [orderId]: true }));
    try {
      const res = await transitionKdsOrderStatus(orderId, KitchenStatus.SERVED);
      setKdsTickets((prev) => {
        const merged = mergeKdsTickets({
          existingActive: prev,
          existingServed: [],
          incoming: [res.order],
          incremental: true,
        });
        return merged.active;
      });
      toast.success(`KOT #${kotNumber} for ${formatTableDisplayName(tableNumber)} marked Served`);
      await syncFloorAndKds({ fullKds: false });
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : `Failed to mark KOT #${kotNumber} served.`,
      );
      void syncFloorAndKds({ fullKds: true });
    } finally {
      setPendingOrderIds((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  };

  const allowServe = canMarkOrderServed(userRole);
  const allowSessionOrder = canPerformSessionOrderAction(userRole);
  const allowBilling = canAccessBilling(userRole);
  const showAmounts = canViewFloorAmounts(userRole);

  return (
    <DashboardShell
      title="Dining Floor"
      subtitle="Live view of every table, active dining sessions, and kitchen orders ready for pickup"
      fullWidth
      onOutletChanged={() => setOutletGeneration((g) => g + 1)}
    >
      <div className="space-y-4">
        {/* Compact Summary Row (Table counts vs Kitchen KOT counts clearly separated) */}
        <section
          aria-label="Floor summary counts"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
        >
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Total Tables
            </p>
            <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">{counts.ALL}</p>
            <p className="text-[11px] text-slate-500">Active on floor</p>
          </div>

          <div className="rounded-xl border border-emerald-200/80 bg-white px-3.5 py-2.5 shadow-sm">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Available
            </p>
            <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
              {counts.AVAILABLE}
            </p>
            <p className="text-[11px] text-slate-500">Free to seat</p>
          </div>

          <div className="rounded-xl border border-sky-200/80 bg-white px-3.5 py-2.5 shadow-sm">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sky-700">
              <span className="h-2 w-2 rounded-full bg-sky-500" />
              Occupied
            </p>
            <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
              {counts.OCCUPIED}
            </p>
            <p className="text-[11px] text-slate-500">Guests dining</p>
          </div>

          <div className="rounded-xl border border-amber-200/90 bg-white px-3.5 py-2.5 shadow-sm">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Bill Requested
            </p>
            <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
              {counts.BILL_REQUESTED}
            </p>
            <p className="text-[11px] text-slate-500">Awaiting payment</p>
          </div>

          <div className="rounded-xl border border-violet-200/80 bg-white px-3.5 py-2.5 shadow-sm">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-violet-800">
              <span className="h-2 w-2 rounded-full bg-violet-500" />
              Settled
            </p>
            <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">{counts.SETTLED}</p>
            <p className="text-[11px] text-slate-500">Paid · ready to reset</p>
          </div>

          <div
            className={cn(
              'rounded-xl border px-3.5 py-2.5 shadow-sm',
              readyAlerts.length > 0
                ? 'border-emerald-400 bg-emerald-50/70'
                : 'border-slate-200 bg-white',
            )}
          >
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
              <BellRing className="h-3 w-3 text-emerald-600" />
              Ready KOTs
            </p>
            <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
              {readyAlerts.length}
            </p>
            <p className="text-[11px] text-slate-600">
              {readyAlerts.length > 0
                ? `Across ${readyTableGroups.length} table${readyTableGroups.length === 1 ? '' : 's'}`
                : 'None at kitchen pass'}
            </p>
          </div>
        </section>

        {/* Consistent Toolbar: Sync status, Floor Guide toggle, Search, Refresh, Waiter Station */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="floor-connection-badge"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                connectionState === 'CONNECTED'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900',
              )}
            >
              {connectionState === 'CONNECTED' ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                  Live Floor Sync
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-700" />
                  {connectionState === 'OFFLINE'
                    ? 'Offline · 5s Polling'
                    : 'Reconnecting · 5s Polling'}
                </>
              )}
            </span>

            {lastSyncedAt && (
              <span className="text-xs text-slate-500">
                Updated {new Date(lastSyncedAt).toLocaleTimeString()}
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowFloorGuide((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <HelpCircle className="h-3.5 w-3.5 text-primary" />
              <span>Status Guide</span>
              {showFloorGuide ? (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                data-testid="floor-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search table..."
                className="h-9 w-44 rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs font-medium text-slate-900 outline-none transition focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/15"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="floor-refresh-btn"
              disabled={isRefreshing}
              onClick={() => {
                setIsRefreshing(true);
                void syncFloorAndKds({ fullKds: true });
              }}
              className="h-9 text-xs font-semibold"
            >
              <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
              Refresh
            </Button>

            <Link
              href="/dashboard/waiter"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
              Waiter Station
            </Link>
          </div>
        </div>

        {/* Collapsible Contextual Status Guide */}
        {showFloorGuide && (
          <div
            data-testid="floor-status-guide"
            className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700 shadow-sm"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Available
                </p>
                <p className="mt-0.5 text-slate-500">
                  Table is free and ready for new walk-in or QR guests.
                </p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <span className="h-2 w-2 rounded-full bg-sky-500" />
                  Occupied
                </p>
                <p className="mt-0.5 text-slate-500">
                  Guests are currently seated; orders can be added or edited before prep.
                </p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Bill Requested
                </p>
                <p className="mt-0.5 text-slate-500">
                  Guest asked for the bill. Ordering is paused until paid or reopened.
                </p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <span className="h-2 w-2 rounded-full bg-violet-500" />
                  Settled
                </p>
                <p className="mt-0.5 text-slate-500">
                  Payment is complete. Use <strong>Reset Table</strong> once guests leave.
                </p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <BellRing className="h-3.5 w-3.5 text-emerald-600" />
                  Ready to Serve
                </p>
                <p className="mt-0.5 text-slate-500">
                  Kitchen ticket (KOT) is ready at the pass. Mark each KOT served individually.
                </p>
              </div>
            </div>
            <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
              <strong>Reset Table rule:</strong> Only available when payment is{' '}
              <strong>Settled</strong> or a newly seated table has no placed orders. Unpaid bills
              must be settled in Billing first.
            </p>
          </div>
        )}

        {/* Degraded / Offline Banner */}
        {connectionState !== 'CONNECTED' && (
          <div
            data-testid="floor-offline-banner"
            className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              Live WebSocket disconnected — 5-second polling fallback is active to keep tables and
              Ready-to-Serve alerts updated.
            </span>
          </div>
        )}

        {/* API Error Banner */}
        {loadError && (
          <div
            data-testid="floor-error-banner"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800"
          >
            <span>{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="floor-retry-btn"
              onClick={() => void syncFloorAndKds({ fullKds: true })}
              className="h-7 text-xs font-semibold"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Ready to Serve Section — Grouped by Table with Individual KOT Actions */}
        {readyTableGroups.length > 0 && (
          <section
            ref={readySectionRef}
            data-testid="floor-ready-alerts"
            className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 shadow-sm"
          >
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <BellRing className="h-4 w-4 text-emerald-700" />
                  <h2 className="text-sm font-bold text-slate-900">Ready to Serve</h2>
                  <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                    {readyAlerts.length} KOT{readyAlerts.length === 1 ? '' : 's'} ·{' '}
                    {readyTableGroups.length} table{readyTableGroups.length === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  These orders are ready at the kitchen pass and need to be delivered to guests.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {readyTableGroups.map((group) => (
                <div
                  key={group.tableId}
                  data-testid={`floor-ready-group-${group.tableNumber}`}
                  className="rounded-xl border border-emerald-200 bg-white p-3.5 shadow-sm"
                >
                  <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {formatTableDisplayName(group.tableNumber)}
                      </span>
                      {group.tableLabel && (
                        <span className="text-xs text-slate-500">· {group.tableLabel}</span>
                      )}
                    </div>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      {group.alerts.length} ready ticket{group.alerts.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {group.alerts.map((alert) => {
                      const busy = Boolean(pendingOrderIds[alert.orderId]);
                      const readyAge = formatReadableDuration(
                        computeSessionElapsedMinutes(alert.readyAt, nowMs),
                      );
                      return (
                        <div
                          key={alert.orderId}
                          data-testid={`floor-ready-card-${alert.orderId}`}
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                                KOT #{alert.kotNumber}
                              </span>
                              {alert.isAddOn && (
                                <Badge
                                  variant="outline"
                                  className="border-primary/40 bg-primary/10 text-[10px] font-bold text-primary"
                                >
                                  Add-On · Round {alert.roundNumber}
                                </Badge>
                              )}
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                <Clock className="h-3 w-3" />
                                Ready {readyAge.label}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-medium text-slate-700">
                              <span className="font-semibold text-slate-900">
                                {alert.itemCount} item{alert.itemCount === 1 ? '' : 's'}:
                              </span>{' '}
                              {alert.summary}
                            </p>
                          </div>

                          {allowServe ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              data-testid={`floor-serve-btn-${alert.orderId}`}
                              onClick={() =>
                                void handleMarkServed(
                                  alert.orderId,
                                  alert.kotNumber,
                                  alert.tableNumber,
                                )
                              }
                              className="min-h-[36px] shrink-0 bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                              {busy ? 'Marking...' : 'Mark Served'}
                            </Button>
                          ) : (
                            <Badge variant="outline" className="shrink-0 text-[11px] font-semibold">
                              Ready at Pass
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Status Filter Tabs + Floor Section Filter */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'All Tables' },
                { id: 'AVAILABLE', label: 'Available' },
                { id: 'OCCUPIED', label: 'Occupied' },
                { id: 'BILL_REQUESTED', label: 'Bill Requested' },
                { id: 'SETTLED', label: 'Settled' },
                { id: 'READY_TO_SERVE', label: 'Ready to Serve' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`floor-filter-${tab.id.toLowerCase()}`}
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                  statusFilter === tab.id
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900',
                )}
              >
                {tab.label} ({counts[tab.id]})
              </button>
            ))}
          </div>

          {sections.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedSection('ALL')}
                className={cn(
                  'rounded-lg border px-2.5 py-1 text-xs font-semibold',
                  selectedSection === 'ALL'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900',
                )}
              >
                All Sections
              </button>
              {sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSelectedSection(sec.name)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-xs font-semibold',
                    selectedSection === sec.name
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900',
                  )}
                >
                  {sec.name} ({sec.occupiedCount}/{sec.totalCount})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Main Floor Table Grid */}
        {loading && tables.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
              />
            ))}
          </div>
        ) : tables.length === 0 ? (
          <div
            data-testid="floor-empty-state"
            className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center"
          >
            <UtensilsCrossed className="mb-3 h-10 w-10 text-slate-400" />
            <h3 className="text-base font-bold text-slate-900">No Tables Configured</h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Add dining tables in Tables &amp; QR to manage live seating, orders, and billing here.
            </p>
            <Link
              href="/dashboard/tables"
              className="mt-4 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
            >
              Go to Tables &amp; QR
            </Link>
          </div>
        ) : filteredTables.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white py-12 text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-900">No tables match this filter</p>
            <p className="mt-1 text-xs text-slate-500">
              Clear your search or switch back to All Tables to see the full floor.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setSelectedSection('ALL');
              }}
              className="mt-3 text-xs font-semibold"
            >
              Show All Tables
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredTables.map((table) => {
              const visualStatus = deriveTableVisualStatus(table);
              const style = STATUS_STYLE[visualStatus];
              const sess = table.activeSession;
              const isBusy = Boolean(pendingTableIds[table.id]);
              const tableReadyAlerts = readyAlertsByTableId.get(table.id) ?? [];
              const isReady = readyTableIds.has(table.id);
              const activeOrders =
                sess?.orders?.filter((o) => o.kitchenStatus !== KitchenStatus.CANCELLED) ?? [];
              const latestOrder = activeOrders[activeOrders.length - 1];
              const elapsedMin = computeSessionElapsedMinutes(sess?.openedAt, nowMs);
              const duration = formatReadableDuration(elapsedMin);
              const displayName = formatTableDisplayName(table.tableNumber);

              const editableOrder =
                sess && sess.status === 'ACTIVE'
                  ? [...activeOrders]
                      .reverse()
                      .find(
                        (o) =>
                          getOrderEditEligibility(userRole, sess.status, o.kitchenStatus).canEdit,
                      )
                  : undefined;

              return (
                <article
                  key={table.id}
                  data-testid={`floor-table-card-${table.tableNumber}`}
                  className={cn(
                    'flex h-full flex-col justify-between rounded-xl border p-4 shadow-sm transition-all',
                    style.card,
                    isReady && 'ring-2 ring-emerald-500/70',
                  )}
                >
                  <div>
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-base font-bold tracking-tight text-slate-900">
                            {displayName}
                          </h3>
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            <Users className="h-3 w-3" />
                            {table.capacity}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                          {table.floorSection || 'Main Floor'}
                          {table.label ? ` · ${table.label}` : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          title={style.shortDesc}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                            style.badge,
                          )}
                        >
                          <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
                          {style.label}
                        </span>
                        {isReady && (
                          <span
                            title="Kitchen order is ready at the pass for pickup"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white"
                          >
                            <BellRing className="h-2.5 w-2.5" />
                            {tableReadyAlerts.length > 0
                              ? `${tableReadyAlerts.length} KOT Ready`
                              : 'Ready to Serve'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Session Details */}
                    {sess ? (
                      <div className="mt-3 space-y-2 rounded-lg border border-slate-200/80 bg-white/90 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            title={
                              duration.isStale
                                ? 'Session has remained open for over 12 hours — review bill or reset if completed'
                                : 'Time since table session started'
                            }
                            className={cn(
                              'inline-flex items-center gap-1 font-medium',
                              duration.isStale ? 'text-amber-700' : 'text-slate-600',
                            )}
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>{duration.label}</span>
                            {duration.isStale && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Review
                              </span>
                            )}
                          </span>

                          {showAmounts && (
                            <span className="text-sm font-bold text-slate-900 tabular-nums">
                              {formatInrFromPaise(sess.runningTotalPaise)}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2 text-[11px]">
                          <span className="font-medium text-slate-600">
                            {activeOrders.length} active KOT{activeOrders.length === 1 ? '' : 's'}
                            {sess.guests.length > 0
                              ? ` · ${sess.guests.length} guest${sess.guests.length === 1 ? '' : 's'}`
                              : ''}
                          </span>
                          {latestOrder && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                              {formatKitchenStatusLabel(latestOrder.kitchenStatus)}
                            </span>
                          )}
                        </div>

                        {sess.pendingGuestsCount > 0 && (
                          <p className="text-[11px] font-semibold text-amber-800">
                            {sess.pendingGuestsCount} guest
                            {sess.pendingGuestsCount === 1 ? '' : 's'} waiting for table approval
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-3 py-4 text-center text-xs text-slate-500">
                        Table is free and ready to seat
                      </div>
                    )}
                  </div>

                  {/* Role-aware Real Actions */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-3">
                    {allowSessionOrder &&
                      visualStatus !== 'BILL_REQUESTED' &&
                      visualStatus !== 'SETTLED' && (
                        <Button
                          type="button"
                          size="sm"
                          data-testid={`floor-order-btn-${table.tableNumber}`}
                          onClick={() => router.push(`/dashboard/waiter?tableId=${table.id}`)}
                          className="min-h-[36px] flex-1 text-xs font-bold"
                        >
                          Add Items
                        </Button>
                      )}

                    {!sess && allowSessionOrder && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        data-testid={`floor-open-btn-${table.tableNumber}`}
                        onClick={() =>
                          void runTableAction(
                            table.id,
                            () => openFloorSession(table.id),
                            `Session opened for ${displayName}`,
                          )
                        }
                        className="min-h-[36px] text-xs font-semibold"
                      >
                        Seat Table
                      </Button>
                    )}

                    {isReady &&
                      allowServe &&
                      tableReadyAlerts.length === 1 &&
                      (() => {
                        const singleAlert = tableReadyAlerts[0];
                        if (!singleAlert) return null;
                        return (
                          <Button
                            type="button"
                            size="sm"
                            disabled={Boolean(pendingOrderIds[singleAlert.orderId])}
                            onClick={() =>
                              void handleMarkServed(
                                singleAlert.orderId,
                                singleAlert.kotNumber,
                                table.tableNumber,
                              )
                            }
                            className="min-h-[36px] bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Mark Served
                          </Button>
                        );
                      })()}

                    {isReady && allowServe && tableReadyAlerts.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          readySectionRef.current?.scrollIntoView({ behavior: 'smooth' })
                        }
                        className="min-h-[36px] bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <BellRing className="mr-1 h-3.5 w-3.5" />
                        Mark Served ({tableReadyAlerts.length})
                      </Button>
                    )}

                    {sess &&
                      sess.status === 'ACTIVE' &&
                      activeOrders.length > 0 &&
                      allowSessionOrder && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          data-testid={`floor-request-bill-btn-${table.tableNumber}`}
                          onClick={() =>
                            void runTableAction(
                              table.id,
                              () => requestDiningSessionBill(sess.id),
                              `Bill requested for ${displayName}`,
                            )
                          }
                          className="min-h-[36px] text-xs font-semibold"
                        >
                          <Receipt className="mr-1 h-3.5 w-3.5" />
                          View Bill
                        </Button>
                      )}

                    {sess &&
                      activeOrders.length > 0 &&
                      allowBilling &&
                      (sess.status === 'ACTIVE' || sess.status === 'BILL_REQUESTED') && (
                        <Button
                          type="button"
                          size="sm"
                          variant={sess.status === 'BILL_REQUESTED' ? 'default' : 'secondary'}
                          data-testid={`floor-settle-btn-${table.tableNumber}`}
                          onClick={() =>
                            router.push(
                              `/dashboard/billing?tableId=${table.id}&sessionId=${sess.id}`,
                            )
                          }
                          className={cn(
                            'min-h-[36px] text-xs font-bold',
                            sess.status === 'BILL_REQUESTED' && 'flex-1',
                          )}
                        >
                          <CreditCard className="mr-1 h-3.5 w-3.5" />
                          Settle Bill
                        </Button>
                      )}

                    {sess && sess.status === 'BILL_REQUESTED' && allowSessionOrder && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        data-testid={`floor-reopen-btn-${table.tableNumber}`}
                        onClick={() =>
                          void runTableAction(
                            table.id,
                            () => reopenDiningSession(sess.id),
                            `Session reopened for ${displayName}`,
                          )
                        }
                        className="min-h-[36px] text-xs font-semibold"
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" />
                        Reopen
                      </Button>
                    )}

                    {editableOrder && sess && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`floor-edit-order-btn-${table.tableNumber}`}
                        onClick={() =>
                          setEditingSessionOrder({
                            sessionId: sess.id,
                            tableNumber: table.tableNumber,
                            sessionStatus: sess.status,
                            order: editableOrder,
                          })
                        }
                        className="min-h-[36px] text-xs font-semibold"
                      >
                        Edit KOT #{editableOrder.kotNumber}
                      </Button>
                    )}

                    {sess &&
                      (sess.status === 'SETTLED' || activeOrders.length === 0) &&
                      allowSessionOrder && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          data-testid={`floor-close-btn-${table.tableNumber}`}
                          onClick={() =>
                            void runTableAction(
                              table.id,
                              () => closeDiningSession(sess.id),
                              `${displayName} reset to Available`,
                            )
                          }
                          className={cn(
                            'min-h-[36px] text-xs font-semibold',
                            sess.status === 'SETTLED' && 'flex-1',
                          )}
                        >
                          <XCircle className="mr-1 h-3.5 w-3.5" />
                          Reset Table
                        </Button>
                      )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {editingSessionOrder && (
        <OrderEditCancelModal
          sessionId={editingSessionOrder.sessionId}
          tableNumber={editingSessionOrder.tableNumber}
          sessionStatus={editingSessionOrder.sessionStatus}
          order={editingSessionOrder.order}
          userRole={userRole}
          onClose={() => setEditingSessionOrder(null)}
          onModified={async ({ order, cancelledWholeOrder }) => {
            toast.success(
              cancelledWholeOrder
                ? `KOT #${order.kotNumber} cancelled for ${formatTableDisplayName(editingSessionOrder.tableNumber)}`
                : `KOT #${order.kotNumber} updated for ${formatTableDisplayName(editingSessionOrder.tableNumber)}`,
            );
            await syncFloorAndKds({ fullKds: true });
          }}
        />
      )}
    </DashboardShell>
  );
}
