'use client';

import {
  DietaryType,
  DiningSessionStatus,
  ErrorCode,
  GuestJoinStatus,
  KitchenStatus,
  formatInrFromPaise,
  formatTableDisplayName,
} from '@autonex/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  KeyRound,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import { DietaryBadge } from '@/components/dietary-badge';
import { MenuItemCustomizerModal } from '@/components/menu-item-customizer-modal';
import { OrderEditCancelModal } from '@/components/order-edit-cancel-modal';
import { getOrderEditEligibility } from '@/features/sessions/lib/order-edit';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  ApiError,
  FloorSessionTableDto,
  MenuCategoryDto,
  MenuItemDto,
  ModifierOptionDto,
  OrderDto,
  PlaceOrderResponse,
  apiRequest,
  getStoredSession,
} from '@/lib/api-client';
import {
  CartLineItem,
  addOrIncrementCartLine,
  clearIdempotencyKey,
  computeCartTotals,
  getOrCreateIdempotencyKey,
  reconcileCartWithLiveMenu,
  updateCartLineQuantity,
} from '@/lib/cart-storage';

export function WaiterOrderingWorkspace() {
  const searchParams = useSearchParams();
  const initialTableId = searchParams.get('tableId') ?? '';

  const [currentRole, setCurrentRole] = useState<string>('');
  const [floorTables, setFloorTables] = useState<FloorSessionTableDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string>(initialTableId);

  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [dietaryFilter, setDietaryFilter] = useState<'ALL' | 'VEG' | 'NON_VEG' | 'EGG'>('ALL');

  // Per-table carts prevent cross-table item leakage when switching tables during service
  const [cartsByTable, setCartsByTable] = useState<Record<string, CartLineItem[]>>({});
  const [notesByTable, setNotesByTable] = useState<Record<string, string>>({});
  const [reviewingOrder, setReviewingOrder] = useState(false);
  const [customizingItem, setCustomizingItem] = useState<MenuItemDto | null>(null);
  const [lastPlacedOrder, setLastPlacedOrder] = useState<{
    tableNumber: string;
    order: OrderDto;
    idempotentReplay: boolean;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderDto | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  const canPlaceStaffOrders = currentRole !== 'KITCHEN';

  const loadAll = useCallback(async () => {
    setCurrentRole(getStoredSession('tenant')?.user?.role ?? '');
    try {
      const [tablesData, menuData] = await Promise.all([
        apiRequest<FloorSessionTableDto[]>('/sessions'),
        apiRequest<{ categories: MenuCategoryDto[] }>('/menus'),
      ]);

      const activeCategories = (menuData.categories ?? []).filter((c) => c.isActive);
      setFloorTables(tablesData);
      setCategories(activeCategories);

      // Reconcile any drafted per-table carts against latest live menu prices & stock
      const publicShapeCats = activeCategories.map((cat) => ({
        menuItems: cat.menuItems
          .filter((i) => i.isActive)
          .map((i) => ({ ...i, categoryId: undefined, isActive: undefined })),
      }));
      setCartsByTable((prev) => {
        const next: Record<string, CartLineItem[]> = {};
        for (const [tid, items] of Object.entries(prev)) {
          next[tid] = items.length > 0 ? reconcileCartWithLiveMenu(items, publicShapeCats) : items;
        }
        return next;
      });

      setSelectedTableId((prev) => {
        if (prev && tablesData.some((t) => t.id === prev)) return prev;
        if (initialTableId && tablesData.some((t) => t.id === initialTableId)) {
          return initialTableId;
        }
        return tablesData[0]?.id ?? '';
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to load floor tables or menu',
      });
    } finally {
      setLoading(false);
    }
  }, [initialTableId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeSync({
    events: [
      'order.created',
      'order.updated',
      'session.updated',
      'session.closed',
      'menu.updated',
      'payment.updated',
    ],
    onSync: () => {
      void loadAll();
    },
    fallbackIntervalMs: 20_000,
  });

  const selectedTable = useMemo(
    () => floorTables.find((t) => t.id === selectedTableId) ?? null,
    [floorTables, selectedTableId],
  );

  const staffCart = useMemo(
    () => (selectedTable ? (cartsByTable[selectedTable.id] ?? []) : []),
    [cartsByTable, selectedTable],
  );

  const orderNotes = selectedTable ? (notesByTable[selectedTable.id] ?? '') : '';

  const setActiveTableCart = (updater: (prev: CartLineItem[]) => CartLineItem[]) => {
    if (!selectedTable) return;
    clearIdempotencyKey(`staff_${selectedTable.id}`);
    setCartsByTable((prev) => ({
      ...prev,
      [selectedTable.id]: updater(prev[selectedTable.id] ?? []),
    }));
  };

  const setActiveTableNotes = (value: string) => {
    if (!selectedTable) return;
    setNotesByTable((prev) => ({ ...prev, [selectedTable.id]: value }));
  };

  const isSelectedTableCheckoutLocked =
    selectedTable?.activeSession?.status === DiningSessionStatus.BILL_REQUESTED ||
    selectedTable?.activeSession?.status === DiningSessionStatus.SETTLED;

  const handleSelectTable = (tableId: string) => {
    setSelectedTableId(tableId);
    setReviewingOrder(false);
    setFeedback(null);
  };

  const handleOpenSession = async (tableId: string) => {
    setFeedback(null);
    try {
      await apiRequest('/sessions/open', {
        method: 'POST',
        body: JSON.stringify({ tableId }),
      });
      setFeedback({ type: 'success', text: 'Dining session opened — join code ready for guests.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not open session',
      });
    }
  };

  const handleRotateCode = async (sessionId: string) => {
    try {
      const updated = await apiRequest<{ joinCode: string }>(
        `/sessions/${sessionId}/rotate-join-code`,
        { method: 'POST' },
      );
      setFeedback({ type: 'success', text: `New table join code: ${updated.joinCode}` });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not rotate join code',
      });
    }
  };

  const handleGuestAction = async (
    sessionId: string,
    guestId: string,
    action: 'approve' | 'revoke',
  ) => {
    try {
      await apiRequest(`/sessions/${sessionId}/guests/${guestId}/${action}`, {
        method: 'POST',
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : `Failed to ${action} guest`,
      });
    }
  };

  const addMenuItem = (item: MenuItemDto) => {
    if (!item.inStock || !canPlaceStaffOrders || isSelectedTableCheckoutLocked) return;
    if (item.modifierGroups.length > 0) {
      setCustomizingItem(item);
      return;
    }
    setActiveTableCart((prev) => addOrIncrementCartLine(prev, item, [], 1, ''));
  };

  const handleConfirmCustom = (
    selectedOptions: ModifierOptionDto[],
    quantity: number,
    prepNotes: string,
  ) => {
    if (!customizingItem) return;
    setActiveTableCart((prev) =>
      addOrIncrementCartLine(prev, customizingItem, selectedOptions, quantity, prepNotes),
    );
    setCustomizingItem(null);
  };

  const cartSummary = useMemo(() => computeCartTotals(staffCart), [staffCart]);

  const handleSubmitStaffOrder = async () => {
    if (!selectedTable || staffCart.length === 0 || submitting || !canPlaceStaffOrders) return;
    if (cartSummary.hasStockIssues) {
      setReviewingOrder(false);
      setFeedback({
        type: 'error',
        text: 'Remove out-of-stock items highlighted in the cart before sending to kitchen.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    const idemScope = `staff_${selectedTable.id}`;
    const idemKey = getOrCreateIdempotencyKey(idemScope);

    try {
      const res = await apiRequest<PlaceOrderResponse>('/orders/staff', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKey },
        body: JSON.stringify({
          tableId: selectedTable.id,
          openIfAvailable: true,
          items: staffCart.map((line) => ({
            menuItemId: line.menuItemId,
            quantity: line.quantity,
            selectedOptionIds: line.selectedOptionIds,
            ...(line.prepNotes ? { prepNotes: line.prepNotes } : {}),
          })),
          ...(orderNotes.trim() ? { notes: orderNotes.trim() } : {}),
          expectedSubtotalPaise: cartSummary.subtotalPaise,
        }),
      });

      clearIdempotencyKey(idemScope);
      setCartsByTable((prev) => ({ ...prev, [selectedTable.id]: [] }));
      setNotesByTable((prev) => ({ ...prev, [selectedTable.id]: '' }));
      setReviewingOrder(false);
      setLastPlacedOrder({
        tableNumber: selectedTable.tableNumber,
        order: res.order,
        idempotentReplay: Boolean(res.idempotentReplay),
      });
      setFeedback({
        type: 'success',
        text: `KOT #${res.order.kotNumber} (Round ${res.order.roundNumber}${
          res.order.isAddOn ? ' Add-On' : ''
        }) sent for ${formatTableDisplayName(selectedTable.tableNumber)}.`,
      });
      await loadAll();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === ErrorCode.STALE_MENU_PRICE || err.code === ErrorCode.OUT_OF_STOCK)
      ) {
        clearIdempotencyKey(idemScope);
        setReviewingOrder(false);
        await loadAll();
      }
      setFeedback({
        type: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Staff order failed — tap Confirm to safely retry.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const q = search.trim().toLowerCase();

  return (
    <DashboardShell
      title="Waiter Assisted Ordering"
      subtitle="Select a dining table, manage guest approvals, and punch dine-in orders or add-on rounds directly to the kitchen."
      fullWidth
      onOutletChanged={() => {
        setCartsByTable({});
        setNotesByTable({});
        setSelectedTableId('');
        setReviewingOrder(false);
        setLastPlacedOrder(null);
        setFeedback(null);
        setLoading(true);
        void loadAll();
      }}
    >
      {!canPlaceStaffOrders && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          Kitchen role has read-only visibility here. Waiter, Cashier, Manager, or Owner role is
          required to place table orders.
        </div>
      )}

      {feedback && (
        <div
          data-testid="waiter-feedback-banner"
          className={`mb-4 flex items-center justify-between rounded-xl px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border border-rose-200 bg-rose-50 text-rose-700'
              : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {lastPlacedOrder && (
        <div
          data-testid="waiter-order-confirmed-card"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-bold text-slate-900">
                Confirmed: {formatTableDisplayName(lastPlacedOrder.tableNumber)} • KOT #
                {lastPlacedOrder.order.kotNumber} (Round {lastPlacedOrder.order.roundNumber}
                {lastPlacedOrder.order.isAddOn ? ' Add-On' : ''})
              </p>
              <p className="text-slate-600">
                Status: {lastPlacedOrder.order.kitchenStatus} • Total:{' '}
                {formatInrFromPaise(lastPlacedOrder.order.subtotalPaise)}
                {lastPlacedOrder.idempotentReplay ? ' • Idempotent replay' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastPlacedOrder(null)}
            className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-72 animate-pulse rounded-2xl border border-border bg-card/70 lg:col-span-5" />
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-card/70 lg:col-span-7" />
        </div>
      ) : floorTables.length === 0 ? (
        <div
          data-testid="waiter-empty-tables"
          className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"
        >
          <p className="text-sm font-semibold text-slate-900">No active tables in this outlet</p>
          <p className="mt-1 text-xs text-slate-500">
            Configure dining tables in Tables &amp; QR before punching dine-in orders.
          </p>
          <Link
            href="/dashboard/tables"
            className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Go to Tables &amp; QR
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Floor Tables + Session Controls */}
          <section className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Floor Tables</h2>
                <div className="flex items-center gap-3">
                  <Link
                    href="/dashboard/floor"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Live Floor →
                  </Link>
                  <button
                    type="button"
                    onClick={() => void loadAll()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
                {floorTables.map((t) => {
                  const selected = t.id === selectedTableId;
                  const pending = t.activeSession?.pendingGuestsCount ?? 0;
                  const sessStatus = t.activeSession?.status;
                  const draftCount = (cartsByTable[t.id] ?? []).reduce(
                    (sum, line) => sum + line.quantity,
                    0,
                  );
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`waiter-table-btn-${t.tableNumber}`}
                      onClick={() => handleSelectTable(t.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        selected
                          ? 'border-primary bg-primary/10 ring-1 ring-primary'
                          : 'border-border bg-card hover:bg-secondary/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900">
                          {formatTableDisplayName(t.tableNumber)}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            sessStatus === DiningSessionStatus.BILL_REQUESTED
                              ? 'bg-rose-100 text-rose-800'
                              : sessStatus === DiningSessionStatus.SETTLED
                                ? 'bg-purple-100 text-purple-800'
                                : t.activeSession
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {sessStatus === DiningSessionStatus.BILL_REQUESTED
                            ? 'BILL REQ'
                            : sessStatus === DiningSessionStatus.SETTLED
                              ? 'SETTLED'
                              : t.activeSession
                                ? 'OPEN'
                                : 'FREE'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {t.activeSession
                          ? `Bill: ${formatInrFromPaise(t.activeSession.runningTotalPaise)}`
                          : `${t.capacity} seats`}
                      </p>
                      {draftCount > 0 && (
                        <p className="mt-0.5 text-[11px] font-semibold text-primary">
                          {draftCount} item{draftCount > 1 ? 's' : ''} in draft
                        </p>
                      )}
                      {pending > 0 && (
                        <p className="mt-1 text-[11px] font-bold text-amber-700">
                          {pending} guest waiting approval
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedTable && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      {formatTableDisplayName(selectedTable.tableNumber)} Control
                    </h3>
                    <p className="text-xs text-slate-500">
                      {selectedTable.label ? `${selectedTable.label} • ` : ''}
                      {selectedTable.capacity} seats
                    </p>
                  </div>
                  {!selectedTable.activeSession && canPlaceStaffOrders && (
                    <button
                      type="button"
                      data-testid="waiter-open-session-btn"
                      onClick={() => void handleOpenSession(selectedTable.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Open Table Session
                    </button>
                  )}
                </div>

                {isSelectedTableCheckoutLocked && (
                  <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    Checkout is in progress ({selectedTable.activeSession?.status}) — new rounds are
                    locked.
                  </div>
                )}

                {selectedTable.activeSession ? (
                  <>
                    <div className="flex items-center justify-between rounded-xl bg-slate-900 px-4 py-3 text-white">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-slate-300">
                          Customer Join Code
                        </p>
                        <p className="inline-flex items-center gap-2 text-xl font-extrabold tracking-widest">
                          <KeyRound className="h-4 w-4 text-orange-400" />
                          {selectedTable.activeSession.joinCode || '----'}
                        </p>
                      </div>
                      {canPlaceStaffOrders && (
                        <button
                          type="button"
                          onClick={() => void handleRotateCode(selectedTable.activeSession!.id)}
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                        >
                          Rotate Code
                        </button>
                      )}
                    </div>

                    {selectedTable.activeSession.guests.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold uppercase text-slate-500">
                          Table Guests ({selectedTable.activeSession.guests.length})
                        </h4>
                        <div className="mt-2 space-y-1.5">
                          {selectedTable.activeSession.guests.map((g) => (
                            <div
                              key={g.id}
                              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                            >
                              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                                <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                                {g.displayLabel || 'Guest'}
                              </span>
                              <div className="flex items-center gap-2">
                                {g.status === GuestJoinStatus.PENDING_APPROVAL ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleGuestAction(
                                        selectedTable.activeSession!.id,
                                        g.id,
                                        'approve',
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 font-bold text-white hover:bg-emerald-700"
                                  >
                                    <Check className="h-3 w-3" /> Approve
                                  </button>
                                ) : (
                                  <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                                    Approved
                                  </span>
                                )}
                                {canPlaceStaffOrders && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleGuestAction(
                                        selectedTable.activeSession!.id,
                                        g.id,
                                        'revoke',
                                      )
                                    }
                                    className="text-rose-600 hover:underline"
                                  >
                                    Revoke
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {selectedTable.activeSession.orders.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold uppercase text-slate-500">
                          Active Rounds ({selectedTable.activeSession.orders.length})
                        </h4>
                        <div className="mt-2 space-y-2">
                          {selectedTable.activeSession.orders.map((order) => (
                            <div
                              key={order.id}
                              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between font-semibold text-slate-900">
                                <span>
                                  Round {order.roundNumber}
                                  {order.isAddOn ? ' (Add-On)' : ''} • KOT #{order.kotNumber} (
                                  {order.source === 'STAFF_POS' ? 'Waiter' : 'QR'})
                                </span>
                                <span className="flex items-center gap-2">
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                      order.kitchenStatus === KitchenStatus.READY
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : order.kitchenStatus === KitchenStatus.PREPARING
                                          ? 'bg-amber-100 text-amber-800'
                                          : order.kitchenStatus === KitchenStatus.ACKNOWLEDGED
                                            ? 'bg-cyan-100 text-cyan-800'
                                            : order.kitchenStatus === KitchenStatus.SERVED
                                              ? 'bg-slate-200 text-slate-700'
                                              : 'bg-sky-100 text-sky-800'
                                    }`}
                                  >
                                    {order.kitchenStatus}
                                  </span>
                                  <span>{formatInrFromPaise(order.subtotalPaise)}</span>
                                </span>
                              </div>
                              <p className="mt-1 text-slate-600">
                                {order.items
                                  .filter((it) => it.status !== 'CANCELLED' && it.quantity > 0)
                                  .map((it) => `${it.quantity}× ${it.itemNameSnapshot}`)
                                  .join(', ') || 'All items cancelled'}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                {(() => {
                                  const elig = getOrderEditEligibility(
                                    currentRole,
                                    selectedTable.activeSession!.status,
                                    order.kitchenStatus,
                                  );
                                  if (elig.canEdit) {
                                    return (
                                      <button
                                        type="button"
                                        data-testid={`waiter-edit-order-btn-${order.id}`}
                                        onClick={() => setEditingOrder(order)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                                      >
                                        {elig.requiresOverrideReason
                                          ? 'Override Edit / Cancel'
                                          : 'Edit / Cancel'}
                                      </button>
                                    );
                                  }
                                  return (
                                    <span
                                      title={elig.lockReason ?? undefined}
                                      className="inline-flex items-center gap-1 rounded bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                                    >
                                      <Lock className="h-3 w-3" />
                                      {order.kitchenStatus === KitchenStatus.PREPARING
                                        ? 'Preparing (Manager Override)'
                                        : `Locked (${order.kitchenStatus})`}
                                    </span>
                                  );
                                })()}
                                {order.kitchenStatus === KitchenStatus.READY && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await apiRequest(`/kds/orders/${order.id}/status`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({ status: KitchenStatus.SERVED }),
                                        });
                                        setFeedback({
                                          type: 'success',
                                          text: `KOT #${order.kotNumber} marked SERVED.`,
                                        });
                                        await loadAll();
                                      } catch (err) {
                                        setFeedback({
                                          type: 'error',
                                          text:
                                            err instanceof ApiError
                                              ? err.message
                                              : 'Failed to mark order served',
                                        });
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                                  >
                                    <Check className="h-3 w-3" /> Mark Served
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500">
                    Open the table session to generate a rotating guest join code, or add items on
                    the right to open and place Round 1 together.
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Right: Live Menu Pad & Waiter Cart / Review */}
          <section className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    data-testid="waiter-menu-search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search dish for waiter order..."
                    className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'ALL', label: 'All' },
                      { id: 'VEG', label: 'Veg' },
                      { id: 'NON_VEG', label: 'Non-Veg' },
                      { id: 'EGG', label: 'Egg' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`waiter-filter-${opt.id.toLowerCase()}`}
                      onClick={() => setDietaryFilter(opt.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        dietaryFilter === opt.id
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-card text-foreground/80 hover:bg-secondary/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 max-h-[380px] space-y-4 overflow-y-auto pr-1">
                {categories
                  .filter((c) => selectedCategoryId === 'ALL' || c.id === selectedCategoryId)
                  .map((cat) => {
                    const items = cat.menuItems.filter((i) => {
                      if (!i.isActive) return false;
                      if (dietaryFilter !== 'ALL' && i.dietaryType !== dietaryFilter) return false;
                      if (q && !i.name.toLowerCase().includes(q)) return false;
                      return true;
                    });
                    if (items.length === 0) return null;
                    return (
                      <div key={cat.id}>
                        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                          {cat.name}
                        </h3>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {items.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`waiter-add-item-${item.id}`}
                              disabled={
                                !item.inStock ||
                                !canPlaceStaffOrders ||
                                isSelectedTableCheckoutLocked
                              }
                              onClick={() => addMenuItem(item)}
                              className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                                item.inStock &&
                                canPlaceStaffOrders &&
                                !isSelectedTableCheckoutLocked
                                  ? 'border-border bg-card hover:border-primary hover:bg-primary/5'
                                  : 'cursor-not-allowed border-border/50 bg-muted/50 opacity-60'
                              }`}
                            >
                              <div className="min-w-0 pr-2">
                                <div className="flex items-center gap-1.5">
                                  <DietaryBadge type={item.dietaryType as DietaryType} />
                                  <span className="truncate text-sm font-semibold text-slate-900">
                                    {item.name}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs font-bold text-slate-700">
                                  {formatInrFromPaise(item.basePricePaise)}
                                  {item.modifierGroups.length > 0 ? ' • Custom' : ''}
                                </p>
                              </div>
                              {!item.inStock ? (
                                <span className="shrink-0 rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                  Out of Stock
                                </span>
                              ) : (
                                <Plus className="h-4 w-4 shrink-0 text-primary" />
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Waiter Order Cart & Explicit Review Step */}
            <div
              data-testid="waiter-cart-panel"
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {reviewingOrder ? 'Review & Confirm Table Order' : 'Waiter Order Cart'}{' '}
                  {selectedTable ? `— ${formatTableDisplayName(selectedTable.tableNumber)}` : ''}
                </h3>
                {selectedTable?.activeSession && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    {selectedTable.activeSession.orders.length > 0
                      ? `Round ${selectedTable.activeSession.orders.length + 1} (Add-On)`
                      : 'Round 1'}
                  </span>
                )}
              </div>

              {cartSummary.hasPriceUpdates && (
                <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  Menu prices updated — cart totals reflect live server pricing.
                </div>
              )}

              {staffCart.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  Tap dishes above to add items on behalf of the guest.
                </p>
              ) : reviewingOrder ? (
                <div data-testid="waiter-review-panel" className="mt-3 space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
                    <ul className="divide-y divide-slate-200/70">
                      {staffCart.map((line) => (
                        <li
                          key={line.lineKey}
                          className="flex items-start justify-between gap-3 py-2"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {line.quantity} × {line.itemName}
                            </p>
                            {line.modifiers.length > 0 && (
                              <p className="text-xs text-slate-500">
                                {line.modifiers.map((m) => m.optionName).join(', ')}
                              </p>
                            )}
                            {line.prepNotes && (
                              <p className="text-xs italic text-slate-500">
                                Note: {line.prepNotes}
                              </p>
                            )}
                          </div>
                          <span className="font-bold text-slate-900">
                            {formatInrFromPaise(line.unitPricePaise * line.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {orderNotes.trim() && (
                      <p className="mt-2 border-t border-slate-200/70 pt-2 text-xs text-slate-600">
                        <strong>Kitchen Note:</strong> {orderNotes.trim()}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-base font-extrabold text-slate-900">
                      Server-Verified Total: {formatInrFromPaise(cartSummary.subtotalPaise)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        data-testid="waiter-back-to-cart-btn"
                        onClick={() => setReviewingOrder(false)}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        ← Edit Cart
                      </button>
                      <button
                        type="button"
                        data-testid="waiter-confirm-submit-btn"
                        disabled={
                          submitting ||
                          !selectedTable ||
                          cartSummary.hasStockIssues ||
                          !canPlaceStaffOrders ||
                          isSelectedTableCheckoutLocked
                        }
                        onClick={() => void handleSubmitStaffOrder()}
                        className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        {submitting ? 'Sending KOT...' : 'Confirm & Send KOT'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-3 divide-y divide-slate-100">
                    {staffCart.map((line) => (
                      <div key={line.lineKey} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{line.itemName}</p>
                          {line.modifiers.length > 0 && (
                            <p className="text-xs text-slate-500">
                              {line.modifiers.map((m) => m.optionName).join(', ')}
                            </p>
                          )}
                          {line.prepNotes && (
                            <p className="text-xs italic text-slate-500">Note: {line.prepNotes}</p>
                          )}
                          {line.outOfStock && (
                            <p className="text-xs font-semibold text-rose-600">
                              Out of stock — remove to proceed
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-bold text-slate-800">
                            {formatInrFromPaise(line.unitPricePaise * line.quantity)}
                          </span>
                          <div className="inline-flex items-center rounded-lg border border-slate-300">
                            <button
                              type="button"
                              aria-label={`Decrease ${line.itemName}`}
                              onClick={() =>
                                setActiveTableCart((prev) =>
                                  updateCartLineQuantity(prev, line.lineKey, line.quantity - 1),
                                )
                              }
                              className="p-1.5 text-slate-600"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-bold">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${line.itemName}`}
                              onClick={() =>
                                setActiveTableCart((prev) =>
                                  updateCartLineQuantity(prev, line.lineKey, line.quantity + 1),
                                )
                              }
                              className="p-1.5 text-slate-600"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${line.itemName}`}
                            onClick={() =>
                              setActiveTableCart((prev) =>
                                updateCartLineQuantity(prev, line.lineKey, 0),
                              )
                            }
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <input
                    data-testid="waiter-order-notes-input"
                    value={orderNotes}
                    onChange={(e) => setActiveTableNotes(e.target.value)}
                    maxLength={250}
                    placeholder="Kitchen notes (optional)..."
                    className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-base font-extrabold text-slate-900">
                      Total: {formatInrFromPaise(cartSummary.subtotalPaise)}
                    </span>
                    <button
                      type="button"
                      data-testid="waiter-review-order-btn"
                      disabled={
                        !selectedTable ||
                        cartSummary.hasStockIssues ||
                        !canPlaceStaffOrders ||
                        isSelectedTableCheckoutLocked
                      }
                      onClick={() => setReviewingOrder(true)}
                      className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      Review Order →
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {customizingItem && (
        <MenuItemCustomizerModal
          item={customizingItem}
          onClose={() => setCustomizingItem(null)}
          onConfirm={handleConfirmCustom}
        />
      )}

      {editingOrder && selectedTable?.activeSession && (
        <OrderEditCancelModal
          sessionId={selectedTable.activeSession.id}
          tableNumber={selectedTable.tableNumber}
          sessionStatus={selectedTable.activeSession.status}
          order={editingOrder}
          userRole={currentRole}
          onClose={() => setEditingOrder(null)}
          onModified={async ({ order, cancelledWholeOrder }) => {
            setFeedback({
              type: 'success',
              text: cancelledWholeOrder
                ? `KOT #${order.kotNumber} cancelled for ${formatTableDisplayName(selectedTable.tableNumber)}.`
                : `KOT #${order.kotNumber} updated for ${formatTableDisplayName(selectedTable.tableNumber)}.`,
            });
            await loadAll();
          }}
        />
      )}
    </DashboardShell>
  );
}
