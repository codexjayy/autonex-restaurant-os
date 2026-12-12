import { randomUUID } from 'crypto';
import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { OfflineMutationType, PaymentMethod, StaffRole, TenantStatus } from '@autonex/shared';
import type { TenantContextService } from '../src/common/context/tenant-context.service';
import type { PrismaService } from '../src/common/prisma/prisma.service';
import type { RealtimeEventsService } from '../src/common/realtime/realtime-events.service';
import { ManagerApprovalService } from '../src/modules/auth/manager-approval.service';
import { BillingService } from '../src/modules/billing/billing.service';
import { OrderingService } from '../src/modules/ordering/ordering.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { RazorpayClientService } from '../src/modules/payments/razorpay-client.service';
import { OfflineSyncService } from '../src/modules/sync/offline-sync.service';
import { TableOperationsService } from '../src/modules/tables/table-operations.service';
import type { TablesService } from '../src/modules/tables/tables.service';

const adminUrl = process.env.DATABASE_ADMIN_URL;
const appUrl = process.env.DATABASE_URL;
const describeRls = adminUrl && appUrl ? describe : describe.skip;

describeRls('Step 12A — Offline Sync F-01 Hardening (Live PostgreSQL RLS)', () => {
  const adminDb = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  const appDb = new PrismaClient({ datasources: { db: { url: appUrl } } });

  const tenantId = randomUUID();
  const outletAId = randomUUID();
  const outletBId = randomUUID();
  const cashierUserId = randomUUID();
  const waiterUserId = randomUUID();
  const cashierMemAId = randomUUID();
  const waiterMemAId = randomUUID();
  const categoryAId = randomUUID();
  const menuItemAId = randomUUID();
  const tableA1Id = randomUUID();
  const tableA2Id = randomUUID();
  const tableB1Id = randomUUID();
  const sessionAId = randomUUID();
  const sessionBId = randomUUID();
  const billAId = randomUUID();
  const billBId = randomUUID();

  const runInTenantTx = async <T>(
    fn: (tx: PrismaClient) => Promise<T>,
    tId?: string,
  ): Promise<T> => {
    const resolvedTenantId = tId ?? tenantId;
    return appDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${resolvedTenantId}, true)`;
      return fn(tx as unknown as PrismaClient);
    });
  };

  const runAsSystemAdmin = async <T>(fn: (db: PrismaClient) => Promise<T>): Promise<T> =>
    fn(adminDb);

  const prismaAdapter = { runInTenantTx, runAsSystemAdmin } as unknown as PrismaService;
  const tenantContext = {
    get: () => ({ ipAddress: '127.0.0.1' }),
  } as unknown as TenantContextService;
  const tablesServiceMock = {} as TablesService;
  const realtimeMock = { emitToOutlet: jest.fn() } as unknown as RealtimeEventsService;
  const configMock = {
    get: jest.fn((key: string) => {
      const cfg: Record<string, unknown> = {
        NODE_ENV: 'test',
        RAZORPAY_MOCK_MODE: true,
        RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret_32_characters_min',
        PAYMENT_RECONCILE_STALE_MINUTES: 2,
      };
      return cfg[key];
    }),
  } as unknown as ConfigService<never, true>;

  const billingService = new BillingService(
    prismaAdapter,
    tenantContext,
    tablesServiceMock,
    {} as never,
  );
  const razorpayClient = new RazorpayClientService(configMock);
  const paymentsService = new PaymentsService(
    prismaAdapter,
    tenantContext,
    tablesServiceMock,
    billingService,
    razorpayClient,
  );
  const orderingService = new OrderingService(prismaAdapter, tenantContext, tablesServiceMock);
  const managerApprovalService = new ManagerApprovalService(prismaAdapter);
  const tableOpsService = new TableOperationsService(
    prismaAdapter,
    realtimeMock,
    managerApprovalService,
  );
  const offlineSyncService = new OfflineSyncService(
    prismaAdapter,
    orderingService,
    paymentsService,
    tableOpsService,
  );

  const cashierA = {
    userId: cashierUserId,
    membershipId: cashierMemAId,
    tenantId,
    outletId: outletAId,
    role: StaffRole.CASHIER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };

  const waiterA = {
    userId: waiterUserId,
    membershipId: waiterMemAId,
    tenantId,
    outletId: outletAId,
    role: StaffRole.WAITER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };

  beforeAll(async () => {
    await adminDb.$connect();
    await appDb.$connect();

    await adminDb.tenant.create({
      data: {
        id: tenantId,
        name: 'Step 12A RLS Tenant',
        slug: `step12a-rls-${tenantId.slice(0, 8)}`,
        status: 'ACTIVE',
      },
    });
    await adminDb.outlet.createMany({
      data: [
        {
          id: outletAId,
          tenantId,
          name: 'Outlet A',
          contactPhone: '+919999990001',
          gstRateBps: 500,
        },
        {
          id: outletBId,
          tenantId,
          name: 'Outlet B',
          contactPhone: '+919999990002',
          gstRateBps: 500,
        },
      ],
    });
    await adminDb.user.createMany({
      data: [
        {
          id: cashierUserId,
          name: 'Cashier A',
          email: `cashier-${tenantId.slice(0, 8)}@test.local`,
          phone: `+9198${tenantId.replace(/\D/g, '').slice(0, 8).padEnd(8, '1')}`,
          passwordHash: 'hash-not-used',
        },
        {
          id: waiterUserId,
          name: 'Waiter A',
          email: `waiter-${tenantId.slice(0, 8)}@test.local`,
          phone: `+9197${tenantId.replace(/\D/g, '').slice(0, 8).padEnd(8, '2')}`,
          passwordHash: 'hash-not-used',
        },
      ],
    });
    await adminDb.membership.createMany({
      data: [
        {
          id: cashierMemAId,
          tenantId,
          outletId: outletAId,
          userId: cashierUserId,
          role: 'CASHIER',
          staffPinHash: '$argon2id$dummy_hash_should_never_leak',
          isActive: true,
        },
        {
          id: waiterMemAId,
          tenantId,
          outletId: outletAId,
          userId: waiterUserId,
          role: 'WAITER',
          staffPinHash: '$argon2id$dummy_hash_should_never_leak_2',
          isActive: true,
        },
      ],
    });
    await adminDb.category.create({
      data: { id: categoryAId, tenantId, outletId: outletAId, name: 'Starters', sortOrder: 1 },
    });
    await adminDb.menuItem.create({
      data: {
        id: menuItemAId,
        tenantId,
        outletId: outletAId,
        categoryId: categoryAId,
        name: 'Paneer Tikka',
        dietaryType: 'VEG',
        basePricePaise: 25000,
        isActive: true,
        inStock: true,
      },
    });
    await adminDb.restaurantTable.createMany({
      data: [
        { id: tableA1Id, tenantId, outletId: outletAId, tableNumber: 'T1', status: 'OCCUPIED' },
        { id: tableA2Id, tenantId, outletId: outletAId, tableNumber: 'T2', status: 'AVAILABLE' },
        { id: tableB1Id, tenantId, outletId: outletBId, tableNumber: 'TB1', status: 'OCCUPIED' },
      ],
    });
    await adminDb.diningSession.createMany({
      data: [
        { id: sessionAId, tenantId, outletId: outletAId, tableId: tableA1Id, status: 'ACTIVE' },
        { id: sessionBId, tenantId, outletId: outletBId, tableId: tableB1Id, status: 'ACTIVE' },
      ],
    });
    await adminDb.bill.createMany({
      data: [
        {
          id: billAId,
          tenantId,
          outletId: outletAId,
          sessionId: sessionAId,
          billNumber: 'INV-A-001',
          status: 'OPEN',
          subtotalPaise: 25000,
          cgstPaise: 625,
          sgstPaise: 625,
          totalPaise: 26250,
          outletNameSnapshot: 'Outlet A',
        },
        {
          id: billBId,
          tenantId,
          outletId: outletBId,
          sessionId: sessionBId,
          billNumber: 'INV-B-001',
          status: 'OPEN',
          subtotalPaise: 25000,
          cgstPaise: 625,
          sgstPaise: 625,
          totalPaise: 26250,
          outletNameSnapshot: 'Outlet B',
        },
      ],
    });
  });

  afterAll(async () => {
    await adminDb.auditLog.deleteMany({ where: { tenantId } });
    await adminDb.outboxEvent.deleteMany({ where: { tenantId } });
    await adminDb.paymentAllocation.deleteMany({ where: { tenantId } });
    await adminDb.paymentAttempt.deleteMany({ where: { tenantId } });
    await adminDb.billLine.deleteMany({ where: { tenantId } });
    await adminDb.bill.deleteMany({ where: { tenantId } });
    await adminDb.orderEvent.deleteMany({ where: { tenantId } });
    await adminDb.orderItem.deleteMany({ where: { tenantId } });
    await adminDb.order.deleteMany({ where: { tenantId } });
    await adminDb.menuItem.deleteMany({ where: { tenantId } });
    await adminDb.category.deleteMany({ where: { tenantId } });
    await adminDb.diningSession.deleteMany({ where: { tenantId } });
    await adminDb.restaurantTable.deleteMany({ where: { tenantId } });
    await adminDb.membership.deleteMany({ where: { tenantId } });
    await adminDb.user.deleteMany({ where: { id: { in: [cashierUserId, waiterUserId] } } });
    await adminDb.outlet.deleteMany({ where: { tenantId } });
    await adminDb.tenant.deleteMany({ where: { id: tenantId } });
    await adminDb.$disconnect();
    await appDb.$disconnect();
  });

  it('prevents WAITER from settling bills via RECORD_PAYMENT and requires real PaymentAttempt + Allocation', async () => {
    await expect(
      offlineSyncService.processBatchReplay(waiterA, {
        outletId: outletAId,
        mutations: [
          {
            id: 'mut-rls-waiter-pay',
            type: OfflineMutationType.RECORD_PAYMENT,
            payload: { billId: billAId, method: PaymentMethod.CASH, amountPaise: 26250 },
            idempotencyKey: `rls_waiter_pay_${tenantId.slice(0, 8)}`,
            clientTimestamp: new Date().toISOString(),
          },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);

    const billAfterWaiter = await adminDb.bill.findUnique({ where: { id: billAId } });
    expect(billAfterWaiter?.status).toBe('OPEN');
    expect(billAfterWaiter?.paidPaise).toBe(0);

    // Partial CASH payment as CASHIER must NOT mark bill PAID (marks PARTIALLY_PAID with allocation)
    const partialRes = await offlineSyncService.processBatchReplay(cashierA, {
      outletId: outletAId,
      mutations: [
        {
          id: 'mut-rls-partial-pay',
          type: OfflineMutationType.RECORD_PAYMENT,
          payload: { billId: billAId, method: PaymentMethod.CASH, amountPaise: 10000 },
          idempotencyKey: `rls_partial_pay_${tenantId.slice(0, 8)}`,
          clientTimestamp: new Date().toISOString(),
        },
      ],
    });
    expect(partialRes.successCount).toBe(1);
    expect(partialRes.results[0]?.data?.status).toBe('PARTIALLY_PAID');

    // Cross-outlet billId passed by Outlet A cashier MUST fail without mutating Outlet B bill
    const crossBillRes = await offlineSyncService.processBatchReplay(cashierA, {
      outletId: outletAId,
      mutations: [
        {
          id: 'mut-rls-cross-bill',
          type: OfflineMutationType.RECORD_PAYMENT,
          payload: { billId: billBId, method: PaymentMethod.CASH, amountPaise: 26250 },
          idempotencyKey: `rls_cross_bill_${tenantId.slice(0, 8)}`,
          clientTimestamp: new Date().toISOString(),
        },
      ],
    });
    expect(crossBillRes.failureCount).toBe(1);
    const outletBBill = await adminDb.bill.findUnique({ where: { id: billBId } });
    expect(outletBBill?.status).toBe('OPEN');
    expect(outletBBill?.paidPaise).toBe(0);
  });

  it('computes authoritative server prices for offline CREATE_ORDER, excludes PIN hashes on bootstrap, and isolates TRANSFER_TABLE', async () => {
    const bootstrap = await offlineSyncService.getBootstrapSnapshot(waiterA, {
      outletId: outletAId,
    });
    expect(bootstrap.categories).toHaveLength(1);
    expect(bootstrap.categories[0]?.items).toHaveLength(1);
    expect(JSON.stringify(bootstrap)).not.toContain('staffPinHash');
    expect(JSON.stringify(bootstrap)).not.toContain('dummy_hash');
    expect((bootstrap as any).offlineStaffAuth).toBeUndefined();

    // Cross-outlet bootstrap blocked
    await expect(
      offlineSyncService.getBootstrapSnapshot(waiterA, { outletId: outletBId }),
    ).rejects.toThrow(ForbiddenException);

    // Offline CREATE_ORDER ignores client spoofed pricePaise: 1 -> charges real 25000 * 2 = 50000
    const orderRes = await offlineSyncService.processBatchReplay(waiterA, {
      outletId: outletAId,
      mutations: [
        {
          id: 'mut-rls-order',
          type: OfflineMutationType.CREATE_ORDER,
          payload: {
            sessionId: sessionAId,
            items: [{ menuItemId: menuItemAId, quantity: 2, pricePaise: 1 }],
          },
          idempotencyKey: `rls_order_auth_${tenantId.slice(0, 8)}`,
          clientTimestamp: new Date().toISOString(),
        },
      ],
    });
    expect(orderRes.successCount).toBe(1);
    expect(orderRes.results[0]?.data?.subtotalPaise).toBe(50000);

    // Cross-outlet TRANSFER_TABLE fails cleanly; same-outlet TRANSFER_TABLE succeeds with AuditLog
    const xferRes = await offlineSyncService.processBatchReplay(waiterA, {
      outletId: outletAId,
      mutations: [
        {
          id: 'mut-rls-xfer-cross',
          type: OfflineMutationType.TRANSFER_TABLE,
          payload: { sourceSessionId: sessionBId, targetTableId: tableA2Id },
          idempotencyKey: `rls_xfer_cross_${tenantId.slice(0, 8)}`,
          clientTimestamp: new Date().toISOString(),
        },
        {
          id: 'mut-rls-xfer-ok',
          type: OfflineMutationType.TRANSFER_TABLE,
          payload: { sourceSessionId: sessionAId, targetTableId: tableA2Id },
          idempotencyKey: `rls_xfer_ok_${tenantId.slice(0, 8)}`,
          clientTimestamp: new Date().toISOString(),
        },
      ],
    });
    expect(xferRes.failureCount).toBe(1);
    expect(xferRes.successCount).toBe(1);

    const movedSession = await adminDb.diningSession.findUnique({ where: { id: sessionAId } });
    expect(movedSession?.tableId).toBe(tableA2Id);

    const auditActions = await adminDb.auditLog.findMany({
      where: { tenantId },
      select: { action: true, actorUserId: true },
    });
    const actionNames = auditActions.map((a) => a.action);
    expect(actionNames).toContain('PAYMENT_ALLOCATED_SUCCEEDED');
    expect(actionNames).toContain('OFFLINE_ORDER_SYNCED');
    expect(actionNames).toContain('TABLE_TRANSFER');

    // Remaining balance (16250 paise) settles billAId to PAID with exact PaymentAllocation sum
    const settleRes = await offlineSyncService.processBatchReplay(cashierA, {
      outletId: outletAId,
      mutations: [
        {
          id: 'mut-rls-final-pay',
          type: OfflineMutationType.RECORD_PAYMENT,
          payload: { billId: billAId, method: PaymentMethod.UPI_MANUAL, amountPaise: 16250 },
          idempotencyKey: `rls_final_pay_${tenantId.slice(0, 8)}`,
          clientTimestamp: new Date().toISOString(),
        },
      ],
    });
    expect(settleRes.successCount).toBe(1);
    expect(settleRes.results[0]?.data?.status).toBe('PAID');

    const allocations = await adminDb.paymentAllocation.findMany({
      where: { tenantId, billId: billAId },
    });
    const allocatedTotal = allocations.reduce((sum, a) => sum + a.allocatedPaise, 0);
    expect(allocations).toHaveLength(2);
    expect(allocatedTotal).toBe(26250);
  });
});
