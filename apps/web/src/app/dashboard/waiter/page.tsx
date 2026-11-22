'use client';

import {
  DietaryType,
  DiningSessionStatus,
  KitchenStatus,
  StaffRole,
  formatInrFromPaise,
} from '@autonex/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Socket, io } from 'socket.io-client';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ChefHat,
  ConciergeBell,
  Eye,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Send,
  User,
  UserCheck,
  Users,
  UtensilsCrossed,
  Vibrate,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import { DietaryBadge } from '@/components/dietary-badge';
import { MenuItemCustomizerModal } from '@/components/menu-item-customizer-modal';
import {
  ApiError,
  FloorSessionTableDto,
  MenuCategoryDto,
  MenuItemDto,
  PublicMenuItemDto,
  SERVICE_REQUEST_CATALOG,
  SERVICE_REQUEST_STATUS_CONFIG,
  ServiceRequestDto,
  ServiceRequestStatus,
  StaffMemberRecordDto,
  UserMeProfileDto,
  WS_BASE_URL,
  acceptStaffServiceRequest,
  apiRequest,
  assignTableWaiter,
  ensureFreshAccessToken,
  getUsersMe,
  listStaffMembers,
  listStaffServiceRequests,
  updateStaffServiceRequestStatus,
} from '@/lib/api-client';

interface CartLine {
  menuItemId: string;
  itemName: string;
  dietaryType: DietaryType;
  basePricePaise: number;
  unitPricePaise: number;
  quantity: number;
  selectedOptionIds: string[];
  modifierSummary?: string;
  prepNotes: string;
}

interface QrAlertNotification {
  id: string;
  tableNumber: string;
  orderNumber?: string;
  kotNumber: number;
  itemsCount: number;
  subtotalPaise?: number;
  timestamp: string;
}

interface KdsTicketItem {
  id: string;
  itemName: string;
  quantity: number;
  prepNotes?: string | null;
}

interface KdsTicket {
  id: string;
  orderNumber?: string;
  kotNumber: number;
  tableNumber: string;
  kitchenStatus: KitchenStatus;
  createdAt: string;
  items: KdsTicketItem[];
}

// Synthesized audio chime using Web Audio API (zero external assets needed)
function playNotificationChime(frequency = 587.33, durationSeconds = 0.25) {
  try {
    const ctx = new (
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    )();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + durationSeconds);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSeconds);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSeconds);
  } catch {
    // Audio Context may be blocked until user gesture; ignore gracefully
  }
}

export default function WaiterStaffMobilePage() {
  const [currentUser, setCurrentUser] = useState<UserMeProfileDto | null>(null);
  const [floorTables, setFloorTables] = useState<FloorSessionTableDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [serviceRequests, setServiceRequests] = useState<ServiceRequestDto[]>([]);
  const [readyTickets, setReadyTickets] = useState<KdsTicket[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMemberRecordDto[]>([]);

  // Navigation tab filter: 'MY_TABLES' | 'ALL_TABLES' | 'OCCUPIED' | 'AVAILABLE' | 'REQUESTS' | 'READY'
  const [activeTab, setActiveTab] = useState<
    'MY_TABLES' | 'ALL_TABLES' | 'OCCUPIED' | 'AVAILABLE' | 'REQUESTS' | 'READY'
  >('MY_TABLES');

  // Active table interaction modals
  const [orderTable, setOrderTable] = useState<FloorSessionTableDto | null>(null);
  const [viewDetailTable, setViewDetailTable] = useState<FloorSessionTableDto | null>(null);
  const [assignModalTable, setAssignModalTable] = useState<FloorSessionTableDto | null>(null);

  // Mobile Order Sheet state
  const [mobileCart, setMobileCart] = useState<CartLine[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [customizingItem, setCustomizingItem] = useState<MenuItemDto | null>(null);
  const [cookingNotes, setCookingNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Real-time & Device state
  const [socketConnected, setSocketConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrateEnabled, setVibrateEnabled] = useState(true);
  const [qrAlerts, setQrAlerts] = useState<QrAlertNotification[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  const socketRef = useRef<Socket | null>(null);
  const processedEventIds = useRef<Set<string>>(new Set());

  // Haptic feedback trigger
  const triggerHaptic = useCallback(() => {
    if (vibrateEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([100, 50, 100]);
      } catch {
        // Safe fallback
      }
    }
  }, [vibrateEnabled]);

  // Load core data
  const loadCoreData = useCallback(async () => {
    try {
      const [userProfile, tablesData, menuData, reqsData, kdsData] = await Promise.all([
        getUsersMe().catch(() => null),
        apiRequest<FloorSessionTableDto[]>('/sessions').catch(() => []),
        apiRequest<{ categories: MenuCategoryDto[] }>('/menus').catch(() => ({ categories: [] })),
        listStaffServiceRequests({ limit: 30 }).catch(() => ({ total: 0, items: [] })),
        apiRequest<{ tickets: KdsTicket[] }>('/kds/orders?status=READY').catch(() => ({
          tickets: [],
        })),
      ]);

      if (userProfile) setCurrentUser(userProfile);
      setFloorTables(tablesData);
      setCategories(menuData.categories);
      setServiceRequests(reqsData.items || []);
      setReadyTickets(kdsData.tickets || []);

      // If user is owner or manager, fetch staff list for table assignment delegation
      if (
        userProfile &&
        (userProfile.role === StaffRole.OWNER || userProfile.role === StaffRole.MANAGER)
      ) {
        listStaffMembers()
          .then((members) => setStaffMembers(members.filter((m) => m.isActive)))
          .catch(() => {});
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load staff dashboard data',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  // Periodic heartbeat polling fallback (every 10s) to keep views fresh
  useEffect(() => {
    const timer = window.setInterval(() => {
      apiRequest<FloorSessionTableDto[]>('/sessions')
        .then(setFloorTables)
        .catch(() => {});
      listStaffServiceRequests({ limit: 30 })
        .then((res) => setServiceRequests(res.items || []))
        .catch(() => {});
      apiRequest<{ tickets: KdsTicket[] }>('/kds/orders?status=READY')
        .then((res) => setReadyTickets(res.tickets || []))
        .catch(() => {});
    }, 10_000);

    return () => window.clearInterval(timer);
  }, []);

  // WebSocket Live Connection
  useEffect(() => {
    let active = true;

    async function initSocket() {
      const token = await ensureFreshAccessToken();
      if (!token || !active) return;

      const wsUrl = WS_BASE_URL || window.location.origin;
      const socket = io(`${wsUrl}/kds`, {
        transports: ['websocket', 'polling'],
        auth: { token },
        reconnectionAttempts: 10,
        reconnectionDelay: 2000,
      });

      socketRef.current = socket;

      socket.on('connect', () => {
        if (!active) return;
        setSocketConnected(true);
      });

      socket.on('disconnect', () => {
        if (!active) return;
        setSocketConnected(false);
      });

      socket.on('kds:connected', () => {
        if (!active) return;
        setSocketConnected(true);
      });

      // Handle Kitchen Display & Order Events
      socket.on(
        'kds.event',
        (envelope: { eventId?: string; topic?: string; ticket?: KdsTicket }) => {
          if (!active || !envelope?.ticket) return;
          const eventKey =
            envelope.eventId || `${envelope.topic}-${envelope.ticket.id}-${Date.now()}`;
          if (processedEventIds.current.has(eventKey)) return;
          processedEventIds.current.add(eventKey);

          const { topic, ticket } = envelope;

          // New customer QR order placed
          if (topic === 'order.created') {
            const newAlert: QrAlertNotification = {
              id: ticket.id,
              tableNumber: ticket.tableNumber,
              orderNumber: ticket.orderNumber,
              kotNumber: ticket.kotNumber,
              itemsCount: ticket.items?.length || 1,
              timestamp: new Date().toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            };

            setQrAlerts((prev) => [newAlert, ...prev.slice(0, 4)]);
            if (soundEnabled) playNotificationChime(523.25, 0.3); // High alert chime
            triggerHaptic();

            // Refresh floor sessions
            apiRequest<FloorSessionTableDto[]>('/sessions')
              .then(setFloorTables)
              .catch(() => {});
          }

          // Kitchen ticket marked READY
          if (topic === 'kot.updated' && ticket.kitchenStatus === KitchenStatus.READY) {
            setReadyTickets((prev) => {
              const exists = prev.some((t) => t.id === ticket.id);
              return exists
                ? prev.map((t) => (t.id === ticket.id ? ticket : t))
                : [ticket, ...prev];
            });
            if (soundEnabled) playNotificationChime(659.25, 0.25);
            triggerHaptic();
          }

          // Kitchen ticket moved away from READY (e.g. SERVED)
          if (topic === 'kot.updated' && ticket.kitchenStatus === KitchenStatus.SERVED) {
            setReadyTickets((prev) => prev.filter((t) => t.id !== ticket.id));
          }
        },
      );

      // Floor & Dining Session Events
      socket.on('floor.event', () => {
        if (!active) return;
        apiRequest<FloorSessionTableDto[]>('/sessions')
          .then(setFloorTables)
          .catch(() => {});
      });

      // Service Request Events (Call Waiter, Water, Bill, etc.)
      socket.on(
        'service_request.event',
        (event: { type?: string; request?: ServiceRequestDto }) => {
          if (!active) return;
          listStaffServiceRequests({ limit: 30 })
            .then((res) => setServiceRequests(res.items || []))
            .catch(() => {});

          if (event?.type === 'created') {
            if (soundEnabled) playNotificationChime(440.0, 0.35);
            triggerHaptic();
          }
        },
      );
    }

    void initSocket();

    return () => {
      active = false;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [soundEnabled, triggerHaptic]);

  // Derived table sets
  const myMembershipId = currentUser?.memberships?.[0]?.membershipId;

  const myTables = useMemo(() => {
    if (!myMembershipId) return [];
    return floorTables.filter((t) => t.assignedWaiter?.id === myMembershipId);
  }, [floorTables, myMembershipId]);

  const occupiedTables = useMemo(() => {
    return floorTables.filter(
      (t) => t.activeSession && t.activeSession.status !== DiningSessionStatus.CLOSED,
    );
  }, [floorTables]);

  const availableTables = useMemo(() => {
    return floorTables.filter(
      (t) => !t.activeSession || t.activeSession.status === DiningSessionStatus.CLOSED,
    );
  }, [floorTables]);

  const pendingRequests = useMemo(() => {
    return serviceRequests.filter(
      (r) =>
        r.status === ServiceRequestStatus.NEW ||
        r.status === ServiceRequestStatus.ACCEPTED ||
        r.status === ServiceRequestStatus.IN_PROGRESS,
    );
  }, [serviceRequests]);

  // Filtered tables based on tab
  const displayTables = useMemo(() => {
    switch (activeTab) {
      case 'MY_TABLES':
        return myTables.length > 0 ? myTables : floorTables;
      case 'OCCUPIED':
        return occupiedTables;
      case 'AVAILABLE':
        return availableTables;
      case 'ALL_TABLES':
      default:
        return floorTables;
    }
  }, [activeTab, myTables, floorTables, occupiedTables, availableTables]);

  // Table assignment actions
  const handleClaimTable = async (table: FloorSessionTableDto) => {
    if (!myMembershipId) return;
    try {
      await assignTableWaiter(table.id, myMembershipId);
      setFeedback({ type: 'success', message: `Table ${table.tableNumber} assigned to you.` });
      triggerHaptic();
      await loadCoreData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Could not assign table',
      });
    }
  };

  const handleReleaseTable = async (table: FloorSessionTableDto) => {
    try {
      await assignTableWaiter(table.id, null);
      setFeedback({ type: 'success', message: `Table ${table.tableNumber} is now unassigned.` });
      triggerHaptic();
      await loadCoreData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Could not release table',
      });
    }
  };

  const handleDelegateWaiter = async (tableId: string, waiterId: string | null) => {
    try {
      await assignTableWaiter(tableId, waiterId);
      setAssignModalTable(null);
      setFeedback({ type: 'success', message: 'Waiter assignment updated.' });
      await loadCoreData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to reassign waiter',
      });
    }
  };

  // Service Request Actions
  const handleAcceptRequest = async (requestId: string) => {
    try {
      await acceptStaffServiceRequest(requestId);
      setFeedback({ type: 'success', message: 'Request accepted & assigned to you.' });
      triggerHaptic();
      const updated = await listStaffServiceRequests({ limit: 30 });
      setServiceRequests(updated.items || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to accept request',
      });
    }
  };

  const handleCompleteRequest = async (requestId: string) => {
    try {
      await updateStaffServiceRequestStatus(requestId, ServiceRequestStatus.COMPLETED);
      setFeedback({ type: 'success', message: 'Service request marked completed.' });
      triggerHaptic();
      const updated = await listStaffServiceRequests({ limit: 30 });
      setServiceRequests(updated.items || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to complete request',
      });
    }
  };

  // Kitchen serving acknowledgement
  const handleAcknowledgeServed = async (ticketId: string) => {
    try {
      await apiRequest(`/kds/orders/${ticketId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: KitchenStatus.SERVED }),
      });
      setReadyTickets((prev) => prev.filter((t) => t.id !== ticketId));
      setFeedback({ type: 'success', message: 'Order marked served to table.' });
      triggerHaptic();
      await loadCoreData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to mark ticket served',
      });
    }
  };

  // Mobile Order Sheet logic
  const handleOpenOrderSheet = (table: FloorSessionTableDto) => {
    setOrderTable(table);
    setMobileCart([]);
    setCookingNotes('');
    setOrderSearch('');
    setSelectedCategory('ALL');
  };

  const handleAddItemToCart = (item: MenuItemDto) => {
    if (item.modifierGroups && item.modifierGroups.length > 0) {
      setCustomizingItem(item);
      return;
    }

    setMobileCart((prev) => {
      const existing = prev.find(
        (line) => line.menuItemId === item.id && line.selectedOptionIds.length === 0,
      );
      if (existing) {
        return prev.map((line) =>
          line === existing ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          itemName: item.name,
          dietaryType: item.dietaryType,
          basePricePaise: item.basePricePaise,
          unitPricePaise: item.basePricePaise,
          quantity: 1,
          selectedOptionIds: [],
          prepNotes: '',
        },
      ];
    });
    triggerHaptic();
  };

  const handleUpdateCartQuantity = (index: number, delta: number) => {
    setMobileCart((prev) => {
      const target = prev[index];
      if (!target) return prev;
      const nextQty = target.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== index);
      }
      return prev.map((line, i) => (i === index ? { ...line, quantity: nextQty } : line));
    });
    triggerHaptic();
  };

  const cartTotalPaise = useMemo(() => {
    return mobileCart.reduce((sum, item) => sum + item.unitPricePaise * item.quantity, 0);
  }, [mobileCart]);

  const cartItemsCount = useMemo(() => {
    return mobileCart.reduce((sum, item) => sum + item.quantity, 0);
  }, [mobileCart]);

  const handleSubmitStaffOrder = async () => {
    if (!orderTable || mobileCart.length === 0) return;
    setSubmittingOrder(true);
    setFeedback(null);

    const idempotencyKey = `staff-order-${orderTable.id}-${Date.now()}`;

    try {
      await apiRequest('/orders/staff', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          tableId: orderTable.id,
          openIfAvailable: true,
          notes: cookingNotes.trim() || undefined,
          items: mobileCart.map((c) => ({
            menuItemId: c.menuItemId,
            quantity: c.quantity,
            selectedOptionIds: c.selectedOptionIds,
            prepNotes: c.prepNotes || undefined,
          })),
        }),
      });

      setFeedback({
        type: 'success',
        message: `KOT Order fired successfully for Table ${orderTable.tableNumber}!`,
      });
      triggerHaptic();
      setOrderTable(null);
      setMobileCart([]);
      await loadCoreData();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Order submission failed — please retry.',
      });
    } finally {
      setSubmittingOrder(false);
    }
  };

  // Filter menu items for mobile ordering
  const filteredMenuItems = useMemo(() => {
    let items: MenuItemDto[] = [];
    if (selectedCategory === 'ALL') {
      items = categories.flatMap((c) => c.menuItems || []);
    } else {
      const cat = categories.find((c) => c.id === selectedCategory);
      items = cat?.menuItems || [];
    }

    if (orderSearch.trim()) {
      const term = orderSearch.trim().toLowerCase();
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(term) ||
          i.description?.toLowerCase().includes(term) ||
          i.dietaryType.toLowerCase().includes(term),
      );
    }

    return items;
  }, [categories, selectedCategory, orderSearch]);

  const isManagerOrOwner =
    currentUser?.role === StaffRole.OWNER || currentUser?.role === StaffRole.MANAGER;

  return (
    <DashboardShell
      title="Waiter & Staff Mobile Station"
      subtitle="Mobile-first staff terminal for table orders, QR customer requests, and kitchen coordination."
    >
      {/* Toast Feedback Banner */}
      {feedback && (
        <div
          className={`mb-4 flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium shadow-sm transition-all ${
            feedback.type === 'error'
              ? 'border border-rose-200 bg-rose-50 text-rose-800'
              : 'border border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertTriangle className="h-5 w-5 text-rose-600" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-black/5"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top Mobile Status Card */}
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <ConciergeBell className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900">
                  {currentUser?.name || 'Staff Member'}
                </h1>
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700">
                  {currentUser?.role || 'WAITER'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {currentUser?.memberships?.[0]?.outletName || 'Main Dining Hall'} • ORDINO Mobile
                Terminal
              </p>
            </div>
          </div>

          {/* Quick Hardware & Sync Controls */}
          <div className="flex items-center gap-2">
            {/* Live WebSocket Status Dot */}
            <div
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                socketConnected
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
              title={socketConnected ? 'Live Real-time Socket Connected' : 'Reconnecting...'}
            >
              {socketConnected ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 animate-pulse" />
              )}
              <span className="hidden sm:inline">{socketConnected ? 'Live' : 'Reconnecting'}</span>
            </div>

            {/* Sound Toggle */}
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border text-sm transition-colors ${
                soundEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
              title={soundEnabled ? 'Alert Chime: ON' : 'Alert Chime: OFF'}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {/* Vibrate Toggle */}
            <button
              type="button"
              onClick={() => {
                setVibrateEnabled((v) => !v);
                if (!vibrateEnabled) triggerHaptic();
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border text-sm transition-colors ${
                vibrateEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
              title={vibrateEnabled ? 'Haptic Vibration: ON' : 'Haptic Vibration: OFF'}
            >
              <Vibrate className="h-4 w-4" />
            </button>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={loadCoreData}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              title="Refresh Data"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Real-Time Live Alert Ticker for Customer QR Orders */}
        {qrAlerts.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
              ⚡ Recent Customer QR Orders ({qrAlerts.length})
            </p>
            <div className="flex flex-col gap-2">
              {qrAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-amber-200/80 px-2 py-0.5 font-bold">
                      Table {alert.tableNumber}
                    </span>
                    <span>
                      KOT #{alert.kotNumber} ({alert.itemsCount}{' '}
                      {alert.itemsCount === 1 ? 'item' : 'items'})
                    </span>
                    <span className="text-amber-700/70 text-[11px]">• {alert.timestamp}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = floorTables.find((t) => t.tableNumber === alert.tableNumber);
                        if (target) setViewDetailTable(target);
                      }}
                      className="rounded-lg bg-white px-2.5 py-1 font-semibold text-amber-900 shadow-sm border border-amber-200 hover:bg-amber-100"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrAlerts((prev) => prev.filter((a) => a.id !== alert.id))}
                      className="p-1 text-amber-600 hover:text-amber-900"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Touch-Friendly Horizontal Filter Tabs (48px Touch Targets) */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-2 scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('MY_TABLES')}
          className={`flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
            activeTab === 'MY_TABLES'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <UserCheck className="h-4 w-4" />
          <span>My Tables</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] ${
              activeTab === 'MY_TABLES' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {myTables.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ALL_TABLES')}
          className={`flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
            activeTab === 'ALL_TABLES'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>All Tables</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] ${
              activeTab === 'ALL_TABLES' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {floorTables.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('OCCUPIED')}
          className={`flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
            activeTab === 'OCCUPIED'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Occupied</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] ${
              activeTab === 'OCCUPIED' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {occupiedTables.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('AVAILABLE')}
          className={`flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
            activeTab === 'AVAILABLE'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Available</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] ${
              activeTab === 'AVAILABLE'
                ? 'bg-white/20 text-white'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {availableTables.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('REQUESTS')}
          className={`flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
            activeTab === 'REQUESTS'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Bell className="h-4 w-4" />
          <span>Service Calls</span>
          {pendingRequests.length > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] text-white animate-pulse">
              {pendingRequests.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('READY')}
          className={`flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
            activeTab === 'READY'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ChefHat className="h-4 w-4" />
          <span>Ready to Serve</span>
          {readyTickets.length > 0 && (
            <span className="rounded-full bg-emerald-500 px-1.5 py-0.2 text-[10px] text-white">
              {readyTickets.length}
            </span>
          )}
        </button>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          <RefreshCw className="mb-2 h-6 w-6 animate-spin text-slate-400" />
          Loading floor tables and live orders...
        </div>
      ) : activeTab === 'REQUESTS' ? (
        /* ========================================================================= */
        /* TAB: SERVICE REQUESTS (CALL WAITER, WATER, BILL, ETC.)                    */
        /* ========================================================================= */
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Active Diner Service Calls ({pendingRequests.length})
            </h2>
            <button
              type="button"
              onClick={() =>
                listStaffServiceRequests({ limit: 30 }).then((res) =>
                  setServiceRequests(res.items || []),
                )
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <RefreshCw className="h-3 w-3" /> Refresh Calls
            </button>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
              <p className="text-sm font-bold text-slate-900">No Pending Service Calls</p>
              <p className="mt-1 text-xs text-slate-500">
                All customer table requests have been completed.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pendingRequests.map((req) => {
                const config = SERVICE_REQUEST_CATALOG[req.type];
                const statusConfig = SERVICE_REQUEST_STATUS_CONFIG[req.status];
                const isAssignedToMe = req.assignedToMembershipId === myMembershipId;

                return (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                          Table {req.tableNumber}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            req.status === ServiceRequestStatus.NEW
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {statusConfig?.labelEn || req.status}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <Bell className="h-4 w-4 text-slate-700" />
                        <span className="text-sm font-bold text-slate-900">
                          {config?.labelEn || req.type}
                        </span>
                      </div>

                      {req.customMessage && (
                        <p className="mt-1.5 rounded-lg bg-slate-50 p-2 text-xs italic text-slate-600 border border-slate-100">
                          &ldquo;{req.customMessage}&rdquo;
                        </p>
                      )}

                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          {req.assignedStaffName
                            ? `Staff: ${isAssignedToMe ? 'You' : req.assignedStaffName}`
                            : 'Unassigned'}
                        </span>
                        <span>
                          {new Date(req.createdAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                      {req.status === ServiceRequestStatus.NEW && (
                        <button
                          type="button"
                          onClick={() => handleAcceptRequest(req.id)}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white shadow-sm hover:bg-slate-800 active:scale-95 transition-all"
                        >
                          <Check className="h-4 w-4" /> Accept Call
                        </button>
                      )}
                      {(req.status === ServiceRequestStatus.ACCEPTED ||
                        req.status === ServiceRequestStatus.IN_PROGRESS) && (
                        <button
                          type="button"
                          onClick={() => handleCompleteRequest(req.id)}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Mark Done
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'READY' ? (
        /* ========================================================================= */
        /* TAB: KITCHEN READY TICKETS (EXPEDITE TO TABLE)                            */
        /* ========================================================================= */
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Kitchen Orders Ready for Delivery ({readyTickets.length})
            </h2>
            <button
              type="button"
              onClick={() =>
                apiRequest<{ tickets: KdsTicket[] }>('/kds/orders?status=READY').then((r) =>
                  setReadyTickets(r.tickets || []),
                )
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <RefreshCw className="h-3 w-3" /> Refresh
            </button>
          </div>

          {readyTickets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <ChefHat className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-bold text-slate-900">No Food Awaiting Pickup</p>
              <p className="mt-1 text-xs text-slate-500">
                When the kitchen marks dishes READY, they will appear here immediately.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {readyTickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className="flex flex-col justify-between rounded-2xl border border-emerald-300 bg-white p-4 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                        Table {ticket.tableNumber}
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        KOT #{ticket.kotNumber}
                      </span>
                    </div>

                    <div className="mt-3 divide-y divide-slate-100">
                      {ticket.items.map((item) => (
                        <div
                          key={item.id}
                          className="py-1.5 flex items-start justify-between text-xs"
                        >
                          <span className="font-bold text-slate-800">
                            {item.quantity} × {item.itemName}
                          </span>
                          {item.prepNotes && (
                            <span className="text-[10px] text-amber-700 italic">
                              {item.prepNotes}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <p className="mt-2 text-[11px] text-slate-400">
                      Ready at:{' '}
                      {new Date(ticket.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => handleAcknowledgeServed(ticket.id)}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
                    >
                      <Check className="h-4 w-4" /> Delivered to Table (Mark Served)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ========================================================================= */
        /* TAB: TABLES GRID (MY TABLES, OCCUPIED, AVAILABLE, ALL)                    */
        /* ========================================================================= */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {activeTab === 'MY_TABLES'
                ? `My Assigned Tables (${myTables.length})`
                : activeTab === 'OCCUPIED'
                  ? `Occupied Tables (${occupiedTables.length})`
                  : activeTab === 'AVAILABLE'
                    ? `Available Tables (${availableTables.length})`
                    : `All Outlet Tables (${floorTables.length})`}
            </h2>
            <span className="text-xs text-slate-500">Tap card to take order or view session</span>
          </div>

          {displayTables.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Users className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-bold text-slate-900">
                {activeTab === 'MY_TABLES' ? 'No Tables Assigned To You Yet' : 'No Tables Found'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {activeTab === 'MY_TABLES'
                  ? 'Switch to "All Tables" or "Available" to claim a dining table.'
                  : 'Adjust your tab filter above.'}
              </p>
              {activeTab === 'MY_TABLES' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('ALL_TABLES')}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                >
                  Browse All Tables →
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {displayTables.map((table) => {
                const isOccupied = Boolean(
                  table.activeSession && table.activeSession.status !== DiningSessionStatus.CLOSED,
                );
                const isMyTable = table.assignedWaiter?.id === myMembershipId;
                const hasAssignedWaiter = Boolean(table.assignedWaiter);
                const activeSession = table.activeSession;
                const ordersCount = activeSession?.orders?.length || 0;
                const runningTotalPaise = activeSession?.runningTotalPaise || 0;
                const readyOrdersCount = activeSession?.readyToServeCount || 0;

                return (
                  <div
                    key={table.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 shadow-sm transition-all ${
                      isOccupied ? 'border-amber-200 bg-white' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      {/* Top Bar: Table Number, Seats, Status */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">
                            {table.tableNumber}
                          </span>
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {table.label || `Table ${table.tableNumber}`}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {table.capacity} Seats • {table.floorSection || 'Main Area'}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            isOccupied
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isOccupied ? 'Occupied' : 'Available'}
                        </span>
                      </div>

                      {/* Waiter Assignment Status Chip */}
                      <div className="mt-3 flex items-center justify-between text-xs">
                        <span className="text-[11px] text-slate-500">Waiter:</span>
                        {isMyTable ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                            <Check className="h-3 w-3" /> Assigned to You
                          </span>
                        ) : hasAssignedWaiter ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            <User className="h-3 w-3" /> {table.assignedWaiter?.name}
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-400">
                            Unassigned
                          </span>
                        )}
                      </div>

                      {/* Active Session Info if occupied */}
                      {isOccupied && (
                        <div className="mt-2.5 rounded-xl bg-slate-50 p-2.5 text-xs border border-slate-100">
                          <div className="flex items-center justify-between text-slate-700">
                            <span>Running Bill:</span>
                            <span className="font-bold text-slate-900">
                              {formatInrFromPaise(runningTotalPaise)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                            <span>{ordersCount} KOT Rounds</span>
                            {readyOrdersCount > 0 && (
                              <span className="font-bold text-emerald-700 animate-pulse">
                                🔔 {readyOrdersCount} Ready!
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Touch Action Buttons (Min 44px Height) */}
                    <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3">
                      {/* Primary Order Action Button */}
                      <button
                        type="button"
                        onClick={() => handleOpenOrderSheet(table)}
                        className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold shadow-sm transition-all active:scale-95 ${
                          isOccupied
                            ? 'bg-amber-600 text-white hover:bg-amber-700'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        <UtensilsCrossed className="h-4 w-4" />
                        {isOccupied ? 'Add Items to Order' : 'Seat Table & Order'}
                      </button>

                      <div className="flex gap-2">
                        {/* Claim / Release Waiter Action */}
                        {!hasAssignedWaiter ? (
                          <button
                            type="button"
                            onClick={() => handleClaimTable(table)}
                            className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Claim Table
                          </button>
                        ) : isMyTable ? (
                          <button
                            type="button"
                            onClick={() => handleReleaseTable(table)}
                            className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
                          >
                            Release
                          </button>
                        ) : isManagerOrOwner ? (
                          <button
                            type="button"
                            onClick={() => setAssignModalTable(table)}
                            className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Reassign
                          </button>
                        ) : null}

                        {/* View Session Details */}
                        {isOccupied && (
                          <button
                            type="button"
                            onClick={() => setViewDetailTable(table)}
                            className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" /> Details
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: MOBILE ORDER SHEET & MENU BROWSER                                */}
      {/* ========================================================================= */}
      {orderTable && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 sm:items-center sm:justify-center p-0 sm:p-4">
          <div className="flex h-[92vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-900 text-white">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold">Order for Table {orderTable.tableNumber}</h2>
                  <span className="rounded-full bg-white/20 px-2 py-0.2 text-[10px] font-bold">
                    {orderTable.capacity} Seats
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {orderTable.activeSession
                    ? 'Adding items to active dining session'
                    : 'New table session'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrderTable(null)}
                className="rounded-full p-2 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search & Category Pills */}
            <div className="border-b border-slate-100 p-3 space-y-2 bg-slate-50">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search dishes (e.g. paneer, dosa, naan)..."
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {/* Horizontal Category Scroller */}
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    selectedCategory === 'ALL'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  All Items
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                      selectedCategory === cat.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    {cat.name} ({cat.menuItems?.length || 0})
                  </button>
                ))}
              </div>
            </div>

            {/* Menu Items List */}
            <div className="flex-1 overflow-y-auto p-3 divide-y divide-slate-100">
              {filteredMenuItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No menu items found. Try a different search term.
                </div>
              ) : (
                filteredMenuItems.map((item) => {
                  const cartItem = mobileCart.find(
                    (c) => c.menuItemId === item.id && c.selectedOptionIds.length === 0,
                  );
                  const isOutOfStock = item.inStock === false;

                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between py-2.5 gap-2 ${
                        isOutOfStock ? 'opacity-40 grayscale' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2 flex-1 min-w-0">
                        <DietaryBadge type={item.dietaryType} />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 truncate">{item.name}</p>
                          <p className="text-xs font-bold text-slate-700">
                            {formatInrFromPaise(item.basePricePaise)}
                          </p>
                          {item.description && (
                            <p className="text-[11px] text-slate-400 truncate">
                              {item.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Add Button or Stepper */}
                      {isOutOfStock ? (
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">
                          Sold Out
                        </span>
                      ) : cartItem ? (
                        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                          <button
                            type="button"
                            onClick={() => {
                              const idx = mobileCart.findIndex((c) => c === cartItem);
                              if (idx !== -1) handleUpdateCartQuantity(idx, -1);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-slate-700 shadow-sm active:scale-95"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-6 text-center text-xs font-bold text-slate-900">
                            {cartItem.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const idx = mobileCart.findIndex((c) => c === cartItem);
                              if (idx !== -1) handleUpdateCartQuantity(idx, 1);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm active:scale-95"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAddItemToCart(item)}
                          className="flex min-h-[38px] items-center gap-1 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white shadow-sm hover:bg-slate-800 active:scale-95 transition-all"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Special Instructions & Cart Summary Bottom Drawer */}
            <div className="border-t border-slate-200 bg-white p-3 space-y-3">
              {/* Quick Cooking Instructions Input */}
              <div className="space-y-1">
                <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-none">
                  {['Less Spicy', 'Extra Crispy', 'No Onion/Garlic', 'Serve Fast', 'Jain Prep'].map(
                    (chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() =>
                          setCookingNotes((prev) => (prev ? `${prev}, ${chip}` : chip))
                        }
                        className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200 active:scale-95"
                      >
                        + {chip}
                      </button>
                    ),
                  )}
                </div>
                <input
                  type="text"
                  value={cookingNotes}
                  onChange={(e) => setCookingNotes(e.target.value)}
                  placeholder="Special instructions for kitchen (e.g. less oil, extra chutney)..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Submit Button Bar */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-xs text-slate-500">
                    {cartItemsCount} {cartItemsCount === 1 ? 'Item' : 'Items'} Selected
                  </p>
                  <p className="text-base font-extrabold text-slate-900">
                    {formatInrFromPaise(cartTotalPaise)}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={submittingOrder || mobileCart.length === 0}
                  onClick={handleSubmitStaffOrder}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-40 active:scale-95 transition-all"
                >
                  {submittingOrder ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{submittingOrder ? 'Sending KOT...' : 'Fire Order to Kitchen'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: TABLE SESSION DETAILS & LIVE BILL BREAKDOWN                       */}
      {/* ========================================================================= */}
      {viewDetailTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-900 px-4 py-3 text-white">
              <div>
                <h3 className="text-sm font-bold">Table {viewDetailTable.tableNumber} Session</h3>
                <p className="text-xs text-slate-300">
                  {viewDetailTable.capacity} Seats •{' '}
                  {viewDetailTable.floorSection || 'Dining Floor'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewDetailTable(null)}
                className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-4 space-y-4 text-xs">
              {/* Session Overview */}
              <div className="rounded-xl bg-slate-50 p-3 space-y-1.5 border border-slate-100">
                <div className="flex justify-between">
                  <span className="text-slate-500">Assigned Waiter:</span>
                  <span className="font-bold text-slate-900">
                    {viewDetailTable.assignedWaiter?.name || 'Unassigned'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Current Balance:</span>
                  <span className="font-bold text-slate-900">
                    {formatInrFromPaise(viewDetailTable.activeSession?.runningTotalPaise || 0)}
                  </span>
                </div>
                {viewDetailTable.activeSession?.joinCode && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Guest Join PIN:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {viewDetailTable.activeSession.joinCode}
                    </span>
                  </div>
                )}
              </div>

              {/* Placed Orders Breakdown */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  KOT Rounds ({viewDetailTable.activeSession?.orders?.length || 0})
                </p>
                <div className="space-y-2">
                  {viewDetailTable.activeSession?.orders?.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>KOT #{order.kotNumber}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            order.kitchenStatus === KitchenStatus.SERVED
                              ? 'bg-slate-100 text-slate-600'
                              : order.kitchenStatus === KitchenStatus.READY
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {order.kitchenStatus}
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100 text-slate-600">
                        {order.items?.map((item) => (
                          <div key={item.id} className="py-1 flex justify-between">
                            <span>
                              {item.quantity} × {item.itemNameSnapshot}
                            </span>
                            <span>{formatInrFromPaise(item.lineTotalPaise)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 bg-slate-50 p-3">
              <button
                type="button"
                onClick={() => {
                  const t = viewDetailTable;
                  setViewDetailTable(null);
                  handleOpenOrderSheet(t);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-xs font-bold text-white shadow-sm hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" /> Add More Dishes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: MANAGER WAITER REASSIGNMENT DIALOG                               */}
      {/* ========================================================================= */}
      {assignModalTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-900 px-4 py-3 text-white">
              <h3 className="text-sm font-bold">
                Assign Waiter — Table {assignModalTable.tableNumber}
              </h3>
              <button
                type="button"
                onClick={() => setAssignModalTable(null)}
                className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-2">
              <p className="text-xs text-slate-500 mb-2">
                Select a staff member to handle Table {assignModalTable.tableNumber}:
              </p>

              <button
                type="button"
                onClick={() => handleDelegateWaiter(assignModalTable.id, null)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-2.5 text-xs hover:bg-slate-50"
              >
                <span className="text-slate-500 italic">None (Unassigned)</span>
                {!assignModalTable.assignedWaiter && <Check className="h-4 w-4 text-emerald-600" />}
              </button>

              {staffMembers.map((member) => {
                const isCurrent = assignModalTable.assignedWaiter?.id === member.membershipId;
                return (
                  <button
                    key={member.membershipId}
                    type="button"
                    onClick={() => handleDelegateWaiter(assignModalTable.id, member.membershipId)}
                    className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-xs transition-colors ${
                      isCurrent
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-bold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="text-left">
                      <p>{member.name}</p>
                      <p className="text-[10px] text-slate-400 uppercase">{member.role}</p>
                    </div>
                    {isCurrent && <Check className="h-4 w-4 text-emerald-600" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Item Customizer Modal (for variants and modifier add-ons) */}
      {customizingItem && (
        <MenuItemCustomizerModal
          item={customizingItem as unknown as PublicMenuItemDto}
          lang="en"
          onClose={() => setCustomizingItem(null)}
          onConfirm={(selectedOptions, quantity, prepNotes) => {
            const extraPaise = selectedOptions.reduce((s, o) => s + (o.priceDeltaPaise || 0), 0);
            const unitPrice = customizingItem.basePricePaise + extraPaise;
            setMobileCart((prev) => [
              ...prev,
              {
                menuItemId: customizingItem.id,
                itemName: customizingItem.name,
                dietaryType: customizingItem.dietaryType,
                basePricePaise: customizingItem.basePricePaise,
                unitPricePaise: unitPrice,
                quantity,
                selectedOptionIds: selectedOptions.map((o) => o.id),
                prepNotes,
              },
            ]);
            setCustomizingItem(null);
            triggerHaptic();
          }}
        />
      )}
    </DashboardShell>
  );
}
