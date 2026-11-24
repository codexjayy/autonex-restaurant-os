/* eslint-disable @typescript-eslint/no-explicit-any */
import { OfflineMutationType, StaffRole, TenantStatus } from '@autonex/shared';
import { OfflineSyncService } from '../src/modules/sync/offline-sync.service';

describe('Offline Sync Engine & Batch Replay Service (Phase 3)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';

  const cashierPrincipal = {
    userId: 'u-cashier-1',
    membershipId: 'm-cashier-1',
    tenantId,
    outletId,
    role: StaffRole.CASHIER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  let offlineSyncService: OfflineSyncService;
  let mockPrisma: any;
  let inMemoryOrders: any[];
  let inMemoryBills: any[];
  let inMemoryTables: any[];
  let inMemoryAuditLogs: any[];

  beforeEach(() => {
    inMemoryOrders = [];
    inMemoryBills = [
      {
        id: 'bill-1',
        tenantId,
        outletId,
        status: 'OPEN',
        totalPaise: 45000,
      },
      {
        id: 'bill-already-paid',
        tenantId,
        outletId,
        status: 'PAID',
        totalPaise: 30000,
      },
    ];
    inMemoryTables = [
      {
        id: 'table-1',
        tenantId,
        outletId,
        tableNumber: 'T-01',
        status: 'OCCUPIED',
        isActive: true,
      },
      {
        id: 'table-2',
        tenantId,
        outletId,
        tableNumber: 'T-02',
        status: 'AVAILABLE',
        isActive: true,
      },
      {
        id: 'table-3-busy',
        tenantId,
        outletId,
        tableNumber: 'T-03',
        status: 'OCCUPIED',
        isActive: true,
      },
    ];
    inMemoryAuditLogs = [];

    const mockTx = {
      category: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cat-1',
            name: 'Starters',
            items: [{ id: 'item-1', name: 'Paneer Tikka', pricePaise: 25000, isActive: true }],
          },
        ]),
      },
      restaurantTable: {
        findMany: jest.fn().mockImplementation(async () => inMemoryTables),
        findFirst: jest.fn().mockImplementation(async (args: any) => {
          return (
            inMemoryTables.find(
              (t) => t.id === args.where.id && t.tenantId === args.where.tenantId,
            ) || null
          );
        }),
        update: jest.fn().mockImplementation(async (args: any) => {
          const t = inMemoryTables.find((tbl) => tbl.id === args.where.id);
          if (t) Object.assign(t, args.data);
          return t;
        }),
      },
      outletSettings: {
        findFirst: jest.fn().mockResolvedValue({
          taxMode: 'EXCLUSIVE',
          gstRateBps: 500,
          serviceChargeRateBps: 500,
        }),
      },
      membership: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'mem-1',
            userId: 'u-waiter-1',
            pinHash: '$argon2id$v=19$m=65536,t=3,p=4$somepinhash',
            user: { id: 'u-waiter-1', name: 'Ramesh Kumar', phone: '+919876543210' },
            role: { code: 'WAITER', name: 'Waiter' },
          },
        ]),
      },
      printerDevice: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'pr-1', name: 'Counter Printer', connectionType: 'USB', isActive: true },
          ]),
      },
      order: {
        count: jest.fn().mockImplementation(async () => inMemoryOrders.length),
        findFirst: jest.fn().mockImplementation(async (args: any) => {
          return (
            inMemoryOrders.find(
              (o) =>
                o.tenantId === args.where.tenantId &&
                o.idempotencyKey === args.where.idempotencyKey,
            ) || null
          );
        }),
        create: jest.fn().mockImplementation(async (args: any) => {
          const newOrder = {
            id: `ord-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            ...args.data,
          };
          inMemoryOrders.push(newOrder);
          return newOrder;
        }),
      },
      bill: {
        findFirst: jest.fn().mockImplementation(async (args: any) => {
          return (
            inMemoryBills.find(
              (b) => b.id === args.where.id && b.tenantId === args.where.tenantId,
            ) || null
          );
        }),
        update: jest.fn().mockImplementation(async (args: any) => {
          const b = inMemoryBills.find((bill) => bill.id === args.where.id);
          if (b) Object.assign(b, args.data);
          return b;
        }),
      },
      diningSession: {
        update: jest.fn().mockResolvedValue({ id: 'sess-1' }),
      },
      auditLog: {
        create: jest.fn().mockImplementation(async (args: any) => {
          inMemoryAuditLogs.push(args.data);
          return args.data;
        }),
      },
    };

    mockPrisma = {
      runInTenantTx: jest.fn().mockImplementation(async (fn: any, _tenantId?: string) => {
        return fn(mockTx);
      }),
    };

    offlineSyncService = new OfflineSyncService(mockPrisma as any);
  });

  it('fetches complete bootstrap snapshot for offline client cache', async () => {
    const snapshot = await offlineSyncService.getBootstrapSnapshot(cashierPrincipal as any, {
      outletId,
    });
    expect(snapshot.tenantId).toBe(tenantId);
    expect(snapshot.categories).toHaveLength(1);
    expect(snapshot.tables).toHaveLength(3);
    expect(snapshot.offlineStaffAuth).toHaveLength(1);
    expect(snapshot.offlineStaffAuth[0]?.name).toBe('Ramesh Kumar');
    expect(snapshot.settings?.taxMode).toBe('EXCLUSIVE');
    expect(snapshot.printers).toHaveLength(1);
  });

  it('replays queued offline CREATE_ORDER mutations and enforces idempotency', async () => {
    const batchDto = {
      outletId,
      mutations: [
        {
          id: 'mut-1',
          type: OfflineMutationType.CREATE_ORDER,
          payload: {
            items: [{ menuItemId: 'item-1', name: 'Paneer Tikka', quantity: 2, pricePaise: 25000 }],
            orderType: 'COUNTER',
          },
          idempotencyKey: 'idemp_order_replay_001_unique',
          clientTimestamp: new Date().toISOString(),
        },
      ],
    };

    // First replay: creates order
    const res1 = await offlineSyncService.processBatchReplay(
      cashierPrincipal as any,
      batchDto as any,
    );
    expect(res1.successCount).toBe(1);
    expect(res1.failureCount).toBe(0);
    expect(res1.results[0]?.status).toBe('SUCCESS');
    expect(inMemoryOrders).toHaveLength(1);

    // Second replay with exact same idempotency key: skips duplication
    const res2 = await offlineSyncService.processBatchReplay(
      cashierPrincipal as any,
      batchDto as any,
    );
    expect(res2.successCount).toBe(1);
    expect(res2.results[0]?.data?.idempotentReplay).toBe(true);
    expect(inMemoryOrders).toHaveLength(1); // Still 1! No double order!
  });

  it('rejects mutations with invalid idempotency keys', async () => {
    const batchDto = {
      outletId,
      mutations: [
        {
          id: 'mut-invalid',
          type: OfflineMutationType.CREATE_ORDER,
          payload: {},
          idempotencyKey: 'bad', // too short (<16 chars)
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
            sourceSessionId: 'sess-1',
            targetTableId: 'table-3-busy', // occupied!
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

  it('settles bill payment idempotently and rejects already settled conflicts', async () => {
    const batchDto = {
      outletId,
      mutations: [
        {
          id: 'mut-pay-1',
          type: OfflineMutationType.RECORD_PAYMENT,
          payload: { billId: 'bill-1' },
          idempotencyKey: 'idemp_payment_001_unique_settle',
          clientTimestamp: new Date().toISOString(),
        },
        {
          id: 'mut-pay-conflict',
          type: OfflineMutationType.RECORD_PAYMENT,
          payload: { billId: 'bill-already-paid' },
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
