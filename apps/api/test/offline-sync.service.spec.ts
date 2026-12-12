/* eslint-disable @typescript-eslint/no-explicit-any */
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  BillStatus,
  ErrorCode,
  OfflineMutationType,
  PaymentMethod,
  StaffRole,
  TenantStatus,
} from '@autonex/shared';
import { OfflineSyncService } from '../src/modules/sync/offline-sync.service';

describe('Offline Sync Engine & Batch Replay Service (Hardened F-01)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const menuItemId = '33333333-3333-4333-8333-333333333333';
  const billOpenId = '44444444-4444-4444-8444-444444444444';
  const billPaidId = '55555555-5555-4555-8555-555555555555';
  const sessionId = '66666666-6666-4666-8666-666666666666';
  const table1Id = '77777777-7777-4777-8777-777777777777';
  const table2Id = '88888888-8888-4888-8888-888888888888';
  const table3BusyId = '99999999-9999-4999-8999-999999999999';

  const cashierPrincipal = {
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    membershipId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    tenantId,
    outletId,
    role: StaffRole.CASHIER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  let offlineSyncService: OfflineSyncService;
  let inMemoryOrders: any[];
  let inMemoryBills: any[];
  let inMemoryTables: any[];
  let inMemorySessions: any[];

  beforeEach(() => {
    inMemoryOrders = [];
    inMemoryBills = [
      {
        id: billOpenId,
        tenantId,
        outletId,
        status: 'OPEN',
        totalPaise: 45000,
        paidPaise: 0,
      },
      {
        id: billPaidId,
        tenantId,
        outletId,
        status: 'PAID',
        totalPaise: 30000,
        paidPaise: 30000,
      },
    ];
    inMemoryTables = [
      {
        id: table1Id,
        tenantId,
        outletId,
        tableNumber: 'T-01',
        status: 'OCCUPIED',
        isActive: true,
      },
      {
        id: table2Id,
        tenantId,
        outletId,
        tableNumber: 'T-02',
        status: 'AVAILABLE',
        isActive: true,
      },
      {
        id: table3BusyId,
        tenantId,
        outletId,
        tableNumber: 'T-03',
        status: 'OCCUPIED',
        isActive: true,
      },
    ];
    inMemorySessions = [
      {
        id: sessionId,
        tenantId,
        outletId,
        tableId: table1Id,
        status: 'ACTIVE',
      },
    ];

    const mockTx = {
      outlet: {
        findFirst: jest.fn().mockResolvedValue({ id: outletId, tenantId, isActive: true }),
      },
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          id: cashierPrincipal.membershipId,
          role: StaffRole.CASHIER,
        }),
      },
      category: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cat-1',
            name: 'Starters',
            items: [
              { id: menuItemId, name: 'Paneer Tikka', basePricePaise: 25000, isActive: true },
            ],
          },
        ]),
      },
      restaurantTable: {
        findMany: jest.fn().mockImplementation(async () => inMemoryTables),
      },
      outletSettings: {
        findFirst: jest.fn().mockResolvedValue({
          taxMode: 'EXCLUSIVE',
          gstRateBps: 500,
          serviceChargeRateBps: 500,
        }),
      },
      printerDevice: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'pr-1', name: 'Counter Printer', connectionType: 'USB', isActive: true },
          ]),
      },
      diningSession: {
        findFirst: jest.fn().mockImplementation(async (args: any) => {
          return (
            inMemorySessions.find(
              (s) =>
                s.id === args.where.id &&
                s.tenantId === args.where.tenantId &&
                s.outletId === args.where.outletId,
            ) || null
          );
        }),
      },
    };

    const mockPrisma = {
      runInTenantTx: jest.fn().mockImplementation(async (fn: any) => fn(mockTx)),
    };

    const mockOrderingService = {
      placeOfflineStaffOrder: jest
        .fn()
        .mockImplementation(async (_p: any, _in: any, key: string) => {
          const existing = inMemoryOrders.find((o) => o.idempotencyKey === key);
          if (existing) {
            return { order: existing, idempotentReplay: true };
          }
          const created = {
            id: `ord-${inMemoryOrders.length + 1}`,
            kotNumber: 101 + inMemoryOrders.length,
            roundNumber: 1,
            subtotalPaise: 50000, // Authoritative server-calculated subtotal
            idempotencyKey: key,
          };
          inMemoryOrders.push(created);
          return { order: created, idempotentReplay: false };
        }),
    };

    const mockPaymentsService = {
      recordManualPayment: jest.fn().mockImplementation(async (_p: any, bId: string, dto: any) => {
        const bill = inMemoryBills.find((b) => b.id === bId);
        if (!bill) {
          throw new NotFoundException({
            code: ErrorCode.BILL_NOT_FOUND,
            message: 'Bill not found.',
          });
        }
        if (bill.status === 'PAID') {
          throw new ConflictException({
            code: ErrorCode.BILL_ALREADY_PAID,
            message: 'Bill has already been paid in full.',
          });
        }
        bill.paidPaise += dto.amountPaise;
        bill.status =
          bill.paidPaise >= bill.totalPaise ? BillStatus.PAID : BillStatus.PARTIALLY_PAID;
        return {
          attempt: { id: 'att-1' },
          bill,
          idempotentReplay: false,
        };
      }),
    };

    const mockTableOperationsService = {
      transferTable: jest.fn().mockImplementation(async (params: any) => {
        const dest = inMemoryTables.find((t) => t.id === params.toTableId);
        if (!dest || dest.status === 'OCCUPIED') {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: 'Destination table is already occupied on server.',
          });
        }
        dest.status = 'OCCUPIED';
        return {
          sessionId,
          fromTableId: params.fromTableId,
          toTableId: params.toTableId,
        };
      }),
    };

    offlineSyncService = new OfflineSyncService(
      mockPrisma as any,
      mockOrderingService as any,
      mockPaymentsService as any,
      mockTableOperationsService as any,
    );
  });

  it('fetches bootstrap snapshot without leaking staff PIN hashes', async () => {
    const snapshot = await offlineSyncService.getBootstrapSnapshot(cashierPrincipal as any, {
      outletId,
    });
    expect(snapshot.tenantId).toBe(tenantId);
    expect(snapshot.categories).toHaveLength(1);
    expect(snapshot.tables).toHaveLength(3);
    expect((snapshot as any).offlineStaffAuth).toBeUndefined();
    expect(JSON.stringify(snapshot)).not.toContain('pinHash');
    expect(JSON.stringify(snapshot)).not.toContain('staffPinHash');
    expect(snapshot.settings?.taxMode).toBe('EXCLUSIVE');
    expect(snapshot.printers).toHaveLength(1);
  });

  it('replays queued offline CREATE_ORDER mutations via OrderingService and enforces idempotency', async () => {
    const batchDto = {
      outletId,
      mutations: [
        {
          id: 'mut-1',
          type: OfflineMutationType.CREATE_ORDER,
          payload: {
            items: [{ menuItemId, quantity: 2, pricePaise: 1 }], // spoofed client price ignored
            orderType: 'COUNTER',
          },
          idempotencyKey: 'idemp_order_replay_001_unique',
          clientTimestamp: new Date().toISOString(),
        },
      ],
    };

    const res1 = await offlineSyncService.processBatchReplay(
      cashierPrincipal as any,
      batchDto as any,
    );
    expect(res1.successCount).toBe(1);
    expect(res1.failureCount).toBe(0);
    expect(res1.results[0]?.status).toBe('SUCCESS');
    expect(res1.results[0]?.data?.subtotalPaise).toBe(50000);
    expect(inMemoryOrders).toHaveLength(1);

    const res2 = await offlineSyncService.processBatchReplay(
      cashierPrincipal as any,
      batchDto as any,
    );
    expect(res2.successCount).toBe(1);
    expect(res2.results[0]?.data?.idempotentReplay).toBe(true);
    expect(inMemoryOrders).toHaveLength(1);
  });

  it('rejects mutations with invalid idempotency keys', async () => {
    const batchDto = {
      outletId,
      mutations: [
        {
          id: 'mut-invalid',
          type: OfflineMutationType.CREATE_ORDER,
          payload: { items: [{ menuItemId, quantity: 1 }], orderType: 'COUNTER' },
          idempotencyKey: 'bad',
          clientTimestamp: new Date().toISOString(),
        },
      ],
    };

    const res = await offlineSyncService.processBatchReplay(
      cashierPrincipal as any,
      batchDto as any,
    );
    expect(res.failureCount).toBe(1);
    expect(res.results[0]?.status).toBe('FAILED');
    expect(res.results[0]?.error).toContain('Invalid idempotency key');
  });

  it('detects and flags table transfer conflict when target table is occupied', async () => {
    const batchDto = {
      outletId,
      mutations: [
        {
          id: 'mut-transfer',
          type: OfflineMutationType.TRANSFER_TABLE,
          payload: {
            sourceSessionId: sessionId,
            targetTableId: table3BusyId,
          },
          idempotencyKey: 'idemp_transfer_001_unique_key',
          clientTimestamp: new Date().toISOString(),
        },
      ],
    };

    const res = await offlineSyncService.processBatchReplay(
      cashierPrincipal as any,
      batchDto as any,
    );
    expect(res.conflictCount).toBe(1);
    expect(res.results[0]?.status).toBe('CONFLICT');
    expect(res.results[0]?.error).toContain('already occupied');
  });

  it('settles bill payment through PaymentsService and rejects already settled conflicts', async () => {
    const batchDto = {
      outletId,
      mutations: [
        {
          id: 'mut-pay-1',
          type: OfflineMutationType.RECORD_PAYMENT,
          payload: { billId: billOpenId, method: PaymentMethod.CASH, amountPaise: 45000 },
          idempotencyKey: 'idemp_payment_001_unique_settle',
          clientTimestamp: new Date().toISOString(),
        },
        {
          id: 'mut-pay-conflict',
          type: OfflineMutationType.RECORD_PAYMENT,
          payload: { billId: billPaidId, method: PaymentMethod.CASH, amountPaise: 30000 },
          idempotencyKey: 'idemp_payment_002_already_paid',
          clientTimestamp: new Date().toISOString(),
        },
      ],
    };

    const res = await offlineSyncService.processBatchReplay(
      cashierPrincipal as any,
      batchDto as any,
    );
    expect(res.successCount).toBe(1);
    expect(res.conflictCount).toBe(1);
    expect(res.results[0]?.status).toBe('SUCCESS');
    expect(res.results[1]?.status).toBe('CONFLICT');
  });
});
