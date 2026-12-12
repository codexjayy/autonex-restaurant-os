import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { StaffRole, BillStatus, BillLineType, PaymentStatus, PaymentMethod } from '@autonex/shared';
import { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { ReportsService } from '../src/modules/reports/reports.service';

describe('ReportsService (Phase 12 Owner Analytics & Business Reports)', () => {
  let service: ReportsService;

  const mockTenantId = '69af7e31-7e90-46c7-b8a9-78c97e0ebddf';
  const otherTenantId = '11111111-2222-3333-4444-555555555555';
  const mockOutletId = '299e8892-02c1-4a32-97cb-5caeb46e3b2e';
  const otherOutletId = '88888888-9999-4444-aaaa-bbbbbbbbbbbb';

  const ownerPrincipal: AuthenticatedPrincipal = {
    userId: 'user-owner-1',
    tenantId: mockTenantId,
    role: StaffRole.OWNER,
    isSuperAdmin: false,
  };

  const managerPrincipal: AuthenticatedPrincipal = {
    userId: 'user-manager-1',
    tenantId: mockTenantId,
    outletId: mockOutletId,
    role: StaffRole.MANAGER,
    isSuperAdmin: false,
  };

  const cashierPrincipal: AuthenticatedPrincipal = {
    userId: 'user-cashier-1',
    tenantId: mockTenantId,
    role: StaffRole.CASHIER,
    isSuperAdmin: false,
  };

  let bills: any[] = [];
  let billLines: any[] = [];
  let payments: any[] = [];
  const refunds: any[] = [];
  let orders: any[] = [];
  const menuItems: any[] = [];
  const couponRedemptions: any[] = [];

  const mockPrisma = {
    tenant: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === mockTenantId)
          return Promise.resolve({ id: mockTenantId, name: 'Sagar Ratna' });
        return Promise.resolve(null);
      }),
    },
    outlet: {
      findFirst: jest.fn().mockImplementation(({ where }) => {
        if (where.id === mockOutletId) {
          return Promise.resolve({
            id: mockOutletId,
            name: 'Main Branch',
            timezone: 'Asia/Kolkata',
          });
        }
        return Promise.resolve(null);
      }),
    },
    runInTenantTx: jest.fn().mockImplementation(async (cb) => {
      const tx = {
        bill: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            return Promise.resolve(
              bills.filter((b) => {
                if (where.tenantId && b.tenantId !== where.tenantId) return false;
                if (where.outletId && b.outletId !== where.outletId) return false;
                if (where.status && !where.status.in.includes(b.status)) return false;
                if (Array.isArray(where.OR)) {
                  const matched = where.OR.some((clause: any) => {
                    if (clause.status && b.status !== clause.status) return false;
                    if (clause.paidAt) {
                      if (!b.paidAt) return false;
                      const ts = new Date(b.paidAt).getTime();
                      if (clause.paidAt.gte && ts < new Date(clause.paidAt.gte).getTime())
                        return false;
                      if (clause.paidAt.lte && ts > new Date(clause.paidAt.lte).getTime())
                        return false;
                    }
                    if (clause.updatedAt) {
                      if (!b.updatedAt) return false;
                      const ts = new Date(b.updatedAt).getTime();
                      if (clause.updatedAt.gte && ts < new Date(clause.updatedAt.gte).getTime())
                        return false;
                      if (clause.updatedAt.lte && ts > new Date(clause.updatedAt.lte).getTime())
                        return false;
                    }
                    return true;
                  });
                  if (!matched) return false;
                }
                return true;
              }),
            );
          }),
        },
        billLine: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            return Promise.resolve(
              billLines.filter((l) => {
                if (where.tenantId && l.tenantId !== where.tenantId) return false;
                return true;
              }),
            );
          }),
        },
        paymentAttempt: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            return Promise.resolve(
              payments.filter((p) => {
                if (where.tenantId && p.tenantId !== where.tenantId) return false;
                if (where.outletId && p.outletId !== where.outletId) return false;
                return true;
              }),
            );
          }),
        },
        couponRedemption: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            return Promise.resolve(couponRedemptions.filter((c) => c.tenantId === where.tenantId));
          }),
        },
        refund: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            return Promise.resolve(refunds.filter((r) => r.tenantId === where.tenantId));
          }),
        },
        cashDrawerSession: {
          findMany: jest.fn(() => {
            throw new Error('ReportsService must not query cashDrawerSession after Step 7 removal');
          }),
        },
        order: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            return Promise.resolve(
              orders.filter((o) => {
                if (where.tenantId && o.tenantId !== where.tenantId) return false;
                if (where.kitchenStatus && o.kitchenStatus !== where.kitchenStatus) return false;
                return true;
              }),
            );
          }),
        },
        menuItem: {
          findMany: jest.fn().mockImplementation(({ where }) => {
            return Promise.resolve(menuItems.filter((m) => m.tenantId === where.tenantId));
          }),
        },
      };
      return cb(tx);
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ReportsService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    service = module.get<ReportsService>(ReportsService);

    const now = new Date();
    // Seed initial mock dataset
    bills = [
      {
        id: 'bill-1',
        tenantId: mockTenantId,
        outletId: mockOutletId,
        billNumber: 'BILL-001',
        status: BillStatus.PAID,
        subtotalPaise: 100000, // ₹1,000
        discountPaise: 10000, // ₹100
        refundedPaise: 0,
        totalPaise: 94500, // ₹945 (with GST)
        paidPaise: 94500,
        cgstPaise: 2250,
        sgstPaise: 2250,
        gstRateBps: 500,
        taxMode: 'EXCLUSIVE',
        paidAt: now,
        createdAt: now,
      },
      {
        id: 'bill-2',
        tenantId: mockTenantId,
        outletId: mockOutletId,
        billNumber: 'BILL-002',
        status: BillStatus.PAID,
        subtotalPaise: 50000, // ₹500
        discountPaise: 5000, // ₹50
        refundedPaise: 5000, // ₹50 refund
        totalPaise: 47250,
        paidPaise: 47250,
        cgstPaise: 1125,
        sgstPaise: 1125,
        gstRateBps: 500,
        taxMode: 'EXCLUSIVE',
        paidAt: now,
        createdAt: now,
      },
    ];

    payments = [
      {
        id: 'pay-1',
        tenantId: mockTenantId,
        outletId: mockOutletId,
        method: PaymentMethod.CASH,
        amountPaise: 50000, // ₹500
        status: PaymentStatus.SUCCEEDED,
        completedAt: now,
      },
      {
        id: 'pay-2',
        tenantId: mockTenantId,
        outletId: mockOutletId,
        method: PaymentMethod.UPI_GATEWAY,
        amountPaise: 44500, // ₹445
        status: PaymentStatus.SUCCEEDED,
        completedAt: now,
      },
      {
        id: 'pay-3',
        tenantId: mockTenantId,
        outletId: mockOutletId,
        method: PaymentMethod.CARD,
        amountPaise: 47250, // ₹472.50
        status: PaymentStatus.SUCCEEDED,
        completedAt: now,
      },
    ];

    billLines = [
      {
        id: 'line-1',
        tenantId: mockTenantId,
        billId: 'bill-1',
        lineType: BillLineType.ITEM,
        description: 'Paneer Butter Masala',
        quantity: 2,
        unitAmountPaise: 35000,
        lineAmountPaise: 70000,
        orderItem: {
          menuItemId: 'item-1',
          itemNameSnapshot: 'Paneer Butter Masala',
          menuItem: {
            id: 'item-1',
            name: 'Paneer Butter Masala',
            basePricePaise: 36000, // Price updated later to ₹360
            category: { id: 'cat-1', name: 'Main Course' },
          },
        },
      },
      {
        id: 'line-2',
        tenantId: mockTenantId,
        billId: 'bill-1',
        lineType: BillLineType.ITEM,
        description: 'Butter Naan',
        quantity: 4,
        unitAmountPaise: 7500,
        lineAmountPaise: 30000,
        orderItem: {
          menuItemId: 'item-2',
          itemNameSnapshot: 'Butter Naan',
          menuItem: {
            id: 'item-2',
            name: 'Butter Naan',
            basePricePaise: 7500,
            category: { id: 'cat-2', name: 'Breads' },
          },
        },
      },
    ];

    orders = [
      {
        id: 'ord-1',
        tenantId: mockTenantId,
        outletId: mockOutletId,
        source: 'QR_CUSTOMER',
        kitchenStatus: 'SERVED',
        createdAt: now,
        items: [{ lineTotalPaise: 70000 }],
      },
      {
        id: 'ord-2',
        tenantId: mockTenantId,
        outletId: mockOutletId,
        source: 'WAITER_APP',
        kitchenStatus: 'CANCELLED',
        createdAt: now,
        items: [{ lineTotalPaise: 30000 }],
      },
    ];
  });

  // Test 1: Daily sales accuracy
  it('1. correctly computes gross sales, discounts, refunds, and net sales', async () => {
    const res = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    expect(res.grossSalesPaise).toBe(150000); // 100,000 + 50,000 = ₹1,500
    expect(res.discountsPaise).toBe(15000); // 10,000 + 5,000 = ₹150
    expect(res.refundsPaise).toBe(5000); // ₹50
    // Net sales = Gross (150,000) - Discounts (15,000) - Refunds (5,000) = 130,000 (₹1,300)
    expect(res.netSalesPaise).toBe(130000);
    expect(res.totalOrdersCount).toBe(2);
  });

  // Test 2: Average Order Value
  it('2. accurately computes Average Order Value (AOV)', async () => {
    const res = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    // Gross sales = 150000 paise / 2 orders = 75000 paise (₹750)
    expect(res.averageOrderValuePaise).toBe(75000);
  });

  // Test 3: Payment method totals
  it('3. breaks down payments into cash, UPI, and card accurately', async () => {
    const res = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    expect(res.paymentBreakdown.cashPaise).toBe(50000); // ₹500
    expect(res.paymentBreakdown.upiPaise).toBe(44500); // ₹445
    expect(res.paymentBreakdown.cardPaise).toBe(47250); // ₹472.50
    expect(res.paymentBreakdown.totalCollectedPaise).toBe(50000 + 44500 + 47250);
  });

  // Test 4: Financial definitions & profit disclaimer
  it('4. contains clear explanations and does NOT label revenue as profit', async () => {
    const res = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    expect(res.explanations.profitDisclaimer).toContain('Revenue (Net Sales) is NOT Profit');
    expect(res.explanations.grossSales.length).toBeGreaterThan(15);
  });

  // Test 5: Sales report daily, outlet, and order type aggregation
  it('5. aggregates sales by daily trend, outlet, order type, and payment method', async () => {
    const res = await service.getSalesReport(ownerPrincipal, { preset: 'today' });
    expect(res.dailySales.length).toBeGreaterThanOrEqual(1);
    expect(res.totals.totalGrossSalesPaise).toBe(150000);
    expect(res.byOutlet.length).toBeGreaterThanOrEqual(1);
    expect(res.byOrderType.length).toBeGreaterThanOrEqual(1);
    expect(res.byPaymentMethod.length).toBe(3);
  });

  // Test 6: Item performance & historical price snapshot preservation
  it('6. preserves historical price snapshot and identifies top selling items', async () => {
    const res = await service.getItemPerformanceReport(ownerPrincipal, { preset: 'today' });
    expect(res.totalItemsSold).toBe(6); // 2 Butter Masala + 4 Naan
    expect(res.topSellingItems.length).toBe(2);

    // Butter Naan sold 4 pcs, Paneer Butter Masala sold 2 pcs
    const naan = res.topSellingItems.find((i) => i.name === 'Butter Naan');
    expect(naan).toBeDefined();
    expect(naan?.quantitySold).toBe(4);

    const paneer = res.topSellingItems.find((i) => i.name === 'Paneer Butter Masala');
    expect(paneer).toBeDefined();
    // Historical price at time of order was 35000 paise (₹350), even though current menu price is 36000 paise (₹360)
    expect(paneer?.averageSellingPricePaise).toBe(35000);
    expect(paneer?.currentPricePaise).toBe(36000);
  });

  // Test 7: Hourly business analysis & peak hours
  it('7. produces 24 hourly buckets and identifies peak periods', async () => {
    const res = await service.getHourlyReport(ownerPrincipal, { preset: 'today' });
    expect(res.hourlyBuckets.length).toBe(24);
    expect(res.peakHours.length).toBeLessThanOrEqual(3);
    expect(res.quietHours.length).toBeLessThanOrEqual(3);
  });

  // Test 8: Payment method totals derive directly from PaymentAttempt without drawer tables
  it('8. derives CASH, UPI, and CARD totals directly from PaymentAttempt without touching cashDrawerSession', async () => {
    const overview = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    expect(overview.paymentBreakdown.cashPaise).toBe(50000);
    expect(overview.paymentBreakdown.upiPaise).toBe(44500);
    expect(overview.paymentBreakdown.cardPaise).toBe(47250);
    expect(overview.paymentBreakdown.totalCollectedPaise).toBe(141750);
  });

  // Test 9: GST tax summary & rate-wise breakdown
  it('9. computes tax summary from invoice line snapshots with non-hardcoded rates', async () => {
    const res = await service.getGstTaxReport(ownerPrincipal, { preset: 'today' });
    expect(res.cgstPaise).toBe(3375); // 2250 + 1125
    expect(res.sgstPaise).toBe(3375); // 2250 + 1125
    expect(res.totalTaxPaise).toBe(6750);
    expect(res.rateWiseBreakdown.length).toBeGreaterThanOrEqual(1);
    expect(res.statutoryDisclaimer).toContain('NOT constitute a statutory GST filing');
  });

  // Test 10: Discounts, refunds, and cancellations audit
  it('10. audits discounts, refunds, and cancelled orders chronologically', async () => {
    const res = await service.getDiscountsRefundsReport(ownerPrincipal, { preset: 'today' });
    expect(res.totalDiscountsPaise).toBe(15000);
    expect(res.cancelledOrdersCount).toBe(1);
    expect(res.auditEvents.length).toBeGreaterThanOrEqual(2);
  });

  // Test 11: Export generation (CSV & PDF)
  it('11. generates comprehensive CSV and PDF report exports with metadata', async () => {
    const csvRes = await service.exportReport(ownerPrincipal, { preset: 'today', format: 'csv' });
    expect(csvRes.contentType).toContain('text/csv');
    const csvText = csvRes.buffer.toString('utf-8');
    expect(csvText).toContain('Sagar Ratna');
    expect(csvText).toContain('Gross Sales');
    expect(csvText).toContain('Net Sales');

    const pdfRes = await service.exportReport(ownerPrincipal, { preset: 'today', format: 'pdf' });
    expect(pdfRes.contentType).toBe('application/pdf');
    expect(pdfRes.buffer.length).toBeGreaterThan(100);
  });

  // Test 12: Role-based permission enforcement (Cashier blocked, Manager permitted)
  it('12. enforces strict role-based access (blocks Cashier, allows Owner/Manager)', async () => {
    await expect(service.getOwnerOverview(cashierPrincipal, { preset: 'today' })).rejects.toThrow(
      ForbiddenException,
    );

    const mgrRes = await service.getOwnerOverview(managerPrincipal, { preset: 'today' });
    expect(mgrRes).toBeDefined();
    expect(mgrRes.grossSalesPaise).toBe(150000);
  });

  // Test 13: Outlet scoping restriction for managers
  it('13. prevents managers from querying other outlets', async () => {
    await expect(
      service.getOwnerOverview(managerPrincipal, { preset: 'today', outletId: otherOutletId }),
    ).rejects.toThrow(ForbiddenException);
  });

  // Test 14: Multi-tenant data isolation
  it('14. guarantees tenant isolation', async () => {
    const foreignPrincipal: AuthenticatedPrincipal = {
      userId: 'user-foreign',
      tenantId: otherTenantId,
      role: StaffRole.OWNER,
      isSuperAdmin: false,
    };

    const res = await service.getOwnerOverview(foreignPrincipal, { preset: 'today' });
    expect(res.totalOrdersCount).toBe(0);
    expect(res.grossSalesPaise).toBe(0);
  });

  // Test 15: Daily sales and payment-method reports remain completely drawerless
  it('15. reports accurate CASH, UPI, and CARD totals across overview and sales reports without drawer sessions', async () => {
    const overview = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    expect(overview.paymentBreakdown.cashPaise).toBe(50000);
    expect(overview.paymentBreakdown.upiPaise).toBe(44500);
    expect(overview.paymentBreakdown.cardPaise).toBe(47250);
    expect(overview.paymentBreakdown.totalCollectedPaise).toBe(50000 + 44500 + 47250);

    const sales = await service.getSalesReport(ownerPrincipal, { preset: 'today' });
    const cashMethodRow = sales.byPaymentMethod.find((r) => r.method === PaymentMethod.CASH);
    const upiMethodRow = sales.byPaymentMethod.find((r) => r.method === PaymentMethod.UPI_GATEWAY);
    const cardMethodRow = sales.byPaymentMethod.find((r) => r.method === PaymentMethod.CARD);
    expect(cashMethodRow?.amountPaise).toBe(50000);
    expect(upiMethodRow?.amountPaise).toBe(44500);
    expect(cardMethodRow?.amountPaise).toBe(47250);
  });

  // Test 16: Reports do not query CouponRedemption table while preserving historical bill coupon snapshots
  it('16. computes overview and discount reports from bill snapshots without querying couponRedemption table', async () => {
    const couponRedemptionSpy = jest.fn(() => {
      throw new Error('couponRedemption table must not be queried by decoupled V1 ReportsService');
    });
    const originalRun = mockPrisma.runInTenantTx;
    mockPrisma.runInTenantTx = jest.fn().mockImplementation(async (callback: any, tid: string) =>
      originalRun(
        (tx: any) =>
          callback({
            ...tx,
            couponRedemption: { findMany: couponRedemptionSpy },
          }),
        tid,
      ),
    );

    try {
      const overview = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
      expect(couponRedemptionSpy).not.toHaveBeenCalled();
      expect(overview.grossSalesPaise).toBe(150000);
      expect(overview.paymentBreakdown.cashPaise).toBe(50000);

      const discReport = await service.getDiscountsRefundsReport(ownerPrincipal, {
        preset: 'today',
      });
      expect(couponRedemptionSpy).not.toHaveBeenCalled();
      expect(discReport.totalDiscountsPaise).toBeGreaterThanOrEqual(0);
      expect(discReport.manualDiscountsPaise).toBe(
        Math.max(0, discReport.totalDiscountsPaise - discReport.couponDiscountsPaise),
      );
    } finally {
      mockPrisma.runInTenantTx = originalRun;
    }
  });

  // Test 17: Step 10 — PARTIALLY_PAID bills with paidAt = null are included in daily sales & pendingPaise
  it('17. includes PARTIALLY_PAID bills (paidAt: null) using updatedAt and computes pendingPaise accurately', async () => {
    const now = new Date();
    bills.push({
      id: 'bill-partial-1',
      tenantId: mockTenantId,
      outletId: mockOutletId,
      billNumber: 'BILL-003',
      status: BillStatus.PARTIALLY_PAID,
      subtotalPaise: 40000,
      discountPaise: 0,
      refundedPaise: 0,
      totalPaise: 42000,
      paidPaise: 20000,
      cgstPaise: 1000,
      sgstPaise: 1000,
      gstRateBps: 500,
      taxMode: 'EXCLUSIVE',
      paidAt: null,
      updatedAt: now,
      createdAt: now,
      outlet: { id: mockOutletId, name: 'Main Branch' },
    });

    const overview = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    expect(overview.totalOrdersCount).toBe(3);
    expect(overview.grossSalesPaise).toBe(150000 + 40000);
    expect(overview.paymentBreakdown.pendingPaise).toBe(22000);
  });

  // Test 18: Step 10 — Empty day returns zeroes cleanly without NaN or errors
  it('18. handles empty days cleanly with zero totals and empty topSellingItems', async () => {
    bills = [];
    billLines = [];
    payments = [];

    const overview = await service.getOwnerOverview(ownerPrincipal, { preset: 'today' });
    expect(overview.grossSalesPaise).toBe(0);
    expect(overview.netSalesPaise).toBe(0);
    expect(overview.totalOrdersCount).toBe(0);
    expect(overview.averageOrderValuePaise).toBe(0);
    expect(overview.paymentBreakdown.cashPaise).toBe(0);
    expect(overview.paymentBreakdown.upiPaise).toBe(0);
    expect(overview.paymentBreakdown.cardPaise).toBe(0);
    expect(overview.paymentBreakdown.pendingPaise).toBe(0);

    const items = await service.getItemPerformanceReport(ownerPrincipal, { preset: 'today' });
    expect(items.topSellingItems).toEqual([]);
    expect(items.totalItemsSold).toBe(0);
  });
});
