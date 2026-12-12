import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BillLineType,
  BillStatus,
  DiningSessionStatus,
  KitchenStatus,
  OrderSource,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  StaffRole,
  TaxMode,
} from '@autonex/shared';
import type { BillSummaryDto, FloorSessionTableDto } from '../../../lib/api-client';
import { ApiError } from '../../../lib/api-client';
import {
  calculateCashChangePaise,
  canManageBilling,
  extractBillableFloorSessions,
  extractBillingErrorMessage,
  filterBillsByCriteria,
  formatGstRateLabel,
  getEscPosPaymentMode,
  getPrimaryPaymentModeLabel,
  isLatestWorkspaceLoad,
  isSplitEligibleBill,
  mapBillLinesToSplitItems,
  pickSessionBill,
  parseRupeesInputToPaise,
  resolveDesiredBillId,
  sanitizeRupeesInput,
  validateManualPaymentAmount,
} from './billing-helpers';

function makeSampleBill(overrides: Partial<BillSummaryDto> = {}): BillSummaryDto {
  return {
    id: 'bill-1',
    sessionId: 'sess-1',
    billNumber: 'ORD-2026-0001',
    status: BillStatus.OPEN,
    subtotalPaise: 50000,
    discountPaise: 0,
    discountReason: null,
    taxMode: TaxMode.EXCLUSIVE,
    gstRateBps: 500,
    cgstPaise: 1250,
    sgstPaise: 1250,
    roundOffPaise: 0,
    totalPaise: 52500,
    paidPaise: 0,
    refundedPaise: 0,
    netPaidPaise: 0,
    duePaise: 52500,
    gstinSnapshot: '29AABCU9603R1ZM',
    outletNameSnapshot: 'Spice Courtyard',
    outletAddressSnapshot: 'MG Road, Bengaluru',
    tableNumber: 'T4',
    tableLabel: 'Window',
    voidReason: null,
    finalizedAt: '2026-12-10T06:00:00.000Z',
    paidAt: null,
    createdAt: '2026-12-10T06:00:00.000Z',
    lines: [
      {
        id: 'line-1',
        orderItemId: 'oi-1',
        lineType: BillLineType.ITEM,
        description: 'Paneer Tikka',
        quantity: 2,
        unitAmountPaise: 25000,
        lineAmountPaise: 50000,
      },
      {
        id: 'line-cgst',
        orderItemId: null,
        lineType: BillLineType.CGST,
        description: 'CGST (2.5%)',
        quantity: 1,
        unitAmountPaise: 1250,
        lineAmountPaise: 1250,
      },
    ],
    paymentAttempts: [],
    refunds: [],
    ...overrides,
  };
}

test('canManageBilling permits financial staff roles and rejects read-only roles', () => {
  assert.equal(canManageBilling(StaffRole.OWNER), true);
  assert.equal(canManageBilling(StaffRole.MANAGER), true);
  assert.equal(canManageBilling(StaffRole.CASHIER), true);
  assert.equal(canManageBilling(StaffRole.WAITER), false);
  assert.equal(canManageBilling(StaffRole.KITCHEN), false);
  assert.equal(canManageBilling(undefined), false);
});

test('formatGstRateLabel formats integer and fractional GST percentages accurately', () => {
  assert.equal(formatGstRateLabel(500, true), '2.5%');
  assert.equal(formatGstRateLabel(500, false), '5%');
  assert.equal(formatGstRateLabel(1200, true), '6%');
  assert.equal(formatGstRateLabel(0, true), '0%');
});

test('validateManualPaymentAmount enforces full vs bounded partial payment amounts', () => {
  assert.deepEqual(validateManualPaymentAmount(52500, '', false), {
    amountPaise: 52500,
    error: null,
  });
  assert.deepEqual(validateManualPaymentAmount(52500, '200', true), {
    amountPaise: 20000,
    error: null,
  });
  const overDue = validateManualPaymentAmount(52500, '600', true);
  assert.equal(overDue.amountPaise, null);
  assert.match(overDue.error ?? '', /exceeds remaining due/i);

  const zeroAmt = validateManualPaymentAmount(52500, '0', true);
  assert.equal(zeroAmt.amountPaise, null);
  assert.match(zeroAmt.error ?? '', /greater than/i);

  const decimalAmt = validateManualPaymentAmount(52500, '162.75', true);
  assert.deepEqual(decimalAmt, { amountPaise: 16275, error: null });

  const negativeAmt = validateManualPaymentAmount(52500, '-50', true);
  assert.equal(negativeAmt.amountPaise, null);
  assert.match(negativeAmt.error ?? '', /greater than/i);
});

test('sanitizeRupeesInput enforces valid positive decimal currency editing', () => {
  assert.equal(sanitizeRupeesInput('162.75'), '162.75');
  assert.equal(sanitizeRupeesInput('162.759'), '162.75');
  assert.equal(sanitizeRupeesInput('-162.75'), '162.75');
  assert.equal(sanitizeRupeesInput('₹ 1,250.50'), '1250.50');
  assert.equal(sanitizeRupeesInput('abc12.3.4xyz'), '12.34');
  assert.equal(sanitizeRupeesInput('.5'), '0.5');
  assert.equal(sanitizeRupeesInput('162.'), '162.');
  assert.equal(sanitizeRupeesInput(''), '');
  assert.equal(sanitizeRupeesInput('1e5'), '15');
});

test('parseRupeesInputToPaise rejects negative, zero, scientific notation, and >2 decimals', () => {
  assert.equal(parseRupeesInputToPaise('162.75'), 16275);
  assert.equal(parseRupeesInputToPaise('0.01'), 1);
  assert.equal(parseRupeesInputToPaise('0'), null);
  assert.equal(parseRupeesInputToPaise('0.00'), null);
  assert.equal(parseRupeesInputToPaise('-10'), null);
  assert.equal(parseRupeesInputToPaise('162.755'), null);
  assert.equal(parseRupeesInputToPaise('1e3'), null);
  assert.equal(parseRupeesInputToPaise('162.'), null);
  assert.equal(parseRupeesInputToPaise('abc'), null);
});

test('calculateCashChangePaise computes sufficient vs insufficient tender accurately', () => {
  assert.deepEqual(calculateCashChangePaise(60000, 52500), {
    isSufficient: true,
    changePaise: 7500,
    appliedAmountPaise: 52500,
  });
  assert.deepEqual(calculateCashChangePaise(50000, 52500), {
    isSufficient: false,
    changePaise: 0,
    appliedAmountPaise: 52500,
  });
});

test('isSplitEligibleBill and mapBillLinesToSplitItems enforce open unpaid itemized bills', () => {
  const openBill = makeSampleBill();
  assert.equal(isSplitEligibleBill(openBill), true);
  assert.deepEqual(mapBillLinesToSplitItems(openBill), [
    {
      id: 'line-1',
      orderItemId: 'oi-1',
      name: 'Paneer Tikka',
      quantity: 2,
      unitPricePaise: 25000,
      lineTotalPaise: 50000,
    },
  ]);

  const paidBill = makeSampleBill({ status: BillStatus.PAID, paidPaise: 52500, duePaise: 0 });
  assert.equal(isSplitEligibleBill(paidBill), false);

  const equalChildBill = makeSampleBill({
    lines: [
      {
        id: 'line-share',
        orderItemId: null,
        lineType: BillLineType.ITEM,
        description: 'Equal Split (1/2) Share',
        quantity: 1,
        unitAmountPaise: 26250,
        lineAmountPaise: 26250,
      },
    ],
  });
  assert.equal(isSplitEligibleBill(equalChildBill), false);
});

test('getPrimaryPaymentModeLabel and getEscPosPaymentMode reflect real succeeded payment attempts', () => {
  const unpaid = makeSampleBill();
  assert.equal(getPrimaryPaymentModeLabel(unpaid), 'Unpaid');
  assert.equal(getEscPosPaymentMode(unpaid), 'OTHER');

  const upiPaid = makeSampleBill({
    status: BillStatus.PAID,
    paymentAttempts: [
      {
        id: 'att-1',
        billId: 'bill-1',
        method: PaymentMethod.UPI_MANUAL,
        provider: PaymentProvider.MANUAL,
        amountPaise: 52500,
        status: PaymentStatus.SUCCEEDED,
        gatewayOrderId: null,
        gatewayPaymentId: null,
        qrPayloadUrl: null,
        receiptRef: 'UTR9911',
        failureReason: null,
        reconcileAttempts: 0,
        lastReconciledAt: null,
        completedAt: '2026-12-10T06:05:00.000Z',
        createdAt: '2026-12-10T06:05:00.000Z',
      },
    ],
  });
  assert.equal(getPrimaryPaymentModeLabel(upiPaid), 'UPI');
  assert.equal(getEscPosPaymentMode(upiPaid), 'UPI');

  const multiTender = makeSampleBill({
    status: BillStatus.PAID,
    paymentAttempts: [
      ...upiPaid.paymentAttempts.map((a) => ({ ...a, amountPaise: 22500 })),
      {
        id: 'att-2',
        billId: 'bill-1',
        method: PaymentMethod.CASH,
        provider: PaymentProvider.MANUAL,
        amountPaise: 30000,
        status: PaymentStatus.SUCCEEDED,
        gatewayOrderId: null,
        gatewayPaymentId: null,
        qrPayloadUrl: null,
        receiptRef: null,
        failureReason: null,
        reconcileAttempts: 0,
        lastReconciledAt: null,
        completedAt: '2026-12-10T06:06:00.000Z',
        createdAt: '2026-12-10T06:06:00.000Z',
      },
    ],
  });
  assert.equal(getPrimaryPaymentModeLabel(multiTender), 'UPI + Cash');
  assert.equal(getEscPosPaymentMode(multiTender), 'SPLIT');
});

test('filterBillsByCriteria and extractBillableFloorSessions isolate active tables and statuses cleanly', () => {
  const bills = [
    makeSampleBill({ id: 'b1', billNumber: 'ORD-001', tableNumber: 'T1', status: BillStatus.OPEN }),
    makeSampleBill({ id: 'b2', billNumber: 'ORD-002', tableNumber: 'T2', status: BillStatus.PAID }),
  ];

  assert.equal(filterBillsByCriteria(bills, BillStatus.OPEN, '').length, 1);
  assert.equal(filterBillsByCriteria(bills, 'ALL', 't2')[0]?.id, 'b2');

  const floorTables: FloorSessionTableDto[] = [
    {
      id: 't1',
      tableNumber: '1',
      label: null,
      capacity: 4,
      tableStatus: 'OCCUPIED',
      activeSession: {
        id: 's1',
        status: DiningSessionStatus.ACTIVE,
        joinCode: '1234',
        openedAt: '2026-12-10T05:00:00.000Z',
        runningTotalPaise: 25000,
        pendingGuestsCount: 0,
        guests: [],
        orders: [
          {
            id: 'o1',
            sessionId: 's1',
            roundNumber: 1,
            kotNumber: 10,
            isAddOn: false,
            source: OrderSource.STAFF_POS,
            kitchenStatus: KitchenStatus.PREPARING,
            subtotalPaise: 25000,
            notes: null,
            createdAt: '2026-12-10T05:05:00.000Z',
            items: [],
          },
        ],
      },
    },
    {
      id: 't2',
      tableNumber: '2',
      label: 'VIP',
      capacity: 4,
      tableStatus: 'BILL_REQUESTED',
      activeSession: {
        id: 's2',
        status: DiningSessionStatus.BILL_REQUESTED,
        joinCode: '5678',
        openedAt: '2026-12-10T05:10:00.000Z',
        runningTotalPaise: 40000,
        pendingGuestsCount: 0,
        guests: [],
        orders: [
          {
            id: 'o2',
            sessionId: 's2',
            roundNumber: 1,
            kotNumber: 11,
            isAddOn: false,
            source: OrderSource.CUSTOMER_QR,
            kitchenStatus: KitchenStatus.SERVED,
            subtotalPaise: 40000,
            notes: null,
            createdAt: '2026-12-10T05:12:00.000Z',
            items: [],
          },
        ],
      },
    },
    {
      id: 't3',
      tableNumber: '3',
      label: null,
      capacity: 2,
      tableStatus: 'AVAILABLE',
      activeSession: null,
    },
  ];

  const rows = extractBillableFloorSessions(floorTables);
  assert.equal(rows.length, 2);
  // BILL_REQUESTED comes first
  assert.equal(rows[0]?.tableNumber, '2');
  assert.equal(rows[1]?.tableNumber, '1');
});

test('extractBillingErrorMessage extracts ApiError and fallback messages safely', () => {
  const apiErr = new ApiError('Payment exceeds balance due', 400, 'PAYMENT_EXCEEDS_DUE');
  assert.equal(extractBillingErrorMessage(apiErr, 'Fallback'), 'Payment exceeds balance due');
  assert.equal(extractBillingErrorMessage(new Error('Network down'), 'Fallback'), 'Network down');
  assert.equal(extractBillingErrorMessage('unknown', 'Fallback'), 'Fallback');
});

test('isLatestWorkspaceLoad rejects stale out-of-order refresh responses (Step 9G split race)', () => {
  // Simulates a concurrent sync load (seq 1) resolving after split selection load (seq 2)
  assert.equal(isLatestWorkspaceLoad(1, 2), false);
  assert.equal(isLatestWorkspaceLoad(2, 2), true);
  assert.equal(isLatestWorkspaceLoad(2, 3), false);
});

test('resolveDesiredBillId prioritizes preferred Share #1 over stale parent selection', () => {
  assert.equal(
    resolveDesiredBillId({
      preferredBillId: 'child-1',
      currentSelectedBillId: 'parent-1',
      requestedBillId: 'url-bill-1',
    }),
    'child-1',
  );
  assert.equal(
    resolveDesiredBillId({
      preferredBillId: null,
      currentSelectedBillId: 'child-1',
      requestedBillId: 'url-bill-1',
    }),
    'child-1',
  );
  assert.equal(
    resolveDesiredBillId({
      preferredBillId: null,
      currentSelectedBillId: null,
      requestedBillId: 'url-bill-1',
    }),
    'url-bill-1',
  );
});

test('pickSessionBill prefers open split child share over parent bill on reload', () => {
  const parentBill = makeSampleBill({
    id: 'parent-1',
    sessionId: 'sess-split',
    billNumber: 'INV-001',
    status: BillStatus.OPEN,
    parentBillId: null,
  });
  const child1 = makeSampleBill({
    id: 'child-1',
    sessionId: 'sess-split',
    billNumber: 'INV-002',
    status: BillStatus.OPEN,
    parentBillId: 'parent-1',
    totalPaise: 26250,
    duePaise: 26250,
  });
  const child2 = makeSampleBill({
    id: 'child-2',
    sessionId: 'sess-split',
    billNumber: 'INV-003',
    status: BillStatus.OPEN,
    parentBillId: 'parent-1',
    totalPaise: 26250,
    duePaise: 26250,
  });

  // Even when parent appears first in the list, Share #1 child is selected
  const picked = pickSessionBill([parentBill, child1, child2], 'sess-split');
  assert.equal(picked?.id, 'child-1');

  // If Share #1 is paid, Share #2 (still OPEN) is selected
  const child1Paid = { ...child1, status: BillStatus.PAID, paidPaise: 26250, duePaise: 0 };
  const pickedAfterShare1Paid = pickSessionBill([parentBill, child1Paid, child2], 'sess-split');
  assert.equal(pickedAfterShare1Paid?.id, 'child-2');
});
