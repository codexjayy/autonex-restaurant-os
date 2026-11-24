/* eslint-disable @typescript-eslint/no-explicit-any */
import { OfflineMutationType, StaffRole, TenantStatus } from '@autonex/shared';
import { OfflineSyncService } from '../src/modules/sync/offline-sync.service';

describe('Chaos & Resilience Testing for Offline-First POS Engine (Phase 3)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';

  const terminalPrincipalA = {
    userId: 'u-pos-terminal-1',
    membershipId: 'm-pos-1',
    tenantId,
    outletId,
    role: StaffRole.CASHIER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  const terminalPrincipalB = {
    userId: 'u-waiter-tablet-1',
    membershipId: 'm-waiter-1',
    tenantId,
    outletId,
    role: StaffRole.WAITER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  let offlineSyncService: OfflineSyncService;
  let inMemoryOrders: any[];
  let inMemoryBills: any[];
  let inMemoryTables: any[];

  beforeEach(() => {
    inMemoryOrders = [];
    inMemoryBills = [
      {
        id: 'bill-table-4',
        tenantId,
        outletId,
        status: 'OPEN',
        totalPaise: 125000,
      },
    ];
    inMemoryTables = [
      { id: 'tbl-4', tenantId, outletId, tableNumber: 'T-04', status: 'OCCUPIED' },
      { id: 'tbl-5', tenantId, outletId, tableNumber: 'T-05', status: 'AVAILABLE' },
    ];

    const mockTx = {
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
          const already = inMemoryOrders.find(
            (o) =>
              o.tenantId === args.data.tenantId && o.idempotencyKey === args.data.idempotencyKey,
          );
          if (already) {
            const err = new Error('Unique constraint violation on idempotencyKey');
            (err as any).code = 'P2002';
            throw err;
          }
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
      restaurantTable: {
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
      diningSession: {
        update: jest.fn().mockResolvedValue({ id: 'sess-table-4' }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };

    const mockPrisma = {
      runInTenantTx: jest.fn().mockImplementation(async (fn: any, _tenantId?: string) => {
        return fn(mockTx);
      }),
    };

    offlineSyncService = new OfflineSyncService(mockPrisma as any);
  });

  it('Chaos Test 1: Network drop mid-order with exponential retry replay', async () => {
    const idempotencyKey = 'idemp_chaos_mid_order_network_drop_123';
    const mutation = {
      id: 'mut-chaos-order-1',
      type: OfflineMutationType.CREATE_ORDER,
      payload: {
        items: [{ menuItemId: 'item-curry', name: 'Dal Makhani', quantity: 1, pricePaise: 32000 }],
        orderType: 'DINE_IN',
      },
      idempotencyKey,
      clientTimestamp: new Date().toISOString(),
    };

    // First attempt fails simulation on client before receipt
    // Device reconnects and sends the same mutation
    const replay1 = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });
    expect(replay1.successCount).toBe(1);
    expect(inMemoryOrders).toHaveLength(1);

    // Network dropped again; client retries second time
    const replay2 = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });
    expect(replay2.successCount).toBe(1);
    expect(replay2.results[0]?.data?.idempotentReplay).toBe(true);
    // Crucial: exactly ONE order remains in database! Zero duplicates!
    expect(inMemoryOrders).toHaveLength(1);
  });

  it('Chaos Test 2: Double-tap / rapid concurrent order submission', async () => {
    const idempotencyKey = 'idemp_double_tap_burst_key_777';
    const mutation = {
      id: 'mut-double-tap',
      type: OfflineMutationType.CREATE_ORDER,
      payload: {
        items: [
          { menuItemId: 'item-biryani', name: 'Chicken Biryani', quantity: 2, pricePaise: 45000 },
        ],
        orderType: 'TAKEAWAY',
      },
      idempotencyKey,
      clientTimestamp: new Date().toISOString(),
    };

    // Simulate two requests hitting the API within 5ms of each other
    const [burst1, burst2] = await Promise.all([
      offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
        outletId,
        mutations: [mutation],
      }),
      offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
        outletId,
        mutations: [mutation],
      }),
    ]);

    expect(burst1.successCount).toBe(1);
    expect(burst2.successCount).toBe(1);
    // Double tap must result in strictly ONE database order
    expect(inMemoryOrders).toHaveLength(1);
  });

  it('Chaos Test 3: Mid-payment network drop prevents double settlement', async () => {
    const payKey = 'idemp_payment_chaos_drop_key_999';
    const mutation = {
      id: 'mut-chaos-pay-1',
      type: OfflineMutationType.RECORD_PAYMENT,
      payload: { billId: 'bill-table-4' },
      idempotencyKey: payKey,
      clientTimestamp: new Date().toISOString(),
    };

    // First payment successfully transitions bill to PAID
    const payResult1 = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });
    expect(payResult1.successCount).toBe(1);
    expect(inMemoryBills[0].status).toBe('PAID');

    // Terminal disconnected before ack, sends payment again
    const payResult2 = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });

    // Idempotency engine prevents duplicate charge or conflicting re-settlement
    expect(payResult2.conflictCount).toBe(1);
    expect(payResult2.results[0]?.status).toBe('CONFLICT');
    expect(payResult2.results[0]?.error).toContain('already been settled');
  });

  it('Chaos Test 4: Two devices racing to transfer the same table', async () => {
    // Terminal A transfers Table 4 to Table 5
    const transferMutationA = {
      id: 'mut-transfer-terminal-a',
      type: OfflineMutationType.TRANSFER_TABLE,
      payload: { sourceSessionId: 'sess-table-4', targetTableId: 'tbl-5' },
      idempotencyKey: 'idemp_transfer_race_terminal_a',
      clientTimestamp: new Date().toISOString(),
    };

    // Terminal B also tries to transfer another session to Table 5
    const transferMutationB = {
      id: 'mut-transfer-terminal-b',
      type: OfflineMutationType.TRANSFER_TABLE,
      payload: { sourceSessionId: 'sess-table-other', targetTableId: 'tbl-5' },
      idempotencyKey: 'idemp_transfer_race_terminal_b',
      clientTimestamp: new Date().toISOString(),
    };

    const resA = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [transferMutationA],
    });
    expect(resA.successCount).toBe(1);
    expect(inMemoryTables.find((t) => t.id === 'tbl-5').status).toBe('OCCUPIED');

    // Terminal B's attempt hits after Terminal A has occupied Table 5 -> Conflict rejected!
    const resB = await offlineSyncService.processBatchReplay(terminalPrincipalB as any, {
      outletId,
      mutations: [transferMutationB],
    });
    expect(resB.conflictCount).toBe(1);
    expect(resB.results[0]?.status).toBe('CONFLICT');
    expect(resB.results[0]?.error).toContain('already occupied on server');
  });
});
