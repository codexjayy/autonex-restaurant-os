import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getBusinessDateStr,
  getBusinessDateRange,
  getUtcBoundaryForDate,
  calculateGrossSalesPaise,
  calculateNetSalesPaise,
  calculateAverageOrderValuePaise,
  computeGstRateBreakdown,
  FINANCIAL_DEFINITIONS,
} from './reports';

describe('Reports & Analytics Shared Logic', () => {
  it('correctly calculates gross sales, net sales, and average order value', () => {
    const bills = [
      { subtotalPaise: 50000 }, // ₹500
      { subtotalPaise: 30000 }, // ₹300
      { subtotalPaise: 20000 }, // ₹200
    ];

    const gross = calculateGrossSalesPaise(bills);
    assert.equal(gross, 100000); // ₹1,000

    const discounts = 15000; // ₹150
    const refunds = 5000; // ₹50
    const net = calculateNetSalesPaise(gross, discounts, refunds);
    assert.equal(net, 80000); // ₹800

    const aov = calculateAverageOrderValuePaise(gross, bills.length);
    assert.equal(aov, 33333); // ₹333.33 approx -> 33333 paise

    // Zero cases
    assert.equal(calculateAverageOrderValuePaise(0, 0), 0);
    assert.equal(calculateNetSalesPaise(1000, 2000, 0), 0); // Non-negative guard
  });

  it('correctly generates IST timezone boundaries for a given date', () => {
    const dateStr = '2026-11-19';
    const startUtc = getUtcBoundaryForDate(dateStr, 'start', 'Asia/Kolkata');
    const endUtc = getUtcBoundaryForDate(dateStr, 'end', 'Asia/Kolkata');

    // 00:00:00.000 IST on 2026-11-19 is 2026-11-18T18:30:00.000Z
    assert.equal(startUtc.toISOString(), '2026-11-18T18:30:00.000Z');

    // 23:59:59.999 IST on 2026-11-19 is 2026-11-19T18:29:59.999Z
    assert.equal(endUtc.toISOString(), '2026-11-19T18:29:59.999Z');
  });

  it('correctly resolves date presets (today, yesterday, last_7_days, this_month, custom)', () => {
    // Fixed reference time: 2026-11-19 12:00:00 UTC = 17:30 IST
    const fixedNow = new Date('2026-11-19T12:00:00.000Z');

    const today = getBusinessDateRange('today', undefined, undefined, fixedNow, 'Asia/Kolkata');
    assert.equal(today.fromStr, '2026-11-19');
    assert.equal(today.toStr, '2026-11-19');
    assert.equal(today.from.toISOString(), '2026-11-18T18:30:00.000Z');

    const yesterday = getBusinessDateRange(
      'yesterday',
      undefined,
      undefined,
      fixedNow,
      'Asia/Kolkata',
    );
    assert.equal(yesterday.fromStr, '2026-11-18');
    assert.equal(yesterday.toStr, '2026-11-18');

    const last7 = getBusinessDateRange(
      'last_7_days',
      undefined,
      undefined,
      fixedNow,
      'Asia/Kolkata',
    );
    assert.equal(last7.fromStr, '2026-11-13');
    assert.equal(last7.toStr, '2026-11-19');

    const thisMonth = getBusinessDateRange(
      'this_month',
      undefined,
      undefined,
      fixedNow,
      'Asia/Kolkata',
    );
    assert.equal(thisMonth.fromStr, '2026-11-01');
    assert.equal(thisMonth.toStr, '2026-11-19');

    const custom = getBusinessDateRange(
      'custom',
      '2026-11-10',
      '2026-11-15',
      fixedNow,
      'Asia/Kolkata',
    );
    assert.equal(custom.fromStr, '2026-11-10');
    assert.equal(custom.toStr, '2026-11-15');
  });

  it('correctly aggregates tax lines by GST rate', () => {
    const lines = [
      { gstRateBps: 500, taxableAmountPaise: 40000, cgstPaise: 1000, sgstPaise: 1000 },
      { gstRateBps: 500, taxableAmountPaise: 60000, cgstPaise: 1500, sgstPaise: 1500 },
      { gstRateBps: 1800, taxableAmountPaise: 20000, cgstPaise: 1800, sgstPaise: 1800 },
    ];

    const breakdown = computeGstRateBreakdown(lines);
    assert.equal(breakdown.length, 2);

    const fivePercent = breakdown.find((b) => b.gstRateBps === 500);
    assert.ok(fivePercent);
    assert.equal(fivePercent.taxableAmountPaise, 100000);
    assert.equal(fivePercent.cgstPaise, 2500);
    assert.equal(fivePercent.sgstPaise, 2500);
    assert.equal(fivePercent.totalTaxPaise, 5000);

    const eighteenPercent = breakdown.find((b) => b.gstRateBps === 1800);
    assert.ok(eighteenPercent);
    assert.equal(eighteenPercent.taxableAmountPaise, 20000);
    assert.equal(eighteenPercent.totalTaxPaise, 3600);
  });

  it('contains clear owner explanations and statutory disclaimers', () => {
    assert.ok(FINANCIAL_DEFINITIONS.grossSales.length > 10);
    assert.ok(FINANCIAL_DEFINITIONS.discounts.length > 10);
    assert.ok(FINANCIAL_DEFINITIONS.refunds.length > 10);
    assert.ok(FINANCIAL_DEFINITIONS.netSales.length > 10);
    assert.ok(FINANCIAL_DEFINITIONS.profitDisclaimer.includes('Revenue (Net Sales) is NOT Profit'));
    assert.ok(
      FINANCIAL_DEFINITIONS.statutoryDisclaimer.includes('NOT constitute a statutory GST filing'),
    );
  });
});
