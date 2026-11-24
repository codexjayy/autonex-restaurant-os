/**
 * Multi-Store, Central Kitchen & Franchise Management Domain Logic
 *
 * Core calculations:
 * - Franchise royalty and marketing fee calculations (integer paise, zero float drift)
 * - Central Kitchen replenishment indent fulfillment and transit shrinkage tracking
 * - Multi-store outlet menu pricing resolution
 * - Cross-outlet sales & performance benchmarking
 */

export enum OutletType {
  STANDARD = 'STANDARD',
  CENTRAL_KITCHEN = 'CENTRAL_KITCHEN',
  DRIVE_THRU = 'DRIVE_THRU',
  FOOD_TRUCK = 'FOOD_TRUCK',
  KIOSK = 'KIOSK',
}

export enum FranchiseModel {
  COCO = 'COCO', // Company-Owned Company-Operated
  FOFO = 'FOFO', // Franchise-Owned Franchise-Operated
  FOCO = 'FOCO', // Franchise-Owned Company-Operated
}

export enum IndentStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  IN_PRODUCTION = 'IN_PRODUCTION',
  DISPATCHED = 'DISPATCHED',
  RECEIVED = 'RECEIVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum ProductionBatchStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  QUALITY_CHECK = 'QUALITY_CHECK',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum FranchiseSettlementStatus {
  PENDING = 'PENDING',
  INVOICED = 'INVOICED',
  PAID = 'PAID',
  DISPUTED = 'DISPUTED',
}

export interface FranchiseRoyaltyInput {
  grossSalesPaise: number | bigint;
  netSalesPaise: number | bigint;
  royaltyBps: number;
  marketingBps: number;
  techFeePaise: number;
  paidPaise?: number;
}

export interface FranchiseRoyaltyCalculation {
  grossSalesPaise: number;
  netSalesPaise: number;
  royaltyBps: number;
  royaltyFeePaise: number;
  marketingBps: number;
  marketingFeePaise: number;
  techFeePaise: number;
  totalPayablePaise: number;
  paidPaise: number;
  balancePaise: number;
}

/**
 * Calculates monthly/weekly franchise royalty fee and marketing fund deduction
 * using integer paise arithmetic.
 */
export function calculateFranchiseRoyaltyPaise(
  input: FranchiseRoyaltyInput,
): FranchiseRoyaltyCalculation {
  const gross = Number(input.grossSalesPaise);
  const net = Number(input.netSalesPaise);

  if (gross < 0 || net < 0) {
    throw new Error('Sales figures cannot be negative.');
  }

  if (input.royaltyBps < 0 || input.royaltyBps > 10000) {
    throw new Error('Royalty basis points must be between 0 and 10000.');
  }

  if (input.marketingBps < 0 || input.marketingBps > 10000) {
    throw new Error('Marketing basis points must be between 0 and 10000.');
  }

  const techFee = Math.max(0, input.techFeePaise || 0);
  const paid = Math.max(0, input.paidPaise || 0);

  // Basis points: 500 bps = 5.00%
  const royaltyFeePaise = Math.round((net * input.royaltyBps) / 10000);
  const marketingFeePaise = Math.round((net * input.marketingBps) / 10000);
  const totalPayablePaise = royaltyFeePaise + marketingFeePaise + techFee;
  const balancePaise = Math.max(0, totalPayablePaise - paid);

  return {
    grossSalesPaise: gross,
    netSalesPaise: net,
    royaltyBps: input.royaltyBps,
    royaltyFeePaise,
    marketingBps: input.marketingBps,
    marketingFeePaise,
    techFeePaise: techFee,
    totalPayablePaise,
    paidPaise: paid,
    balancePaise,
  };
}

export interface IndentItemSummaryInput {
  inventoryItemId: string;
  requestedQuantity: number;
  approvedQuantity?: number | null;
  dispatchedQuantity?: number | null;
  receivedQuantity?: number | null;
  unitCostPaise: number;
}

export interface IndentFulfillmentStats {
  itemCount: number;
  totalRequestedPaise: number;
  totalApprovedPaise: number;
  totalDispatchedPaise: number;
  totalReceivedPaise: number;
  shrinkageLossPaise: number;
  fulfillmentRatePct: number;
  hasDiscrepancy: boolean;
}

/**
 * Computes fulfillment metrics and shrinkage (transit loss) between Central Kitchen dispatch
 * and receiving outlet GRN.
 */
export function calculateIndentFulfillmentSummary(
  items: IndentItemSummaryInput[],
): IndentFulfillmentStats {
  let totalRequestedPaise = 0;
  let totalApprovedPaise = 0;
  let totalDispatchedPaise = 0;
  let totalReceivedPaise = 0;
  let hasDiscrepancy = false;

  for (const item of items) {
    const cost = item.unitCostPaise || 0;
    const req = item.requestedQuantity || 0;
    const app = item.approvedQuantity ?? req;
    const disp = item.dispatchedQuantity ?? 0;
    const recv = item.receivedQuantity ?? disp;

    totalRequestedPaise += Math.round(req * cost);
    totalApprovedPaise += Math.round(app * cost);
    totalDispatchedPaise += Math.round(disp * cost);
    totalReceivedPaise += Math.round(recv * cost);

    if (disp > 0 && recv !== disp) {
      hasDiscrepancy = true;
    }
  }

  const shrinkageLossPaise = Math.max(0, totalDispatchedPaise - totalReceivedPaise);
  const fulfillmentRatePct =
    totalDispatchedPaise > 0
      ? Number(((totalReceivedPaise / totalDispatchedPaise) * 100).toFixed(2))
      : 0;

  return {
    itemCount: items.length,
    totalRequestedPaise,
    totalApprovedPaise,
    totalDispatchedPaise,
    totalReceivedPaise,
    shrinkageLossPaise,
    fulfillmentRatePct,
    hasDiscrepancy,
  };
}

/**
 * Resolves menu item selling price across multi-store outlets.
 * If an outlet override exists, it takes precedence over the base catalog price.
 */
export function resolveOutletItemPrice(
  basePricePaise: number,
  overridePricePaise?: number | null,
): number {
  if (overridePricePaise !== undefined && overridePricePaise !== null && overridePricePaise > 0) {
    return overridePricePaise;
  }
  return basePricePaise;
}

export interface OutletPerformanceInput {
  outletId: string;
  outletName: string;
  outletType: OutletType;
  franchiseModel: FranchiseModel;
  grossSalesPaise: number;
  netSalesPaise: number;
  orderCount: number;
}

export interface MultiStoreBenchmarkSummary {
  totalOutlets: number;
  totalNetSalesPaise: number;
  totalGrossSalesPaise: number;
  totalOrderCount: number;
  averageOrderValuePaise: number;
  topPerformingOutlet: {
    outletId: string;
    outletName: string;
    netSalesPaise: number;
  } | null;
}

/**
 * Aggregates multi-store financial and volume metrics for corporate HQ dashboard.
 */
export function aggregateMultiStorePerformance(
  outlets: OutletPerformanceInput[],
): MultiStoreBenchmarkSummary {
  if (outlets.length === 0) {
    return {
      totalOutlets: 0,
      totalNetSalesPaise: 0,
      totalGrossSalesPaise: 0,
      totalOrderCount: 0,
      averageOrderValuePaise: 0,
      topPerformingOutlet: null,
    };
  }

  let totalNetSalesPaise = 0;
  let totalGrossSalesPaise = 0;
  let totalOrderCount = 0;
  let topOutlet: OutletPerformanceInput | null = null;

  for (const outlet of outlets) {
    totalNetSalesPaise += outlet.netSalesPaise;
    totalGrossSalesPaise += outlet.grossSalesPaise;
    totalOrderCount += outlet.orderCount;

    if (!topOutlet || outlet.netSalesPaise > topOutlet.netSalesPaise) {
      topOutlet = outlet;
    }
  }

  const averageOrderValuePaise =
    totalOrderCount > 0 ? Math.round(totalNetSalesPaise / totalOrderCount) : 0;

  return {
    totalOutlets: outlets.length,
    totalNetSalesPaise,
    totalGrossSalesPaise,
    totalOrderCount,
    averageOrderValuePaise,
    topPerformingOutlet: topOutlet
      ? {
          outletId: topOutlet.outletId,
          outletName: topOutlet.outletName,
          netSalesPaise: topOutlet.netSalesPaise,
        }
      : null,
  };
}
