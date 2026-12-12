'use client';

import {
  DiningSessionStatus,
  ErrorCode,
  GuestJoinStatus,
  KitchenStatus,
  formatInrFromPaise,
  formatTableDisplayName,
} from '@autonex/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Download,
  Lock,
  MapPin,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { DietaryBadge } from '@/components/dietary-badge';
import { MenuItemCustomizerModal } from '@/components/menu-item-customizer-modal';
import { BrandLogo } from '@/components/brand-logo';
import {
  API_BASE_URL,
  ApiError,
  BillStatus,
  BillSummaryDto,
  CustomerSessionStateResponse,
  JoinSessionResponse,
  ModifierOptionDto,
  OrderDto,
  PlaceOrderResponse,
  PublicMenuItemDto,
  PublicQrResponse,
  RazorpayOrderResponse,
  TaxMode,
  submitPublicFeedback,
  subscribeGuestRealtimeStream,
} from '@/lib/api-client';
import {
  CartLineItem,
  StoredGuestAuth,
  addOrIncrementCartLine,
  clearGuestAuth,
  clearIdempotencyKey,
  computeCartTotals,
  getOrCreateIdempotencyKey,
  loadCartFromStorage,
  loadGuestAuth,
  reconcileCartWithLiveMenu,
  saveCartToStorage,
  saveGuestAuth,
  updateCartLineQuantity,
} from '@/lib/cart-storage';

const KITCHEN_STATUS_STYLE: Record<string, { label: string; className: string }> = {
  [KitchenStatus.NEW]: {
    label: 'Sent to Kitchen',
    className: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  },
  [KitchenStatus.ACKNOWLEDGED]: {
    label: 'Accepted by Kitchen',
    className: 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200',
  },
  [KitchenStatus.PREPARING]: {
    label: 'Preparing',
    className: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  },
  [KitchenStatus.READY]: {
    label: 'Ready to Serve',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  },
  [KitchenStatus.SERVED]: {
    label: 'Served',
    className: 'bg-slate-100 text-slate-700',
  },
  [KitchenStatus.CANCELLED]: {
    label: 'Cancelled',
    className: 'bg-rose-50 text-rose-700',
  },
};

export default function CustomerQrOrderingPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;

  const [qrData, setQrData] = useState<PublicQrResponse | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  const [dietaryFilter, setDietaryFilter] = useState<'ALL' | 'VEG' | 'NON_VEG' | 'EGG'>('ALL');
  const [search, setSearch] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');

  const [cart, setCart] = useState<CartLineItem[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [customizingItem, setCustomizingItem] = useState<PublicMenuItemDto | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartStep, setCartStep] = useState<'CART' | 'REVIEW'>('CART');
  const [placedOrderSummary, setPlacedOrderSummary] = useState<{
    order: OrderDto;
    idempotentReplay: boolean;
  } | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);

  const [guestAuth, setGuestAuth] = useState<StoredGuestAuth | null>(null);
  const [sessionState, setSessionState] = useState<CustomerSessionStateResponse | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [guestLabelInput, setGuestLabelInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [requestingBill, setRequestingBill] = useState(false);
  const [customerBill, setCustomerBill] = useState<BillSummaryDto | null>(null);
  const [onlinePayOrder, setOnlinePayOrder] = useState<RazorpayOrderResponse | null>(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [feedbackForm, setFeedbackForm] = useState({
    overallRating: 5,
    foodRating: 5,
    serviceRating: 5,
    ambienceRating: 5,
    comments: '',
    customerName: '',
    customerPhone: '',
  });

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await submitPublicFeedback(token, {
        billId: customerBill?.id,
        sessionId: sessionState?.sessionId,
        overallRating: feedbackForm.overallRating,
        foodRating: feedbackForm.foodRating,
        serviceRating: feedbackForm.serviceRating,
        ambienceRating: feedbackForm.ambienceRating,
        comments: feedbackForm.comments.trim() || undefined,
        customerName: feedbackForm.customerName.trim() || undefined,
        customerPhone: feedbackForm.customerPhone.trim() || undefined,
      });
      setFeedbackSubmitted(true);
      setBanner({
        type: 'success',
        text: 'Thank you for your review! It helps us serve you better.',
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: (err as Error).message || 'Failed to submit review',
      });
    }
  };

  const cartInitializedForTable = useRef<string | null>(null);
  const hadApprovedSessionRef = useRef(false);

  const fetchQrAndMenu = useCallback(async (): Promise<PublicQrResponse | null> => {
    if (!token) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || 'This QR code is invalid or no longer active.');
      }
      const parsed = (await res.json()) as PublicQrResponse;
      setQrData(parsed);

      const tableId = parsed.table.id;
      if (cartInitializedForTable.current !== tableId) {
        const storedCart = loadCartFromStorage(tableId);
        const reconciled = reconcileCartWithLiveMenu(storedCart, parsed.categories);
        setCart(reconciled);
        saveCartToStorage(tableId, reconciled);
        cartInitializedForTable.current = tableId;
      } else {
        setCart((prev) => {
          const reconciled = reconcileCartWithLiveMenu(prev, parsed.categories);
          saveCartToStorage(tableId, reconciled);
          return reconciled;
        });
      }

      if (!parsed.sessionPolicy.hasActiveSession && token) {
        clearGuestAuth(token);
        setGuestAuth(null);
        setSessionState(null);
      }

      return parsed;
    } catch (err) {
      setFatalError(err instanceof Error ? err.message : 'Unable to load menu');
      return null;
    } finally {
      setLoading(false);
    }
  }, [token]);

  const fetchCustomerBill = useCallback(
    async (auth: StoredGuestAuth | null) => {
      if (!token || !auth?.guestToken) return;
      try {
        const res = await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/bill`, {
          headers: { 'X-Guest-Token': auth.guestToken },
        });
        if (!res.ok) return;
        const body = (await res.json()) as { bill: BillSummaryDto | null };
        setCustomerBill(body.bill ?? null);
      } catch {
        // Non-blocking on transient cellular drops
      }
    },
    [token],
  );

  const fetchSessionState = useCallback(
    async (auth: StoredGuestAuth | null) => {
      if (!token || !auth?.guestToken) return;
      try {
        const res = await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/session`, {
          headers: { 'X-Guest-Token': auth.guestToken },
        });
        if (!res.ok) return;
        const state = (await res.json()) as CustomerSessionStateResponse;
        setSessionState(state);

        if (!state.hasActiveSession || state.guestStatus === GuestJoinStatus.REVOKED) {
          clearGuestAuth(token);
          setGuestAuth(null);
          setCustomerBill(null);
          setOnlinePayOrder(null);
          if (!state.hasActiveSession) {
            setCart([]);
            if (qrData?.table.id) {
              saveCartToStorage(qrData.table.id, []);
              clearIdempotencyKey(qrData.table.id);
            }
            if (hadApprovedSessionRef.current) {
              hadApprovedSessionRef.current = false;
              setOrdersOpen(false);
              setCartOpen(false);
              setBanner({
                type: 'info',
                text: 'Your dining session has been settled and closed. Thank you for dining with us!',
              });
            }
            void fetchQrAndMenu();
          } else if (state.guestStatus === GuestJoinStatus.REVOKED) {
            hadApprovedSessionRef.current = false;
            setOrdersOpen(false);
            setCartOpen(false);
            setBanner({
              type: 'error',
              text: 'Your table session access was revoked by restaurant staff.',
            });
          }
        } else if (state.guestStatus === GuestJoinStatus.APPROVED) {
          hadApprovedSessionRef.current = true;
          if (
            state.activeBill ||
            state.sessionStatus === DiningSessionStatus.BILL_REQUESTED ||
            state.sessionStatus === DiningSessionStatus.SETTLED
          ) {
            void fetchCustomerBill(auth);
          }
        }
      } catch {
        // Ignore transient 4G polling drops gracefully
      }
    },
    [token, qrData?.table.id, fetchQrAndMenu, fetchCustomerBill],
  );

  // Real-time guest QR subscription: live menu stock updates, order kitchen status, running bill & settlement
  useEffect(() => {
    if (!token) return;
    let debounceTimer: number | null = null;
    let pendingMenuRefresh = false;
    let pendingSessionRefresh = false;

    const flush = () => {
      debounceTimer = null;
      const doMenu = pendingMenuRefresh;
      const doSession = pendingSessionRefresh;
      pendingMenuRefresh = false;
      pendingSessionRefresh = false;

      if (doMenu) {
        void fetchQrAndMenu();
      }
      if (doSession && guestAuth) {
        void fetchSessionState(guestAuth);
      }
    };

    const schedule = (menu: boolean, session: boolean) => {
      if (menu) pendingMenuRefresh = true;
      if (session) pendingSessionRefresh = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(flush, 150);
    };

    const unsub = subscribeGuestRealtimeStream(
      token,
      (evt) => {
        if (evt.type === 'menu.updated') {
          schedule(true, false);
        } else {
          schedule(false, true);
        }
      },
      {
        onResyncRequired: () => {
          schedule(true, true);
        },
      },
    );

    return () => {
      unsub();
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    };
  }, [token, guestAuth, fetchQrAndMenu, fetchSessionState]);

  useEffect(() => {
    if (!token) return;
    const savedGuest = loadGuestAuth(token);
    if (savedGuest) {
      setGuestAuth(savedGuest);
    }
    fetchQrAndMenu().then((loaded) => {
      if (loaded?.sessionPolicy.hasActiveSession && savedGuest) {
        fetchSessionState(savedGuest);
      }
    });
  }, [token, fetchQrAndMenu, fetchSessionState]);

  // Live polling: 3s while awaiting approval, 4s while monitoring kitchen order status, 10s if waiting for table activation
  useEffect(() => {
    if (!token || !qrData) return;
    if (guestAuth && sessionState?.guestStatus !== GuestJoinStatus.REVOKED) {
      const intervalMs =
        sessionState?.guestStatus === GuestJoinStatus.PENDING_APPROVAL ? 3000 : 4500;
      const timer = window.setInterval(() => {
        fetchSessionState(guestAuth);
      }, intervalMs);
      return () => window.clearInterval(timer);
    }

    if (!qrData.sessionPolicy.hasActiveSession) {
      const timer = window.setInterval(() => {
        fetchQrAndMenu();
      }, 10000);
      return () => window.clearInterval(timer);
    }
  }, [token, qrData, guestAuth, sessionState?.guestStatus, fetchSessionState, fetchQrAndMenu]);

  const tableId = qrData?.table.id ?? '';
  const updateCart = (next: CartLineItem[]) => {
    setCart(next);
    if (tableId) {
      saveCartToStorage(tableId, next);
      clearIdempotencyKey(tableId);
    }
  };

  const isTenantOrderingBlocked = Boolean(
    qrData?.orderingBlocked || qrData?.sessionPolicy?.orderingBlocked,
  );
  const isQrOrderingDisabled = qrData?.sessionPolicy?.qrOrderingEnabled === false;
  const requiresJoinBeforeOrder = Boolean(
    qrData?.sessionPolicy?.requireWaiterApproval || qrData?.sessionPolicy?.tablePinEnabled,
  );

  const isSessionCheckoutLocked =
    sessionState?.sessionStatus === DiningSessionStatus.BILL_REQUESTED ||
    sessionState?.sessionStatus === DiningSessionStatus.SETTLED ||
    qrData?.sessionPolicy.activeSessionStatus === DiningSessionStatus.BILL_REQUESTED ||
    qrData?.sessionPolicy.activeSessionStatus === DiningSessionStatus.SETTLED;

  const handleQuickOrCustomAdd = (item: PublicMenuItemDto) => {
    if (!item.inStock) return;
    if (isTenantOrderingBlocked || isQrOrderingDisabled) {
      setBanner({
        type: 'info',
        text: isQrOrderingDisabled
          ? 'Digital QR ordering is paused at this outlet. Ask your waiter to place an order.'
          : 'New ordering is currently paused at this restaurant. Seated guests can still view bills and complete payment.',
      });
      return;
    }
    if (isSessionCheckoutLocked) {
      setBanner({
        type: 'info',
        text: 'Checkout is locked for billing. Ask your waiter to reopen the table if you need more items.',
      });
      return;
    }
    if (item.modifierGroups.length > 0) {
      setCustomizingItem(item);
      return;
    }
    const next = addOrIncrementCartLine(cart, item, [], 1, '');
    updateCart(next);
    setBanner({ type: 'success', text: `Added ${item.name} to cart` });
  };

  const handleConfirmCustomItem = (
    selectedOptions: ModifierOptionDto[],
    quantity: number,
    prepNotes: string,
  ) => {
    if (!customizingItem) return;
    const next = addOrIncrementCartLine(
      cart,
      customizingItem,
      selectedOptions,
      quantity,
      prepNotes,
    );
    updateCart(next);
    setCustomizingItem(null);
    setBanner({ type: 'success', text: `Added ${customizingItem.name} to cart` });
  };

  const handleRequestBill = async () => {
    if (!token || !guestAuth || !qrData) return;
    setRequestingBill(true);
    setBanner(null);

    try {
      const res = await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/bill`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': guestAuth.guestToken,
        },
      });
      const body = (await res.json().catch(() => ({}))) as {
        bill?: BillSummaryDto;
        message?: string;
      };
      if (!res.ok || !body.bill) {
        throw new ApiError(body.message || 'Unable to generate bill right now.', res.status);
      }

      setCustomerBill(body.bill);
      setCartOpen(false);
      await Promise.all([fetchSessionState(guestAuth), fetchQrAndMenu()]);
      setOrdersOpen(true);
      setBanner({
        type: 'success',
        text: `Bill ${body.bill.billNumber} generated for ${formatTableDisplayName(qrData.table.tableNumber)}! You can pay online below or pay at the counter.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate bill',
      });
    } finally {
      setRequestingBill(false);
    }
  };

  const handleInitiateOnlinePayment = async () => {
    if (!token || !guestAuth || !customerBill) return;
    setProcessingPayment(true);
    setBanner(null);

    try {
      const idemKey = `guest-rzp-${customerBill.id}-${customerBill.duePaise}-${Date.now()}`;
      const res = await fetch(
        `${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/payments/razorpay/order`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Guest-Token': guestAuth.guestToken,
            'Idempotency-Key': idemKey,
          },
          body: JSON.stringify({ amountPaise: customerBill.duePaise }),
        },
      );
      const body = (await res.json().catch(() => ({}))) as RazorpayOrderResponse & {
        message?: string;
      };
      if (!res.ok) {
        throw new ApiError(body.message || 'Unable to start online payment.', res.status);
      }
      setOnlinePayOrder(body);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start online payment',
      });
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleCompleteMockOnlinePayment = async () => {
    if (!token || !guestAuth || !onlinePayOrder?.mockCheckoutHint) return;
    setProcessingPayment(true);
    setBanner(null);

    try {
      const res = await fetch(
        `${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/payments/razorpay/verify`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Guest-Token': guestAuth.guestToken,
          },
          body: JSON.stringify({
            razorpayOrderId: onlinePayOrder.mockCheckoutHint.razorpayOrderId,
            razorpayPaymentId: onlinePayOrder.mockCheckoutHint.razorpayPaymentId,
            razorpaySignature: onlinePayOrder.mockCheckoutHint.razorpaySignature,
          }),
        },
      );
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new ApiError(body.message || 'Payment verification failed.', res.status);
      }
      setOnlinePayOrder(null);
      await Promise.all([
        fetchCustomerBill(guestAuth),
        fetchSessionState(guestAuth),
        fetchQrAndMenu(),
      ]);
      setBanner({
        type: 'success',
        text: 'Demo payment recorded (DEMO — NOT A REAL TRANSACTION). Bill settled.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Payment verification failed',
      });
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleSimulateFailedPayment = async () => {
    if (!token || !guestAuth || !onlinePayOrder?.gatewayOrderId) return;
    setProcessingPayment(true);
    setBanner(null);

    try {
      await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/payments/razorpay/fail`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': guestAuth.guestToken,
        },
        body: JSON.stringify({
          razorpayOrderId: onlinePayOrder.gatewayOrderId,
          reason: 'UPI payment cancelled by customer',
        }),
      });
      setOnlinePayOrder(null);
      await fetchCustomerBill(guestAuth);
      setBanner({
        type: 'error',
        text: 'Payment failed — your table session remains open so you can retry online or pay at the counter.',
      });
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleJoinSession = async (mode: 'CODE' | 'APPROVAL', e?: FormEvent) => {
    e?.preventDefault();
    if (!token) return;
    setJoining(true);
    setBanner(null);

    try {
      const res = await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(mode === 'CODE' && joinCodeInput.trim() ? { joinCode: joinCodeInput.trim() } : {}),
          ...(guestLabelInput.trim() ? { displayLabel: guestLabelInput.trim() } : {}),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as JoinSessionResponse & {
        message?: string;
      };
      if (!res.ok) {
        throw new ApiError(body.message || 'Could not join table session', res.status);
      }

      const authRecord: StoredGuestAuth = {
        guestToken: body.guestToken,
        guestId: body.guestId,
        sessionId: body.sessionId,
        displayLabel: body.displayLabel,
      };
      saveGuestAuth(token, authRecord);
      setGuestAuth(authRecord);
      setJoinModalOpen(false);
      setJoinCodeInput('');
      await fetchSessionState(authRecord);

      setBanner({
        type: body.status === GuestJoinStatus.APPROVED ? 'success' : 'info',
        text:
          body.status === GuestJoinStatus.APPROVED
            ? `Joined ${formatTableDisplayName(body.tableNumber)} as ${body.displayLabel}`
            : 'Approval request sent — waiter will approve your phone shortly.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to join table',
      });
    } finally {
      setJoining(false);
    }
  };

  const cartSummary = useMemo(() => computeCartTotals(cart), [cart]);

  const handlePlaceOrder = async () => {
    if (!token || !qrData || cart.length === 0 || submittingOrder) return;

    if (isTenantOrderingBlocked || isQrOrderingDisabled) {
      setBanner({
        type: 'error',
        text: isQrOrderingDisabled
          ? 'Digital QR ordering is paused at this outlet. Ask your waiter to place an order.'
          : 'New ordering is currently paused at this restaurant.',
      });
      return;
    }

    if (isSessionCheckoutLocked) {
      setCartOpen(false);
      setCartStep('CART');
      setOrdersOpen(true);
      setBanner({
        type: 'error',
        text: 'Bill has already been requested — new orders are locked during checkout.',
      });
      return;
    }

    if (requiresJoinBeforeOrder && !guestAuth) {
      setCartOpen(false);
      setCartStep('CART');
      setJoinModalOpen(true);
      return;
    }
    if (guestAuth && sessionState && sessionState.guestStatus !== GuestJoinStatus.APPROVED) {
      setBanner({
        type: 'info',
        text: 'Waiting for waiter approval before sending orders to the kitchen.',
      });
      return;
    }

    if (cartSummary.hasStockIssues) {
      setCartStep('CART');
      setBanner({
        type: 'error',
        text: 'Remove out-of-stock items highlighted in red before placing your order.',
      });
      return;
    }

    setSubmittingOrder(true);
    setBanner(null);

    const idemKey = getOrCreateIdempotencyKey(qrData.table.id);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey,
      };
      if (guestAuth?.guestToken) {
        headers['X-Guest-Token'] = guestAuth.guestToken;
      }

      const res = await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/orders`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          items: cart.map((line) => ({
            menuItemId: line.menuItemId,
            quantity: line.quantity,
            selectedOptionIds: line.selectedOptionIds,
            ...(line.prepNotes ? { prepNotes: line.prepNotes } : {}),
          })),
          ...(orderNotes.trim() ? { notes: orderNotes.trim() } : {}),
          expectedSubtotalPaise: cartSummary.subtotalPaise,
        }),
      });

      const body = (await res.json().catch(() => ({}))) as PlaceOrderResponse & {
        code?: string;
        message?: string;
      };

      if (!res.ok) {
        if (body.code === ErrorCode.STALE_MENU_PRICE || body.code === ErrorCode.OUT_OF_STOCK) {
          clearIdempotencyKey(qrData.table.id);
          const refreshed = await fetchQrAndMenu();
          if (refreshed) {
            setCart((prev) => {
              const reconciled = reconcileCartWithLiveMenu(prev, refreshed.categories);
              saveCartToStorage(qrData.table.id, reconciled);
              return reconciled;
            });
          }
          setCartStep('CART');
        } else if (
          res.status === 401 ||
          body.code === ErrorCode.GUEST_NOT_APPROVED ||
          body.code === ErrorCode.UNAUTHORIZED
        ) {
          clearGuestAuth(token);
          setGuestAuth(null);
          setSessionState(null);
          await fetchQrAndMenu();
          if (requiresJoinBeforeOrder) {
            setCartOpen(false);
            setCartStep('CART');
            setJoinModalOpen(true);
          }
        }
        throw new ApiError(body.message || 'Could not place order', res.status, body.code);
      }

      let activeGuestAuth = guestAuth;
      if (body.guestToken && body.guestId && body.sessionId) {
        activeGuestAuth = {
          guestToken: body.guestToken,
          guestId: body.guestId,
          sessionId: body.sessionId,
          displayLabel: guestAuth?.displayLabel ?? 'Guest',
        };
        saveGuestAuth(token, activeGuestAuth);
        setGuestAuth(activeGuestAuth);
      }

      clearIdempotencyKey(qrData.table.id);
      saveCartToStorage(qrData.table.id, []);
      setCart([]);
      setOrderNotes('');
      setCartOpen(false);
      setCartStep('CART');
      setPlacedOrderSummary({
        order: body.order,
        idempotentReplay: Boolean(body.idempotentReplay),
      });
      await Promise.all([fetchSessionState(activeGuestAuth), fetchQrAndMenu()]);
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Network issue — tap Confirm & Send to Kitchen to safely retry.',
      });
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleRepeatOrderIntoCart = (order: OrderDto) => {
    if (!qrData) return;
    const itemMap = new Map<string, PublicMenuItemDto>();
    for (const cat of qrData.categories) {
      for (const item of cat.menuItems) itemMap.set(item.id, item);
    }

    let nextCart = [...cart];
    let skippedCount = 0;

    for (const oldItem of order.items) {
      const liveItem = itemMap.get(oldItem.menuItemId);
      if (!liveItem || !liveItem.inStock) {
        skippedCount += 1;
        continue;
      }

      const oldOptionIds = (oldItem.modifiersSnapshotJson ?? []).map((m) => m.optionId);
      const validOptions: ModifierOptionDto[] = [];
      let optionUnavailable = false;

      for (const id of oldOptionIds) {
        const opt = liveItem.modifierGroups
          .flatMap((g) => g.options)
          .find((o) => o.id === id && o.inStock);
        if (!opt) {
          optionUnavailable = true;
        } else {
          validOptions.push(opt);
        }
      }

      if (optionUnavailable) {
        skippedCount += 1;
        continue;
      }

      nextCart = addOrIncrementCartLine(
        nextCart,
        liveItem,
        validOptions,
        oldItem.quantity,
        oldItem.prepNotes ?? '',
      );
    }

    updateCart(nextCart);
    setOrdersOpen(false);
    setCartOpen(true);
    setBanner({
      type: skippedCount > 0 ? 'info' : 'success',
      text:
        skippedCount > 0
          ? `Added available items from Round ${order.roundNumber}. ${skippedCount} unavailable item(s) skipped.`
          : `Added Round ${order.roundNumber} items to your cart at live menu prices.`,
    });
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-5">
          <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-12 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (fatalError || !qrData) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">QR Code Unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">{fatalError}</p>
          <p className="mt-4 text-xs text-slate-400">
            Please ask restaurant staff for an updated table QR code.
          </p>
        </div>
      </main>
    );
  }

  const q = search.trim().toLowerCase();
  const isApproved = sessionState?.guestStatus === GuestJoinStatus.APPROVED;
  const isPendingApproval = sessionState?.guestStatus === GuestJoinStatus.PENDING_APPROVAL;
  const placedOrdersCount = sessionState?.orders.length ?? 0;
  const isOrderingDisabled =
    isSessionCheckoutLocked || isTenantOrderingBlocked || isQrOrderingDisabled;

  const cartQtyByItemId = new Map<string, number>();
  for (const line of cart) {
    cartQtyByItemId.set(
      line.menuItemId,
      (cartQtyByItemId.get(line.menuItemId) ?? 0) + line.quantity,
    );
  }

  const filteredCategories = qrData.categories
    .filter((cat) => activeCategoryId === 'ALL' || cat.id === activeCategoryId)
    .map((category) => ({
      ...category,
      filteredItems: category.menuItems.filter((item) => {
        if (dietaryFilter !== 'ALL' && item.dietaryType !== dietaryFilter) return false;
        if (
          q &&
          !item.name.toLowerCase().includes(q) &&
          !(item.description ?? '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      }),
    }))
    .filter((category) => category.filteredItems.length > 0);

  return (
    <main className="min-h-screen bg-slate-50 pb-28">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 shadow-[0_1px_3px_rgba(15,23,42,0.04)] backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6 sm:py-3.5">
          {/* Restaurant Identity + Table & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-900 p-1.5 shadow-sm">
                <BrandLogo
                  variant="icon-only"
                  className="h-full w-full object-contain"
                  alt="ORDINO"
                />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-xl">
                  {qrData.restaurant.outletName}
                </h1>
                {qrData.restaurant.address && (
                  <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{qrData.restaurant.address}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isApproved && (
                <button
                  type="button"
                  onClick={() => setOrdersOpen(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <Receipt className="h-3.5 w-3.5 text-primary" />
                  <span>Orders ({placedOrdersCount})</span>
                </button>
              )}
              {cartSummary.totalItems > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCartStep('CART');
                    setCartOpen(true);
                  }}
                  className="hidden min-h-[36px] items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-white sm:inline-flex"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span className="tabular-nums">
                    {cartSummary.totalItems} • {formatInrFromPaise(cartSummary.subtotalPaise)}
                  </span>
                </button>
              )}
              <span className="inline-flex min-h-[36px] max-w-[150px] items-center truncate rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold tracking-wide text-white shadow-sm">
                {formatTableDisplayName(qrData.table.tableNumber)}
              </span>
            </div>
          </div>

          {/* Session Join / Checkout Status Strip */}
          <div className="mt-3">
            {isTenantOrderingBlocked || isQrOrderingDisabled ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-900">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  {isQrOrderingDisabled
                    ? 'Menu preview only • Digital QR ordering is paused at this outlet.'
                    : 'Menu preview only • New table ordering is temporarily paused at this restaurant.'}
                </span>
              </div>
            ) : isSessionCheckoutLocked ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-slate-900 shadow-sm">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800 ring-1 ring-amber-200/80">
                    <Lock className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {sessionState?.sessionStatus === DiningSessionStatus.SETTLED
                        ? 'Payment Settled • Thank you for dining with us!'
                        : 'Checkout Locked (Bill Requested) • Ordering paused for billing'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOrdersOpen(true)}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
                >
                  <Receipt className="h-3.5 w-3.5 text-primary" />
                  View Bill
                </button>
              </div>
            ) : guestAuth && isPendingApproval ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900">
                <span className="inline-flex items-center gap-2 font-medium">
                  <Clock className="h-4 w-4 shrink-0 animate-pulse text-amber-700" />
                  Waiting for waiter approval on your phone...
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearGuestAuth(token!);
                    setGuestAuth(null);
                    setJoinModalOpen(true);
                  }}
                  className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-900 transition hover:bg-amber-100"
                >
                  Enter Code
                </button>
              </div>
            ) : guestAuth && isApproved ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-xs text-emerald-900">
                <span className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    Seated ({guestAuth.displayLabel}) • Running Total:{' '}
                    <strong className="font-bold tabular-nums">
                      {formatInrFromPaise(sessionState?.runningTotalPaise ?? 0)}
                    </strong>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setOrdersOpen(true)}
                  className="shrink-0 rounded-lg border border-emerald-300 bg-white px-3 py-1 font-semibold text-emerald-800 transition hover:bg-emerald-100"
                >
                  Track Orders
                </button>
              </div>
            ) : !requiresJoinBeforeOrder ? (
              <div
                data-testid="qr-frictionless-banner"
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-xs text-emerald-900"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  {formatTableDisplayName(qrData.table.tableNumber)} Ready • Order directly from
                  your phone
                </span>
              </div>
            ) : !qrData.sessionPolicy.hasActiveSession ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/90 px-3.5 py-2.5 text-xs text-slate-700">
                <span>
                  Browse menu freely. Ask your waiter to open{' '}
                  {formatTableDisplayName(qrData.table.tableNumber)} to order.
                </span>
                <button
                  type="button"
                  onClick={() => fetchQrAndMenu()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-primary transition hover:bg-slate-50"
                >
                  <RefreshCw className="h-3 w-3" /> Check
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs text-slate-900">
                <span className="font-medium">
                  {formatTableDisplayName(qrData.table.tableNumber)} is open!{' '}
                  {qrData.sessionPolicy.tablePinEnabled &&
                  !qrData.sessionPolicy.requireWaiterApproval
                    ? 'Enter the 4-digit table code to order.'
                    : 'Join with table code or waiter approval.'}
                </span>
                <button
                  type="button"
                  data-testid="qr-open-join-btn"
                  onClick={() => setJoinModalOpen(true)}
                  className="shrink-0 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90"
                >
                  Join Table
                </button>
              </div>
            )}
          </div>

          {/* Search & Dietary Filters */}
          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-md sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                data-testid="qr-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dishes, starters, breads..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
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
                  data-testid={`qr-filter-${opt.id.toLowerCase()}`}
                  onClick={() => setDietaryFilter(opt.id)}
                  className={`min-h-[36px] shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    dietaryFilter === opt.id
                      ? opt.id === 'VEG'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm'
                        : opt.id === 'NON_VEG'
                          ? 'border-rose-600 bg-rose-50 text-rose-800 shadow-sm'
                          : opt.id === 'EGG'
                            ? 'border-amber-600 bg-amber-50 text-amber-800 shadow-sm'
                            : 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category Navigation Chips: wrap cleanly on tablet/desktop, smooth hidden-scrollbar rail on mobile */}
          {qrData.categories.length > 1 && (
            <nav
              aria-label="Menu categories"
              className="no-scrollbar mt-3 flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible"
            >
              <button
                type="button"
                onClick={() => setActiveCategoryId('ALL')}
                className={`min-h-[34px] shrink-0 rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                  activeCategoryId === 'ALL'
                    ? 'border-primary bg-primary text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                All Categories
              </button>
              {qrData.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategoryId(cat.id)}
                  className={`min-h-[34px] shrink-0 rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                    activeCategoryId === cat.id
                      ? 'border-primary bg-primary text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>

      {/* Flash Banner */}
      {banner && (
        <div className="mx-auto max-w-6xl px-4 pt-3.5 sm:px-6">
          <div
            className={`flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs font-medium shadow-sm ${
              banner.type === 'error'
                ? 'border border-rose-200 bg-rose-50 text-rose-800'
                : banner.type === 'success'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-primary/25 bg-primary/10 text-primary'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setBanner(null)}
              className="shrink-0 rounded-md p-0.5 opacity-80 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Menu Catalog */}
      <div className="mx-auto max-w-6xl space-y-8 px-4 pt-6 sm:px-6">
        {qrData.categories.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
            Menu items are being updated. Please check back shortly.
          </div>
        ) : filteredCategories.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-900">
              No dishes match your current search or filter
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try a different dish name or reset your dietary and category filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDietaryFilter('ALL');
                setActiveCategoryId('ALL');
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          filteredCategories.map((category) => (
            <section key={category.id}>
              <div className="mb-3.5 flex items-center justify-between border-b border-slate-200/80 pb-2">
                <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  {category.name}
                </h2>
                <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                  {category.filteredItems.length} item
                  {category.filteredItems.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:gap-4">
                {category.filteredItems.map((item) => {
                  const qtyInCart = cartQtyByItemId.get(item.id) ?? 0;
                  return (
                    <article
                      key={item.id}
                      className={`flex h-full justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow ${
                        !item.inStock ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 shrink-0">
                              <DietaryBadge type={item.dietaryType} />
                            </span>
                            <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-slate-900">
                              {item.name}
                            </h3>
                          </div>

                          {item.description && (
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500">
                              {item.description}
                            </p>
                          )}

                          {item.modifierGroups.length > 0 && (
                            <p className="mt-2 inline-flex max-w-full items-center gap-1 truncate text-[11px] font-medium text-primary">
                              <Sparkles className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                Customizable ({item.modifierGroups.map((g) => g.name).join(', ')})
                              </span>
                            </p>
                          )}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2 pt-1">
                          <p className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatInrFromPaise(item.basePricePaise)}
                          </p>
                          {item.prepTimeMinutes && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              <Clock className="h-3 w-3" />~{item.prepTimeMinutes} min
                            </span>
                          )}
                          {item.taxMode === 'INCLUSIVE' && (
                            <span className="text-[11px] text-slate-500">Incl. GST</span>
                          )}
                          {qtyInCart > 0 && !isOrderingDisabled && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary tabular-nums">
                              {qtyInCart} in cart
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end justify-between gap-2.5">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            onClick={() =>
                              item.inStock && !isOrderingDisabled && setCustomizingItem(item)
                            }
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className={`h-20 w-20 rounded-xl border border-slate-200/90 object-cover sm:h-24 sm:w-24 ${
                              item.inStock && !isOrderingDisabled ? 'cursor-pointer' : ''
                            }`}
                          />
                        ) : (
                          <div className="hidden sm:block" />
                        )}

                        {item.inStock ? (
                          <button
                            type="button"
                            disabled={isOrderingDisabled}
                            title={
                              isSessionCheckoutLocked
                                ? 'Ordering paused while bill is requested'
                                : isTenantOrderingBlocked || isQrOrderingDisabled
                                  ? 'Ordering is currently paused'
                                  : undefined
                            }
                            data-testid={`qr-add-item-${item.id}`}
                            onClick={() => handleQuickOrCustomAdd(item)}
                            className="inline-flex min-h-[38px] min-w-[96px] items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary/5 px-3.5 py-1.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                          >
                            {isSessionCheckoutLocked ? (
                              <Lock className="h-3 w-3 shrink-0" />
                            ) : (
                              <Plus className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{item.modifierGroups.length > 0 ? 'Customize' : 'Add'}</span>
                          </button>
                        ) : (
                          <span className="inline-flex min-h-[34px] items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
                            Out of Stock
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}

        <footer className="mt-12 mb-20 flex flex-col items-center border-t border-slate-200/80 pt-8 text-center text-xs text-slate-400">
          <BrandLogo
            variant="light-background"
            className="mb-1.5 h-8 w-auto max-w-[140px] object-contain opacity-90"
            alt="ORDINO — Powered by AutoNex Technologies"
          />
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
            Powered by AutoNex Technologies
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            The Complete Restaurant Operating Platform &bull; Every Order. Every Operation. One
            Platform.
          </p>
          <div className="mt-2 flex items-center justify-center gap-3 text-[11px] text-slate-500">
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              Privacy Policy
            </Link>
            <span>•</span>
            <Link
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              Terms of Service
            </Link>
          </div>
        </footer>
      </div>

      {/* Persistent Bottom Cart / Active Orders Bar */}
      {(cartSummary.totalItems > 0 || placedOrdersCount > 0) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur sm:px-6">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            {cartSummary.totalItems > 0 ? (
              <button
                type="button"
                data-testid="qr-cart-bar-btn"
                onClick={() => {
                  setCartStep('CART');
                  setCartOpen(true);
                }}
                className="flex min-h-[44px] flex-1 items-center justify-between rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90"
              >
                <span className="inline-flex items-center gap-2 tabular-nums">
                  <ShoppingBag className="h-4 w-4 shrink-0" />
                  {cartSummary.totalItems} item{cartSummary.totalItems > 1 ? 's' : ''} •{' '}
                  {formatInrFromPaise(cartSummary.subtotalPaise)}
                </span>
                <span className="shrink-0">View Cart →</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setOrdersOpen(true)}
                className="flex min-h-[44px] flex-1 items-center justify-between rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2">
                  <ChefHat className="h-4 w-4 shrink-0 text-primary" />
                  {placedOrdersCount} Order Round{placedOrdersCount > 1 ? 's' : ''} Active
                </span>
                <span className="shrink-0 tabular-nums">
                  Running Bill: {formatInrFromPaise(sessionState?.runningTotalPaise ?? 0)}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Item Modifiers & Notes Modal */}
      {customizingItem && (
        <MenuItemCustomizerModal
          item={customizingItem}
          onClose={() => setCustomizingItem(null)}
          onConfirm={handleConfirmCustomItem}
        />
      )}

      {/* Join Table Session Modal */}
      {joinModalOpen && (
        <div
          data-testid="qr-join-modal"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Join {formatTableDisplayName(qrData.table.tableNumber)}
              </h2>
              <button type="button" onClick={() => setJoinModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {qrData.sessionPolicy.requireWaiterApproval
                ? 'Enter the 4-digit table code shared by your waiter to start ordering right away, or request waiter approval.'
                : 'Enter the 4-digit table join code shared by your waiter to unlock ordering on this table.'}
            </p>

            <form onSubmit={(e) => handleJoinSession('CODE', e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600">
                  Your Name (optional)
                </label>
                <input
                  value={guestLabelInput}
                  onChange={(e) => setGuestLabelInput(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. Rohan"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600">
                  4-Digit Table Join Code
                </label>
                <input
                  data-testid="qr-join-code-input"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  pattern="\d{4,6}"
                  inputMode="numeric"
                  placeholder="Ask your waiter (e.g. 4829)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-bold tracking-widest"
                />
              </div>

              <button
                type="submit"
                data-testid="qr-join-code-submit"
                disabled={joining || joinCodeInput.trim().length < 4}
                className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
              >
                {joining ? 'Verifying...' : 'Join with Code'}
              </button>
            </form>

            {qrData.sessionPolicy.requireWaiterApproval && (
              <div className="mt-3 border-t border-slate-100 pt-3 text-center">
                <button
                  type="button"
                  data-testid="qr-request-waiter-approval-btn"
                  disabled={joining}
                  onClick={() => handleJoinSession('APPROVAL')}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Don&apos;t have the code? Ask waiter to approve this phone
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Slide-Up Cart Drawer + Explicit Order Review Step */}
      {cartOpen && (
        <div
          data-testid="qr-cart-drawer"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {cartStep === 'REVIEW'
                    ? `Review & Confirm Order`
                    : `Your Cart (${formatTableDisplayName(qrData.table.tableNumber)})`}
                </h2>
                {cartStep === 'REVIEW' && (
                  <p className="text-xs text-slate-500">
                    {qrData.restaurant.outletName} •{' '}
                    {formatTableDisplayName(qrData.table.tableNumber)} • {cartSummary.totalItems}{' '}
                    item{cartSummary.totalItems > 1 ? 's' : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close cart"
                onClick={() => {
                  setCartOpen(false);
                  setCartStep('CART');
                }}
              >
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            {cartSummary.hasPriceUpdates && (
              <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                Some menu prices were updated since you added items — totals reflect live menu
                prices.
              </div>
            )}

            {cartStep === 'CART' ? (
              <>
                <div className="mt-4 divide-y divide-slate-100">
                  {cart.map((line) => (
                    <div key={line.lineKey} className="flex items-start justify-between gap-3 py-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <DietaryBadge type={line.dietaryType} />
                          <span className="text-sm font-semibold text-slate-900">
                            {line.itemName}
                          </span>
                        </div>
                        {line.modifiers.length > 0 && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {line.modifiers.map((m) => m.optionName).join(', ')}
                          </p>
                        )}
                        {line.prepNotes && (
                          <p className="mt-0.5 text-xs italic text-slate-500">
                            Note: {line.prepNotes}
                          </p>
                        )}
                        {line.priceChanged && line.previousUnitPricePaise !== undefined && (
                          <p className="mt-0.5 text-[11px] font-medium text-amber-700">
                            Price updated: {formatInrFromPaise(line.previousUnitPricePaise)} →{' '}
                            {formatInrFromPaise(line.unitPricePaise)}
                          </p>
                        )}
                        {line.outOfStock && (
                          <p className="mt-1 text-xs font-semibold text-rose-600">
                            Item unavailable — remove to proceed
                          </p>
                        )}
                        <p className="mt-1 text-xs font-bold text-slate-700">
                          {formatInrFromPaise(line.unitPricePaise * line.quantity)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="inline-flex items-center rounded-lg border border-slate-300">
                          <button
                            type="button"
                            aria-label={`Decrease ${line.itemName}`}
                            onClick={() =>
                              updateCart(
                                updateCartLineQuantity(cart, line.lineKey, line.quantity - 1),
                              )
                            }
                            className="p-2 text-slate-600 hover:bg-slate-100"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold">{line.quantity}</span>
                          <button
                            type="button"
                            aria-label={`Increase ${line.itemName}`}
                            onClick={() =>
                              updateCart(
                                updateCartLineQuantity(cart, line.lineKey, line.quantity + 1),
                              )
                            }
                            className="p-2 text-slate-600 hover:bg-slate-100"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${line.itemName}`}
                          onClick={() => updateCart(updateCartLineQuantity(cart, line.lineKey, 0))}
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3">
                  <input
                    data-testid="qr-order-notes-input"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    maxLength={250}
                    placeholder="Order note for kitchen (optional, e.g. Jain, less spicy)..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div>
                    <p className="text-xs text-slate-500">Estimated Subtotal</p>
                    <p className="text-lg font-extrabold text-slate-900">
                      {formatInrFromPaise(cartSummary.subtotalPaise)}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="qr-review-order-btn"
                    disabled={
                      isSessionCheckoutLocked ||
                      isTenantOrderingBlocked ||
                      isQrOrderingDisabled ||
                      cart.length === 0 ||
                      cartSummary.hasStockIssues ||
                      Boolean(guestAuth && sessionState && !isApproved)
                    }
                    onClick={() => {
                      if (requiresJoinBeforeOrder && !guestAuth) {
                        setCartOpen(false);
                        setCartStep('CART');
                        setJoinModalOpen(true);
                        return;
                      }
                      setCartStep('REVIEW');
                    }}
                    className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-40"
                  >
                    {isSessionCheckoutLocked
                      ? 'Checkout Locked'
                      : requiresJoinBeforeOrder && !guestAuth
                        ? 'Join Table to Order'
                        : guestAuth && sessionState && !isApproved
                          ? 'Awaiting Waiter Approval'
                          : 'Review Order →'}
                  </button>
                </div>
              </>
            ) : (
              <div data-testid="qr-review-screen" className="mt-4 space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>{formatTableDisplayName(qrData.table.tableNumber)}</span>
                    <span>{placedOrdersCount > 0 ? 'Add-On Round' : 'First Order'}</span>
                  </div>
                  <ul className="divide-y divide-slate-200/70 text-sm">
                    {cart.map((line) => (
                      <li
                        key={line.lineKey}
                        className="flex items-start justify-between gap-3 py-2"
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <DietaryBadge type={line.dietaryType} />
                            <span className="font-semibold text-slate-900">
                              {line.quantity} × {line.itemName}
                            </span>
                          </div>
                          {line.modifiers.length > 0 && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {line.modifiers.map((m) => m.optionName).join(', ')}
                            </p>
                          )}
                          {line.prepNotes && (
                            <p className="mt-0.5 text-xs italic text-slate-500">
                              Note: {line.prepNotes}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 font-bold text-slate-900">
                          {formatInrFromPaise(line.unitPricePaise * line.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {orderNotes.trim() && (
                    <div className="mt-2 border-t border-slate-200/70 pt-2 text-xs text-slate-600">
                      <span className="font-semibold">Kitchen Note:</span> {orderNotes.trim()}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-3">
                  <span className="text-xs font-medium text-slate-700">
                    Server-Verified Subtotal (excl. applicable GST)
                  </span>
                  <span className="text-lg font-extrabold text-slate-900">
                    {formatInrFromPaise(cartSummary.subtotalPaise)}
                  </span>
                </div>

                <p className="text-center text-xs text-slate-500">
                  Please confirm your items above. Once confirmed, this order is sent directly to
                  the kitchen.
                </p>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={submittingOrder}
                    data-testid="qr-back-to-cart-btn"
                    onClick={() => setCartStep('CART')}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    ← Edit Cart
                  </button>
                  <button
                    type="button"
                    data-testid="qr-confirm-submit-btn"
                    disabled={
                      submittingOrder ||
                      isSessionCheckoutLocked ||
                      isTenantOrderingBlocked ||
                      isQrOrderingDisabled ||
                      cart.length === 0 ||
                      cartSummary.hasStockIssues
                    }
                    onClick={handlePlaceOrder}
                    className="flex-1 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-40"
                  >
                    {submittingOrder
                      ? 'Sending to Kitchen...'
                      : placedOrdersCount > 0
                        ? 'Confirm & Send Add-On Order'
                        : 'Confirm & Send to Kitchen'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dedicated Order Placed Confirmation Modal */}
      {placedOrderSummary && (
        <div
          data-testid="qr-order-placed-card"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl">
            {(() => {
              const liveOrder =
                sessionState?.orders.find((o) => o.id === placedOrderSummary.order.id) ??
                placedOrderSummary.order;
              const statusMeta = KITCHEN_STATUS_STYLE[liveOrder.kitchenStatus] ?? {
                label: liveOrder.kitchenStatus,
                className: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
              };
              return (
                <>
                  <div className="flex flex-col items-center text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                      <CheckCircle2 className="h-7 w-7" />
                    </div>
                    <h2 className="mt-3 text-lg font-extrabold text-slate-900">
                      Order Sent to Kitchen!
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      {formatTableDisplayName(qrData.table.tableNumber)} • KOT #
                      {liveOrder.kotNumber} • Round {liveOrder.roundNumber}
                      {liveOrder.isAddOn ? ' (Add-On)' : ''}
                    </p>
                    <span
                      data-testid="qr-placed-kitchen-status"
                      className={`mt-2 rounded-full px-3 py-1 text-xs font-bold ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                    {placedOrderSummary.idempotentReplay && (
                      <p className="mt-1.5 text-[11px] font-medium text-emerald-700">
                        Recovered existing order safely — no duplicate KOT created.
                      </p>
                    )}
                  </div>

                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                    <ul className="divide-y divide-slate-200/70">
                      {liveOrder.items.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2 py-2">
                          <div>
                            <span className="font-semibold text-slate-900">
                              {item.quantity} × {item.itemNameSnapshot}
                            </span>
                            {item.modifiersSnapshotJson?.length > 0 && (
                              <span className="block text-[11px] text-slate-500">
                                {item.modifiersSnapshotJson.map((m) => m.optionName).join(', ')}
                              </span>
                            )}
                            {item.prepNotes && (
                              <span className="block text-[11px] italic text-slate-500">
                                Note: {item.prepNotes}
                              </span>
                            )}
                          </div>
                          <span className="font-bold text-slate-900">
                            {formatInrFromPaise(item.lineTotalPaise)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
                      <span>Order Total</span>
                      <span>{formatInrFromPaise(liveOrder.subtotalPaise)}</span>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      data-testid="qr-order-more-btn"
                      onClick={() => setPlacedOrderSummary(null)}
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
                    >
                      Order More Items
                    </button>
                    <button
                      type="button"
                      data-testid="qr-view-orders-btn"
                      onClick={() => {
                        setPlacedOrderSummary(null);
                        setOrdersOpen(true);
                      }}
                      className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90"
                    >
                      Track Orders &amp; Bill
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Session Orders & Status Polling Modal */}
      {ordersOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {formatTableDisplayName(qrData.table.tableNumber)} Orders
                </h2>
                <p className="text-xs text-slate-500">
                  Auto-refreshing kitchen status • Running total{' '}
                  {formatInrFromPaise(sessionState?.runningTotalPaise ?? 0)}
                </p>
              </div>
              <button type="button" onClick={() => setOrdersOpen(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {!sessionState?.orders.length ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No orders placed yet for this table.
                </p>
              ) : (
                sessionState.orders.map((order) => {
                  const statusMeta = KITCHEN_STATUS_STYLE[order.kitchenStatus] ?? {
                    label: order.kitchenStatus,
                    className: 'bg-slate-100 text-slate-700',
                  };
                  return (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase text-slate-900">
                            Round {order.roundNumber}
                            {order.isAddOn ? ' (Add-On)' : ''} • KOT #{order.kotNumber}
                          </span>
                          <p className="text-[11px] text-slate-500">
                            {new Date(order.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <ul className="mt-3 space-y-1.5 border-t border-slate-200/70 pt-2.5 text-xs">
                        {order.items.map((item) => {
                          const cancelledLine = item.status === 'CANCELLED' || item.quantity === 0;
                          return (
                            <li
                              key={item.id}
                              className={`flex items-start justify-between gap-2 ${
                                cancelledLine ? 'text-slate-400 line-through' : ''
                              }`}
                            >
                              <div>
                                <span
                                  className={`font-semibold ${
                                    cancelledLine ? 'text-slate-400' : 'text-slate-900'
                                  }`}
                                >
                                  {item.quantity} × {item.itemNameSnapshot}
                                  {cancelledLine ? ' (Cancelled)' : ''}
                                </span>
                                {item.modifiersSnapshotJson?.length > 0 && (
                                  <span className="block text-[11px] text-slate-500">
                                    {item.modifiersSnapshotJson.map((m) => m.optionName).join(', ')}
                                  </span>
                                )}
                              </div>
                              <span
                                className={`font-semibold ${
                                  cancelledLine ? 'text-slate-400' : 'text-slate-800'
                                }`}
                              >
                                {formatInrFromPaise(item.lineTotalPaise)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>

                      <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5">
                        <span className="text-xs font-bold text-slate-900">
                          Round Total: {formatInrFromPaise(order.subtotalPaise)}
                        </span>
                        {!isSessionCheckoutLocked && (
                          <button
                            type="button"
                            onClick={() => handleRepeatOrderIntoCart(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-primary bg-card px-2.5 py-1 text-xs font-semibold text-primary transition hover:bg-primary/10"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Repeat Items
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {customerBill ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-900 p-4 text-xs text-slate-200">
                <div className="mb-2 flex items-center justify-between border-b border-slate-700 pb-2">
                  <span className="font-mono font-bold text-white">{customerBill.billNumber}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      customerBill.status === BillStatus.PAID
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : customerBill.status === BillStatus.PARTIALLY_PAID
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {customerBill.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Items Subtotal</span>
                  <span className="font-semibold text-white">
                    {formatInrFromPaise(customerBill.subtotalPaise)}
                  </span>
                </div>
                {customerBill.discountPaise > 0 && (
                  <div className="mt-1 flex items-center justify-between text-emerald-300">
                    <span>
                      Discount
                      {customerBill.discountReason ? ` (${customerBill.discountReason})` : ''}
                    </span>
                    <span>-{formatInrFromPaise(customerBill.discountPaise)}</span>
                  </div>
                )}
                {customerBill.taxMode !== TaxMode.NONE && (
                  <>
                    <div className="mt-1 flex items-center justify-between text-slate-400">
                      <span>
                        CGST ({customerBill.gstRateBps / 200}%
                        {customerBill.taxMode === TaxMode.INCLUSIVE ? ' Incl.' : ''})
                      </span>
                      <span>{formatInrFromPaise(customerBill.cgstPaise)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-slate-400">
                      <span>SGST ({customerBill.gstRateBps / 200}%)</span>
                      <span>{formatInrFromPaise(customerBill.sgstPaise)}</span>
                    </div>
                  </>
                )}
                {customerBill.roundOffPaise !== 0 && (
                  <div className="mt-1 flex items-center justify-between text-slate-400">
                    <span>Round Off</span>
                    <span>
                      {customerBill.roundOffPaise > 0 ? '+' : ''}
                      {formatInrFromPaise(customerBill.roundOffPaise)}
                    </span>
                  </div>
                )}
                <div className="mt-2.5 flex items-center justify-between border-t border-slate-700 pt-2.5 text-sm font-extrabold text-white">
                  <span>Final Bill Total</span>
                  <span>{formatInrFromPaise(customerBill.totalPaise)}</span>
                </div>
                {customerBill.netPaidPaise > 0 && (
                  <div className="mt-1 flex items-center justify-between text-emerald-300">
                    <span>Paid So Far</span>
                    <span>{formatInrFromPaise(customerBill.netPaidPaise)}</span>
                  </div>
                )}
                <div className="mt-1 flex items-center justify-between text-sm font-bold text-amber-300">
                  <span>Balance Due</span>
                  <span>{formatInrFromPaise(customerBill.duePaise)}</span>
                </div>
              </div>
            ) : (
              sessionState?.balance &&
              sessionState.balance.activeOrdersCount > 0 && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-900 p-4 text-xs text-slate-200">
                  <div className="flex items-center justify-between">
                    <span>Items Subtotal ({sessionState.balance.activeOrdersCount} rounds)</span>
                    <span className="font-semibold text-white">
                      {formatInrFromPaise(sessionState.balance.subtotalPaise)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-slate-400">
                    <span>Est. CGST ({sessionState.balance.gstRateBps / 200}%)</span>
                    <span>{formatInrFromPaise(sessionState.balance.cgstPaise)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-slate-400">
                    <span>Est. SGST ({sessionState.balance.gstRateBps / 200}%)</span>
                    <span>{formatInrFromPaise(sessionState.balance.sgstPaise)}</span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-700 pt-2.5 text-sm font-extrabold text-white">
                    <span>Estimated Payable Total</span>
                    <span>{formatInrFromPaise(sessionState.balance.estimatedTotalPaise)}</span>
                  </div>
                </div>
              )
            )}

            {/* Customer Dining Experience Feedback */}
            {customerBill && customerBill.status === BillStatus.PAID && !feedbackSubmitted && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-slate-900">
                <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                  <Star className="h-4 w-4 fill-amber-500 text-amber-500" />
                  Rate Your Dining Experience
                </div>
                <p className="mt-1 text-slate-600">
                  How was your food and dining today? Your feedback helps us serve you better!
                </p>

                <form onSubmit={handleSubmitFeedback} className="mt-3 space-y-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Overall Rating
                    </label>
                    <div className="flex gap-1.5 text-amber-500">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setFeedbackForm({ ...feedbackForm, overallRating: star })}
                          className="p-1 focus:outline-none"
                        >
                          <Star
                            className={`h-6 w-6 ${
                              star <= feedbackForm.overallRating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="font-medium text-[11px] text-slate-600">Food (1-5)</label>
                      <select
                        value={feedbackForm.foodRating}
                        onChange={(e) =>
                          setFeedbackForm({ ...feedbackForm, foodRating: Number(e.target.value) })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1 text-xs"
                      >
                        {[5, 4, 3, 2, 1].map((r) => (
                          <option key={r} value={r}>
                            {r}★
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-medium text-[11px] text-slate-600">
                        Service (1-5)
                      </label>
                      <select
                        value={feedbackForm.serviceRating}
                        onChange={(e) =>
                          setFeedbackForm({
                            ...feedbackForm,
                            serviceRating: Number(e.target.value),
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1 text-xs"
                      >
                        {[5, 4, 3, 2, 1].map((r) => (
                          <option key={r} value={r}>
                            {r}★
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-medium text-[11px] text-slate-600">
                        Ambience (1-5)
                      </label>
                      <select
                        value={feedbackForm.ambienceRating}
                        onChange={(e) =>
                          setFeedbackForm({
                            ...feedbackForm,
                            ambienceRating: Number(e.target.value),
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1 text-xs"
                      >
                        {[5, 4, 3, 2, 1].map((r) => (
                          <option key={r} value={r}>
                            {r}★
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <input
                      type="text"
                      placeholder="Comments or compliments (optional)"
                      value={feedbackForm.comments}
                      onChange={(e) =>
                        setFeedbackForm({ ...feedbackForm, comments: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full rounded-lg bg-amber-600 py-2 text-xs font-bold text-white hover:bg-amber-700"
                  >
                    Submit Dining Review
                  </button>
                </form>
              </div>
            )}

            {/* Online Razorpay Payment Box when Customer Bill has Balance Due */}
            {onlinePayOrder && customerBill && customerBill.duePaise > 0 && (
              <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold">
                    Online Checkout • {formatInrFromPaise(onlinePayOrder.amountPaise)}
                  </p>
                  <span className="rounded bg-sky-200/70 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                    UPI / Card Gateway
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-sky-700">
                  Order: {onlinePayOrder.isMock ? 'DEMO SIMULATION' : onlinePayOrder.gatewayOrderId}
                </p>
                {onlinePayOrder.isMock && onlinePayOrder.mockCheckoutHint ? (
                  <div className="mt-3 space-y-2">
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                      <div className="flex items-center gap-1 font-bold text-amber-950">
                        <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
                        DEMO — NOT A REAL TRANSACTION
                      </div>
                      <p className="mt-0.5 text-[10px] text-amber-800">
                        Simulated gateway environment for demonstration. No real bank accounts or
                        funds are charged.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={processingPayment}
                        onClick={handleCompleteMockOnlinePayment}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Simulate Demo Approval (NOT REAL MONEY)
                      </button>
                      <button
                        type="button"
                        disabled={processingPayment}
                        onClick={handleSimulateFailedPayment}
                        className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        Simulate Fail
                      </button>
                    </div>
                  </div>
                ) : (
                  onlinePayOrder.qrPayloadUrl && (
                    <a
                      href={onlinePayOrder.qrPayloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Open UPI / Razorpay App
                    </a>
                  )
                )}
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              {!isSessionCheckoutLocked && (
                <button
                  type="button"
                  onClick={() => setOrdersOpen(false)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
                >
                  Order More Items
                </button>
              )}

              {!isSessionCheckoutLocked ? (
                <button
                  type="button"
                  disabled={
                    requestingBill ||
                    (sessionState?.balance?.activeOrdersCount ?? placedOrdersCount) === 0
                  }
                  onClick={handleRequestBill}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-40"
                >
                  <Receipt className="h-4 w-4" />
                  {requestingBill ? 'Generating Final Bill...' : 'Request Bill'}
                </button>
              ) : !customerBill ? (
                <button
                  type="button"
                  disabled={requestingBill}
                  onClick={handleRequestBill}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-purple-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-purple-800 disabled:opacity-40"
                >
                  <Receipt className="h-4 w-4" />
                  {requestingBill ? 'Loading Bill...' : 'View Finalized Bill'}
                </button>
              ) : customerBill.duePaise > 0 && customerBill.status !== BillStatus.VOID ? (
                !onlinePayOrder && (
                  <button
                    type="button"
                    disabled={processingPayment}
                    onClick={handleInitiateOnlinePayment}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                  >
                    <CreditCard className="h-4 w-4" />
                    {processingPayment
                      ? 'Preparing Gateway...'
                      : `Pay Online ${formatInrFromPaise(customerBill.duePaise)}`}
                  </button>
                )
              ) : (
                <a
                  href={`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/receipt.pdf?guestToken=${encodeURIComponent(guestAuth?.guestToken ?? '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" />
                  Download GST Receipt (PDF)
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
