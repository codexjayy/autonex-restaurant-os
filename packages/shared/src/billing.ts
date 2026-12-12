import {
  BillLineType,
  BillStatus,
  OrderType,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  RefundStatus,
  SplitType,
  TaxMode,
} from './enums';
import { calculateGstPaise } from './money';

export interface BillCalculationInput {
  itemsSubtotalPaise: number;
  discountPaise: number;
  gstRateBps: number;
  taxMode: TaxMode;
  roundOffEnabled?: boolean;
  serviceChargeRateBps?: number;
  serviceChargeOptOut?: boolean;
  deliveryChargePaise?: number;
  tipPaise?: number;
}

export interface BillCalculationResult {
  itemsSubtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  gstRateBps: number;
  taxMode: TaxMode;
  cgstPaise: number;
  sgstPaise: number;
  totalTaxPaise: number;
  serviceChargeRateBps: number;
  serviceChargePaise: number;
  serviceChargeOptOut: boolean;
  deliveryChargePaise: number;
  tipPaise: number;
  roundOffPaise: number;
  totalPaise: number;
}

export function calculateServiceChargePaise(params: {
  subtotalPaise: number;
  discountPaise: number;
  serviceChargeRateBps: number;
  optOut?: boolean;
}): number {
  const { subtotalPaise, discountPaise, serviceChargeRateBps, optOut = false } = params;
  if (optOut || serviceChargeRateBps <= 0) return 0;
  const netPaise = Math.max(0, subtotalPaise - discountPaise);
  return Math.round((netPaise * serviceChargeRateBps) / 10000);
}

export function calculateBillTotalsPaise(input: BillCalculationInput): BillCalculationResult {
  const {
    itemsSubtotalPaise,
    discountPaise,
    gstRateBps,
    taxMode,
    roundOffEnabled = false,
    serviceChargeRateBps = 0,
    serviceChargeOptOut = false,
    deliveryChargePaise = 0,
    tipPaise = 0,
  } = input;

  if (!Number.isInteger(itemsSubtotalPaise) || itemsSubtotalPaise < 0) {
    throw new Error('itemsSubtotalPaise must be a non-negative integer');
  }
  if (!Number.isInteger(discountPaise) || discountPaise < 0 || discountPaise > itemsSubtotalPaise) {
    throw new Error('discountPaise must be between 0 and itemsSubtotalPaise');
  }
  if (!Number.isInteger(gstRateBps) || gstRateBps < 0 || gstRateBps > 2800) {
    throw new Error('gstRateBps must be an integer between 0 and 2800');
  }
  if (
    !Number.isInteger(serviceChargeRateBps) ||
    serviceChargeRateBps < 0 ||
    serviceChargeRateBps > 5000
  ) {
    throw new Error('serviceChargeRateBps must be between 0 and 5000');
  }
  if (!Number.isInteger(deliveryChargePaise) || deliveryChargePaise < 0) {
    throw new Error('deliveryChargePaise must be a non-negative integer');
  }
  if (!Number.isInteger(tipPaise) || tipPaise < 0) {
    throw new Error('tipPaise must be a non-negative integer');
  }

  const netPaise = itemsSubtotalPaise - discountPaise;
  const serviceChargePaise = calculateServiceChargePaise({
    subtotalPaise: itemsSubtotalPaise,
    discountPaise,
    serviceChargeRateBps,
    optOut: serviceChargeOptOut,
  });

  const taxableBasePaise = netPaise + serviceChargePaise;
  let taxablePaise = netPaise;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let preRoundTotalPaise = taxableBasePaise + deliveryChargePaise + tipPaise;

  if (taxMode === TaxMode.EXCLUSIVE && gstRateBps > 0 && taxableBasePaise > 0) {
    const gst = calculateGstPaise(taxableBasePaise, gstRateBps);
    cgstPaise = gst.cgstPaise;
    sgstPaise = gst.sgstPaise;
    taxablePaise = taxableBasePaise;
    preRoundTotalPaise = taxableBasePaise + gst.totalTaxPaise + deliveryChargePaise + tipPaise;
  } else if (taxMode === TaxMode.INCLUSIVE && gstRateBps > 0 && netPaise > 0) {
    const divisor = 10000 + gstRateBps;
    taxablePaise = Math.floor((netPaise * 10000 + Math.floor(divisor / 2)) / divisor);
    const extractedTaxPaise = netPaise - taxablePaise;
    cgstPaise = Math.ceil(extractedTaxPaise / 2);
    sgstPaise = Math.floor(extractedTaxPaise / 2);
    preRoundTotalPaise = netPaise + serviceChargePaise + deliveryChargePaise + tipPaise;
  }

  const totalTaxPaise = cgstPaise + sgstPaise;
  let roundOffPaise = 0;
  let totalPaise = preRoundTotalPaise;

  if (roundOffEnabled && preRoundTotalPaise > 0) {
    totalPaise = Math.floor((preRoundTotalPaise + 50) / 100) * 100;
    roundOffPaise = totalPaise - preRoundTotalPaise;
  }

  return {
    itemsSubtotalPaise,
    discountPaise,
    taxablePaise,
    gstRateBps,
    taxMode,
    cgstPaise,
    sgstPaise,
    totalTaxPaise,
    serviceChargeRateBps,
    serviceChargePaise,
    serviceChargeOptOut,
    deliveryChargePaise,
    tipPaise,
    roundOffPaise,
    totalPaise,
  };
}

export function computeBillPaymentProgress(params: {
  totalPaise: number;
  succeededAllocatedPaise: number;
  refundedPaise: number;
}): {
  netPaidPaise: number;
  duePaise: number;
  status: BillStatus;
} {
  const { totalPaise, succeededAllocatedPaise, refundedPaise } = params;
  const netPaidPaise = Math.max(0, succeededAllocatedPaise - refundedPaise);
  const duePaise = Math.max(0, totalPaise - netPaidPaise);

  let status = BillStatus.OPEN;
  if (duePaise === 0) {
    status = BillStatus.PAID;
  } else if (netPaidPaise > 0) {
    status = BillStatus.PARTIALLY_PAID;
  }

  return { netPaidPaise, duePaise, status };
}

export function formatSequentialBillNumber(sequence: number, now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const padded = String(sequence).padStart(5, '0');
  return `INV-${year}${month}-${padded}`;
}

export type BillingOutboxTopic =
  'bill.generated' | 'bill.updated' | 'payment.succeeded' | 'payment.failed' | 'refund.processed';

export interface BillLineDto {
  id: string;
  orderItemId: string | null;
  lineType: BillLineType;
  description: string;
  quantity: number;
  unitAmountPaise: number;
  lineAmountPaise: number;
}

export interface PaymentAttemptDto {
  id: string;
  billId: string;
  method: PaymentMethod;
  provider: PaymentProvider;
  amountPaise: number;
  status: PaymentStatus;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  qrPayloadUrl: string | null;
  receiptRef: string | null;
  failureReason: string | null;
  reconcileAttempts: number;
  lastReconciledAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface RefundDto {
  id: string;
  billId: string;
  paymentAttemptId: string;
  amountPaise: number;
  reason: string;
  status: RefundStatus;
  gatewayRefundId: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface BillItemGstDto {
  lineId?: string;
  orderItemId: string | null;
  description: string;
  quantity: number;
  unitAmountPaise: number;
  lineAmountPaise: number;
  discountSharePaise: number;
  taxablePaise: number;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  lineTotalWithTaxPaise: number;
}

export interface BillAuditEntryDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUserId: string | null;
  actorRole: string;
  beforeJson: unknown | null;
  afterJson: unknown | null;
  createdAt: string;
}

export interface BillingPeriodBucketDto {
  key: string;
  label: string;
  billsCount: number;
  completedBillsCount: number;
  grossSalesPaise: number;
  discountPaise: number;
  gstPaise: number;
  collectedPaise: number;
  refundedPaise: number;
  netRevenuePaise: number;
}

export interface BillingAnalyticsDto {
  timezone: string;
  generatedAt: string;
  today: {
    dateKey: string;
    totalSalesPaise: number;
    collectedNetPaise: number;
    cashCollectedPaise: number;
    upiCollectedPaise: number;
    upiManualPaise: number;
    razorpayOnlinePaise: number;
    cardCollectedPaise: number;
    pendingPaymentsPaise: number;
    pendingBillsCount: number;
    gstCollectedPaise: number;
    completedBillsCount: number;
    openBillsCount: number;
    partialBillsCount: number;
    voidedBillsCount: number;
    refundedTodayPaise: number;
  };
  allTime: {
    totalPaidBillsCount: number;
    totalNetCollectedPaise: number;
    totalPendingDuePaise: number;
  };
  daily: BillingPeriodBucketDto[];
  weekly: BillingPeriodBucketDto[];
  monthly: BillingPeriodBucketDto[];
}

/**
 * Distributes bill-level discount, taxable base, CGST, and SGST proportionally
 * across item lines using Hamilton's largest-remainder method so line sums always
 * reconcile to exact integer paise totals.
 */
export function distributeIntegerPaise(totalPaise: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (totalPaise === 0 || totalWeight === 0) {
    return weights.map((_, idx) => (idx === 0 ? totalPaise : 0));
  }

  const sign = totalPaise < 0 ? -1 : 1;
  const absTotal = Math.abs(totalPaise);
  const exactShares = weights.map((w) => (absTotal * Math.max(0, w)) / totalWeight);
  const floors = exactShares.map((v) => Math.floor(v));
  let remainder = absTotal - floors.reduce((s, v) => s + v, 0);

  const ranked = exactShares
    .map((v, idx) => ({ idx, frac: v - (floors[idx] ?? 0) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < ranked.length && remainder > 0; i++) {
    const entry = ranked[i];
    if (!entry) break;
    floors[entry.idx] = (floors[entry.idx] ?? 0) + 1;
    remainder -= 1;
  }

  return floors.map((v) => v * sign);
}

export function computeItemWiseGstBreakdown(params: {
  itemLines: Array<{
    id?: string;
    orderItemId: string | null;
    description: string;
    quantity: number;
    unitAmountPaise: number;
    lineAmountPaise: number;
  }>;
  discountPaise: number;
  taxMode: TaxMode;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
}): BillItemGstDto[] {
  if (params.itemLines.length === 0) return [];
  const weights = params.itemLines.map((l) => Math.max(0, l.lineAmountPaise));
  const discountShares = distributeIntegerPaise(params.discountPaise, weights);
  const cgstShares =
    params.taxMode === TaxMode.NONE
      ? weights.map(() => 0)
      : distributeIntegerPaise(params.cgstPaise, weights);
  const sgstShares =
    params.taxMode === TaxMode.NONE
      ? weights.map(() => 0)
      : distributeIntegerPaise(params.sgstPaise, weights);

  return params.itemLines.map((line, i) => {
    const discountSharePaise = discountShares[i] ?? 0;
    const netLinePaise = Math.max(0, line.lineAmountPaise - discountSharePaise);
    const cgst = cgstShares[i] ?? 0;
    const sgst = sgstShares[i] ?? 0;

    if (params.taxMode === TaxMode.INCLUSIVE) {
      const taxablePaise = Math.max(0, netLinePaise - cgst - sgst);
      return {
        lineId: line.id,
        orderItemId: line.orderItemId,
        description: line.description,
        quantity: line.quantity,
        unitAmountPaise: line.unitAmountPaise,
        lineAmountPaise: line.lineAmountPaise,
        discountSharePaise,
        taxablePaise,
        gstRateBps: params.gstRateBps,
        cgstPaise: cgst,
        sgstPaise: sgst,
        lineTotalWithTaxPaise: netLinePaise,
      };
    }

    if (params.taxMode === TaxMode.EXCLUSIVE) {
      return {
        lineId: line.id,
        orderItemId: line.orderItemId,
        description: line.description,
        quantity: line.quantity,
        unitAmountPaise: line.unitAmountPaise,
        lineAmountPaise: line.lineAmountPaise,
        discountSharePaise,
        taxablePaise: netLinePaise,
        gstRateBps: params.gstRateBps,
        cgstPaise: cgst,
        sgstPaise: sgst,
        lineTotalWithTaxPaise: netLinePaise + cgst + sgst,
      };
    }

    return {
      lineId: line.id,
      orderItemId: line.orderItemId,
      description: line.description,
      quantity: line.quantity,
      unitAmountPaise: line.unitAmountPaise,
      lineAmountPaise: line.lineAmountPaise,
      discountSharePaise,
      taxablePaise: netLinePaise,
      gstRateBps: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      lineTotalWithTaxPaise: netLinePaise,
    };
  });
}

export interface BillSummaryDto {
  id: string;
  sessionId: string;
  billNumber: string;
  status: BillStatus;
  subtotalPaise: number;
  discountPaise: number;
  discountReason: string | null;
  taxMode: TaxMode;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  paidPaise: number;
  refundedPaise: number;
  netPaidPaise: number;
  duePaise: number;
  gstinSnapshot: string | null;
  outletNameSnapshot: string;
  outletAddressSnapshot: string | null;
  receiptFooter?: string | null;
  tableNumber: string;
  tableLabel: string | null;
  voidReason: string | null;
  customerId?: string | null;
  couponId?: string | null;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountPaise?: number;
  couponDiscountPaise?: number;
  orderType?: OrderType;
  serviceChargeRateBps?: number;
  serviceChargePaise?: number;
  serviceChargeOptOut?: boolean;
  tipPaise?: number;
  tipPaymentMethod?: PaymentMethod | null;
  deliveryChargePaise?: number;
  parentBillId?: string | null;
  splitType?: SplitType;
  splitShareIndex?: number | null;
  splitTotalShares?: number | null;
  isHeld?: boolean;
  finalizedAt: string;
  paidAt: string | null;
  createdAt: string;
  lines: BillLineDto[];
  itemGstBreakdown?: BillItemGstDto[];
  paymentAttempts: PaymentAttemptDto[];
  refunds: RefundDto[];
}

export interface DiscountLimitConfig {
  cashierMaxPercent: number;
  managerMaxPercent: number;
}

export interface DiscountAuthResult {
  allowed: boolean;
  requiresManagerApproval: boolean;
  maxAllowedPercent: number;
  reason?: string;
}

export function validateDiscountAuthorization(
  role: string | undefined,
  discountPercent: number,
  config: DiscountLimitConfig = { cashierMaxPercent: 5, managerMaxPercent: 20 },
): DiscountAuthResult {
  if (discountPercent <= 0) {
    return { allowed: true, requiresManagerApproval: false, maxAllowedPercent: 100 };
  }

  if (role === 'OWNER' || role === 'SUPER_ADMIN') {
    return { allowed: true, requiresManagerApproval: false, maxAllowedPercent: 100 };
  }

  if (role === 'MANAGER') {
    if (discountPercent <= config.managerMaxPercent) {
      return {
        allowed: true,
        requiresManagerApproval: false,
        maxAllowedPercent: config.managerMaxPercent,
      };
    }
    return {
      allowed: false,
      requiresManagerApproval: true,
      maxAllowedPercent: config.managerMaxPercent,
      reason: `Manager discount limit is ${config.managerMaxPercent}%. Requires Owner authorization.`,
    };
  }

  if (role === 'CASHIER') {
    if (discountPercent <= config.cashierMaxPercent) {
      return {
        allowed: true,
        requiresManagerApproval: false,
        maxAllowedPercent: config.cashierMaxPercent,
      };
    }
    return {
      allowed: false,
      requiresManagerApproval: true,
      maxAllowedPercent: config.cashierMaxPercent,
      reason: `Cashier discount limit is ${config.cashierMaxPercent}%. Requires Manager or Owner PIN.`,
    };
  }

  return {
    allowed: false,
    requiresManagerApproval: true,
    maxAllowedPercent: 0,
    reason: `Role ${role ?? 'UNKNOWN'} has no discount authorization privilege.`,
  };
}

export interface EqualSplitInput {
  subtotalPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  deliveryChargePaise: number;
  tipPaise: number;
  totalPaise: number;
  splitCount: number;
}

export interface SplitSharePaise {
  shareIndex: number;
  subtotalPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  deliveryChargePaise: number;
  tipPaise: number;
  totalPaise: number;
}

export function calculateEqualSplitBills(input: EqualSplitInput): SplitSharePaise[] {
  const { splitCount } = input;
  if (!Number.isInteger(splitCount) || splitCount < 2 || splitCount > 50) {
    throw new Error('splitCount must be an integer between 2 and 50');
  }

  const weights = Array(splitCount).fill(1);
  const subtotalShares = distributeIntegerPaise(input.subtotalPaise, weights);
  const discountShares = distributeIntegerPaise(input.discountPaise, weights);
  const serviceChargeShares = distributeIntegerPaise(input.serviceChargePaise, weights);
  const cgstShares = distributeIntegerPaise(input.cgstPaise, weights);
  const sgstShares = distributeIntegerPaise(input.sgstPaise, weights);
  const deliveryChargeShares = distributeIntegerPaise(input.deliveryChargePaise, weights);
  const tipShares = distributeIntegerPaise(input.tipPaise, weights);
  const totalShares = distributeIntegerPaise(input.totalPaise, weights);

  return Array.from({ length: splitCount }, (_, i) => ({
    shareIndex: i,
    subtotalPaise: subtotalShares[i] ?? 0,
    discountPaise: discountShares[i] ?? 0,
    serviceChargePaise: serviceChargeShares[i] ?? 0,
    cgstPaise: cgstShares[i] ?? 0,
    sgstPaise: sgstShares[i] ?? 0,
    deliveryChargePaise: deliveryChargeShares[i] ?? 0,
    tipPaise: tipShares[i] ?? 0,
    totalPaise: totalShares[i] ?? 0,
  }));
}

export interface ItemSplitItemInput {
  orderItemId: string;
  description: string;
  unitAmountPaise: number;
  quantity: number;
  lineAmountPaise: number;
  billIndex: number; // which child bill this item is assigned to
}

export interface ItemSplitInput {
  items: ItemSplitItemInput[];
  splitCount: number;
  gstRateBps: number;
  taxMode: TaxMode;
  totalDiscountPaise: number;
  serviceChargeRateBps: number;
  serviceChargeOptOut?: boolean;
  roundOffEnabled?: boolean;
}

export function calculateItemSplitBills(
  input: ItemSplitInput,
): Array<BillCalculationResult & { shareIndex: number; items: ItemSplitItemInput[] }> {
  const {
    splitCount,
    items,
    gstRateBps,
    taxMode,
    totalDiscountPaise,
    serviceChargeRateBps,
    serviceChargeOptOut = false,
    roundOffEnabled = false,
  } = input;

  if (!Number.isInteger(splitCount) || splitCount < 2 || splitCount > 50) {
    throw new Error('splitCount must be between 2 and 50');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('At least one item assignment is required');
  }

  const billsItems: ItemSplitItemInput[][] = Array.from({ length: splitCount }, () => []);
  for (const it of items) {
    if (!Number.isInteger(it.quantity) || it.quantity < 1) {
      throw new Error(`Item ${it.orderItemId} quantity must be a positive integer`);
    }
    if (!Number.isInteger(it.billIndex) || it.billIndex < 0 || it.billIndex >= splitCount) {
      throw new Error(`Item ${it.orderItemId} assigned to invalid billIndex ${it.billIndex}`);
    }
    const bucket = billsItems[it.billIndex];
    if (bucket) {
      bucket.push(it);
    }
  }

  const subtotals = billsItems.map((bItems) =>
    bItems.reduce((acc, it) => acc + it.lineAmountPaise, 0),
  );
  const discountShares = distributeIntegerPaise(totalDiscountPaise, subtotals);

  return billsItems.map((bItems, idx) => {
    const itemsSubtotalPaise = subtotals[idx] ?? 0;
    const discountPaise = discountShares[idx] ?? 0;

    const calc = calculateBillTotalsPaise({
      itemsSubtotalPaise,
      discountPaise,
      gstRateBps,
      taxMode,
      roundOffEnabled,
      serviceChargeRateBps,
      serviceChargeOptOut,
    });

    return {
      shareIndex: idx,
      items: bItems,
      ...calc,
    };
  });
}
