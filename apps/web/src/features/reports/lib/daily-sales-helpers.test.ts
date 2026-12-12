import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDailyPaymentSummary, getTopDishesByQuantity } from './daily-sales-helpers';
import type { ItemPerformanceReportDto, OwnerOverviewReportDto } from '@/lib/api-client';

test('buildDailyPaymentSummary returns zeroes on empty day / null overview', () => {
  const empty = buildDailyPaymentSummary(null);
  assert.deepEqual(empty, {
    cashPaise: 0,
    upiPaise: 0,
    cardPaise: 0,
    otherPaise: 0,
    totalCollectedPaise: 0,
    pendingPaise: 0,
    hasPartialPayments: false,
  });
});

test('buildDailyPaymentSummary preserves Cash, UPI, Card breakdown and flags partial payments', () => {
  const overview = {
    paymentBreakdown: {
      cashPaise: 45000,
      upiPaise: 82500,
      cardPaise: 30000,
      otherPaise: 0,
      totalCollectedPaise: 157500,
      pendingPaise: 12500,
    },
  } as OwnerOverviewReportDto;

  const summary = buildDailyPaymentSummary(overview);
  assert.equal(summary.cashPaise, 45000);
  assert.equal(summary.upiPaise, 82500);
  assert.equal(summary.cardPaise, 30000);
  assert.equal(summary.totalCollectedPaise, 157500);
  assert.equal(summary.pendingPaise, 12500);
  assert.equal(summary.hasPartialPayments, true);
});

test('getTopDishesByQuantity sorts by quantitySold desc, breaks ties by revenue, and caps at 5', () => {
  const report = {
    topSellingItems: [
      {
        menuItemId: '1',
        name: 'Item A',
        categoryName: 'Mains',
        quantitySold: 2,
        totalSalesPaise: 60000,
        currentPricePaise: 30000,
        averageSellingPricePaise: 30000,
      },
      {
        menuItemId: '2',
        name: 'Item B',
        categoryName: 'Mains',
        quantitySold: 10,
        totalSalesPaise: 200000,
        currentPricePaise: 20000,
        averageSellingPricePaise: 20000,
      },
      {
        menuItemId: '3',
        name: 'Item C',
        categoryName: 'Breads',
        quantitySold: 5,
        totalSalesPaise: 50000,
        currentPricePaise: 10000,
        averageSellingPricePaise: 10000,
      },
      {
        menuItemId: '4',
        name: 'Item D',
        categoryName: 'Starters',
        quantitySold: 5,
        totalSalesPaise: 120000,
        currentPricePaise: 24000,
        averageSellingPricePaise: 24000,
      },
      {
        menuItemId: '5',
        name: 'Item E',
        categoryName: 'Drinks',
        quantitySold: 8,
        totalSalesPaise: 80000,
        currentPricePaise: 10000,
        averageSellingPricePaise: 10000,
      },
      {
        menuItemId: '6',
        name: 'Item F',
        categoryName: 'Desserts',
        quantitySold: 3,
        totalSalesPaise: 45000,
        currentPricePaise: 15000,
        averageSellingPricePaise: 15000,
      },
      {
        menuItemId: '7',
        name: 'Zero Sold',
        categoryName: 'Mains',
        quantitySold: 0,
        totalSalesPaise: 0,
        currentPricePaise: 10000,
        averageSellingPricePaise: 0,
      },
    ],
  } as ItemPerformanceReportDto;

  const top5 = getTopDishesByQuantity(report, 5);
  assert.equal(top5.length, 5);
  assert.deepEqual(
    top5.map((r) => r.name),
    ['Item B', 'Item E', 'Item D', 'Item C', 'Item F'],
  );
});

test('getTopDishesByQuantity returns empty array when no items sold', () => {
  assert.deepEqual(getTopDishesByQuantity(null), []);
  assert.deepEqual(
    getTopDishesByQuantity({ topSellingItems: [] } as unknown as ItemPerformanceReportDto),
    [],
  );
});
