import { hasPermission, Permissions } from '@autonex/permissions';
import {
  BillLineType,
  BillStatus,
  BillSummaryDto,
  DiningSessionStatus,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
} from '@autonex/shared';
import type { BillItemLine } from '../../../components/pos/split-bill-dialog';
import type { FloorSessionTableDto, ManualPaymentMethod } from '../../../lib/api-client';
import { ApiError } from '../../../lib/api-client';

const FINANCIAL_ROLES = new Set<string>([StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER]);

export function canManageBilling(role?: string): boolean {
  if (!role) return false;
  if (FINANCIAL_ROLES.has(role)) return true;
  return (
    hasPermission(role, Permissions.BILLING_MANAGE) ||
    hasPermission(role, Permissions.PAYMENT_MANAGE)
  );
}

export function formatGstRateLabel(gstRateBps: number, half = false): string {
  const effectiveBps = half ? gstRateBps / 2 : gstRateBps;
  const pct = effectiveBps / 100;
  return Number.isInteger(pct)
    ? `${pct}%`
    : `${pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

const MAX_PAYMENT_INTEGER_DIGITS = 8;
const VALID_RUPEES_PATTERN = /^\d+(?:\.\d{1,2})?$/;

export function formatPaiseToRupeesInput(paise: number): string {
  if (!Number.isFinite(paise) || paise <= 0) return '0';
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

/**
 * Sanitizes direct keyboard, numpad, or pasted rupee input.
 * - Strips currency symbols (₹), commas, and whitespace
 * - Rejects negative signs, scientific notation, and non-numeric characters
 * - Allows at most one decimal point and up to 2 decimal places
 * - Preserves intermediate editing states such as '' or '162.'
 */
export function sanitizeRupeesInput(raw: string): string {
  const stripped = raw.replace(/[₹,\s]/g, '');
  let out = '';
  let hasDot = false;
  let decimalCount = 0;
  let integerCount = 0;

  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i]!;
    if (ch >= '0' && ch <= '9') {
      if (hasDot) {
        if (decimalCount < 2) {
          out += ch;
          decimalCount += 1;
        }
      } else if (integerCount < MAX_PAYMENT_INTEGER_DIGITS) {
        out += ch;
        integerCount += 1;
      }
    } else if (ch === '.' && !hasDot) {
      hasDot = true;
      out = out === '' ? '0.' : `${out}.`;
    }
  }

  return out;
}

export function parseRupeesInputToPaise(input: string): number | null {
  const cleaned = input.trim();
  if (!cleaned || !VALID_RUPEES_PATTERN.test(cleaned)) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}

export function calculateCashChangePaise(
  tenderedPaise: number,
  collectPaise: number,
): {
  isSufficient: boolean;
  changePaise: number;
  appliedAmountPaise: number;
} {
  if (collectPaise <= 0 || tenderedPaise <= 0) {
    return { isSufficient: false, changePaise: 0, appliedAmountPaise: 0 };
  }
  const isSufficient = tenderedPaise >= collectPaise;
  return {
    isSufficient,
    changePaise: isSufficient ? tenderedPaise - collectPaise : 0,
    appliedAmountPaise: collectPaise,
  };
}

export function validateManualPaymentAmount(
  duePaise: number,
  customRupeesStr: string,
  useCustomAmount: boolean,
): { amountPaise: number | null; error: string | null } {
  if (duePaise <= 0) {
    return { amountPaise: null, error: 'Bill has no remaining balance due.' };
  }
  if (!useCustomAmount) {
    return { amountPaise: duePaise, error: null };
  }
  const parsed = parseRupeesInputToPaise(customRupeesStr);
  if (parsed === null || parsed < 1) {
    return { amountPaise: null, error: 'Enter a valid payment amount greater than ₹0.' };
  }
  if (parsed > duePaise) {
    return {
      amountPaise: null,
      error: `Amount exceeds remaining due (₹${formatPaiseToRupeesInput(duePaise)}).`,
    };
  }
  return { amountPaise: parsed, error: null };
}

export function isSplitEligibleBill(bill: BillSummaryDto | null | undefined): boolean {
  if (!bill) return false;
  if (bill.status !== BillStatus.OPEN) return false;
  if (bill.paidPaise > 0) return false;
  return bill.lines.some((l) => l.lineType === BillLineType.ITEM && Boolean(l.orderItemId));
}

export function mapBillLinesToSplitItems(bill: BillSummaryDto): BillItemLine[] {
  return bill.lines
    .filter((l) => l.lineType === BillLineType.ITEM && Boolean(l.orderItemId))
    .map((l) => ({
      id: l.id,
      orderItemId: l.orderItemId,
      name: l.description,
      quantity: l.quantity,
      unitPricePaise: l.unitAmountPaise,
      lineTotalPaise: l.lineAmountPaise,
    }));
}

export function formatPaymentMethodLabel(
  method: PaymentMethod | ManualPaymentMethod | string,
): string {
  switch (method) {
    case PaymentMethod.CASH:
      return 'Cash';
    case PaymentMethod.UPI_MANUAL:
      return 'UPI';
    case PaymentMethod.UPI_GATEWAY:
      return 'UPI Gateway';
    case PaymentMethod.CARD:
      return 'Card';
    default:
      return String(method).replace(/_/g, ' ');
  }
}

export function getPrimaryPaymentModeLabel(bill: BillSummaryDto): string {
  const succeeded = bill.paymentAttempts.filter((p) => p.status === PaymentStatus.SUCCEEDED);
  if (succeeded.length === 0) {
    return bill.status === BillStatus.VOID ? 'Void' : 'Unpaid';
  }
  const uniqueMethods = Array.from(
    new Set(succeeded.map((p) => formatPaymentMethodLabel(p.method))),
  );
  return uniqueMethods.join(' + ');
}

export function getEscPosPaymentMode(
  bill: BillSummaryDto,
): 'CASH' | 'CARD' | 'UPI' | 'SPLIT' | 'OTHER' {
  const succeeded = bill.paymentAttempts.filter((p) => p.status === PaymentStatus.SUCCEEDED);
  if (succeeded.length === 0) return 'OTHER';
  const distinct = new Set(succeeded.map((p) => p.method));
  if (distinct.size > 1) return 'SPLIT';
  const only = succeeded[0]!.method;
  if (only === PaymentMethod.CASH) return 'CASH';
  if (only === PaymentMethod.CARD) return 'CARD';
  if (only === PaymentMethod.UPI_MANUAL || only === PaymentMethod.UPI_GATEWAY) return 'UPI';
  return 'OTHER';
}

export function filterBillsByCriteria(
  bills: BillSummaryDto[],
  statusFilter: BillStatus | 'ALL',
  searchQuery: string,
): BillSummaryDto[] {
  const q = searchQuery.trim().toLowerCase();
  return bills.filter((bill) => {
    if (statusFilter !== 'ALL' && bill.status !== statusFilter) return false;
    if (!q) return true;
    return (
      bill.billNumber.toLowerCase().includes(q) ||
      bill.tableNumber.toLowerCase().includes(q) ||
      (bill.tableLabel?.toLowerCase().includes(q) ?? false) ||
      bill.sessionId.toLowerCase().includes(q)
    );
  });
}

export interface BillableFloorSessionRow {
  tableId: string;
  tableNumber: string;
  tableLabel: string | null;
  sessionId: string;
  sessionStatus: DiningSessionStatus;
  activeOrdersCount: number;
  runningTotalPaise: number;
  activeBillId: string | null;
  activeBillNumber: string | null;
  activeBillStatus: string | null;
}

export function extractBillableFloorSessions(
  tables: FloorSessionTableDto[],
): BillableFloorSessionRow[] {
  const rows: BillableFloorSessionRow[] = [];
  for (const table of tables) {
    const sess = table.activeSession;
    if (!sess) continue;
    if (
      sess.status !== DiningSessionStatus.ACTIVE &&
      sess.status !== DiningSessionStatus.BILL_REQUESTED
    ) {
      continue;
    }
    const activeOrdersCount = sess.orders.filter((o) => o.kitchenStatus !== 'CANCELLED').length;
    const runningTotalPaise = sess.runningTotalPaise || sess.balance?.subtotalPaise || 0;
    if (activeOrdersCount === 0 && !sess.activeBill) continue;
    rows.push({
      tableId: table.id,
      tableNumber: table.tableNumber,
      tableLabel: table.label ?? null,
      sessionId: sess.id,
      sessionStatus: sess.status,
      activeOrdersCount,
      runningTotalPaise,
      activeBillId: sess.activeBill?.id ?? null,
      activeBillNumber: sess.activeBill?.billNumber ?? null,
      activeBillStatus: sess.activeBill?.status ? String(sess.activeBill.status) : null,
    });
  }
  return rows.sort((a, b) => {
    if (
      a.sessionStatus === DiningSessionStatus.BILL_REQUESTED &&
      b.sessionStatus !== DiningSessionStatus.BILL_REQUESTED
    ) {
      return -1;
    }
    if (
      b.sessionStatus === DiningSessionStatus.BILL_REQUESTED &&
      a.sessionStatus !== DiningSessionStatus.BILL_REQUESTED
    ) {
      return 1;
    }
    return a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true });
  });
}

export function extractBillingErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export function isLatestWorkspaceLoad(loadSeq: number, latestSeq: number): boolean {
  return loadSeq === latestSeq;
}

export function resolveDesiredBillId(opts: {
  preferredBillId?: string | null;
  currentSelectedBillId?: string | null;
  requestedBillId?: string | null;
}): string | null {
  return opts.preferredBillId ?? opts.currentSelectedBillId ?? opts.requestedBillId ?? null;
}

export function pickSessionBill(bills: BillSummaryDto[], sessionId: string): BillSummaryDto | null {
  const sessionBills = bills.filter(
    (b) => b.sessionId === sessionId && b.status !== BillStatus.VOID,
  );
  if (sessionBills.length === 0) return null;

  // After a split, prefer the first open/partially-paid child share over the parent bill
  const openChild = sessionBills.find(
    (b) =>
      Boolean(b.parentBillId) &&
      (b.status === BillStatus.OPEN || b.status === BillStatus.PARTIALLY_PAID),
  );
  if (openChild) return openChild;

  const openAny = sessionBills.find(
    (b) => b.status === BillStatus.OPEN || b.status === BillStatus.PARTIALLY_PAID,
  );
  return openAny ?? sessionBills[0] ?? null;
}
