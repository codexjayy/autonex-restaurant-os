import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BillLineType, BillStatus, OfflineMutationType, StaffRole, TaxMode } from '@autonex/shared';
import { RedisHealthService } from '../src/common/queue/redis-health.service';
import { SplitBillService } from '../src/modules/billing/split-bill.service';
import { HealthController } from '../src/modules/health/health.controller';
import { OfflineSyncService } from '../src/modules/sync/offline-sync.service';

describe('Final Production Hardening Regressions', () => {
  it('SplitBillService.itemSplitBill respects outlet.roundOffEnabled and reconciles SUM(child.totalPaise) === parent.totalPaise', async () => {
    const createdChildren: Array<{ totalPaise: number; roundOffPaise: number }> = [];
    const parentBill = {
      id: 'bill-parent-1',
      tenantId: '11111111-1111-4111-8111-111111111111',
      outletId: '22222222-2222-4222-8222-222222222222',
      sessionId: '33333333-3333-4333-8333-333333333333',
      billNumber: 'INV-202612-0001',
      status: BillStatus.OPEN,
      orderType: 'DINE_IN',
      parentBillId: null,
      subtotalPaise: 30100, // 3 items of ₹100.33 / ₹100.33 / ₹100.34
      discountPaise: 0,
      taxMode: TaxMode.EXCLUSIVE,
      gstRateBps: 500,
      serviceChargeRateBps: 0,
      serviceChargeOptOut: true,
      roundOffPaise: -5, // rounded to ₹316.00 (31600 paise)
      totalPaise: 31600,
      paidPaise: 0,
      refundedPaise: 0,
      gstinSnapshot: null,
      outletNameSnapshot: 'Test Bistro',
      outletAddressSnapshot: 'Main Rd',
      lines: [
        {
          id: 'l1',
          orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
          lineType: BillLineType.ITEM,
          description: 'Dish A',
          quantity: 1,
          unitAmountPaise: 10033,
          lineAmountPaise: 10033,
        },
        {
          id: 'l2',
          orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
          lineType: BillLineType.ITEM,
          description: 'Dish B',
          quantity: 1,
          unitAmountPaise: 10033,
          lineAmountPaise: 10033,
        },
        {
          id: 'l3',
          orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003',
          lineType: BillLineType.ITEM,
          description: 'Dish C',
          quantity: 1,
          unitAmountPaise: 10034,
          lineAmountPaise: 10034,
        },
      ],
    };

    const fakeTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: parentBill.id }]),
      bill: {
        findFirst: jest.fn().mockResolvedValueOnce(parentBill).mockResolvedValueOnce(null),
        update: jest.fn().mockResolvedValue(parentBill),
        create: jest.fn().mockImplementation(async ({ data }) => {
          createdChildren.push({ totalPaise: data.totalPaise, roundOffPaise: data.roundOffPaise });
          return {
            id: `child-${createdChildren.length}`,
            billNumber: data.billNumber,
            totalPaise: data.totalPaise,
            status: data.status,
          };
        }),
      },
      outlet: {
        findFirst: jest.fn().mockResolvedValue({ roundOffEnabled: true }),
        update: jest.fn().mockResolvedValue({ invoiceSeq: 103 }),
      },
      billAuditLog: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      outboxEvent: { create: jest.fn().mockResolvedValue({}) },
    };

    const prismaMock = {
      runInTenantTx: jest.fn().mockImplementation(async (fn) => fn(fakeTx)),
    };

    const service = new SplitBillService(prismaMock as never, {} as never);
    const res = await service.itemSplitBill({
      tenantId: parentBill.tenantId,
      outletId: parentBill.outletId,
      billId: parentBill.id,
      splitCount: 3,
      assignments: [
        { orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', quantity: 1, billIndex: 0 },
        { orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', quantity: 1, billIndex: 1 },
        { orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003', quantity: 1, billIndex: 2 },
      ],
      staffMembershipId: 'm1',
      actorUserId: 'u1',
    });

    expect(res.childBills).toHaveLength(3);
    const sumChildren = createdChildren.reduce((acc, c) => acc + c.totalPaise, 0);
    expect(sumChildren).toBe(parentBill.totalPaise);
  });

  it('OfflineSyncService TRANSFER_TABLE returns idempotent SUCCESS when already at target table and CONFLICT when moved elsewhere', async () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const outletId = '22222222-2222-4222-8222-222222222222';
    const sessionId = '33333333-3333-4333-8333-333333333333';
    const t1 = '44444444-4444-4444-8444-444444444441';
    const t2 = '44444444-4444-4444-8444-444444444442';
    const t3 = '44444444-4444-4444-8444-444444444443';

    const sessionFindFirst = jest
      .fn()
      // 1st call: session is already on t2 -> idempotent replay SUCCESS
      .mockResolvedValueOnce({ id: sessionId, status: 'ACTIVE', tableId: t2 })
      // 2nd call: session moved to t3 -> authoritative CONFLICT
      .mockResolvedValueOnce({ id: sessionId, status: 'ACTIVE', tableId: t3 });

    const prismaMock = {
      runInTenantTx: jest.fn().mockImplementation(async (fn) =>
        fn({
          outlet: { findFirst: jest.fn().mockResolvedValue({ id: outletId, isActive: true }) },
          membership: {
            findFirst: jest
              .fn()
              .mockResolvedValue({ id: 'm-1', role: StaffRole.MANAGER, outletId, isActive: true }),
            findUnique: jest
              .fn()
              .mockResolvedValue({ id: 'm-1', role: StaffRole.MANAGER, outletId, isActive: true }),
          },
          diningSession: { findFirst: sessionFindFirst },
          auditLog: {
            findFirst: jest.fn().mockResolvedValue({
              id: 'audit-transfer-1',
              afterJson: { fromTableId: t1, toTableId: t2 },
            }),
          },
        }),
      ),
    };
    const tableOpsMock = { transferTable: jest.fn() };

    const syncService = new OfflineSyncService(
      prismaMock as never,
      {} as never,
      {} as never,
      tableOpsMock as never,
    );

    const principal = {
      userId: 'u-1',
      membershipId: 'm-1',
      tenantId,
      outletId,
      role: StaffRole.MANAGER,
      tenantStatus: 'ACTIVE',
      isSuperAdmin: false,
    } as never;

    const batchRes = await syncService.processBatchReplay(principal, {
      outletId,
      mutations: [
        {
          id: 'mut-1',
          idempotencyKey: 'idemp_transfer_replay_001_unique',
          type: OfflineMutationType.TRANSFER_TABLE,
          payload: { sourceSessionId: sessionId, fromTableId: t1, toTableId: t2 },
          clientTimestamp: new Date().toISOString(),
        },
        {
          id: 'mut-2',
          idempotencyKey: 'idemp_transfer_conflict_002_unique',
          type: OfflineMutationType.TRANSFER_TABLE,
          payload: { sourceSessionId: sessionId, fromTableId: t1, toTableId: t2 },
          clientTimestamp: new Date().toISOString(),
        },
      ],
    } as never);

    expect(tableOpsMock.transferTable).not.toHaveBeenCalled();
    expect(batchRes.successCount).toBe(1);
    expect(batchRes.conflictCount).toBe(1);
    expect(batchRes.results[0]?.status).toBe('SUCCESS');
    expect((batchRes.results[0]?.data as Record<string, unknown>)?.idempotentReplay).toBe(true);
    expect(batchRes.results[1]?.status).toBe('CONFLICT');
    expect(batchRes.results[1]?.error).toMatch(/refusing to overwrite newer server state/i);
  });

  it('HealthController distinguishes liveness (200) from readiness (503 when DB disconnected) and RedisHealthService disables gracefully when REDIS_ENABLED=false', async () => {
    const config = new ConfigService({
      NODE_ENV: 'development',
      REDIS_ENABLED: false,
      DEPLOYMENT_TOPOLOGY: 'single-instance',
      API_INSTANCE_COUNT: 1,
    });
    const redisHealth = new RedisHealthService(config);
    expect(await redisHealth.checkStatus()).toEqual({ enabled: false, status: 'disabled' });

    const brokenPrisma = {
      adminClient: {
        $queryRaw: jest.fn().mockRejectedValue(new Error('Connection refused')),
      },
    };
    const healthCtrl = new HealthController(brokenPrisma as never, redisHealth);

    const liveness = await healthCtrl.check();
    expect(liveness.status).toBe('ok');
    expect(liveness.dependencies.database).toBe('disconnected');

    await expect(healthCtrl.readiness()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
