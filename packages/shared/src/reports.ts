export type ReportDatePreset = 'today' | 'yesterday' | 'last_7_days' | 'this_month' | 'custom';

/**
 * Returns YYYY-MM-DD for a given Date in a specific timezone (default: Asia/Kolkata).
 */
export function getBusinessDateStr(date: Date = new Date(), timezone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(date);
  } catch {
    return date.toISOString().split('T')[0] ?? '2026-11-19';
  }
}

/**
 * Parses YYYY-MM-DD in a timezone (e.g. Asia/Kolkata, UTC+05:30)
 * and returns the exact UTC Date for start-of-day (00:00:00.000 local) or end-of-day (23:59:59.999 local).
 */
export function getUtcBoundaryForDate(
  dateStr: string,
  boundary: 'start' | 'end',
  timezone = 'Asia/Kolkata',
): Date {
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = parseInt(yearStr || '2026', 10);
  const month = parseInt(monthStr || '11', 10);
  const day = parseInt(dayStr || '19', 10);

  // For Asia/Kolkata (+05:30), offset is -330 minutes
  // For standard Indian restaurant deployments:
  const isKolkata = timezone === 'Asia/Kolkata' || timezone === 'IST';
  if (isKolkata) {
    if (boundary === 'start') {
      // 00:00:00.000 IST is 18:30:00.000 UTC of previous calendar day
      return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - (5 * 60 + 30) * 60 * 1000);
    } else {
      // 23:59:59.999 IST is 18:29:59.999 UTC of current calendar day
      return new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999) - (5 * 60 + 30) * 60 * 1000);
    }
  }

  // Fallback generic local boundary
  if (boundary === 'start') {
    return new Date(`${dateStr}T00:00:00.000Z`);
  }
  return new Date(`${dateStr}T23:59:59.999Z`);
}

/**
 * Resolves date presets (today, yesterday, last_7_days, this_month, custom)
 * to exact UTC Date boundaries and ISO strings.
 */
export function getBusinessDateRange(
  preset: ReportDatePreset,
  customFrom?: string,
  customTo?: string,
  now: Date = new Date(),
  timezone = 'Asia/Kolkata',
): {
  from: Date;
  to: Date;
  fromStr: string;
  toStr: string;
  preset: ReportDatePreset;
  timezone: string;
} {
  const todayStr = getBusinessDateStr(now, timezone);
  const todayStart = getUtcBoundaryForDate(todayStr, 'start', timezone);

  switch (preset) {
    case 'today': {
      return {
        from: todayStart,
        to: getUtcBoundaryForDate(todayStr, 'end', timezone),
        fromStr: todayStr,
        toStr: todayStr,
        preset,
        timezone,
      };
    }
    case 'yesterday': {
      const yesterday = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
      const yesterdayStr = getBusinessDateStr(yesterday, timezone);
      return {
        from: getUtcBoundaryForDate(yesterdayStr, 'start', timezone),
        to: getUtcBoundaryForDate(yesterdayStr, 'end', timezone),
        fromStr: yesterdayStr,
        toStr: yesterdayStr,
        preset,
        timezone,
      };
    }
    case 'last_7_days': {
      // Last 7 calendar days ending today
      const sevenDaysAgo = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
      const sevenDaysAgoStr = getBusinessDateStr(sevenDaysAgo, timezone);
      return {
        from: getUtcBoundaryForDate(sevenDaysAgoStr, 'start', timezone),
        to: getUtcBoundaryForDate(todayStr, 'end', timezone),
        fromStr: sevenDaysAgoStr,
        toStr: todayStr,
        preset,
        timezone,
      };
    }
    case 'this_month': {
      const [y, m] = todayStr.split('-');
      const monthStartStr = `${y}-${m}-01`;
      return {
        from: getUtcBoundaryForDate(monthStartStr, 'start', timezone),
        to: getUtcBoundaryForDate(todayStr, 'end', timezone),
        fromStr: monthStartStr,
        toStr: todayStr,
        preset,
        timezone,
      };
    }
    case 'custom':
    default: {
      const validFromStr =
        customFrom && /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : todayStr;
      const validToStr = customTo && /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : todayStr;
      return {
        from: getUtcBoundaryForDate(validFromStr, 'start', timezone),
        to: getUtcBoundaryForDate(validToStr, 'end', timezone),
        fromStr: validFromStr,
        toStr: validToStr,
        preset,
        timezone,
      };
    }
  }
}

/**
 * Calculates Gross Sales (sum of subtotalPaise before discounts, refunds, or taxes).
 */
export function calculateGrossSalesPaise(bills: Array<{ subtotalPaise: number }>): number {
  return bills.reduce((acc, b) => acc + (b.subtotalPaise || 0), 0);
}

/**
 * Calculates Net Sales:
 * Net Sales = Gross Sales - Discounts - Refunds
 * Integer-safe, never negative.
 */
export function calculateNetSalesPaise(
  grossSalesPaise: number,
  discountPaise: number,
  refundPaise: number,
): number {
  return Math.max(0, grossSalesPaise - discountPaise - refundPaise);
}

/**
 * Calculates Average Order Value (AOV) in integer paise.
 */
export function calculateAverageOrderValuePaise(totalPaise: number, orderCount: number): number {
  if (orderCount <= 0 || totalPaise <= 0) return 0;
  return Math.round(totalPaise / orderCount);
}

/**
 * Groups tax lines by GST rate and calculates taxable amount, CGST, SGST, and total.
 */
export function computeGstRateBreakdown(
  lines: Array<{
    gstRateBps: number;
    taxableAmountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
  }>,
): Array<{
  gstRateBps: number;
  ratePercent: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalTaxPaise: number;
}> {
  const map = new Map<
    number,
    {
      gstRateBps: number;
      ratePercent: number;
      taxableAmountPaise: number;
      cgstPaise: number;
      sgstPaise: number;
      totalTaxPaise: number;
    }
  >();

  for (const line of lines) {
    const rateBps = line.gstRateBps ?? 500;
    let existing = map.get(rateBps);
    if (!existing) {
      existing = {
        gstRateBps: rateBps,
        ratePercent: rateBps / 100,
        taxableAmountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        totalTaxPaise: 0,
      };
      map.set(rateBps, existing);
    }
    existing.taxableAmountPaise += line.taxableAmountPaise || 0;
    existing.cgstPaise += line.cgstPaise || 0;
    existing.sgstPaise += line.sgstPaise || 0;
    existing.totalTaxPaise += (line.cgstPaise || 0) + (line.sgstPaise || 0);
  }

  return Array.from(map.values()).sort((a, b) => a.gstRateBps - b.gstRateBps);
}

/**
 * Simple, owner-friendly explanations of financial terms.
 */
export const FINANCIAL_DEFINITIONS = {
  grossSales:
    'Gross Sales is the total value of food and beverages ordered at regular menu prices before deducting any discounts or refunds.',
  discounts:
    'Discounts include promotional coupons, special owner waivers, and festive offers given to customers.',
  refunds:
    'Refunds are payments returned to guests due to order cancellations, dish returns, or billing corrections.',
  netSales:
    'Net Sales is your true business sales revenue: Gross Sales minus Discounts minus Refunds. (Taxes are excluded as they are statutory collections).',
  profitDisclaimer:
    'Note: Revenue (Net Sales) is NOT Profit. Profit equals Net Sales minus Food & Raw Material Costs, Staff Wages, Rent, Utilities, and Operating Overheads.',
  statutoryDisclaimer:
    'This tax summary is an operational restaurant report based on bill snapshots. It is for management review and does NOT constitute a statutory GST filing.',
} as const;
