import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateMultiStorePerformance,
  calculateFranchiseRoyaltyPaise,
  calculateIndentFulfillmentSummary,
  FranchiseModel,
  OutletType,
  resolveOutletItemPrice,
} from './multistore-franchise';

test('calculateFranchiseRoyaltyPaise computes royalty, marketing, and tech fees accurately', () => {
  // Scenario: Net sales ₹5,00,000 (50,000,000 paise)
  // 5% royalty (500 bps), 2% marketing (200 bps), ₹5,000 tech fee (500,000 paise)
  const result = calculateFranchiseRoyaltyPaise({
    grossSalesPaise: 55000000,
    netSalesPaise: 50000000,
    royaltyBps: 500, // 5%
    marketingBps: 200, // 2%
    techFeePaise: 500000, // ₹5,000
    paidPaise: 1000000, // ₹10,000 already paid
  });

  // 5% of 500,000 = ₹25,000 (2,500,000 paise)
  assert.equal(result.royaltyFeePaise, 2500000);
  // 2% of 500,000 = ₹10,000 (1,000,000 paise)
  assert.equal(result.marketingFeePaise, 1000000);
  assert.equal(result.techFeePaise, 500000);
  // Total payable = 25,000 + 10,000 + 5,000 = ₹40,000 (4,000,000 paise)
  assert.equal(result.totalPayablePaise, 4000000);
  // Balance = 4,000,000 - 1,000,000 = 3,000,000 paise
  assert.equal(result.balancePaise, 3000000);
});

test('calculateFranchiseRoyaltyPaise throws on negative sales or out-of-bounds basis points', () => {
  assert.throws(() => {
    calculateFranchiseRoyaltyPaise({
      grossSalesPaise: -100,
      netSalesPaise: 1000,
      royaltyBps: 500,
      marketingBps: 200,
      techFeePaise: 0,
    });
  }, /cannot be negative/i);

  assert.throws(() => {
    calculateFranchiseRoyaltyPaise({
      grossSalesPaise: 1000,
      netSalesPaise: 1000,
      royaltyBps: 12000, // > 100%
      marketingBps: 200,
      techFeePaise: 0,
    });
  }, /between 0 and 10000/i);
});

test('calculateIndentFulfillmentSummary calculates shrinkage and transit loss between dispatch and GRN', () => {
  const items = [
    {
      inventoryItemId: 'item-paneer',
      requestedQuantity: 50, // 50 kg requested
      approvedQuantity: 50,
      dispatchedQuantity: 50,
      receivedQuantity: 48, // 2 kg transit loss
      unitCostPaise: 35000, // ₹350/kg
    },
    {
      inventoryItemId: 'item-butter',
      requestedQuantity: 20,
      approvedQuantity: 20,
      dispatchedQuantity: 20,
      receivedQuantity: 20, // 100% received
      unitCostPaise: 45000, // ₹450/kg
    },
  ];

  const summary = calculateIndentFulfillmentSummary(items);
  assert.equal(summary.itemCount, 2);
  assert.equal(summary.hasDiscrepancy, true);

  // Paneer dispatched = 50 * 35000 = 1,750,000 paise
  // Butter dispatched = 20 * 45000 = 900,000 paise
  // Total dispatched = 2,650,000 paise
  assert.equal(summary.totalDispatchedPaise, 2650000);

  // Paneer received = 48 * 35000 = 1,680,000 paise
  // Butter received = 20 * 45000 = 900,000 paise
  // Total received = 2,580,000 paise
  assert.equal(summary.totalReceivedPaise, 2580000);

  // Transit loss (shrinkage) = 2,650,000 - 2,580,000 = 70,000 paise (₹700)
  assert.equal(summary.shrinkageLossPaise, 70000);
  assert.equal(summary.fulfillmentRatePct, 97.36);
});

test('resolveOutletItemPrice respects outlet-specific price override', () => {
  const basePrice = 30000; // Base ₹300
  // Airport markup ₹350
  assert.equal(resolveOutletItemPrice(basePrice, 35000), 35000);
  // No override returns base
  assert.equal(resolveOutletItemPrice(basePrice, null), 30000);
  assert.equal(resolveOutletItemPrice(basePrice, undefined), 30000);
  assert.equal(resolveOutletItemPrice(basePrice, 0), 30000);
});

test('aggregateMultiStorePerformance produces cross-outlet financial benchmarking', () => {
  const outlets = [
    {
      outletId: 'out-1',
      outletName: 'Koramangala Dine-In',
      outletType: OutletType.STANDARD,
      franchiseModel: FranchiseModel.COCO,
      grossSalesPaise: 12000000,
      netSalesPaise: 10000000, // ₹1,00,000
      orderCount: 200,
    },
    {
      outletId: 'out-2',
      outletName: 'Indiranagar Franchise',
      outletType: OutletType.STANDARD,
      franchiseModel: FranchiseModel.FOFO,
      grossSalesPaise: 18000000,
      netSalesPaise: 15000000, // ₹1,50,000
      orderCount: 300,
    },
  ];

  const bench = aggregateMultiStorePerformance(outlets);
  assert.equal(bench.totalOutlets, 2);
  assert.equal(bench.totalNetSalesPaise, 25000000); // ₹2,50,000
  assert.equal(bench.totalOrderCount, 500);
  // AOV = 25,000,000 / 500 = 50,000 paise (₹500)
  assert.equal(bench.averageOrderValuePaise, 50000);
  assert.equal(bench.topPerformingOutlet?.outletName, 'Indiranagar Franchise');
});
