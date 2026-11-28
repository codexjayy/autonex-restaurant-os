import {
  BillAuditEntryDto,
  BillItemGstDto,
  BillLineDto,
  BillStatus,
  BillSummaryDto,
  BillingAnalyticsDto,
  BillingPeriodBucketDto,
  calculateDrawerExpectedCash,
  calculateDrawerVariance,
  formatInrFromPaise,
  CashDrawerSessionSummaryDto,
  CashDrawerStatus,
  CashMovementSummaryDto,
  CashMovementType,
  DietaryType,
  DiningSessionStatus,
  GuestJoinStatus,
  KdsBoardPayload,
  KdsTicketPayload,
  KitchenStation,
  KitchenStatus,
  OrderSource,
  PaymentAttemptDto,
  PaymentMethod,
  PaymentStatus,
  PlanDto,
  PlatformOverviewDto,
  RefundDto,
  RestaurantUsageTelemetryDto,
  SelectionType,
  SessionBalanceSummary,
  SessionLifecycleStage,
  SubscriptionBillingCycle,
  SubscriptionInvoiceDto,
  SubscriptionInvoiceStatus,
  SubscriptionStatus,
  SubscriptionSummaryDto,
  SupportCaseCategory,
  SupportCaseDto,
  SupportCaseNoteDto,
  SupportCasePriority,
  SupportCaseStatus,
  TaxMode,
  TenantStatus,
  ZReportSummaryDto,
  InventoryUnit,
  StockMovementType,
  StockTransferStatus,
  StockDeductionStatus,
  LoyaltyTransactionType,
  CouponDiscountType,
  CouponApplicableType,
  maskIndianPhone,
  normalizeIndianPhone,
  ServiceRequestType,
  ServiceRequestStatus,
  SERVICE_REQUEST_CATALOG,
  SERVICE_REQUEST_STATUS_CONFIG,
  getServiceRequestTypeLabel,
  mapKitchenStatusToCustomerLabel,
  mapServiceRequestStatusToCustomerLabel,
  I18N_TRANSLATIONS,
  getTranslation,
  resolveLocalizedText,
  FINANCIAL_DEFINITIONS,
  calculateGrossSalesPaise,
  calculateNetSalesPaise,
  calculateAverageOrderValuePaise,
} from '@autonex/shared';
import type { SupportedLanguage, TranslationDictionary } from '@autonex/shared';
import type {
  ServiceRequestDto,
  CreateServiceRequestDto,
  UpdateServiceRequestStatusDto,
} from '@autonex/types';
import type {
  InventoryCategoryDto,
  InventoryItemDto,
  OutletStockSummaryDto,
  StockMovementSummaryDto,
  StockTransferSummaryDto,
  StockTransferItemSummaryDto,
  InventoryDashboardOverviewDto,
  RecipeDto,
  RecipeSummaryDto,
  RecipeItemDto,
  RecipeHistoryDto,
  OrderConsumptionPreviewItemDto,
  OrderConsumptionPreviewDto,
  OrderStockDeductionSummaryDto,
  RecipeDashboardOverviewDto,
  CustomerProfileDto,
  CustomerLoyaltyLedgerDto,
  LoyaltyProgramConfigDto,
  CouponDto,
  CustomerFeedbackDto,
  CustomerDashboardMetricsDto,
  OwnerOverviewReportDto,
  SalesReportDto,
  DailySalesRowDto,
  OutletSalesRowDto,
  OrderTypeSalesRowDto,
  PaymentMethodSalesRowDto,
  ItemPerformanceReportDto,
  ItemSalesRowDto,
  CategorySalesRowDto,
  HourlyReportDto,
  HourlyBucketDto,
  CashDrawerReconciliationReportDto,
  GstTaxReportDto,
  GstRateWiseSummaryDto,
  DiscountsRefundsReportDto,
  ReportPeriodDto,
  ReportDatePreset,
} from '@autonex/types';

export type {
  CustomerProfileDto,
  CustomerLoyaltyLedgerDto,
  LoyaltyProgramConfigDto,
  CouponDto,
  CustomerFeedbackDto,
  CustomerDashboardMetricsDto,
  OwnerOverviewReportDto,
  SalesReportDto,
  DailySalesRowDto,
  OutletSalesRowDto,
  OrderTypeSalesRowDto,
  PaymentMethodSalesRowDto,
  ItemPerformanceReportDto,
  ItemSalesRowDto,
  CategorySalesRowDto,
  HourlyReportDto,
  HourlyBucketDto,
  CashDrawerReconciliationReportDto,
  GstTaxReportDto,
  GstRateWiseSummaryDto,
  DiscountsRefundsReportDto,
  ReportPeriodDto,
  ReportDatePreset,
};

export {
  BillStatus,
  calculateDrawerExpectedCash,
  calculateDrawerVariance,
  formatInrFromPaise,
  CashDrawerStatus,
  CashMovementType,
  PaymentMethod,
  PaymentStatus,
  SubscriptionBillingCycle,
  SubscriptionInvoiceStatus,
  SubscriptionStatus,
  SupportCaseCategory,
  SupportCasePriority,
  SupportCaseStatus,
  TaxMode,
  TenantStatus,
  InventoryUnit,
  StockMovementType,
  StockTransferStatus,
  StockDeductionStatus,
  LoyaltyTransactionType,
  CouponDiscountType,
  CouponApplicableType,
  maskIndianPhone,
  normalizeIndianPhone,
  ServiceRequestType,
  ServiceRequestStatus,
  SERVICE_REQUEST_CATALOG,
  SERVICE_REQUEST_STATUS_CONFIG,
  getServiceRequestTypeLabel,
  mapKitchenStatusToCustomerLabel,
  mapServiceRequestStatusToCustomerLabel,
  I18N_TRANSLATIONS,
  getTranslation,
  resolveLocalizedText,
  FINANCIAL_DEFINITIONS,
  calculateGrossSalesPaise,
  calculateNetSalesPaise,
  calculateAverageOrderValuePaise,
};
export type {
  ServiceRequestDto,
  CreateServiceRequestDto,
  UpdateServiceRequestStatusDto,
  SupportedLanguage,
  TranslationDictionary,
  BillAuditEntryDto,
  BillItemGstDto,
  BillLineDto,
  BillSummaryDto,
  BillingAnalyticsDto,
  BillingPeriodBucketDto,
  CashDrawerSessionSummaryDto,
  CashMovementSummaryDto,
  PaymentAttemptDto,
  PlanDto,
  PlatformOverviewDto,
  RefundDto,
  RestaurantUsageTelemetryDto,
  SubscriptionInvoiceDto,
  SubscriptionSummaryDto,
  SupportCaseDto,
  SupportCaseNoteDto,
  ZReportSummaryDto,
  InventoryCategoryDto,
  InventoryItemDto,
  OutletStockSummaryDto,
  StockMovementSummaryDto,
  StockTransferSummaryDto,
  StockTransferItemSummaryDto,
  InventoryDashboardOverviewDto,
  RecipeDto,
  RecipeSummaryDto,
  RecipeItemDto,
  RecipeHistoryDto,
  OrderConsumptionPreviewItemDto,
  OrderConsumptionPreviewDto,
  OrderStockDeductionSummaryDto,
  RecipeDashboardOverviewDto,
};

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') || 'http://localhost:4000/api/v1';

export const WS_BASE_URL = API_BASE_URL.replace(/\/api\/v1$/, '');

const STORAGE_KEY = 'autonex_auth_session';
const SUPER_ADMIN_STORAGE_KEY = 'autonex_super_admin_session';
const WORKSPACE_SYNC_CHANNEL = 'autonex_workspace_sync';
const WORKSPACE_SYNC_STORAGE_KEY = 'autonex_workspace_sync_ts';

export type SessionScope = 'tenant' | 'super-admin';

function resolveSessionScope(scopeOrPath?: SessionScope | string): SessionScope {
  if (scopeOrExplicitIsScope(scopeOrPath)) return scopeOrPath;
  if (typeof scopeOrPath === 'string') {
    if (scopeOrPath.startsWith('/admin') || scopeOrPath.startsWith('/auth/super-admin')) {
      return 'super-admin';
    }
    return 'tenant';
  }
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/super-admin')) {
    return 'super-admin';
  }
  return 'tenant';
}

function scopeOrExplicitIsScope(v: unknown): v is SessionScope {
  return v === 'tenant' || v === 'super-admin';
}

export interface AuthSession {
  accessToken: string;
  user: {
    id: string;
    name: string;
    email?: string | null;
    phone: string;
    role: string;
    isSuperAdmin?: boolean;
    requiresPasswordChange?: boolean;
    tenantId?: string;
    outletId?: string;
    tenantStatus?: string;
  };
  tenant?: {
    id: string;
    name: string;
    slug: string;
    status: TenantStatus;
  };
  outlet?: {
    id: string;
    name: string;
    timezone: string;
  };
}

export interface OnboardingChecklistResponse {
  tenantStatus: TenantStatus;
  steps: {
    profileComplete: boolean;
    adminApproved: boolean;
    staffAdded: boolean;
    menuConfigured: boolean;
    tablesConfigured: boolean;
    qrGenerated: boolean;
  };
  counts?: {
    staffCount: number;
    menuItemsCount: number;
    tablesCount: number;
    activeQrCount: number;
  };
  goLiveReady: boolean;
}

export interface ModifierOptionDto {
  id: string;
  name: string;
  priceDeltaPaise: number;
  inStock: boolean;
  isDefault: boolean;
  sortOrder: number;
  translationsJson?: Record<string, unknown> | null;
}

export interface ModifierGroupDto {
  id: string;
  name: string;
  selectionType: SelectionType;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  sortOrder: number;
  translationsJson?: Record<string, unknown> | null;
  options: ModifierOptionDto[];
}

export interface MenuItemDto {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  dietaryType: DietaryType;
  kitchenStation?: KitchenStation;
  basePricePaise: number;
  originalPricePaise?: number | null;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  gstRateBps: number | null;
  taxMode: TaxMode | null;
  inStock: boolean;
  isActive: boolean;
  isBestseller?: boolean;
  isChefSpecial?: boolean;
  isRecommended?: boolean;
  isTodaySpecial?: boolean;
  allergens?: string | null;
  sortOrder: number;
  translationsJson?: Record<string, unknown> | null;
  modifierGroups: ModifierGroupDto[];
}

export interface MenuCategoryDto {
  id: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  translationsJson?: Record<string, unknown> | null;
  menuItems: MenuItemDto[];
}

export interface TableDto {
  id: string;
  tableNumber: string;
  label: string | null;
  floorSection: string | null;
  capacity: number;
  status: string;
  isActive: boolean;
  assignedWaiter?: {
    id: string;
    name: string;
    phone?: string | null;
  } | null;
  activeQr: {
    id: string;
    qrVersion: number;
    qrUrl: string;
    createdAt: string;
  } | null;
}

export interface PublicQrResponse {
  restaurant: {
    id?: string;
    name: string;
    outletName: string;
    address: string | null;
    logoUrl: string | null;
    contactPhone?: string | null;
    coverImageUrl?: string | null;
    description?: string | null;
    openingHours?: string | null;
    isPureVeg?: boolean;
    themeColor?: string | null;
    socialLinks?: Record<string, string> | null;
  };
  table: {
    id: string;
    tableNumber: string;
    label: string | null;
    qrVersion: number;
  };
  tenantStatus?: TenantStatus;
  orderingBlocked?: boolean;
  sessionPolicy: {
    sessionCreatedOnScan: boolean;
    hasActiveSession: boolean;
    activeSessionStatus: DiningSessionStatus | null;
    requireWaiterApproval: boolean;
    tablePinEnabled: boolean;
    orderingBlocked?: boolean;
    qrOrderingEnabled?: boolean;
    serviceRequestsEnabled?: boolean;
    defaultLanguage?: string;
  };
  categories: Array<{
    id: string;
    name: string;
    description?: string | null;
    sortOrder: number;
    translationsJson?: Record<string, unknown> | null;
    menuItems: PublicMenuItemDto[];
  }>;
}

export type PublicMenuItemDto = Omit<MenuItemDto, 'categoryId' | 'isActive'>;

export interface ModifierSnapshotItem {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDeltaPaise: number;
}

export interface OrderItemSnapshotDto {
  id: string;
  menuItemId: string;
  itemNameSnapshot: string;
  dietaryTypeSnapshot: DietaryType;
  basePricePaiseSnapshot: number;
  modifiersSnapshotJson: ModifierSnapshotItem[];
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  prepNotes: string | null;
  status: string;
}

export interface OrderDto {
  id: string;
  sessionId: string;
  roundNumber: number;
  kotNumber: number;
  isAddOn: boolean;
  source: OrderSource;
  kitchenStatus: KitchenStatus;
  subtotalPaise: number;
  notes: string | null;
  createdAt: string;
  items: OrderItemSnapshotDto[];
}

export interface JoinSessionResponse {
  guestToken: string;
  guestId: string;
  displayLabel: string;
  status: GuestJoinStatus;
  sessionId: string;
  tableNumber: string;
}

export interface ActiveBillBriefDto {
  id: string;
  billNumber: string;
  status: BillStatus | string;
  subtotalPaise: number;
  discountPaise: number;
  taxMode: TaxMode | string;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  paidPaise: number;
  refundedPaise: number;
  netPaidPaise: number;
  duePaise: number;
}

export interface RazorpayOrderResponse {
  attemptId: string;
  billId?: string;
  gatewayOrderId: string | null;
  keyId?: string;
  amountPaise: number;
  currency: 'INR';
  qrPayloadUrl: string | null;
  isMock: boolean;
  mockCheckoutHint?: {
    razorpayOrderId: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  };
  idempotentReplay: boolean;
}

export interface VerifyPaymentResponse {
  attempt: PaymentAttemptDto;
  idempotentReplay: boolean;
  lateWebhookOverpayment: boolean;
}

export interface ReconcileResultDto {
  scanned: number;
  capturedCount: number;
  failedCount: number;
  stillPendingCount: number;
}

export interface CustomerSessionStateResponse {
  hasActiveSession: boolean;
  sessionId?: string;
  lifecycleStage?: SessionLifecycleStage;
  sessionStatus: DiningSessionStatus | null;
  billRequestedAt?: string | null;
  settledAt?: string | null;
  guestStatus: GuestJoinStatus | null;
  displayLabel?: string;
  orders: OrderDto[];
  runningTotalPaise: number;
  balance?: SessionBalanceSummary;
  activeBill?: ActiveBillBriefDto | null;
}

export interface RequestBillResponse {
  id: string;
  tableId: string;
  status: DiningSessionStatus;
  lifecycleStage: SessionLifecycleStage;
  billRequestedAt: string | null;
  balance: SessionBalanceSummary;
  alreadyLocked: boolean;
}

export interface PlaceOrderResponse {
  order: OrderDto;
  idempotentReplay: boolean;
}

export type KdsBoardResponse = KdsBoardPayload;

export interface KdsAcknowledgeResponse {
  order: KdsTicketPayload;
  alreadyAcknowledged: boolean;
}

export interface KdsTransitionResponse {
  order: KdsTicketPayload;
  idempotentReplay: boolean;
}

export interface FloorSessionTableDto {
  id: string;
  tableNumber: string;
  label: string | null;
  floorSection?: string | null;
  capacity: number;
  tableStatus: string;
  assignedWaiter?: {
    id: string;
    name: string;
    phone?: string | null;
  } | null;
  lifecycleStage?: SessionLifecycleStage;
  activeSession: {
    id: string;
    status: DiningSessionStatus;
    lifecycleStage?: SessionLifecycleStage;
    joinCode: string | null;
    joinCodeExpiresAt?: string | null;
    openedAt: string;
    billRequestedAt?: string | null;
    settledAt?: string | null;
    runningTotalPaise: number;
    balance?: SessionBalanceSummary | null;
    activeBill?: ActiveBillBriefDto | null;
    readyToServeCount?: number;
    unackedCount?: number;
    pendingGuestsCount: number;
    guests: Array<{
      id: string;
      displayLabel: string | null;
      status: GuestJoinStatus;
      joinedAt: string;
      approvedAt: string | null;
    }>;
    orders: OrderDto[];
  } | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function getStoredSession(scope?: SessionScope): AuthSession | null {
  if (typeof window === 'undefined') return null;
  const resolved = resolveSessionScope(scope);
  const storageKey = resolved === 'super-admin' ? SUPER_ADMIN_STORAGE_KEY : STORAGE_KEY;
  const raw = window.localStorage.getItem(storageKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AuthSession;
    // Heal legacy mixed storage: never return a tenant-less Super Admin token for tenant dashboard calls
    if (resolved === 'tenant' && parsed?.user?.isSuperAdmin && !parsed.user?.tenantId) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredSession(session: AuthSession, scope?: SessionScope): void {
  if (typeof window === 'undefined') return;
  const resolved =
    scope ??
    (session.user?.isSuperAdmin && !session.user?.tenantId ? 'super-admin' : resolveSessionScope());
  const storageKey = resolved === 'super-admin' ? SUPER_ADMIN_STORAGE_KEY : STORAGE_KEY;
  window.localStorage.setItem(storageKey, JSON.stringify(session));
}

export function clearStoredSession(scope?: SessionScope): void {
  if (typeof window === 'undefined') return;
  const resolved = resolveSessionScope(scope);
  const storageKey = resolved === 'super-admin' ? SUPER_ADMIN_STORAGE_KEY : STORAGE_KEY;
  window.localStorage.removeItem(storageKey);
}

export async function ensureFreshAccessToken(scope?: SessionScope): Promise<string | null> {
  return tryRefreshAccessToken(scope);
}

function decodeJwtClaims(token: string): {
  sub?: string;
  role?: string;
  isSuperAdmin?: boolean;
  tenantId?: string | null;
  outletId?: string | null;
  tenantStatus?: TenantStatus;
} | null {
  try {
    const segment = token.split('.')[1];
    if (!segment || typeof atob !== 'function') return null;
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) as {
      sub?: string;
      role?: string;
      isSuperAdmin?: boolean;
      tenantId?: string | null;
      outletId?: string | null;
      tenantStatus?: TenantStatus;
    };
  } catch {
    return null;
  }
}

const inFlightRefresh: Partial<Record<SessionScope, Promise<string | null>>> = {};

async function tryRefreshAccessToken(scope?: SessionScope): Promise<string | null> {
  const resolved = resolveSessionScope(scope);
  const existingPromise = inFlightRefresh[resolved];
  if (existingPromise) {
    return existingPromise;
  }

  const refreshTask = (async (): Promise<string | null> => {
    try {
      const csrfCookieName = resolved === 'super-admin' ? 'anx_sa_csrf' : 'anx_csrf';
      const refreshEndpoint =
        resolved === 'super-admin' ? '/auth/super-admin/refresh' : '/auth/refresh';
      const csrfToken = readCookie(csrfCookieName);
      if (!csrfToken) return null;
      const res = await fetch(`${API_BASE_URL}${refreshEndpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { accessToken?: string };
      if (!data.accessToken) return null;
      const claims = decodeJwtClaims(data.accessToken);
      if (resolved === 'tenant' && (!claims?.tenantId || claims?.isSuperAdmin)) {
        clearStoredSession('tenant');
        return null;
      }
      const current = getStoredSession(resolved);
      if (current) {
        setStoredSession(
          {
            ...current,
            accessToken: data.accessToken,
            user: {
              ...current.user,
              ...(claims?.role ? { role: claims.role } : {}),
              ...(claims?.isSuperAdmin !== undefined ? { isSuperAdmin: claims.isSuperAdmin } : {}),
              ...(claims?.tenantId ? { tenantId: claims.tenantId } : {}),
              ...(claims?.outletId ? { outletId: claims.outletId } : {}),
              ...(claims?.tenantStatus ? { tenantStatus: claims.tenantStatus } : {}),
            },
            ...(claims?.tenantStatus && current.tenant
              ? {
                  tenant: {
                    ...current.tenant,
                    status: claims.tenantStatus,
                  },
                }
              : {}),
          },
          resolved,
        );
      } else if (claims?.sub && claims?.role) {
        setStoredSession(
          {
            accessToken: data.accessToken,
            user: {
              id: claims.sub,
              name: claims.isSuperAdmin ? 'Super Admin' : 'User',
              phone: '',
              role: claims.role,
              isSuperAdmin: claims.isSuperAdmin === true,
              ...(claims.tenantId ? { tenantId: claims.tenantId } : {}),
              ...(claims.outletId ? { outletId: claims.outletId } : {}),
              ...(claims.tenantStatus ? { tenantStatus: claims.tenantStatus } : {}),
            },
          },
          resolved,
        );
      }
      return data.accessToken;
    } catch {
      return null;
    } finally {
      delete inFlightRefresh[resolved];
    }
  })();

  inFlightRefresh[resolved] = refreshTask;
  return refreshTask;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = true, headers, ...rest } = options;
  const scope = resolveSessionScope(path);
  const session = auth ? getStoredSession(scope) : null;

  const buildHeaders = (token?: string): HeadersInit => {
    const isFormData = typeof FormData !== 'undefined' && rest.body instanceof FormData;
    const csrfCookieName = scope === 'super-admin' ? 'anx_sa_csrf' : 'anx_csrf';
    const csrfToken = readCookie(csrfCookieName);
    const activeOutletId =
      scope === 'tenant' ? session?.user?.outletId || session?.outlet?.id : undefined;

    return {
      ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(activeOutletId ? { 'x-outlet-id': activeOutletId } : {}),
      ...(headers ?? {}),
    };
  };

  const performFetch = async (token?: string): Promise<Response> => {
    try {
      return await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        credentials: 'include',
        headers: buildHeaders(token),
      });
    } catch {
      throw new ApiError(
        `Cannot reach AutoNex API at ${API_BASE_URL}. Ensure the backend server and PostgreSQL are running.`,
        0,
        'NETWORK_ERROR',
      );
    }
  };

  let res = await performFetch(session?.accessToken);

  if (auth && res.status === 401) {
    const nextToken = await tryRefreshAccessToken(scope);
    if (nextToken) {
      res = await performFetch(nextToken);
    } else {
      clearStoredSession(scope);
    }
  }

  if (!res.ok) {
    let errBody: { message?: string; code?: string; details?: unknown } = {};
    try {
      errBody = (await res.json()) as { message?: string; code?: string; details?: unknown };
    } catch {
      errBody = {};
    }
    const rawDetail =
      Array.isArray(errBody.details) && errBody.details.length > 0 ? errBody.details[0] : null;
    const firstDetail =
      typeof rawDetail === 'string'
        ? rawDetail
        : rawDetail &&
            typeof rawDetail === 'object' &&
            'message' in rawDetail &&
            typeof (rawDetail as { message?: unknown }).message === 'string'
          ? (rawDetail as { message: string }).message
          : null;
    const baseMessage = errBody.message || `Request failed (${res.status})`;
    const message =
      firstDetail && firstDetail !== baseMessage ? `${baseMessage}: ${firstDetail}` : baseMessage;
    throw new ApiError(message, res.status, errBody.code, errBody.details);
  }

  return (await res.json()) as T;
}

export async function downloadProtectedPdf(path: string, fallbackFilename: string): Promise<void> {
  const scope = resolveSessionScope(path);
  const session = getStoredSession(scope);
  const activeOutletId =
    scope === 'tenant' ? session?.user?.outletId || session?.outlet?.id : undefined;

  const buildPdfHeaders = (token?: string): HeadersInit => ({
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(activeOutletId ? { 'x-outlet-id': activeOutletId } : {}),
  });

  let res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildPdfHeaders(session?.accessToken),
  });

  if (res.status === 401) {
    const nextToken = await tryRefreshAccessToken(scope);
    if (nextToken) {
      res = await fetch(`${API_BASE_URL}${path}`, {
        method: 'GET',
        credentials: 'include',
        headers: buildPdfHeaders(nextToken),
      });
    }
  }

  if (!res.ok) {
    throw new ApiError(`Failed to generate PDF (${res.status})`, res.status);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(url);
}

export interface TenantSettingsRecord {
  id: string;
  tenantId: string;
  currency: string;
  locale: string;
  defaultTimezone: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
}

export interface TenantCurrentDto {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  approvedAt: string | null;
  outletCount?: number;
  settings?: TenantSettingsRecord | null;
}

export interface OutletSettingsRecord {
  id: string;
  tenantId: string;
  outletId: string;
  taxMode: 'EXCLUSIVE' | 'INCLUSIVE' | 'NONE';
  gstRateBps: number;
  roundOffEnabled: boolean;
  requireWaiterApproval: boolean;
  tablePinEnabled: boolean;
  kdsLanguage: string;
  receiptFooter: string | null;
  qrOrderingEnabled?: boolean;
  serviceRequestsEnabled?: boolean;
  defaultLanguage?: string;
  coverImageUrl?: string | null;
  description?: string | null;
  openingHours?: string | null;
  isPureVeg?: boolean;
  themeColor?: string | null;
  socialLinksJson?: Record<string, string> | null;
}

export interface OutletRecordDto {
  id: string;
  tenantId: string;
  name: string;
  contactPhone: string;
  address: string | null;
  logoUrl: string | null;
  timezone: string;
  gstin: string | null;
  gstRateBps: number;
  taxMode: 'EXCLUSIVE' | 'INCLUSIVE' | 'NONE';
  roundOffEnabled: boolean;
  requireWaiterApproval: boolean;
  tablePinEnabled: boolean;
  isActive: boolean;
  settings?: OutletSettingsRecord | null;
}

export interface UserMeProfileDto {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  isSuperAdmin: boolean;
  requiresPasswordChange?: boolean;
  mfaEnabled: boolean;
  tenantId?: string;
  outletId?: string;
  membershipId?: string;
  role: string;
  tenantStatus?: string;
  permissions: string[];
  memberships: Array<{
    membershipId: string;
    tenantId: string;
    tenantName: string;
    tenantStatus: string;
    outletId: string;
    outletName: string;
    role: string;
  }>;
}

export interface RoleMatrixDto {
  id?: string;
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
}

export interface InvitationRecordDto {
  id: string;
  tenantId: string;
  outletId: string;
  email: string | null;
  phone: string;
  name: string;
  role: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AuthSessionRecordDto {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  isActive: boolean;
}

export function getUsersMe() {
  return apiRequest<UserMeProfileDto>('/users/me');
}

export async function updateUsersMe(payload: { name?: string; email?: string }) {
  const res = await apiRequest<UserMeProfileDto>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  notifyWorkspaceUpdated();
  return res;
}

function notifyWorkspaceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('autonex:workspace-updated'));
  }
}

export function broadcastWorkspaceSync(tenantId?: string): void {
  notifyWorkspaceUpdated();
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      WORKSPACE_SYNC_STORAGE_KEY,
      JSON.stringify({ ts: Date.now(), tenantId: tenantId ?? null }),
    );
  } catch {
    // Ignore storage quota issues
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(WORKSPACE_SYNC_CHANNEL);
      ch.postMessage({ type: 'WORKSPACE_SYNC', tenantId: tenantId ?? null, ts: Date.now() });
      ch.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

export function subscribeWorkspaceSync(onSync: (tenantId?: string | null) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleLocalEvent = () => onSync(undefined);
  const handleStorageEvent = (e: StorageEvent) => {
    if (e.key === WORKSPACE_SYNC_STORAGE_KEY && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue) as { tenantId?: string | null };
        onSync(parsed.tenantId);
      } catch {
        onSync(undefined);
      }
    }
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') onSync(undefined);
  };
  const handleFocus = () => onSync(undefined);

  window.addEventListener('autonex:workspace-updated', handleLocalEvent);
  window.addEventListener('storage', handleStorageEvent);
  window.addEventListener('focus', handleFocus);
  document.addEventListener('visibilitychange', handleVisibility);

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(WORKSPACE_SYNC_CHANNEL);
      channel.onmessage = (ev: MessageEvent<{ tenantId?: string | null }>) => {
        onSync(ev.data?.tenantId);
      };
    } catch {
      channel = null;
    }
  }

  return () => {
    window.removeEventListener('autonex:workspace-updated', handleLocalEvent);
    window.removeEventListener('storage', handleStorageEvent);
    window.removeEventListener('focus', handleFocus);
    document.removeEventListener('visibilitychange', handleVisibility);
    channel?.close();
  };
}

export function getCurrentTenant() {
  return apiRequest<TenantCurrentDto>('/tenants/current');
}

export async function updateCurrentTenant(payload: {
  name?: string;
  currency?: string;
  locale?: string;
  defaultTimezone?: string;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
}) {
  const res = await apiRequest<TenantCurrentDto>('/tenants/current', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  notifyWorkspaceUpdated();
  return res;
}

export function listOutlets() {
  return apiRequest<OutletRecordDto[]>('/outlets');
}

export async function createOutlet(payload: {
  name: string;
  contactPhone: string;
  address?: string;
  timezone?: string;
  gstin?: string;
  gstRateBps?: number;
  taxMode?: 'EXCLUSIVE' | 'INCLUSIVE' | 'NONE';
  roundOffEnabled?: boolean;
  requireWaiterApproval?: boolean;
  tablePinEnabled?: boolean;
  kdsLanguage?: 'en' | 'gu' | 'hi';
  receiptFooter?: string;
}) {
  const res = await apiRequest<OutletRecordDto>('/outlets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  notifyWorkspaceUpdated();
  return res;
}

export async function updateOutlet(
  outletId: string,
  payload: Partial<{
    name: string;
    contactPhone: string;
    address: string;
    logoUrl: string | null;
    timezone: string;
    gstin: string;
    gstRateBps: number;
    taxMode: 'EXCLUSIVE' | 'INCLUSIVE' | 'NONE';
    roundOffEnabled: boolean;
    requireWaiterApproval: boolean;
    tablePinEnabled: boolean;
    isActive: boolean;
    kdsLanguage: 'en' | 'gu' | 'hi';
    receiptFooter: string;
    coverImageUrl?: string | null;
    description?: string | null;
    openingHours?: string | null;
    isPureVeg?: boolean;
    themeColor?: string | null;
    socialLinksJson?: Record<string, string> | null;
  }>,
) {
  const res = await apiRequest<OutletRecordDto>(`/outlets/${outletId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  notifyWorkspaceUpdated();
  return res;
}

export async function softDeleteOutlet(outletId: string) {
  const res = await apiRequest<{ id: string; deletedAt: string }>(`/outlets/${outletId}`, {
    method: 'DELETE',
  });
  notifyWorkspaceUpdated();
  return res;
}

export async function switchOutlet(outletId: string) {
  const res = await apiRequest<{
    accessToken: string;
    refreshToken: string;
    outlet: { id: string; name: string; timezone: string };
    role: string;
    permissions: string[];
  }>('/auth/switch-outlet', {
    method: 'POST',
    body: JSON.stringify({ outletId }),
  });

  const current = getStoredSession('tenant');
  if (current) {
    setStoredSession(
      {
        ...current,
        accessToken: res.accessToken,
        outlet: res.outlet,
        user: {
          ...current.user,
          outletId: res.outlet.id,
          role: res.role,
        },
      },
      'tenant',
    );
  }
  notifyWorkspaceUpdated();
  broadcastWorkspaceSync();
  return res;
}

export function listRoles() {
  return apiRequest<RoleMatrixDto[]>('/roles');
}

export function listInvitations() {
  return apiRequest<InvitationRecordDto[]>('/auth/invitations');
}

export function createInvitation(payload: {
  outletId?: string;
  name: string;
  phone: string;
  email?: string;
  role: string;
}) {
  return apiRequest<{ invitation: InvitationRecordDto; inviteToken: string }>('/auth/invitations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeInvitation(invitationId: string) {
  return apiRequest<{ id: string; status: string; revokedAt: string }>(
    `/auth/invitations/${invitationId}/revoke`,
    { method: 'POST' },
  );
}

export function listAuthSessions() {
  return apiRequest<AuthSessionRecordDto[]>('/auth/sessions');
}

export function revokeAuthSession(sessionId: string) {
  return apiRequest<{ id: string; revokedAt: string }>(`/auth/sessions/${sessionId}/revoke`, {
    method: 'POST',
  });
}

export async function logoutSession(scope?: SessionScope): Promise<void> {
  const resolved = resolveSessionScope(scope);
  const endpoint = resolved === 'super-admin' ? '/auth/super-admin/logout' : '/auth/logout';
  try {
    await apiRequest<{ ok: boolean }>(endpoint, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  } catch {
    // Clear client session even if token was already expired/revoked
  } finally {
    clearStoredSession(resolved);
  }
}

export function getBillingAnalytics() {
  return apiRequest<BillingAnalyticsDto>('/billing/analytics');
}

export function getBillAuditLogs(billId: string) {
  return apiRequest<BillAuditEntryDto[]>(`/billing/bills/${billId}/audit`);
}

export function generateSessionBill(
  sessionId: string,
  payload: {
    discountPaise?: number;
    discountPercentBps?: number;
    discountReason?: string;
    refresh?: boolean;
    customerId?: string;
    couponCode?: string;
    redeemLoyaltyPoints?: number;
  } = {},
) {
  return apiRequest<{ bill: BillSummaryDto; alreadyExisted: boolean }>(
    `/billing/sessions/${sessionId}/bill`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function applyBillDiscount(
  billId: string,
  payload: {
    discountPaise?: number;
    discountPercentBps?: number;
    reason: string;
  },
) {
  return apiRequest<BillSummaryDto>(`/billing/bills/${billId}/discount`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reopenDiningSession(sessionId: string) {
  return apiRequest<{ status: string }>(`/sessions/${sessionId}/reopen`, {
    method: 'POST',
  });
}

export function modifySessionOrderItems(
  sessionId: string,
  orderId: string,
  payload: {
    items: Array<{ orderItemId: string; quantity: number }>;
    reason?: string;
  },
) {
  return apiRequest<{ order: OrderDto; cancelledWholeOrder: boolean }>(
    `/sessions/${sessionId}/orders/${orderId}/items`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
}

export interface AdminRestaurantOwnerSummary {
  id: string;
  name: string;
  email: string | null;
  phone: string;
}

export interface AdminOutletSummary {
  id: string;
  name: string;
  contactPhone: string;
  address: string;
  gstin?: string | null;
  gstRateBps?: number;
  taxMode?: string;
  timezone: string;
  isActive: boolean;
  requireWaiterApproval?: boolean;
  tablePinEnabled?: boolean;
}

export interface AdminRestaurantRow {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  approvedAt: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  suspendedAt?: string | null;
  suspensionReason?: string | null;
  pendingSuspensionAfterService?: boolean;
  createdAt: string;
  owner?: AdminRestaurantOwnerSummary | null;
  revenueTotalPaise?: number;
  activeOpenSessionsCount?: number;
  outlets: AdminOutletSummary[];
  subscription?: {
    id: string;
    status: SubscriptionStatus;
    billingCycle: SubscriptionBillingCycle;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    plan: PlanDto;
  } | null;
  _count: {
    memberships: number;
    diningSessions: number;
    orders: number;
    supportCases: number;
  };
}

export interface AdminRestaurantDetail extends AdminRestaurantRow {
  approvedByUser?: { id: string; name: string; email: string | null } | null;
  rejectedByUser?: { id: string; name: string; email: string | null } | null;
  memberships: Array<{
    id: string;
    role: string;
    isActive: boolean;
    createdAt: string;
    user: AdminRestaurantOwnerSummary;
  }>;
  telemetry: RestaurantUsageTelemetryDto | null;
  subscriptionInvoices: SubscriptionInvoiceDto[];
  supportCases: SupportCaseDto[];
  auditLogs: Array<{
    id: string;
    action: string;
    actorRole: string;
    createdAt: string;
    afterJson?: unknown;
  }>;
}

export interface AdminOverviewResponse {
  overview: PlatformOverviewDto;
  restaurantsTelemetry: Array<{
    tenantId: string;
    tenantName: string;
    status: TenantStatus;
    planName: string | null;
    subscriptionStatus: SubscriptionStatus | null;
    telemetry: RestaurantUsageTelemetryDto;
  }>;
}

export interface AdminAuditLogEntry {
  id: string;
  tenantId: string;
  action: string;
  actorRole: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  afterJson?: unknown;
  tenant?: { id: string; name: string } | null;
  actorUser?: { id: string; name: string; email: string | null } | null;
}

export function getAdminPlatformOverview() {
  return apiRequest<AdminOverviewResponse>('/admin/analytics/overview');
}

export function listAdminRestaurants(status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<AdminRestaurantRow[]>(`/admin/restaurants${qs}`);
}

export function getAdminRestaurantDetail(tenantId: string) {
  return apiRequest<AdminRestaurantDetail>(`/admin/restaurants/${tenantId}`);
}

export function approveAdminRestaurant(
  tenantId: string,
  payload: { targetStatus?: 'ACTIVE' | 'TRIAL'; note?: string } = { targetStatus: 'ACTIVE' },
) {
  return apiRequest(`/admin/restaurants/${tenantId}/approve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function rejectAdminRestaurant(tenantId: string, reason: string) {
  return apiRequest(`/admin/restaurants/${tenantId}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function suspendAdminRestaurant(tenantId: string, reason: string) {
  return apiRequest(`/admin/restaurants/${tenantId}/suspend`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function reactivateAdminRestaurant(
  tenantId: string,
  payload: { targetStatus?: 'ACTIVE' | 'TRIAL' | 'GRACE'; reason?: string } = {},
) {
  return apiRequest(`/admin/restaurants/${tenantId}/reactivate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function offboardAdminRestaurant(tenantId: string, reason: string) {
  return apiRequest(`/admin/restaurants/${tenantId}/offboard`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export interface SuperAdminSetupStatus {
  initialized: boolean;
  requiresSetupToken: boolean;
}

export interface SuperAdminAuthResponse {
  accessToken: string;
  user: AuthSession['user'];
}

export function getSuperAdminSetupStatus() {
  return apiRequest<SuperAdminSetupStatus>('/auth/super-admin/setup-status', {
    auth: false,
  });
}

export function setupInitialSuperAdmin(payload: {
  name: string;
  email: string;
  phone: string;
  password: string;
  setupToken?: string;
}) {
  return apiRequest<SuperAdminAuthResponse>('/auth/super-admin/setup', {
    method: 'POST',
    auth: false,
    body: JSON.stringify(payload),
  });
}

export function superAdminLogin(payload: { identifier: string; password: string }) {
  return apiRequest<SuperAdminAuthResponse>('/auth/super-admin/login', {
    method: 'POST',
    auth: false,
    body: JSON.stringify(payload),
  });
}

export function requestSuperAdminPasswordReset(identifier: string) {
  return apiRequest<{ ok: boolean; message: string }>('/auth/super-admin/forgot-password', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ identifier }),
  });
}

export function resetSuperAdminPassword(payload: { token: string; newPassword: string }) {
  return apiRequest<{ ok: boolean; message: string }>('/auth/super-admin/reset-password', {
    method: 'POST',
    auth: false,
    body: JSON.stringify(payload),
  });
}

export function getAdminMe() {
  return apiRequest<UserMeProfileDto>('/admin/me');
}

export function changeSuperAdminPassword(payload: {
  currentPassword: string;
  newPassword: string;
}) {
  return apiRequest<{ ok: boolean; message: string }>('/admin/security/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface WorkspaceOverviewResponse {
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: TenantStatus;
    createdAt: string;
    approvedAt: string | null;
    rejectedAt: string | null;
    rejectionReason: string | null;
    suspendedAt: string | null;
    suspensionReason: string | null;
    pendingSuspensionAfterService: boolean;
    settings: {
      currency?: string;
      locale?: string;
      defaultTimezone?: string;
    } | null;
  };
  activeOutlet: {
    id: string;
    name: string;
    contactPhone: string;
    address: string | null;
    gstin: string | null;
    gstRateBps: number;
    taxMode: string;
    timezone: string;
  };
  outletsCount: number;
  subscription: {
    id: string;
    status: SubscriptionStatus | string;
    billingCycle: SubscriptionBillingCycle | string;
    planName: string;
    planCode: string;
    startedAt: string;
    trialEndsAt: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    graceEndsAt: string | null;
    expiryDate: string | null;
    daysRemaining: number | null;
    maxOutlets: number;
    maxTables: number;
    maxStaff: number;
  } | null;
  metrics: {
    staffCount: number;
    pendingInvitationsCount: number;
    totalTables: number;
    availableTables: number;
    occupiedTables: number;
    reservedTables: number;
    activeQrCount: number;
    categoriesCount: number;
    menuItemsCount: number;
    ordersTodayCount: number;
    activeKitchenOrdersCount: number;
    revenueTodayPaise: number;
    sessionsTodayCount: number;
    activeSessionsCount: number;
  };
  checklist: {
    steps: {
      profileComplete: boolean;
      adminApproved: boolean;
      staffAdded: boolean;
      menuConfigured: boolean;
      tablesConfigured: boolean;
      qrGenerated: boolean;
    };
    completedCount: number;
    totalCount: number;
    progressPercent: number;
    goLiveReady: boolean;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actorRole: string;
    actorName: string;
    createdAt: string;
  }>;
}

export function getWorkspaceOverview() {
  return apiRequest<WorkspaceOverviewResponse>('/outlet/overview');
}

export interface AdminSubscriptionRow {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantStatus: TenantStatus;
  plan: PlanDto;
  status: SubscriptionStatus;
  billingCycle: SubscriptionBillingCycle;
  startedAt: string;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
  autoRenew: boolean;
}

export interface AdminPaymentsResponse {
  summary: {
    mrrPaise: number;
    totalSubscriptionRevenuePaise: number;
    pendingSubscriptionRevenuePaise: number;
    todayRestaurantRevenuePaise: number;
    last30DaysRestaurantRevenuePaise: number;
  };
  subscriptionInvoices: Array<
    SubscriptionInvoiceDto & {
      tenantId: string;
      tenantName: string;
      tenantStatus: TenantStatus;
    }
  >;
  restaurantRevenueBreakdown: Array<{
    tenantId: string;
    tenantName: string;
    status: TenantStatus;
    todayRevenuePaise: number;
    todayBillsCount: number;
    last30DaysRevenuePaise: number;
    last30DaysBillsCount: number;
  }>;
}

export interface AdminPlatformUserDto {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  isSuperAdmin: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  memberships: Array<{
    id: string;
    role: string;
    isActive: boolean;
    tenantId: string;
    tenantName: string;
    tenantStatus: TenantStatus;
    outletId: string;
    outletName: string;
  }>;
}

export interface PlatformSettingsDto {
  id: string;
  platformName: string;
  supportEmail: string;
  supportPhone: string;
  defaultTrialDays: number;
  defaultGraceDays: number;
  saasGstRateBps: number;
  autoApproveRegistrations: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  updatedByUserId: string | null;
  updatedAt: string;
}

export function listAdminSubscriptions() {
  return apiRequest<AdminSubscriptionRow[]>('/admin/subscriptions');
}

export function updateAdminPlan(planId: string, payload: Partial<PlanDto>) {
  return apiRequest<PlanDto>(`/admin/plans/${planId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function extendAdminTrial(tenantId: string, days: number, reason?: string) {
  return apiRequest(`/admin/restaurants/${tenantId}/trial/extend`, {
    method: 'POST',
    body: JSON.stringify({ days, ...(reason ? { reason } : {}) }),
  });
}

export function runAdminSubscriptionSweep() {
  return apiRequest<{ transitionedCount?: number }>('/admin/subscriptions/sweep', {
    method: 'POST',
  });
}

export function getAdminPayments() {
  return apiRequest<AdminPaymentsResponse>('/admin/payments');
}

export function markAdminInvoicePaid(
  invoiceId: string,
  payload: { paymentRef?: string; notes?: string } = {},
) {
  return apiRequest<SubscriptionInvoiceDto>(`/admin/payments/invoices/${invoiceId}/mark-paid`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listAdminUsers(params?: {
  scope?: 'all' | 'super_admins' | 'tenant_users';
  role?: string;
  search?: string;
}) {
  const sp = new URLSearchParams();
  if (params?.scope) sp.set('scope', params.scope);
  if (params?.role) sp.set('role', params.role);
  if (params?.search) sp.set('search', params.search);
  const qs = sp.toString();
  return apiRequest<AdminPlatformUserDto[]>(`/admin/users${qs ? `?${qs}` : ''}`);
}

export function createSuperAdminAccount(payload: {
  name: string;
  email: string;
  phone: string;
  password: string;
}) {
  return apiRequest<AdminPlatformUserDto>('/admin/users/super-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAdminUserStatus(
  userId: string,
  payload: { isActive: boolean; reason?: string },
) {
  return apiRequest(`/admin/users/${userId}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function getAdminPlatformSettings() {
  return apiRequest<PlatformSettingsDto>('/admin/settings');
}

export function updateAdminPlatformSettings(
  payload: Partial<
    Pick<
      PlatformSettingsDto,
      | 'platformName'
      | 'supportEmail'
      | 'supportPhone'
      | 'defaultTrialDays'
      | 'defaultGraceDays'
      | 'saasGstRateBps'
      | 'autoApproveRegistrations'
      | 'maintenanceMode'
      | 'maintenanceMessage'
    >
  >,
) {
  return apiRequest<PlatformSettingsDto>('/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export type PlatformRealtimeEventType =
  | 'restaurant.approved'
  | 'restaurant.rejected'
  | 'restaurant.suspended'
  | 'restaurant.reactivated'
  | 'outlet.created'
  | 'outlet.updated'
  | 'subscription.updated'
  | 'trial.updated'
  | 'menu.updated'
  | 'order.created'
  | 'order.updated'
  | 'payment.updated';

export interface PlatformRealtimeEvent {
  id: string;
  type: PlatformRealtimeEventType;
  tenantId: string;
  outletId?: string | null;
  timestamp: string;
  payload: Record<string, unknown>;
}

const REALTIME_EVENT_TYPES: PlatformRealtimeEventType[] = [
  'restaurant.approved',
  'restaurant.rejected',
  'restaurant.suspended',
  'restaurant.reactivated',
  'outlet.created',
  'outlet.updated',
  'subscription.updated',
  'trial.updated',
  'menu.updated',
  'order.created',
  'order.updated',
  'payment.updated',
];

export function subscribeRealtimeStream(
  scope: SessionScope,
  onEvent: (event: PlatformRealtimeEvent) => void,
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  let closed = false;
  let source: EventSource | null = null;
  let retryTimer: number | null = null;

  const connect = async (refreshFirst = false) => {
    if (closed) return;
    const token = refreshFirst
      ? await ensureFreshAccessToken(scope)
      : (getStoredSession(scope)?.accessToken ?? (await ensureFreshAccessToken(scope)));

    if (closed || !token) return;

    try {
      source?.close();
      const url = `${API_BASE_URL}/events/stream?token=${encodeURIComponent(token)}`;
      const es = new EventSource(url, { withCredentials: true });
      source = es;

      for (const eventType of REALTIME_EVENT_TYPES) {
        es.addEventListener(eventType, (evt) => {
          try {
            const parsed = JSON.parse((evt as MessageEvent<string>).data) as PlatformRealtimeEvent;
            onEvent(parsed);
            window.dispatchEvent(new CustomEvent('autonex:realtime', { detail: parsed }));
          } catch {
            // ignore malformed event payload
          }
        });
      }

      es.onerror = () => {
        es.close();
        source = null;
        if (!closed && retryTimer === null) {
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            void connect(true);
          }, 5000);
        }
      };
    } catch {
      if (!closed && retryTimer === null) {
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          void connect(true);
        }, 5000);
      }
    }
  };

  void connect(false);

  return () => {
    closed = true;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    source?.close();
    source = null;
  };
}

export async function getCurrentDrawerSession(): Promise<{
  active: boolean;
  session: CashDrawerSessionSummaryDto | null;
}> {
  return apiRequest<{ active: boolean; session: CashDrawerSessionSummaryDto | null }>(
    '/drawer/current',
  );
}

export async function openDrawerSession(params: {
  openingFloatPaise: number;
  notes?: string;
}): Promise<CashDrawerSessionSummaryDto> {
  return apiRequest<CashDrawerSessionSummaryDto>('/drawer/open', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function recordCashMovement(params: {
  movementType: 'ADDITION' | 'EXPENSE' | 'VENDOR_PAYOUT' | 'WITHDRAWAL';
  amountPaise: number;
  reason: string;
}): Promise<{
  movement: CashMovementSummaryDto;
  expectedCashPaise: number;
}> {
  return apiRequest<{ movement: CashMovementSummaryDto; expectedCashPaise: number }>(
    '/drawer/movement',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
  );
}

export async function closeDrawerSession(params: {
  closingActualPaise: number;
  notes?: string;
}): Promise<{
  session: CashDrawerSessionSummaryDto;
  zReport: ZReportSummaryDto;
}> {
  return apiRequest<{ session: CashDrawerSessionSummaryDto; zReport: ZReportSummaryDto }>(
    '/drawer/close',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
  );
}

export async function listZReports(params?: {
  businessDate?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: ZReportSummaryDto[]; total: number }> {
  const q = new URLSearchParams();
  if (params?.businessDate) q.set('businessDate', params.businessDate);
  if (params?.limit) q.set('limit', String(params.limit));
  if (params?.offset) q.set('offset', String(params.offset));
  const queryStr = q.toString() ? `?${q.toString()}` : '';
  return apiRequest<{ items: ZReportSummaryDto[]; total: number }>(`/drawer/z-reports${queryStr}`);
}

export async function getZReport(id: string): Promise<ZReportSummaryDto> {
  return apiRequest<ZReportSummaryDto>(`/drawer/z-reports/${id}`);
}

export async function listDrawerSessions(params?: {
  limit?: number;
  offset?: number;
}): Promise<{ items: CashDrawerSessionSummaryDto[]; total: number }> {
  const q = new URLSearchParams();
  if (params?.limit) q.set('limit', String(params.limit));
  if (params?.offset) q.set('offset', String(params.offset));
  const queryStr = q.toString() ? `?${q.toString()}` : '';
  return apiRequest<{ items: CashDrawerSessionSummaryDto[]; total: number }>(
    `/drawer/sessions${queryStr}`,
  );
}

export function getZReportPdfUrl(id: string): string {
  return `${API_BASE_URL}/drawer/z-reports/${id}/pdf`;
}

// ============================================================================
// INVENTORY & STOCK MANAGEMENT API (PHASE 8)
// ============================================================================

export async function getInventoryDashboard(): Promise<InventoryDashboardOverviewDto> {
  return apiRequest<InventoryDashboardOverviewDto>('/inventory/dashboard');
}

export async function listInventoryCategories(): Promise<InventoryCategoryDto[]> {
  return apiRequest<InventoryCategoryDto[]>('/inventory/categories');
}

export async function createInventoryCategory(params: {
  name: string;
  description?: string;
  displayOrder?: number;
}): Promise<InventoryCategoryDto> {
  return apiRequest<InventoryCategoryDto>('/inventory/categories', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function updateInventoryCategory(
  id: string,
  params: {
    name?: string;
    description?: string;
    displayOrder?: number;
  },
): Promise<InventoryCategoryDto> {
  return apiRequest<InventoryCategoryDto>(`/inventory/categories/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(params),
  });
}

export async function deleteInventoryCategory(id: string): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(`/inventory/categories/${id}`, {
    method: 'DELETE',
  });
}

export async function listInventoryItems(params?: {
  categoryId?: string;
  search?: string;
  status?: string;
  isActive?: boolean;
}): Promise<InventoryItemDto[]> {
  const q = new URLSearchParams();
  if (params?.categoryId) q.set('categoryId', params.categoryId);
  if (params?.search) q.set('search', params.search);
  if (params?.status) q.set('status', params.status);
  if (params?.isActive !== undefined) q.set('isActive', String(params.isActive));
  const queryStr = q.toString() ? `?${q.toString()}` : '';
  return apiRequest<InventoryItemDto[]>(`/inventory/items${queryStr}`);
}

export async function getInventoryItem(id: string): Promise<InventoryItemDto> {
  return apiRequest<InventoryItemDto>(`/inventory/items/${id}`);
}

export async function createInventoryItem(params: {
  name: string;
  categoryId?: string;
  sku?: string;
  barcode?: string;
  description?: string;
  unit: InventoryUnit;
  storageUnit?: InventoryUnit;
  conversionFactor?: number;
  defaultCostPaise?: number;
  minStockLevel?: number;
  reorderQuantity?: number;
  initialStock?: number;
  initialCostPaise?: number;
}): Promise<InventoryItemDto> {
  return apiRequest<InventoryItemDto>('/inventory/items', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function updateInventoryItem(
  id: string,
  params: {
    name?: string;
    categoryId?: string;
    sku?: string;
    barcode?: string;
    description?: string;
    unit?: InventoryUnit;
    storageUnit?: InventoryUnit;
    conversionFactor?: number;
    defaultCostPaise?: number;
    minStockLevel?: number;
    reorderQuantity?: number;
    isActive?: boolean;
  },
): Promise<InventoryItemDto> {
  return apiRequest<InventoryItemDto>(`/inventory/items/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(params),
  });
}

export async function deleteInventoryItem(id: string): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(`/inventory/items/${id}`, {
    method: 'DELETE',
  });
}

export async function receiveStock(params: {
  inventoryItemId: string;
  quantity: number;
  unit?: InventoryUnit;
  totalCostPaise: number;
  supplierInvoiceNumber?: string;
  batchNumber?: string;
  expiryDate?: string;
  notes?: string;
}): Promise<OutletStockSummaryDto> {
  return apiRequest<OutletStockSummaryDto>('/inventory/receive', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function adjustStock(params: {
  inventoryItemId: string;
  actualQuantity: number;
  reason: string;
  notes?: string;
}): Promise<OutletStockSummaryDto> {
  return apiRequest<OutletStockSummaryDto>('/inventory/adjust', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function recordWastage(params: {
  inventoryItemId: string;
  quantity: number;
  unit?: InventoryUnit;
  reason: string;
  notes?: string;
}): Promise<OutletStockSummaryDto> {
  return apiRequest<OutletStockSummaryDto>('/inventory/wastage', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function listStockTransfers(): Promise<StockTransferSummaryDto[]> {
  return apiRequest<StockTransferSummaryDto[]>('/inventory/transfers');
}

export async function createStockTransfer(params: {
  targetOutletId: string;
  notes?: string;
  items: Array<{
    inventoryItemId: string;
    quantity: number;
    unit?: InventoryUnit;
  }>;
}): Promise<StockTransferSummaryDto> {
  return apiRequest<StockTransferSummaryDto>('/inventory/transfers', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function completeStockTransfer(
  id: string,
  params?: {
    receivedItems?: Array<{
      transferItemId: string;
      receivedQuantity: number;
    }>;
    notes?: string;
  },
): Promise<StockTransferSummaryDto> {
  return apiRequest<StockTransferSummaryDto>(`/inventory/transfers/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify(params || {}),
  });
}

export async function cancelStockTransfer(
  id: string,
  params?: { reason?: string },
): Promise<StockTransferSummaryDto> {
  return apiRequest<StockTransferSummaryDto>(`/inventory/transfers/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(params || {}),
  });
}

export async function listStockMovements(params?: {
  inventoryItemId?: string;
  movementType?: StockMovementType;
  limit?: number;
  offset?: number;
}): Promise<{ items: StockMovementSummaryDto[]; total: number }> {
  const q = new URLSearchParams();
  if (params?.inventoryItemId) q.set('inventoryItemId', params.inventoryItemId);
  if (params?.movementType) q.set('movementType', params.movementType);
  if (params?.limit) q.set('limit', String(params.limit));
  if (params?.offset) q.set('offset', String(params.offset));
  const queryStr = q.toString() ? `?${q.toString()}` : '';
  return apiRequest<{ items: StockMovementSummaryDto[]; total: number }>(
    `/inventory/movements${queryStr}`,
  );
}

// ============================================================================
// RECIPES & FOOD COSTING API (PHASE 9)
// ============================================================================

export async function getRecipeDashboard(): Promise<RecipeDashboardOverviewDto> {
  return apiRequest<RecipeDashboardOverviewDto>('/recipes/dashboard');
}

export async function listRecipes(params?: {
  search?: string;
  categoryId?: string;
  isSubRecipe?: boolean;
  isActive?: boolean;
  filter?: 'all' | 'low_margin' | 'high_cost';
}): Promise<RecipeSummaryDto[]> {
  const q = new URLSearchParams();
  if (params?.search) q.set('search', params.search);
  if (params?.categoryId) q.set('categoryId', params.categoryId);
  if (params?.isSubRecipe !== undefined) q.set('isSubRecipe', String(params.isSubRecipe));
  if (params?.isActive !== undefined) q.set('isActive', String(params.isActive));
  if (params?.filter) q.set('filter', params.filter);
  const queryStr = q.toString() ? `?${q.toString()}` : '';
  return apiRequest<RecipeSummaryDto[]>(`/recipes${queryStr}`);
}

export async function getRecipeById(id: string): Promise<RecipeDto> {
  return apiRequest<RecipeDto>(`/recipes/${id}`);
}

export async function getRecipeByMenuItem(menuItemId: string): Promise<RecipeDto | null> {
  return apiRequest<RecipeDto | null>(`/recipes/by-menu-item/${menuItemId}`);
}

export async function createRecipe(params: {
  menuItemId?: string;
  name?: string;
  description?: string;
  servingSize?: string;
  yieldServings?: number;
  prepInstructions?: string;
  isSubRecipe?: boolean;
  isActive?: boolean;
  items: Array<{
    inventoryItemId?: string;
    subRecipeId?: string;
    quantity: number;
    unit: InventoryUnit;
    wastePercentage?: number;
    notes?: string;
  }>;
}): Promise<RecipeDto> {
  return apiRequest<RecipeDto>('/recipes', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function updateRecipe(
  id: string,
  params: {
    name?: string;
    description?: string;
    servingSize?: string;
    yieldServings?: number;
    prepInstructions?: string;
    isActive?: boolean;
    changeReason?: string;
    items?: Array<{
      inventoryItemId?: string;
      subRecipeId?: string;
      quantity: number;
      unit: InventoryUnit;
      wastePercentage?: number;
      notes?: string;
    }>;
  },
): Promise<RecipeDto> {
  return apiRequest<RecipeDto>(`/recipes/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(params),
  });
}

export async function deleteRecipe(id: string): Promise<{ ok: boolean; deletedId: string }> {
  return apiRequest<{ ok: boolean; deletedId: string }>(`/recipes/${id}`, {
    method: 'DELETE',
  });
}

export async function getRecipeHistory(id: string): Promise<RecipeHistoryDto[]> {
  return apiRequest<RecipeHistoryDto[]>(`/recipes/${id}/history`);
}

export async function previewOrderConsumption(
  orderId: string,
): Promise<OrderConsumptionPreviewDto> {
  return apiRequest<OrderConsumptionPreviewDto>(`/recipes/consumption/preview/${orderId}`);
}

export async function deductOrderStock(params: {
  orderId: string;
}): Promise<OrderStockDeductionSummaryDto> {
  return apiRequest<OrderStockDeductionSummaryDto>('/recipes/consumption/deduct', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function reverseOrderStockDeduction(params: {
  orderId: string;
  reason: string;
}): Promise<OrderStockDeductionSummaryDto> {
  return apiRequest<OrderStockDeductionSummaryDto>('/recipes/consumption/reverse', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

// ============================================================================
// SERVICE REQUESTS & CALL WAITER CLIENT METHODS
// ============================================================================

export async function createPublicServiceRequest(
  token: string,
  dto: { type: ServiceRequestType; customMessage?: string },
  guestToken?: string,
): Promise<{ request: ServiceRequestDto; duplicateSuppressed: boolean; message: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (guestToken) {
    headers['X-Guest-Token'] = guestToken;
  }
  const res = await fetch(
    `${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/service-requests`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(dto),
    },
  );
  if (!res.ok) {
    const errorBody = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errorBody.message || 'Failed to submit service request');
  }
  return res.json();
}

export async function getPublicTableServiceRequests(token: string): Promise<
  Array<{
    id: string;
    type: ServiceRequestType;
    status: ServiceRequestStatus;
    customMessage?: string | null;
    assignedStaffName?: string | null;
    acceptedAt?: string | null;
    createdAt: string;
  }>
> {
  const res = await fetch(
    `${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/service-requests`,
  );
  if (!res.ok) {
    return [];
  }
  return res.json();
}

export async function listStaffServiceRequests(query?: {
  status?: ServiceRequestStatus;
  tableId?: string;
  limit?: number;
  offset?: number;
}): Promise<{ total: number; items: ServiceRequestDto[] }> {
  const sp = new URLSearchParams();
  if (query?.status) sp.set('status', query.status);
  if (query?.tableId) sp.set('tableId', query.tableId);
  if (query?.limit) sp.set('limit', String(query.limit));
  if (query?.offset) sp.set('offset', String(query.offset));
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return apiRequest<{ total: number; items: ServiceRequestDto[] }>(`/service-requests${qs}`);
}

export async function acceptStaffServiceRequest(requestId: string): Promise<ServiceRequestDto> {
  return apiRequest<ServiceRequestDto>(`/service-requests/${requestId}/accept`, {
    method: 'POST',
  });
}

export async function updateStaffServiceRequestStatus(
  requestId: string,
  status: ServiceRequestStatus,
): Promise<ServiceRequestDto> {
  return apiRequest<ServiceRequestDto>(`/service-requests/${requestId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export interface StaffMemberRecordDto {
  membershipId: string;
  userId: string;
  name: string;
  phone: string | null;
  email: string | null;
  role: string;
  isActive: boolean;
  lockedUntil: string | null;
}

export async function listStaffMembers(): Promise<StaffMemberRecordDto[]> {
  return apiRequest<StaffMemberRecordDto[]>('/staff');
}

export async function assignTableWaiter(
  tableId: string,
  waiterMembershipId?: string | null,
): Promise<TableDto> {
  return apiRequest<TableDto>(`/tables/${tableId}/assign-waiter`, {
    method: 'PATCH',
    body: JSON.stringify({ waiterMembershipId: waiterMembershipId ?? null }),
  });
}

// ============================================================================
// CUSTOMERS & LOYALTY MODULE (Phase 10)
// ============================================================================

export async function listCustomers(query?: {
  search?: string;
  limit?: number;
  offset?: number;
  minSpendPaise?: number;
  minVisits?: number;
}): Promise<{ total: number; items: CustomerProfileDto[] }> {
  const sp = new URLSearchParams();
  if (query?.search) sp.set('search', query.search);
  if (query?.limit) sp.set('limit', String(query.limit));
  if (query?.offset) sp.set('offset', String(query.offset));
  if (query?.minSpendPaise) sp.set('minSpendPaise', String(query.minSpendPaise));
  if (query?.minVisits) sp.set('minVisits', String(query.minVisits));
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return apiRequest<{ total: number; items: CustomerProfileDto[] }>(`/customers${qs}`);
}

export async function getCustomerProfile(customerId: string): Promise<CustomerProfileDto> {
  return apiRequest<CustomerProfileDto>(`/customers/${customerId}`);
}

export async function findOrCreateCustomer(data: {
  phone: string;
  name: string;
  email?: string;
  birthdate?: string;
  anniversaryDate?: string;
  notes?: string;
  marketingConsent?: boolean;
}): Promise<CustomerProfileDto> {
  return apiRequest<CustomerProfileDto>('/customers', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCustomerProfile(
  customerId: string,
  data: {
    name?: string;
    email?: string;
    birthdate?: string;
    anniversaryDate?: string;
    notes?: string;
    marketingConsent?: boolean;
  },
): Promise<CustomerProfileDto> {
  return apiRequest<CustomerProfileDto>(`/customers/${customerId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function updateCustomerConsent(
  customerId: string,
  data: { marketingConsent: boolean },
): Promise<{ success: boolean; marketingConsent: boolean }> {
  return apiRequest<{ success: boolean; marketingConsent: boolean }>(
    `/customers/${customerId}/consent`,
    {
      method: 'PATCH',
      body: JSON.stringify(data),
    },
  );
}

export interface CustomerOrderRowDto {
  id: string;
  billNumber: string;
  finalAmountPaise: number;
  totalPaise: number;
  status: string;
  createdAt: string;
  lines: Array<{
    id: string;
    description: string;
    quantity: number;
    unitAmountPaise: number;
    lineTotalPaise: number;
  }>;
}

export async function getCustomerOrderHistory(customerId: string): Promise<CustomerOrderRowDto[]> {
  return apiRequest<CustomerOrderRowDto[]>(`/customers/${customerId}/orders`);
}

export async function getCustomerRepeatOrderItems(
  customerId: string,
  billId: string,
): Promise<{
  billId: string;
  billNumber: string;
  outletId: string;
  items: Array<{
    itemName: string;
    previousQuantity: number;
    previousPricePaise: number;
    currentPricePaise: number;
    isAvailable: boolean;
    menuItemId: string | null;
  }>;
  allAvailable: boolean;
}> {
  return apiRequest<{
    billId: string;
    billNumber: string;
    outletId: string;
    items: Array<{
      itemName: string;
      previousQuantity: number;
      previousPricePaise: number;
      currentPricePaise: number;
      isAvailable: boolean;
      menuItemId: string | null;
    }>;
    allAvailable: boolean;
  }>(`/customers/${customerId}/orders/${billId}/repeat`);
}

export async function getLoyaltyConfig(): Promise<LoyaltyProgramConfigDto> {
  return apiRequest<LoyaltyProgramConfigDto>('/customers/loyalty/config');
}

export async function updateLoyaltyConfig(
  data: Partial<LoyaltyProgramConfigDto>,
): Promise<LoyaltyProgramConfigDto> {
  return apiRequest<LoyaltyProgramConfigDto>('/customers/loyalty/config', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function getLoyaltyLedger(customerId: string): Promise<CustomerLoyaltyLedgerDto[]> {
  return apiRequest<CustomerLoyaltyLedgerDto[]>(`/customers/${customerId}/loyalty/ledger`);
}

export async function adjustLoyaltyPoints(
  customerId: string,
  data: { points: number; reason: string },
): Promise<CustomerLoyaltyLedgerDto> {
  return apiRequest<CustomerLoyaltyLedgerDto>(`/customers/${customerId}/loyalty/adjust`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function listCoupons(): Promise<CouponDto[]> {
  return apiRequest<CouponDto[]>('/customers/coupons/list');
}

export async function createCoupon(data: {
  code: string;
  title: string;
  description?: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderValuePaise?: number;
  maxDiscountPaise?: number | null;
  validFrom?: string;
  validUntil?: string;
  usageLimitTotal?: number | null;
  usageLimitPerCustomer?: number;
  targetCustomerId?: string | null;
  applicableType?: CouponApplicableType;
  isActive?: boolean;
}): Promise<CouponDto> {
  return apiRequest<CouponDto>('/customers/coupons', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCoupon(
  couponId: string,
  data: Partial<{
    title: string;
    description: string;
    discountType: CouponDiscountType;
    discountValue: number;
    minOrderValuePaise: number;
    maxDiscountPaise: number | null;
    validFrom: string;
    validUntil: string;
    usageLimitTotal: number | null;
    usageLimitPerCustomer: number;
    isActive: boolean;
  }>,
): Promise<CouponDto> {
  return apiRequest<CouponDto>(`/customers/coupons/${couponId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function validateCoupon(data: {
  code: string;
  subtotalPaise: number;
  customerId?: string;
  outletId?: string;
}): Promise<{
  valid: boolean;
  couponId: string;
  code: string;
  title: string;
  discountType: CouponDiscountType;
  discountValue: number;
  discountPaise: number;
}> {
  return apiRequest<{
    valid: boolean;
    couponId: string;
    code: string;
    title: string;
    discountType: CouponDiscountType;
    discountValue: number;
    discountPaise: number;
  }>('/customers/coupons/validate', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function listFeedback(query?: {
  outletId?: string;
  limit?: number;
  offset?: number;
}): Promise<{ total: number; items: CustomerFeedbackDto[] }> {
  const sp = new URLSearchParams();
  if (query?.outletId) sp.set('outletId', query.outletId);
  if (query?.limit) sp.set('limit', String(query.limit));
  if (query?.offset) sp.set('offset', String(query.offset));
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return apiRequest<{ total: number; items: CustomerFeedbackDto[] }>(
    `/customers/feedback/list${qs}`,
  );
}

export async function getFeedbackSummary(outletId?: string): Promise<{
  totalReviews: number;
  averageOverall: number;
  averageFood: number;
  averageService: number;
  averageAmbience: number;
  distribution: Record<number, number>;
}> {
  const qs = outletId ? `?outletId=${encodeURIComponent(outletId)}` : '';
  return apiRequest<{
    totalReviews: number;
    averageOverall: number;
    averageFood: number;
    averageService: number;
    averageAmbience: number;
    distribution: Record<number, number>;
  }>(`/customers/feedback/summary${qs}`);
}

export async function getCustomerDashboardMetrics(
  outletId?: string,
): Promise<CustomerDashboardMetricsDto> {
  const qs = outletId ? `?outletId=${encodeURIComponent(outletId)}` : '';
  return apiRequest<CustomerDashboardMetricsDto>(`/customers/metrics${qs}`);
}

export async function submitPublicFeedback(
  token: string,
  data: {
    billId?: string;
    sessionId?: string;
    customerName?: string;
    customerPhone?: string;
    overallRating: number;
    foodRating: number;
    serviceRating: number;
    ambienceRating?: number;
    comments?: string;
  },
): Promise<{ success: boolean; id: string }> {
  const res = await fetch(`${API_BASE_URL}/public/qr/${encodeURIComponent(token)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || 'Failed to submit feedback');
  }
  return res.json();
}

// ============================================================================
// PHASE 12: OWNER ANALYTICS & BUSINESS REPORT APIS
// ============================================================================

export interface ReportQueryParams {
  preset?: ReportDatePreset;
  from?: string;
  to?: string;
  outletId?: string;
}

function buildReportQueryString(params?: ReportQueryParams): string {
  if (!params) return '';
  const search = new URLSearchParams();
  if (params.preset) search.set('preset', params.preset);
  if (params.from) search.set('from', params.from);
  if (params.to) search.set('to', params.to);
  if (params.outletId) search.set('outletId', params.outletId);
  const q = search.toString();
  return q ? `?${q}` : '';
}

export function getOwnerOverviewReport(params?: ReportQueryParams) {
  return apiRequest<OwnerOverviewReportDto>(`/reports/overview${buildReportQueryString(params)}`);
}

export function getSalesReport(params?: ReportQueryParams) {
  return apiRequest<SalesReportDto>(`/reports/sales${buildReportQueryString(params)}`);
}

export function getItemPerformanceReport(params?: ReportQueryParams) {
  return apiRequest<ItemPerformanceReportDto>(`/reports/items${buildReportQueryString(params)}`);
}

export function getHourlyTrendReport(params?: ReportQueryParams) {
  return apiRequest<HourlyReportDto>(`/reports/hourly${buildReportQueryString(params)}`);
}

export function getCashDrawerReport(params?: ReportQueryParams) {
  return apiRequest<CashDrawerReconciliationReportDto>(
    `/reports/cash-drawer${buildReportQueryString(params)}`,
  );
}

export function getGstTaxReport(params?: ReportQueryParams) {
  return apiRequest<GstTaxReportDto>(`/reports/tax${buildReportQueryString(params)}`);
}

export function getDiscountsRefundsReport(params?: ReportQueryParams) {
  return apiRequest<DiscountsRefundsReportDto>(
    `/reports/discounts-refunds${buildReportQueryString(params)}`,
  );
}

export function getReportExportUrl(params?: ReportQueryParams & { format?: 'csv' | 'pdf' }) {
  const search = new URLSearchParams();
  if (params?.preset) search.set('preset', params.preset);
  if (params?.from) search.set('from', params.from);
  if (params?.to) search.set('to', params.to);
  if (params?.outletId) search.set('outletId', params.outletId);
  if (params?.format) search.set('format', params.format);
  const q = search.toString();
  return `${API_BASE_URL}/reports/export${q ? `?${q}` : ''}`;
}

// ============================================================================
// Phase 2: Menu Management & Media Upload APIs
// ============================================================================

export interface CreateCategoryPayload {
  name: string;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface UpdateCategoryPayload {
  name?: string;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface ModifierOptionPayload {
  id?: string;
  name: string;
  priceDeltaPaise: number;
  inStock?: boolean;
  isDefault?: boolean;
  sortOrder?: number;
}

export interface ModifierGroupPayload {
  id?: string;
  name: string;
  selectionType: SelectionType;
  isRequired?: boolean;
  minSelect?: number;
  maxSelect?: number;
  sortOrder?: number;
  options: ModifierOptionPayload[];
}

export interface CreateMenuItemPayload {
  categoryId: string;
  name: string;
  description?: string;
  dietaryType?: DietaryType;
  kitchenStation?: KitchenStation;
  basePricePaise: number;
  prepTimeMinutes?: number | null;
  gstRateBps?: number | null;
  taxMode?: TaxMode | null;
  imageUrl?: string | null;
  inStock?: boolean;
  isActive?: boolean;
  sortOrder?: number;
  modifierGroups?: ModifierGroupPayload[];
}

export type UpdateMenuItemPayload = Partial<CreateMenuItemPayload>;

export interface MenuUploadResultDto {
  key: string;
  imageUrl: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  contentType: 'image/webp';
  driver: 'local' | 's3';
}

export function getFullMenu() {
  return apiRequest<{ categories: MenuCategoryDto[] }>('/menus');
}

export function listMenuCategories() {
  return apiRequest<Array<Omit<MenuCategoryDto, 'menuItems'> & { _count?: { menuItems: number } }>>(
    '/menus/categories',
  );
}

export function createMenuCategory(payload: CreateCategoryPayload) {
  return apiRequest<MenuCategoryDto>('/menus/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMenuCategory(categoryId: string, payload: UpdateCategoryPayload) {
  return apiRequest<MenuCategoryDto>(`/menus/categories/${categoryId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function reorderMenuCategories(categoryIds: string[]) {
  return apiRequest<MenuCategoryDto[]>('/menus/categories/reorder', {
    method: 'PATCH',
    body: JSON.stringify({ categoryIds }),
  });
}

export function deleteMenuCategory(categoryId: string) {
  return apiRequest<{ deleted: boolean; id: string }>(`/menus/categories/${categoryId}`, {
    method: 'DELETE',
  });
}

export function createMenuItem(payload: CreateMenuItemPayload) {
  return apiRequest<MenuItemDto>('/menus/items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMenuItem(itemId: string, payload: UpdateMenuItemPayload) {
  return apiRequest<MenuItemDto>(`/menus/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function toggleMenuItemStock(itemId: string, inStock: boolean) {
  return apiRequest<MenuItemDto>(`/menus/items/${itemId}/stock`, {
    method: 'PATCH',
    body: JSON.stringify({ inStock }),
  });
}

export function toggleModifierOptionStock(optionId: string, inStock: boolean) {
  return apiRequest<ModifierOptionDto>(`/menus/modifier-options/${optionId}/stock`, {
    method: 'PATCH',
    body: JSON.stringify({ inStock }),
  });
}

export function deleteMenuItem(itemId: string) {
  return apiRequest<{ deleted: boolean; archived: boolean; id: string }>(`/menus/items/${itemId}`, {
    method: 'DELETE',
  });
}

export function uploadMenuItemImage(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest<MenuUploadResultDto>('/menus/images/upload', {
    method: 'POST',
    body: formData,
  });
}
