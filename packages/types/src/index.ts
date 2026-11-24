export enum TenantStatus {
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  TRIAL = 'TRIAL',
  ACTIVE = 'ACTIVE',
  GRACE = 'GRACE',
  LOCKED = 'LOCKED',
  SUSPENDED = 'SUSPENDED',
  REJECTED = 'REJECTED',
}

export enum StaffRole {
  OWNER = 'OWNER',
  MANAGER = 'MANAGER',
  CASHIER = 'CASHIER',
  WAITER = 'WAITER',
  KITCHEN = 'KITCHEN',
}

export enum InvitationStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
}

export enum TaxMode {
  EXCLUSIVE = 'EXCLUSIVE',
  INCLUSIVE = 'INCLUSIVE',
  NONE = 'NONE',
}

export enum OrderType {
  DINE_IN = 'DINE_IN',
  TAKEAWAY = 'TAKEAWAY',
  DELIVERY = 'DELIVERY',
  COUNTER = 'COUNTER',
}

export enum OrderChannel {
  DINE_IN_QR = 'DINE_IN_QR',
  POS = 'POS',
  DIRECT_ONLINE = 'DIRECT_ONLINE',
  ZOMATO = 'ZOMATO',
  SWIGGY = 'SWIGGY',
  ONDC = 'ONDC',
  MAGICPIN = 'MAGICPIN',
}

export enum ChannelOrderStatus {
  PLACED = 'PLACED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  PREPARING = 'PREPARING',
  READY_FOR_PICKUP = 'READY_FOR_PICKUP',
  DISPATCHED = 'DISPATCHED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum CommunicationChannel {
  WHATSAPP = 'WHATSAPP',
  SMS = 'SMS',
  EMAIL = 'EMAIL',
}

export enum CommunicationType {
  DIGITAL_RECEIPT = 'DIGITAL_RECEIPT',
  ORDER_READY = 'ORDER_READY',
  FEEDBACK_REQUEST = 'FEEDBACK_REQUEST',
  LOYALTY_UPDATE = 'LOYALTY_UPDATE',
  RESERVATION_CONFIRMATION = 'RESERVATION_CONFIRMATION',
  STAFF_ALERT = 'STAFF_ALERT',
}

export enum CommunicationStatus {
  QUEUED = 'QUEUED',
  SENDING = 'SENDING',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
  OPTED_OUT = 'OPTED_OUT',
}

export enum CommunicationProviderType {
  MOCK_SANDBOX = 'MOCK_SANDBOX',
  WATI = 'WATI',
  TWILIO = 'TWILIO',
  MSG91 = 'MSG91',
  META_CLOUD_API = 'META_CLOUD_API',
  RESEND = 'RESEND',
}

export enum DeliveryStatus {
  PENDING = 'PENDING',
  PREPARING = 'PREPARING',
  READY_FOR_PICKUP = 'READY_FOR_PICKUP',
  DISPATCHED = 'DISPATCHED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum SplitType {
  NONE = 'NONE',
  EQUAL_SPLIT = 'EQUAL_SPLIT',
  ITEM_SPLIT = 'ITEM_SPLIT',
}

export enum ManagerApprovalAction {
  DISCOUNT_OVERRIDE = 'DISCOUNT_OVERRIDE',
  VOID_AFTER_KOT = 'VOID_AFTER_KOT',
  BILL_REOPEN = 'BILL_REOPEN',
  WASTE_LOG = 'WASTE_LOG',
  TABLE_TRANSFER = 'TABLE_TRANSFER',
}

export const SYSTEM_ROLE_SUPER_ADMIN = 'SUPER_ADMIN' as const;
export type ActorRole = StaffRole | typeof SYSTEM_ROLE_SUPER_ADMIN;

export interface AccessJwtPayload {
  sub: string;
  tenantId?: string;
  outletId?: string;
  membershipId?: string;
  role: ActorRole;
  isSuperAdmin: boolean;
  tenantStatus?: TenantStatus;
}

export interface AuthenticatedPrincipal {
  userId: string;
  tenantId?: string;
  outletId?: string;
  membershipId?: string;
  role: ActorRole;
  isSuperAdmin: boolean;
  tenantStatus?: TenantStatus;
}

export interface TenantSettingsDto {
  id: string;
  tenantId: string;
  currency: string;
  locale: string;
  defaultTimezone: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
}

export interface TenantSummaryDto {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  approvedAt: string | null;
  settings?: TenantSettingsDto | null;
}

export interface OutletSettingsDto {
  id: string;
  tenantId: string;
  outletId: string;
  taxMode: TaxMode;
  gstRateBps: number;
  roundOffEnabled: boolean;
  requireWaiterApproval: boolean;
  tablePinEnabled: boolean;
  kdsLanguage: string;
  receiptFooter: string | null;
  qrOrderingEnabled: boolean;
  serviceRequestsEnabled: boolean;
  defaultLanguage: string;
}

export interface OutletSummaryDto {
  id: string;
  tenantId: string;
  name: string;
  contactPhone: string;
  address: string | null;
  logoUrl: string | null;
  timezone: string;
  gstin: string | null;
  gstRateBps: number;
  taxMode: TaxMode;
  roundOffEnabled: boolean;
  requireWaiterApproval: boolean;
  tablePinEnabled: boolean;
  isActive: boolean;
  settings?: OutletSettingsDto | null;
}

export interface MembershipSummaryDto {
  membershipId: string;
  tenantId: string;
  tenantName: string;
  tenantStatus: TenantStatus;
  outletId: string;
  outletName: string;
  role: ActorRole;
}

export interface UserMeDto {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  isSuperAdmin: boolean;
  mfaEnabled: boolean;
  tenantId?: string;
  outletId?: string;
  membershipId?: string;
  role: ActorRole;
  tenantStatus?: TenantStatus;
  permissions: string[];
  memberships: MembershipSummaryDto[];
}

export interface InvitationDto {
  id: string;
  tenantId: string;
  outletId: string;
  email: string | null;
  phone: string;
  name: string;
  role: StaffRole;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface RoleDefinitionDto {
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
}

export enum CashDrawerStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

export enum CashMovementType {
  SALE = 'SALE',
  ADDITION = 'ADDITION',
  EXPENSE = 'EXPENSE',
  VENDOR_PAYOUT = 'VENDOR_PAYOUT',
  WITHDRAWAL = 'WITHDRAWAL',
}

export interface CashMovementSummaryDto {
  id: string;
  drawerSessionId: string;
  membershipId: string;
  staffName?: string;
  staffRole?: string;
  movementType: CashMovementType;
  amountPaise: number;
  paymentAttemptId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface CashDrawerSessionSummaryDto {
  id: string;
  tenantId: string;
  outletId: string;
  openedByMembershipId: string;
  openedByStaffName?: string;
  closedByMembershipId: string | null;
  closedByStaffName?: string | null;
  openingFloatPaise: number;
  closingActualPaise: number | null;
  closingExpectedPaise: number | null;
  variancePaise: number | null;
  status: CashDrawerStatus;
  notes: string | null;
  openedAt: string;
  closedAt: string | null;
  cashSalesPaise: number;
  cashAdditionsPaise: number;
  cashExpensesPaise: number;
  vendorPayoutsPaise: number;
  cashWithdrawalsPaise: number;
  expectedCashPaise: number;
  movementsCount: number;
  recentMovements?: CashMovementSummaryDto[];
}

export interface ZReportSummaryDto {
  id: string;
  reportNumber: string;
  tenantId: string;
  outletId: string;
  outletName?: string;
  drawerSessionId: string;
  generatedByUserId: string;
  generatedByName?: string;
  businessDate: string;
  openingFloatPaise: number;
  grossSalesPaise: number;
  discountPaise: number;
  refundPaise: number;
  netSalesPaise: number;
  cashSalesPaise: number;
  upiSalesPaise: number;
  cardSalesPaise: number;
  otherSalesPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  cashAdditionsPaise: number;
  cashExpensesPaise: number;
  expectedCashPaise: number;
  actualCashPaise: number;
  variancePaise: number;
  summaryJson: Record<string, unknown>;
  createdAt: string;
}

// ============================================================================
// PHASE 8: INVENTORY, STOCK MANAGEMENT & RECIPES TYPES
// ============================================================================

export enum InventoryUnit {
  KG = 'KG',
  GRAM = 'GRAM',
  LITRE = 'LITRE',
  ML = 'ML',
  PIECES = 'PIECES',
  PACKETS = 'PACKETS',
}

export enum StockMovementType {
  OPENING = 'OPENING',
  ADDITION = 'ADDITION',
  CONSUMPTION = 'CONSUMPTION',
  ADJUSTMENT = 'ADJUSTMENT',
  WASTAGE = 'WASTAGE',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
}

export enum StockTransferStatus {
  PENDING = 'PENDING',
  IN_TRANSIT = 'IN_TRANSIT',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export interface InventoryCategoryDto {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  sortOrder: number;
  itemCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItemDto {
  id: string;
  tenantId: string;
  categoryId: string | null;
  categoryName?: string | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  unit: InventoryUnit;
  storageUnit: InventoryUnit | null;
  conversionFactor: number;
  defaultCostPaise: number;
  minStockLevel: number;
  reorderQuantity: number;
  isActive: boolean;
  currentStock?: number;
  stockStatus?: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  avgCostPaise?: number;
  totalValuePaise?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OutletStockSummaryDto {
  id: string;
  tenantId: string;
  outletId: string;
  inventoryItemId: string;
  itemName: string;
  sku: string | null;
  categoryName?: string | null;
  unit: InventoryUnit;
  currentQuantity: number;
  minStockLevel: number;
  reorderQuantity: number;
  avgCostPaise: number;
  totalValuationPaise: number;
  status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  lastRestockedAt: string | null;
  lastAuditedAt: string | null;
}

export interface StockMovementSummaryDto {
  id: string;
  tenantId: string;
  outletId: string;
  inventoryItemId: string;
  itemName: string;
  movementType: StockMovementType;
  quantityDelta: number;
  quantityBefore: number;
  quantityAfter: number;
  unit: InventoryUnit;
  unitCostPaise: number;
  totalCostPaise: number;
  reason: string | null;
  batchNumber: string | null;
  referenceNumber: string | null;
  recordedByName?: string | null;
  recordedByRole?: string | null;
  createdAt: string;
}

export interface StockTransferItemSummaryDto {
  id: string;
  transferId: string;
  inventoryItemId: string;
  itemName: string;
  unit: InventoryUnit;
  quantity: number;
  receivedQuantity: number | null;
  unitCostPaise: number;
}

export interface StockTransferSummaryDto {
  id: string;
  tenantId: string;
  transferNumber: string;
  sourceOutletId: string;
  sourceOutletName?: string;
  targetOutletId: string;
  targetOutletName?: string;
  status: StockTransferStatus;
  notes: string | null;
  initiatedByName?: string;
  receivedByName?: string | null;
  itemCount: number;
  totalValuePaise: number;
  initiatedAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  items?: StockTransferItemSummaryDto[];
}

export interface InventoryDashboardOverviewDto {
  totalItems: number;
  lowStockItemsCount: number;
  outOfStockItemsCount: number;
  totalValuationPaise: number;
  wastageThisMonthPaise: number;
  recentMovements: StockMovementSummaryDto[];
}

// ============================================================================
// PHASE 9: RECIPES & FOOD COSTING TYPES
// ============================================================================

export enum StockDeductionStatus {
  DEDUCTED = 'DEDUCTED',
  REVERSED = 'REVERSED',
}

export interface RecipeItemDto {
  id: string;
  recipeId: string;
  inventoryItemId: string | null;
  inventoryItemName?: string | null;
  inventoryItemSku?: string | null;
  subRecipeId: string | null;
  subRecipeName?: string | null;
  quantity: number;
  unit: InventoryUnit;
  baseQuantity?: number;
  baseUnit?: InventoryUnit;
  wastePercentage: number;
  effectiveBaseQuantity?: number;
  unitCostPaise?: number;
  lineCostPaise?: number;
  costContributionPercentage?: number;
  sortOrder: number;
}

export interface RecipeDto {
  id: string;
  tenantId: string;
  outletId: string | null;
  menuItemId: string | null;
  menuItemName?: string | null;
  categoryName?: string | null;
  name: string;
  description: string | null;
  servingSize: string | null;
  yieldServings: number;
  prepInstructions: string | null;
  version: number;
  isActive: boolean;
  isSubRecipe: boolean;
  totalRecipeCostPaise: number;
  costPerServingPaise: number;
  sellingPricePaise: number;
  grossProfitPaise: number;
  foodCostPercentage: number;
  grossMarginPercentage: number;
  costHealthTier: 'OPTIMAL' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  items: RecipeItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface RecipeSummaryDto {
  id: string;
  tenantId: string;
  outletId: string | null;
  menuItemId: string | null;
  menuItemName?: string | null;
  categoryName?: string | null;
  name: string;
  yieldServings: number;
  servingSize: string | null;
  version: number;
  isActive: boolean;
  isSubRecipe: boolean;
  ingredientCount: number;
  costPerServingPaise: number;
  sellingPricePaise: number;
  grossProfitPaise: number;
  foodCostPercentage: number;
  grossMarginPercentage: number;
  costHealthTier: 'OPTIMAL' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  updatedAt: string;
}

export interface RecipeHistoryDto {
  id: string;
  tenantId: string;
  recipeId: string;
  version: number;
  snapshotJson: Record<string, unknown>;
  totalCostPaise: number;
  costPerServingPaise: number;
  changedByName?: string | null;
  reason: string | null;
  createdAt: string;
}

export interface OrderConsumptionPreviewItemDto {
  inventoryItemId: string;
  itemName: string;
  sku: string | null;
  unit: InventoryUnit;
  requiredQuantity: number;
  currentStock: number;
  stockAfterDeduction: number;
  unitCostPaise: number;
  totalCostPaise: number;
  isSufficientStock: boolean;
}

export interface OrderConsumptionPreviewDto {
  orderId: string;
  kotNumber: number;
  roundNumber: number;
  orderSource: string;
  status: string;
  isAlreadyDeducted: boolean;
  canDeduct: boolean;
  totalCostPaise: number;
  items: OrderConsumptionPreviewItemDto[];
}

export interface OrderStockDeductionSummaryDto {
  id: string;
  tenantId: string;
  outletId: string;
  orderId: string;
  kotNumber?: number;
  status: StockDeductionStatus;
  totalCostPaise: number;
  itemCount: number;
  deductedByName?: string | null;
  reversedByName?: string | null;
  reversalReason?: string | null;
  deductedAt: string;
  reversedAt: string | null;
}

export interface RecipeDashboardOverviewDto {
  totalRecipes: number;
  totalMenuItems: number;
  menuRecipeCoveragePercentage: number;
  averageFoodCostPercentage: number;
  totalSubRecipes: number;
  highestCostRecipes: RecipeSummaryDto[];
  lowMarginRecipes: RecipeSummaryDto[];
  recentCostChanges: Array<{
    recipeId: string;
    recipeName: string;
    previousCostPaise: number;
    newCostPaise: number;
    deltaPaise: number;
    changedAt: string;
  }>;
}

// ============================================================================
// SERVICE REQUESTS & QR CALL WAITER
// ============================================================================

export enum ServiceRequestType {
  CALL_WAITER = 'CALL_WAITER',
  WATER = 'WATER',
  BILL = 'BILL',
  EXTRA_PLATES = 'EXTRA_PLATES',
  EXTRA_CUTLERY = 'EXTRA_CUTLERY',
  NAPKINS = 'NAPKINS',
  CLEANING = 'CLEANING',
  OTHER = 'OTHER',
}

export enum ServiceRequestStatus {
  NEW = 'NEW',
  ACCEPTED = 'ACCEPTED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export interface ServiceRequestDto {
  id: string;
  tenantId: string;
  outletId: string;
  tableId: string;
  tableNumber?: string;
  tableLabel?: string | null;
  floorSection?: string | null;
  sessionId?: string | null;
  guestId?: string | null;
  guestLabel?: string | null;
  type: ServiceRequestType;
  status: ServiceRequestStatus;
  customMessage?: string | null;
  assignedToMembershipId?: string | null;
  assignedStaffName?: string | null;
  resolvedByMembershipId?: string | null;
  resolvedStaffName?: string | null;
  acceptedAt?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateServiceRequestDto {
  type: ServiceRequestType;
  customMessage?: string;
}

export interface UpdateServiceRequestStatusDto {
  status: ServiceRequestStatus;
}

export enum LoyaltyTransactionType {
  EARN = 'EARN',
  REDEEM = 'REDEEM',
  REVERSAL = 'REVERSAL',
  ADJUSTMENT = 'ADJUSTMENT',
  EXPIRY = 'EXPIRY',
}

export enum CouponDiscountType {
  FLAT_AMOUNT = 'FLAT_AMOUNT',
  PERCENTAGE = 'PERCENTAGE',
}

export enum CouponApplicableType {
  ALL = 'ALL',
  FIRST_ORDER_ONLY = 'FIRST_ORDER_ONLY',
  REPEAT_CUSTOMER_ONLY = 'REPEAT_CUSTOMER_ONLY',
}

export interface CustomerProfileDto {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  maskedPhone?: string;
  email?: string | null;
  birthdate?: string | null;
  anniversaryDate?: string | null;
  notes?: string | null;
  marketingConsent: boolean;
  totalVisits: number;
  totalSpentPaise: number;
  loyaltyPointsBalance: number;
  firstVisitAt: string;
  lastVisitAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerLoyaltyLedgerDto {
  id: string;
  tenantId: string;
  customerId: string;
  outletId?: string | null;
  billId?: string | null;
  transactionType: LoyaltyTransactionType;
  points: number;
  balanceAfter: number;
  reason?: string | null;
  metadataJson?: Record<string, unknown>;
  createdAt: string;
}

export interface LoyaltyProgramConfigDto {
  id: string;
  tenantId: string;
  isEnabled: boolean;
  pointsPerHundredRupees: number;
  minOrderValuePaise: number;
  redemptionValuePaisePerPoint: number;
  maxRedemptionPercent: number;
  minPointsToRedeem: number;
  createdAt: string;
  updatedAt: string;
}

export interface CouponDto {
  id: string;
  tenantId: string;
  outletId?: string | null;
  code: string;
  title: string;
  description?: string | null;
  discountType: CouponDiscountType;
  discountValue: number;
  minBillAmountPaise: number;
  maxDiscountPaise?: number | null;
  validFrom: string;
  validUntil: string;
  usageLimitTotal?: number | null;
  usageLimitPerCustomer: number;
  timesUsed: number;
  targetCustomerId?: string | null;
  applicableType: CouponApplicableType;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerFeedbackDto {
  id: string;
  tenantId: string;
  outletId: string;
  outletName?: string;
  billId?: string | null;
  sessionId?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  overallRating: number;
  foodRating: number;
  serviceRating: number;
  ambienceRating?: number | null;
  comments?: string | null;
  isPublic: boolean;
  submittedAt: string;
}

export interface CustomerDashboardMetricsDto {
  totalRegisteredCustomers: number;
  newCustomersLast30Days: number;
  repeatCustomersCount: number;
  repeatCustomerPercentage: number;
  totalLoyaltyPointsIssued: number;
  totalLoyaltyPointsRedeemed: number;
  activeLoyaltyPointsBalance: number;
  activeCouponsCount: number;
  totalCouponDiscountsPaise: number;
  feedbackAverageRating: number;
  totalFeedbackCount: number;
}

// ============================================================================
// PHASE 12: OWNER ANALYTICS & BUSINESS REPORT TYPES
// ============================================================================

export type ReportDatePreset = 'today' | 'yesterday' | 'last_7_days' | 'this_month' | 'custom';

export interface ReportPeriodDto {
  preset: ReportDatePreset;
  from: string; // ISO string
  to: string; // ISO string
  timezone: string;
}

export interface OwnerOverviewReportDto {
  period: ReportPeriodDto;
  grossSalesPaise: number;
  discountsPaise: number;
  couponDiscountsPaise: number;
  refundsPaise: number;
  netSalesPaise: number;
  totalOrdersCount: number;
  averageOrderValuePaise: number;
  paymentBreakdown: {
    cashPaise: number;
    upiPaise: number;
    cardPaise: number;
    otherPaise: number;
    totalCollectedPaise: number;
    pendingPaise: number;
  };
  taxSummary: {
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    totalTaxPaise: number;
  };
  explanations: {
    grossSales: string;
    discounts: string;
    refunds: string;
    netSales: string;
    profitDisclaimer: string;
  };
}

export interface DailySalesRowDto {
  date: string;
  ordersCount: number;
  grossSalesPaise: number;
  discountsPaise: number;
  refundsPaise: number;
  netSalesPaise: number;
  taxPaise: number;
}

export interface OutletSalesRowDto {
  outletId: string;
  outletName: string;
  ordersCount: number;
  grossSalesPaise: number;
  netSalesPaise: number;
  percentageBps: number;
}

export interface OrderTypeSalesRowDto {
  orderSource: string;
  ordersCount: number;
  totalPaise: number;
  percentageBps: number;
}

export interface PaymentMethodSalesRowDto {
  method: string;
  label: string;
  count: number;
  amountPaise: number;
  percentageBps: number;
}

export interface SalesReportDto {
  period: ReportPeriodDto;
  dailySales: DailySalesRowDto[];
  byOutlet: OutletSalesRowDto[];
  byOrderType: OrderTypeSalesRowDto[];
  byPaymentMethod: PaymentMethodSalesRowDto[];
  totals: {
    totalOrders: number;
    totalGrossSalesPaise: number;
    totalNetSalesPaise: number;
    totalDiscountsPaise: number;
  };
}

export interface ItemSalesRowDto {
  menuItemId: string | null;
  name: string;
  categoryName: string;
  quantitySold: number;
  totalSalesPaise: number;
  currentPricePaise: number;
  averageSellingPricePaise: number;
}

export interface CategorySalesRowDto {
  categoryId: string | null;
  categoryName: string;
  quantitySold: number;
  totalSalesPaise: number;
  percentageBps: number;
}

export interface ItemPerformanceReportDto {
  period: ReportPeriodDto;
  topSellingItems: ItemSalesRowDto[];
  slowSellingItems: ItemSalesRowDto[];
  categorySales: CategorySalesRowDto[];
  totalItemsSold: number;
  totalItemSalesPaise: number;
}

export interface HourlyBucketDto {
  hour: number;
  label: string;
  orderCount: number;
  salesPaise: number;
}

export interface HourlyReportDto {
  period: ReportPeriodDto;
  hourlyBuckets: HourlyBucketDto[];
  peakHours: Array<{ hour: number; label: string; orderCount: number; salesPaise: number }>;
  quietHours: Array<{ hour: number; label: string; orderCount: number; salesPaise: number }>;
  weekdayVsWeekend: {
    weekdayOrdersAvg: number;
    weekdaySalesAvgPaise: number;
    weekendOrdersAvg: number;
    weekendSalesAvgPaise: number;
  };
}

export interface CashDrawerReconciliationReportDto {
  period: ReportPeriodDto;
  sessionsCount: number;
  totalOpeningFloatPaise: number;
  cashSalesPaise: number;
  cashAdditionsPaise: number;
  cashExpensesPaise: number;
  expectedCashPaise: number;
  actualCashPaise: number;
  variancePaise: number;
  upiSalesPaise: number;
  cardSalesPaise: number;
  nonCashAuditMessage: string;
}

export interface GstRateWiseSummaryDto {
  gstRateBps: number;
  ratePercent: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalTaxPaise: number;
}

export interface GstTaxReportDto {
  period: ReportPeriodDto;
  taxableSalesPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  rateWiseBreakdown: GstRateWiseSummaryDto[];
  statutoryDisclaimer: string;
}

export interface DiscountsRefundsReportDto {
  period: ReportPeriodDto;
  totalDiscountsPaise: number;
  manualDiscountsPaise: number;
  couponDiscountsPaise: number;
  totalRefundsPaise: number;
  cancelledOrdersCount: number;
  voidedBillsCount: number;
  auditEvents: Array<{
    id: string;
    type: 'DISCOUNT' | 'COUPON' | 'REFUND' | 'CANCELLED_ORDER' | 'VOIDED_BILL';
    referenceNumber: string;
    amountPaise: number;
    reason: string | null;
    timestamp: string;
  }>;
}

export interface DailyTokenDto {
  id: string;
  tenantId: string;
  outletId: string;
  sequenceDate: string;
  tokenNumber: number;
  formattedToken: string; // e.g. "#001"
}

export interface CreateCounterOrderDto {
  outletId: string;
  items: Array<{
    menuItemId: string;
    quantity: number;
    prepNotes?: string;
    selectedModifierOptionIds?: string[];
  }>;
  notes?: string;
  customerName?: string;
  customerPhone?: string;
  instantPayment?: {
    method: 'CASH' | 'CARD' | 'UPI_GATEWAY' | 'UPI_MANUAL' | 'WALLET' | 'ON_ACCOUNT';
    amountPaise: number;
  };
}

export interface CreateDirectDeliveryOrderDto {
  outletId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryChargePaise?: number;
  riderName?: string;
  riderPhone?: string;
  items: Array<{
    menuItemId: string;
    quantity: number;
    prepNotes?: string;
    selectedModifierOptionIds?: string[];
  }>;
  notes?: string;
}

export interface UpdateDeliveryStatusDto {
  deliveryStatus: DeliveryStatus;
  riderName?: string;
  riderPhone?: string;
  deliveryNotes?: string;
}

export interface TableTransferRequestDto {
  fromTableId: string;
  toTableId: string;
  reason?: string;
  managerPin?: string;
}

export interface TableTransferResultDto {
  sessionId: string;
  fromTableId: string;
  fromTableNumber: string;
  toTableId: string;
  toTableNumber: string;
  transferredAt: string;
}

export interface TableMergeRequestDto {
  sourceTableIds: string[];
  targetTableId: string;
  reason?: string;
  managerPin?: string;
}

export interface TableMergeResultDto {
  primarySessionId: string;
  primaryTableId: string;
  primaryTableNumber: string;
  mergedTableIds: string[];
  mergedTableNumbers: string[];
  totalOrdersCount: number;
  mergedAt: string;
}

export interface EqualSplitBillRequestDto {
  billId: string;
  splitCount: number; // e.g., 2, 3, 4
}

export interface ItemSplitAssignmentDto {
  billIndex: number; // 0-based index
  orderItemId: string;
  quantity: number;
}

export interface ItemSplitBillRequestDto {
  billId: string;
  splitCount: number;
  assignments: ItemSplitAssignmentDto[];
}

export interface SplitBillResultDto {
  parentBillId: string;
  splitType: SplitType;
  childBills: Array<{
    id: string;
    billNumber: string;
    splitShareIndex: number;
    splitTotalShares: number;
    subtotalPaise: number;
    discountPaise: number;
    serviceChargePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    roundOffPaise: number;
    totalPaise: number;
    duePaise: number;
    status: string;
  }>;
}

export interface ManagerApprovalRequestDto {
  outletId: string;
  actionType: ManagerApprovalAction;
  managerPin: string;
  reason: string;
  metadata?: Record<string, unknown>;
}

export interface ManagerApprovalResultDto {
  approvalId: string;
  actionType: ManagerApprovalAction;
  authorizedByStaffName: string;
  authorizedByRole: string;
  authorizedAt: string;
}

export interface FoodWasteLogDto {
  id: string;
  outletId: string;
  menuItemId?: string;
  menuItemName?: string;
  orderItemId?: string;
  quantity: number;
  reason: string;
  wasteCostPaise: number;
  loggedByStaffName: string;
  createdAt: string;
}

export interface HoldTicketDto {
  id: string;
  outletId: string;
  orderType: OrderType;
  tableId?: string;
  tableNumber?: string;
  customerName?: string;
  customerPhone?: string;
  holdReason: string;
  subtotalPaise: number;
  itemsCount: number;
  heldAt: string;
  metadataJson?: Record<string, unknown>;
}
