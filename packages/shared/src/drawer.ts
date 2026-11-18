import { CashDrawerStatus, CashMovementType } from './enums';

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

export function calculateDrawerExpectedCash(params: {
  openingFloatPaise: number;
  cashSalesPaise: number;
  cashAdditionsPaise: number;
  cashExpensesPaise: number;
  vendorPayoutsPaise?: number;
  cashWithdrawalsPaise?: number;
}): number {
  const payouts = params.vendorPayoutsPaise ?? 0;
  const withdrawals = params.cashWithdrawalsPaise ?? 0;
  const totalOut = params.cashExpensesPaise + payouts + withdrawals;
  return params.openingFloatPaise + params.cashSalesPaise + params.cashAdditionsPaise - totalOut;
}

export function calculateDrawerVariance(actualPaise: number, expectedPaise: number): number {
  return actualPaise - expectedPaise;
}

