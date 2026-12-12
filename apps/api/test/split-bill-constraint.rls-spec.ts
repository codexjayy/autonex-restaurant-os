import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentMethod, StaffRole as SharedStaffRole } from '@autonex/shared';
import {
  BillLineType,
  BillStatus,
  DietaryType,
  DiningSessionStatus,
  KitchenStatus,
  OrderSource,
  PrismaClient,
  SplitType,
  StaffRole,
  TaxMode,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { TenantContextService } from '../src/common/context/tenant-context.service';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { BillingService } from '../src/modules/billing/billing.service';
import { ReceiptPdfService } from '../src/modules/billing/receipt-pdf.service';
import { SplitBillService } from '../src/modules/billing/split-bill.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { RazorpayClientService } from '../src/modules/payments/razorpay-client.service';
import { SessionsService } from '../src/modules/sessions/sessions.service';

describe('Step 5A — Live PostgreSQL Split-Bill Unique Index & RLS Regression', () => {
  const adminUrl =
    process.env.DATABASE_ADMIN_URL ||
    process.env.DATABASE_MIGRATION_URL ||
    process.env.DATABASE_URL;
  const appUrl = process.env.DATABASE_URL;

  const adminDb = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  const tenantContext = new TenantContextService();
  const configService = {
    get: (key: string) => {
      if (key === 'DATABASE_URL') return appUrl;
      if (key === 'DATABASE_ADMIN_URL') return adminUrl;
      return undefined;
    },
  } as unknown as ConfigService;

  const prismaService = new PrismaService(configService, tenantContext);
  const realtimeMock = { emitToOutlet: jest.fn() };
  const splitBillService = new SplitBillService(prismaService, realtimeMock as any);

  const tenantAId = randomUUID();
  const tenantBId = randomUUID();
  const outletA1Id = randomUUID();
  const outletA2Id = randomUUID();
  const outletB1Id = randomUUID();
  const userAId = randomUUID();
  const userBId = randomUUID();
  const membershipAId = randomUUID();
  const membershipBId = randomUUID();
  const tableA1Id = randomUUID();
  const tableA2Id = randomUUID();
  const sessionEqualId = randomUUID();
  const sessionItemId = randomUUID();
  const parentEqualBillId = randomUUID();
  const parentItemBillId = randomUUID();
  const orderId = randomUUID();
  const categoryId = randomUUID();
  const menuItem1Id = randomUUID();
  const menuItem2Id = randomUUID();
  const orderItem1Id = randomUUID();
  const orderItem2Id = randomUUID();

  beforeAll(async () => {
    await adminDb.$connect();
    await prismaService.onModuleInit();

    await adminDb.tenant.createMany({
      data: [
        {
          id: tenantAId,
          name: 'Step5A Tenant A',
          slug: `s5a-a-${tenantAId.slice(0, 6)}`,
          status: 'ACTIVE',
        },
        {
          id: tenantBId,
          name: 'Step5A Tenant B',
          slug: `s5a-b-${tenantBId.slice(0, 6)}`,
          status: 'ACTIVE',
        },
      ],
    });

    await adminDb.outlet.createMany({
      data: [
        {
          id: outletA1Id,
          tenantId: tenantAId,
          name: 'Outlet A1',
          contactPhone: '+919911000001',
          invoiceSeq: 10,
        },
        {
          id: outletA2Id,
          tenantId: tenantAId,
          name: 'Outlet A2',
          contactPhone: '+919911000002',
          invoiceSeq: 10,
        },
        {
          id: outletB1Id,
          tenantId: tenantBId,
          name: 'Outlet B1',
          contactPhone: '+919911000003',
          invoiceSeq: 10,
        },
      ],
    });

    await adminDb.user.createMany({
      data: [
        {
          id: userAId,
          name: 'Owner A',
          phone: `+9198${tenantAId
            .replace(/[^0-9]/g, '')
            .slice(0, 8)
            .padEnd(8, '1')}`,
          email: `s5a-a-${tenantAId.slice(0, 6)}@example.com`,
        },
        {
          id: userBId,
          name: 'Owner B',
          phone: `+9197${tenantBId
            .replace(/[^0-9]/g, '')
            .slice(0, 8)
            .padEnd(8, '2')}`,
          email: `s5a-b-${tenantBId.slice(0, 6)}@example.com`,
        },
      ],
    });

    await adminDb.membership.createMany({
      data: [
        {
          id: membershipAId,
          tenantId: tenantAId,
          outletId: outletA1Id,
          userId: userAId,
          role: StaffRole.OWNER,
          staffPinHash: 'test-pin-hash-a',
        },
        {
          id: membershipBId,
          tenantId: tenantBId,
          outletId: outletB1Id,
          userId: userBId,
          role: StaffRole.OWNER,
          staffPinHash: 'test-pin-hash-b',
        },
      ],
    });

    await adminDb.restaurantTable.createMany({
      data: [
        {
          id: tableA1Id,
          tenantId: tenantAId,
          outletId: outletA1Id,
          tableNumber: 'S5A-1',
          capacity: 4,
        },
        {
          id: tableA2Id,
          tenantId: tenantAId,
          outletId: outletA1Id,
          tableNumber: 'S5A-2',
          capacity: 4,
        },
      ],
    });

    await adminDb.diningSession.createMany({
      data: [
        {
          id: sessionEqualId,
          tenantId: tenantAId,
          outletId: outletA1Id,
          tableId: tableA1Id,
          status: DiningSessionStatus.BILL_REQUESTED,
        },
        {
          id: sessionItemId,
          tenantId: tenantAId,
          outletId: outletA1Id,
          tableId: tableA2Id,
          status: DiningSessionStatus.BILL_REQUESTED,
        },
      ],
    });

    await adminDb.category.create({
      data: {
        id: categoryId,
        tenantId: tenantAId,
        outletId: outletA1Id,
        name: 'Mains',
      },
    });

    await adminDb.menuItem.createMany({
      data: [
        {
          id: menuItem1Id,
          tenantId: tenantAId,
          outletId: outletA1Id,
          categoryId,
          name: 'Hyderabadi Biryani',
          dietaryType: DietaryType.NON_VEG,
          basePricePaise: 30000,
        },
        {
          id: menuItem2Id,
          tenantId: tenantAId,
          outletId: outletA1Id,
          categoryId,
          name: 'Paneer Tikka',
          dietaryType: DietaryType.VEG,
          basePricePaise: 20000,
        },
      ],
    });

    await adminDb.order.create({
      data: {
        id: orderId,
        tenantId: tenantAId,
        outletId: outletA1Id,
        sessionId: sessionItemId,
        roundNumber: 1,
        kotNumber: 501,
        source: OrderSource.STAFF_POS,
        kitchenStatus: KitchenStatus.SERVED,
        subtotalPaise: 50000,
        idempotencyKey: `s5a-ord-${orderId}`,
      },
    });

    await adminDb.orderItem.createMany({
      data: [
        {
          id: orderItem1Id,
          tenantId: tenantAId,
          orderId,
          menuItemId: menuItem1Id,
          itemNameSnapshot: 'Hyderabadi Biryani',
          dietaryTypeSnapshot: DietaryType.NON_VEG,
          basePricePaiseSnapshot: 30000,
          quantity: 1,
          unitPricePaise: 30000,
          lineTotalPaise: 30000,
        },
        {
          id: orderItem2Id,
          tenantId: tenantAId,
          orderId,
          menuItemId: menuItem2Id,
          itemNameSnapshot: 'Paneer Tikka',
          dietaryTypeSnapshot: DietaryType.VEG,
          basePricePaiseSnapshot: 20000,
          quantity: 1,
          unitPricePaise: 20000,
          lineTotalPaise: 20000,
        },
      ],
    });

    await adminDb.bill.createMany({
      data: [
        {
          id: parentEqualBillId,
          tenantId: tenantAId,
          outletId: outletA1Id,
          sessionId: sessionEqualId,
          billNumber: `S5A-EQ-${parentEqualBillId.slice(0, 6)}`,
          status: BillStatus.OPEN,
          subtotalPaise: 80000,
          discountPaise: 0,
          taxMode: TaxMode.EXCLUSIVE,
          gstRateBps: 500,
          cgstPaise: 2000,
          sgstPaise: 2000,
          roundOffPaise: 0,
          totalPaise: 84000,
          outletNameSnapshot: 'Outlet A1',
        },
        {
          id: parentItemBillId,
          tenantId: tenantAId,
          outletId: outletA1Id,
          sessionId: sessionItemId,
          billNumber: `S5A-IT-${parentItemBillId.slice(0, 6)}`,
          status: BillStatus.OPEN,
          subtotalPaise: 50000,
          discountPaise: 0,
          taxMode: TaxMode.EXCLUSIVE,
          gstRateBps: 500,
          cgstPaise: 1250,
          sgstPaise: 1250,
          roundOffPaise: 0,
          totalPaise: 52500,
          outletNameSnapshot: 'Outlet A1',
        },
      ],
    });

    await adminDb.billLine.createMany({
      data: [
        {
          tenantId: tenantAId,
          billId: parentEqualBillId,
          lineType: BillLineType.ITEM,
          description: 'Family Platter',
          quantity: 1,
          unitAmountPaise: 80000,
          lineAmountPaise: 80000,
        },
        {
          tenantId: tenantAId,
          billId: parentItemBillId,
          orderItemId: orderItem1Id,
          lineType: BillLineType.ITEM,
          description: 'Hyderabadi Biryani',
          quantity: 1,
          unitAmountPaise: 30000,
          lineAmountPaise: 30000,
        },
        {
          tenantId: tenantAId,
          billId: parentItemBillId,
          orderItemId: orderItem2Id,
          lineType: BillLineType.ITEM,
          description: 'Paneer Tikka',
          quantity: 1,
          unitAmountPaise: 20000,
          lineAmountPaise: 20000,
        },
      ],
    });
  });

  afterAll(async () => {
    await adminDb.paymentAllocation.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId] } },
    });
    await adminDb.refund.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.paymentAttempt.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId] } },
    });
    await adminDb.outboxEvent.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.sessionGuest.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.auditLog.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.billLine.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.bill.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.orderItem.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.order.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.menuItem.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.category.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.diningSession.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.restaurantTable.deleteMany({
      where: { tenantId: { in: [tenantAId, tenantBId] } },
    });
    await adminDb.membership.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.outlet.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    await adminDb.tenant.deleteMany({ where: { id: { in: [tenantAId, tenantBId] } } });
    await adminDb.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
    await prismaService.onModuleDestroy();
    await adminDb.$disconnect();
  });

  it('verifies uq_active_bill_per_session enforces uniqueness only on non-VOID parent bills', async () => {
    const rows = await adminDb.$queryRaw<Array<{ indexdef: string }>>`
      SELECT indexdef FROM pg_indexes
      WHERE tablename = 'bills' AND indexname = 'uq_active_bill_per_session'
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexdef).toContain('parent_bill_id IS NULL');
    expect(rows[0]?.indexdef).toContain(`status <> 'VOID'::"BillStatus"`);
  });

  it('rejects creating a duplicate active parent bill for the same dining session', async () => {
    await expect(
      prismaService.runInTenantTx(async (tx) => {
        await tx.bill.create({
          data: {
            tenantId: tenantAId,
            outletId: outletA1Id,
            sessionId: sessionEqualId,
            billNumber: `S5A-DUP-${randomUUID().slice(0, 6)}`,
            status: BillStatus.OPEN,
            parentBillId: null,
            subtotalPaise: 10000,
            discountPaise: 0,
            taxMode: TaxMode.EXCLUSIVE,
            gstRateBps: 500,
            cgstPaise: 250,
            sgstPaise: 250,
            roundOffPaise: 0,
            totalPaise: 10500,
            outletNameSnapshot: 'Outlet A1',
          },
        });
      }, tenantAId),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('executes equalSplitBill under live Postgres + RLS creating 3 active child bills while parent remains unique', async () => {
    const res = await splitBillService.equalSplitBill({
      tenantId: tenantAId,
      outletId: outletA1Id,
      billId: parentEqualBillId,
      splitCount: 3,
      staffMembershipId: membershipAId,
      actorUserId: userAId,
      actorRole: StaffRole.OWNER,
    });

    expect(res.parentBillId).toBe(parentEqualBillId);
    expect(res.splitType).toBe(SplitType.EQUAL_SPLIT);
    expect(res.childBills).toHaveLength(3);
    expect(res.childBills.reduce((s, c) => s + c.totalPaise, 0)).toBe(84000);

    // Confirm persisted bills under RLS for Tenant A
    const sessionBills = await prismaService.runInTenantTx(
      (tx) =>
        tx.bill.findMany({ where: { sessionId: sessionEqualId }, orderBy: { createdAt: 'asc' } }),
      tenantAId,
    );
    expect(sessionBills).toHaveLength(4);
    expect(sessionBills.filter((b) => b.parentBillId === null)).toHaveLength(1);
    expect(sessionBills.filter((b) => b.parentBillId === parentEqualBillId)).toHaveLength(3);

    // Duplicate active parent bill is STILL rejected after split
    await expect(
      prismaService.runInTenantTx(async (tx) => {
        await tx.bill.create({
          data: {
            tenantId: tenantAId,
            outletId: outletA1Id,
            sessionId: sessionEqualId,
            billNumber: `S5A-DUP2-${randomUUID().slice(0, 6)}`,
            status: BillStatus.OPEN,
            parentBillId: null,
            subtotalPaise: 5000,
            discountPaise: 0,
            taxMode: TaxMode.EXCLUSIVE,
            gstRateBps: 500,
            cgstPaise: 125,
            sgstPaise: 125,
            roundOffPaise: 0,
            totalPaise: 5250,
            outletNameSnapshot: 'Outlet A1',
          },
        });
      }, tenantAId),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('executes itemSplitBill using real order_items IDs under live Postgres + RLS', async () => {
    const res = await splitBillService.itemSplitBill({
      tenantId: tenantAId,
      outletId: outletA1Id,
      billId: parentItemBillId,
      splitCount: 2,
      assignments: [
        { billIndex: 0, orderItemId: orderItem1Id, quantity: 1 },
        { billIndex: 1, orderItemId: orderItem2Id, quantity: 1 },
      ],
      staffMembershipId: membershipAId,
      actorUserId: userAId,
      actorRole: StaffRole.OWNER,
    });

    expect(res.parentBillId).toBe(parentItemBillId);
    expect(res.splitType).toBe(SplitType.ITEM_SPLIT);
    expect(res.childBills).toHaveLength(2);
    expect(res.childBills[0]?.totalPaise).toBe(31500);
    expect(res.childBills[1]?.totalPaise).toBe(21000);
    expect(res.childBills.reduce((s, c) => s + c.totalPaise, 0)).toBe(52500);

    const persistedChildren = await prismaService.runInTenantTx(
      (tx) =>
        tx.bill.findMany({
          where: { parentBillId: parentItemBillId },
          include: { lines: true },
          orderBy: { splitShareIndex: 'asc' },
        }),
      tenantAId,
    );
    expect(persistedChildren).toHaveLength(2);
    const child0OrderItemIds = persistedChildren[0]?.lines
      .filter((l) => l.lineType === BillLineType.ITEM)
      .map((l) => l.orderItemId);
    const child1OrderItemIds = persistedChildren[1]?.lines
      .filter((l) => l.lineType === BillLineType.ITEM)
      .map((l) => l.orderItemId);
    expect(child0OrderItemIds).toEqual([orderItem1Id]);
    expect(child1OrderItemIds).toEqual([orderItem2Id]);
  });

  it('enforces strict tenant and outlet isolation across parent and split child bills', async () => {
    // Cross-tenant split attempt must fail NotFound under RLS
    await expect(
      splitBillService.equalSplitBill({
        tenantId: tenantBId,
        outletId: outletB1Id,
        billId: parentEqualBillId,
        splitCount: 2,
        staffMembershipId: membershipBId,
        actorUserId: userBId,
        actorRole: StaffRole.OWNER,
      }),
    ).rejects.toThrow(NotFoundException);

    // Same-tenant cross-outlet split attempt must fail NotFound
    await expect(
      splitBillService.equalSplitBill({
        tenantId: tenantAId,
        outletId: outletA2Id,
        billId: parentEqualBillId,
        splitCount: 2,
        staffMembershipId: membershipAId,
        actorUserId: userAId,
        actorRole: StaffRole.OWNER,
      }),
    ).rejects.toThrow(NotFoundException);

    // Tenant B querying bills under RLS sees zero of Tenant A's parent or split child bills
    const visibleToTenantB = await prismaService.runInTenantTx(
      (tx) => tx.bill.findMany({ where: { sessionId: { in: [sessionEqualId, sessionItemId] } } }),
      tenantBId,
    );
    expect(visibleToTenantB).toHaveLength(0);
  });

  it('settles split parent bill and session across equal & item split shares, blocks direct pay on split parent, syncs partial refunds, and allows clean closure', async () => {
    const tablesMock = {} as any;
    const billingService = new BillingService(
      prismaService,
      tenantContext,
      tablesMock,
      new ReceiptPdfService(),
    );
    const paymentsService = new PaymentsService(
      prismaService,
      tenantContext,
      tablesMock,
      billingService,
      new RazorpayClientService(configService as any),
    );
    const sessionsService = new SessionsService(prismaService, tenantContext, tablesMock);
    const ownerPrincipal = {
      userId: userAId,
      tenantId: tenantAId,
      outletId: outletA1Id,
      membershipId: membershipAId,
      role: SharedStaffRole.OWNER,
      isSuperAdmin: false,
      permissions: [],
    };

    // 1. Direct payment onto split parent bill must be blocked
    await expect(
      paymentsService.recordManualPayment(
        ownerPrincipal,
        parentEqualBillId,
        { method: PaymentMethod.CASH, amountPaise: 84000 },
        `s14-direct-parent-${randomUUID()}`,
      ),
    ).rejects.toThrow(ConflictException);

    // 2. Equal Split child settlement (3 shares: Share #1 partial -> full, Share #2, Share #3)
    const equalChildren = await prismaService.runInTenantTx(
      (tx) =>
        tx.bill.findMany({
          where: { parentBillId: parentEqualBillId },
          orderBy: { splitShareIndex: 'asc' },
        }),
      tenantAId,
    );
    expect(equalChildren).toHaveLength(3);

    // Partial UPI on Share #1 keeps parent PARTIALLY_PAID and session still non-settled
    await paymentsService.recordManualPayment(
      ownerPrincipal,
      equalChildren[0]!.id,
      { method: PaymentMethod.UPI_MANUAL, amountPaise: 10000, receiptRef: 'UTR-S14-PARTIAL' },
      `s14-eq-p1-${randomUUID()}`,
    );
    const midEqual = await prismaService.runInTenantTx(
      async (tx) => ({
        parent: await tx.bill.findUnique({ where: { id: parentEqualBillId } }),
        session: await tx.diningSession.findUnique({ where: { id: sessionEqualId } }),
      }),
      tenantAId,
    );
    expect(midEqual.parent?.status).toBe(BillStatus.PARTIALLY_PAID);
    expect(midEqual.parent?.paidPaise).toBe(10000);
    expect(midEqual.session?.status).not.toBe(DiningSessionStatus.SETTLED);

    // Remaining Cash on Share #1 + full Cash on Share #2 & Share #3 settles parent + session + table
    await paymentsService.recordManualPayment(
      ownerPrincipal,
      equalChildren[0]!.id,
      { method: PaymentMethod.CASH, amountPaise: equalChildren[0]!.totalPaise - 10000 },
      `s14-eq-p2-${randomUUID()}`,
    );
    await paymentsService.recordManualPayment(
      ownerPrincipal,
      equalChildren[1]!.id,
      { method: PaymentMethod.CASH, amountPaise: equalChildren[1]!.totalPaise },
      `s14-eq-p3-${randomUUID()}`,
    );
    await paymentsService.recordManualPayment(
      ownerPrincipal,
      equalChildren[2]!.id,
      { method: PaymentMethod.CASH, amountPaise: equalChildren[2]!.totalPaise },
      `s14-eq-p4-${randomUUID()}`,
    );

    const settledEqual = await prismaService.runInTenantTx(
      async (tx) => ({
        parent: await tx.bill.findUnique({ where: { id: parentEqualBillId } }),
        session: await tx.diningSession.findUnique({ where: { id: sessionEqualId } }),
        table: await tx.restaurantTable.findUnique({ where: { id: tableA1Id } }),
      }),
      tenantAId,
    );
    expect(settledEqual.parent?.status).toBe(BillStatus.PAID);
    expect(settledEqual.parent?.paidPaise).toBe(84000);
    expect(settledEqual.session?.status).toBe(DiningSessionStatus.SETTLED);
    expect(settledEqual.table?.status).toBe('AVAILABLE');

    const closedEqual = await sessionsService.closeAndResetSession(ownerPrincipal, sessionEqualId, {
      reason: 'Step 14 equal split closure check',
    });
    expect(closedEqual.status).toBe(DiningSessionStatus.CLOSED);

    // 3. Item Split settlement + refund reversal + repayment + final closure
    const itemChildren = await prismaService.runInTenantTx(
      (tx) =>
        tx.bill.findMany({
          where: { parentBillId: parentItemBillId },
          orderBy: { splitShareIndex: 'asc' },
        }),
      tenantAId,
    );
    expect(itemChildren).toHaveLength(2);

    const payItem1 = await paymentsService.recordManualPayment(
      ownerPrincipal,
      itemChildren[0]!.id,
      {
        method: PaymentMethod.CARD,
        amountPaise: itemChildren[0]!.totalPaise,
        receiptRef: 'RRN-S14-1',
      },
      `s14-it-p1-${randomUUID()}`,
    );
    await paymentsService.recordManualPayment(
      ownerPrincipal,
      itemChildren[1]!.id,
      { method: PaymentMethod.CASH, amountPaise: itemChildren[1]!.totalPaise },
      `s14-it-p2-${randomUUID()}`,
    );

    const settledItem = await prismaService.runInTenantTx(
      async (tx) => ({
        parent: await tx.bill.findUnique({ where: { id: parentItemBillId } }),
        session: await tx.diningSession.findUnique({ where: { id: sessionItemId } }),
      }),
      tenantAId,
    );
    expect(settledItem.parent?.status).toBe(BillStatus.PAID);
    expect(settledItem.session?.status).toBe(DiningSessionStatus.SETTLED);

    // Refund on Share #1 reverts parent bill to PARTIALLY_PAID and session to BILL_REQUESTED
    await paymentsService.issueRefund(
      ownerPrincipal,
      itemChildren[0]!.id,
      {
        paymentAttemptId: payItem1.attempt!.id,
        amountPaise: 500,
        reason: 'Step 14 partial refund check',
      },
      `s14-it-ref-${randomUUID()}`,
    );
    const afterRefundItem = await prismaService.runInTenantTx(
      async (tx) => ({
        parent: await tx.bill.findUnique({ where: { id: parentItemBillId } }),
        session: await tx.diningSession.findUnique({ where: { id: sessionItemId } }),
      }),
      tenantAId,
    );
    expect(afterRefundItem.parent?.status).toBe(BillStatus.PARTIALLY_PAID);
    expect(afterRefundItem.parent?.refundedPaise).toBe(500);
    expect(afterRefundItem.session?.status).toBe(DiningSessionStatus.BILL_REQUESTED);

    // Re-settle refunded ₹5 balance and verify session closes cleanly
    await paymentsService.recordManualPayment(
      ownerPrincipal,
      itemChildren[0]!.id,
      { method: PaymentMethod.CASH, amountPaise: 500 },
      `s14-it-repay-${randomUUID()}`,
    );
    const closedItem = await sessionsService.closeAndResetSession(ownerPrincipal, sessionItemId, {
      reason: 'Step 14 item split closure check',
    });
    expect(closedItem.status).toBe(DiningSessionStatus.CLOSED);
  });
});
