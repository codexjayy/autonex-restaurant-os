import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateBillTotalsPaise,
  calculateEqualSplitBills,
  calculateItemSplitBills,
  calculateServiceChargePaise,
  computeBillPaymentProgress,
  computeItemWiseGstBreakdown,
  formatSequentialBillNumber,
  validateDiscountAuthorization,
} from './billing';
import { BillStatus, TaxMode } from './enums';

test('calculateBillTotalsPaise computes EXCLUSIVE, INCLUSIVE, and NONE tax modes with integer paise & optional round-off', () => {
  // 1. EXCLUSIVE 5% GST after ₹50 discount on ₹1000 subtotal => taxable ₹950, CGST ₹23.75, SGST ₹23.75 => ₹997.50
  const excl = calculateBillTotalsPaise({
    itemsSubtotalPaise: 100000,
    discountPaise: 5000,
    gstRateBps: 500,
    taxMode: TaxMode.EXCLUSIVE,
    roundOffEnabled: false,
  });
  assert.equal(excl.taxablePaise, 95000);
  assert.equal(excl.cgstPaise, 2375);
  assert.equal(excl.sgstPaise, 2375);
  assert.equal(excl.totalTaxPaise, 4750);
  assert.equal(excl.roundOffPaise, 0);
  assert.equal(excl.totalPaise, 99750);

  // With round-off enabled: ₹997.50 rounds half-up to ₹998.00 (+50 paise)
  const exclRounded = calculateBillTotalsPaise({
    itemsSubtotalPaise: 100000,
    discountPaise: 5000,
    gstRateBps: 500,
    taxMode: TaxMode.EXCLUSIVE,
    roundOffEnabled: true,
  });
  assert.equal(exclRounded.roundOffPaise, 50);
  assert.equal(exclRounded.totalPaise, 99800);

  // 2. INCLUSIVE 5% GST on ₹1050 menu total => taxable ₹1000, total GST ₹50, grand total stays ₹1050
  const incl = calculateBillTotalsPaise({
    itemsSubtotalPaise: 105000,
    discountPaise: 0,
    gstRateBps: 500,
    taxMode: TaxMode.INCLUSIVE,
    roundOffEnabled: false,
  });
  assert.equal(incl.taxablePaise, 100000);
  assert.equal(incl.cgstPaise + incl.sgstPaise, 5000);
  assert.equal(incl.taxablePaise + incl.totalTaxPaise, 105000);
  assert.equal(incl.totalPaise, 105000);

  // 3. NONE tax mode charges zero GST even if outlet gstRateBps > 0
  const nonGst = calculateBillTotalsPaise({
    itemsSubtotalPaise: 42000,
    discountPaise: 2000,
    gstRateBps: 500,
    taxMode: TaxMode.NONE,
  });
  assert.equal(nonGst.cgstPaise, 0);
  assert.equal(nonGst.sgstPaise, 0);
  assert.equal(nonGst.totalPaise, 40000);
});

test('computeBillPaymentProgress tracks partial payments, refunds, and full settlement cleanly', () => {
  const partial = computeBillPaymentProgress({
    totalPaise: 100000,
    succeededAllocatedPaise: 40000,
    refundedPaise: 0,
  });
  assert.equal(partial.netPaidPaise, 40000);
  assert.equal(partial.duePaise, 60000);
  assert.equal(partial.status, BillStatus.PARTIALLY_PAID);

  const paid = computeBillPaymentProgress({
    totalPaise: 100000,
    succeededAllocatedPaise: 100000,
    refundedPaise: 0,
  });
  assert.equal(paid.duePaise, 0);
  assert.equal(paid.status, BillStatus.PAID);

  const refunded = computeBillPaymentProgress({
    totalPaise: 100000,
    succeededAllocatedPaise: 100000,
    refundedPaise: 25000,
  });
  assert.equal(refunded.netPaidPaise, 75000);
  assert.equal(refunded.duePaise, 25000);
  assert.equal(refunded.status, BillStatus.PARTIALLY_PAID);

  assert.equal(
    formatSequentialBillNumber(42, new Date('2026-11-11T12:00:00Z')),
    'INV-202611-00042',
  );
});

test('computeItemWiseGstBreakdown reconciles item-level taxable, discount, CGST and SGST paise to bill totals', () => {
  const totals = calculateBillTotalsPaise({
    itemsSubtotalPaise: 70000,
    discountPaise: 5000,
    gstRateBps: 500,
    taxMode: TaxMode.EXCLUSIVE,
    roundOffEnabled: false,
  });

  const rows = computeItemWiseGstBreakdown({
    itemLines: [
      {
        id: 'l1',
        orderItemId: 'oi1',
        description: 'Paneer Tikka',
        quantity: 1,
        unitAmountPaise: 29900,
        lineAmountPaise: 29900,
      },
      {
        id: 'l2',
        orderItemId: 'oi2',
        description: 'Dal Makhani',
        quantity: 2,
        unitAmountPaise: 20050,
        lineAmountPaise: 40100,
      },
    ],
    discountPaise: totals.discountPaise,
    taxMode: TaxMode.EXCLUSIVE,
    gstRateBps: 500,
    cgstPaise: totals.cgstPaise,
    sgstPaise: totals.sgstPaise,
  });

  assert.equal(rows.length, 2);
  assert.equal(
    rows.reduce((s, r) => s + r.discountSharePaise, 0),
    totals.discountPaise,
  );
  assert.equal(
    rows.reduce((s, r) => s + r.taxablePaise, 0),
    totals.taxablePaise,
  );
  assert.equal(
    rows.reduce((s, r) => s + r.cgstPaise, 0),
    totals.cgstPaise,
  );
  assert.equal(
    rows.reduce((s, r) => s + r.sgstPaise, 0),
    totals.sgstPaise,
  );
});

test('calculateServiceChargePaise respects rates and CCPA customer opt-out', () => {
  // 10% service charge on Rs 1000 order with Rs 100 discount = net Rs 900 -> Rs 90 (9000 paise)
  const sc1 = calculateServiceChargePaise({
    subtotalPaise: 100000,
    discountPaise: 10000,
    serviceChargeRateBps: 1000,
  });
  assert.equal(sc1, 9000);

  // CCPA Opt-Out -> 0 paise
  const scOptOut = calculateServiceChargePaise({
    subtotalPaise: 100000,
    discountPaise: 10000,
    serviceChargeRateBps: 1000,
    optOut: true,
  });
  assert.equal(scOptOut, 0);

  // 0 rate -> 0 paise
  const scZero = calculateServiceChargePaise({
    subtotalPaise: 50000,
    discountPaise: 0,
    serviceChargeRateBps: 0,
  });
  assert.equal(scZero, 0);
});

test('calculateBillTotalsPaise handles service charge, tip, delivery fee, and round-off', () => {
  const result = calculateBillTotalsPaise({
    itemsSubtotalPaise: 100000, // 1000.00
    discountPaise: 10000, // 100.00 -> net 900.00
    serviceChargeRateBps: 1000, // 10% on 900.00 = 90.00 (9000 paise)
    gstRateBps: 500, // 5% on 990.00 = 49.50 (CGST 2475 + SGST 2475 = 4950 paise)
    deliveryChargePaise: 5000, // 50.00
    tipPaise: 2000, // 20.00
    taxMode: TaxMode.EXCLUSIVE,
    roundOffEnabled: true,
  });

  assert.equal(result.serviceChargePaise, 9000);
  assert.equal(result.taxablePaise, 99000); // 900 + 90
  assert.equal(result.totalTaxPaise, 4950);
  assert.equal(result.cgstPaise, 2475);
  assert.equal(result.sgstPaise, 2475);
  assert.equal(result.deliveryChargePaise, 5000);
  assert.equal(result.tipPaise, 2000);

  // Pre-round total = 90000 + 9000 + 4950 + 5000 + 2000 = 110950 (Rs 1109.50)
  // Round to nearest 100 paise -> 111000 (Rs 1110.00), roundOffPaise = +50
  assert.equal(result.totalPaise, 111000);
  assert.equal(result.roundOffPaise, 50);
});

test('validateDiscountAuthorization enforces role-based discount ceilings', () => {
  const limits = { cashierMaxPercent: 5, managerMaxPercent: 20 };

  // Cashier up to 5%
  assert.equal(validateDiscountAuthorization('CASHIER', 5, limits).allowed, true);
  assert.equal(validateDiscountAuthorization('CASHIER', 7, limits).allowed, false);
  assert.equal(validateDiscountAuthorization('CASHIER', 7, limits).requiresManagerApproval, true);

  // Manager up to 20%
  assert.equal(validateDiscountAuthorization('MANAGER', 20, limits).allowed, true);
  assert.equal(validateDiscountAuthorization('MANAGER', 25, limits).allowed, false);
  assert.equal(validateDiscountAuthorization('MANAGER', 25, limits).requiresManagerApproval, true);

  // Owner unlimited
  assert.equal(validateDiscountAuthorization('OWNER', 50, limits).allowed, true);
  assert.equal(validateDiscountAuthorization('OWNER', 100, limits).allowed, true);

  // Waiter or unauthorized
  assert.equal(validateDiscountAuthorization('WAITER', 5, limits).allowed, false);
});

test('calculateEqualSplitBills distributes integer paise exactly without penny discrepancies', () => {
  // Rs 100.01 total split 3 ways: 3334, 3334, 3333 = 10001
  const shares = calculateEqualSplitBills({
    subtotalPaise: 8001,
    discountPaise: 0,
    serviceChargePaise: 0,
    cgstPaise: 1000,
    sgstPaise: 1000,
    deliveryChargePaise: 0,
    tipPaise: 0,
    totalPaise: 10001,
    splitCount: 3,
  });

  assert.equal(shares.length, 3);
  const sumTotal = shares.reduce((acc, s) => acc + s.totalPaise, 0);
  assert.equal(sumTotal, 10001);

  const sumSubtotal = shares.reduce((acc, s) => acc + s.subtotalPaise, 0);
  assert.equal(sumSubtotal, 8001);

  const sumCgst = shares.reduce((acc, s) => acc + s.cgstPaise, 0);
  assert.equal(sumCgst, 1000);
});

test('calculateItemSplitBills assigns items and calculates separate valid bills', () => {
  const splitResult = calculateItemSplitBills({
    splitCount: 2,
    items: [
      {
        orderItemId: 'item-1',
        description: 'Pizza',
        unitAmountPaise: 50000,
        quantity: 1,
        lineAmountPaise: 50000,
        billIndex: 0,
      },
      {
        orderItemId: 'item-2',
        description: 'Pasta',
        unitAmountPaise: 30000,
        quantity: 1,
        lineAmountPaise: 30000,
        billIndex: 1,
      },
    ],
    gstRateBps: 500,
    taxMode: TaxMode.EXCLUSIVE,
    totalDiscountPaise: 8000, // 80.00 discount split proportionally (5/8 to pizza, 3/8 to pasta)
    serviceChargeRateBps: 0,
    roundOffEnabled: true,
  });

  assert.equal(splitResult.length, 2);
  const bill0 = splitResult[0];
  const bill1 = splitResult[1];
  assert.ok(bill0);
  assert.ok(bill1);

  // Bill 0 (Pizza): Subtotal 50000, discount 5000 -> net 45000, tax 5% = 2250 -> 47250 -> round 47300 (+50)
  assert.equal(bill0.itemsSubtotalPaise, 50000);
  assert.equal(bill0.discountPaise, 5000);
  assert.equal(bill0.taxablePaise, 45000);
  assert.equal(bill0.totalTaxPaise, 2250);
  assert.equal(bill0.totalPaise, 47300);

  // Bill 1 (Pasta): Subtotal 30000, discount 3000 -> net 27000, tax 5% = 1350 -> 28350 -> round 28400 (+50)
  assert.equal(bill1.itemsSubtotalPaise, 30000);
  assert.equal(bill1.discountPaise, 3000);
  assert.equal(bill1.taxablePaise, 27000);
  assert.equal(bill1.totalTaxPaise, 1350);
  assert.equal(bill1.totalPaise, 28400);
});
