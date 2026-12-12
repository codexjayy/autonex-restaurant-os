import type {
  ItemPerformanceReportDto,
  ItemSalesRowDto,
  OwnerOverviewReportDto,
} from '@/lib/api-client';

export interface DailyPaymentSummary {
  cashPaise: number;
  upiPaise: number;
  cardPaise: number;
  otherPaise: number;
  totalCollectedPaise: number;
  pendingPaise: number;
  hasPartialPayments: boolean;
}

/**
 * Normalizes the Owner Overview payment breakdown for daily sales display.
 * Handles null/empty days and flags partial-payment pending balances.
 */
export function buildDailyPaymentSummary(
  overview: OwnerOverviewReportDto | null | undefined,
): DailyPaymentSummary {
  const b = overview?.paymentBreakdown;
  const cashPaise = Math.max(0, b?.cashPaise ?? 0);
  const upiPaise = Math.max(0, b?.upiPaise ?? 0);
  const cardPaise = Math.max(0, b?.cardPaise ?? 0);
  const otherPaise = Math.max(0, b?.otherPaise ?? 0);
  const totalCollectedPaise = Math.max(
    0,
    b?.totalCollectedPaise ?? cashPaise + upiPaise + cardPaise + otherPaise,
  );
  const pendingPaise = Math.max(0, b?.pendingPaise ?? 0);

  return {
    cashPaise,
    upiPaise,
    cardPaise,
    otherPaise,
    totalCollectedPaise,
    pendingPaise,
    hasPartialPayments: pendingPaise > 0,
  };
}

/**
 * Extracts the Top N dishes strictly sorted by quantity sold descending,
 * with total sales descending as a deterministic tie-breaker.
 */
export function getTopDishesByQuantity(
  itemsReport: ItemPerformanceReportDto | null | undefined,
  limit = 5,
): ItemSalesRowDto[] {
  const rows = itemsReport?.topSellingItems;
  if (!Array.isArray(rows) || rows.length === 0) return [];

  return [...rows]
    .filter((row) => (row.quantitySold ?? 0) > 0)
    .sort((a, b) => {
      if (b.quantitySold !== a.quantitySold) {
        return b.quantitySold - a.quantitySold;
      }
      return b.totalSalesPaise - a.totalSalesPaise;
    })
    .slice(0, Math.max(1, limit));
}
