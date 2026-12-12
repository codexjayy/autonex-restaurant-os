/* eslint-disable @typescript-eslint/no-explicit-any */
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  BillStatus,
  ErrorCode,
  OfflineMutationType,
  PaymentMethod,
  StaffRole,
  TenantStatus,
} from '@autonex/shared';
import { OfflineSyncService } from '../src/modules/sync/offline-sync.service';

describe('Chaos & Resilience Testing for Offline-First POS Engine (Hardened)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const menuCurryId = '33333333-3333-4333-8333-333333333331';
  const menuBiryaniId = '33333333-3333-4333-8333-333333333332';
  const billTable4Id = '44444444-4444-4444-8444-444444444444';
  const sessTable4Id = '55555555-5555-4555-8555-555555555551';
  const sessOtherId = '55555555-5555-4555-8555-555555555552';
  const tbl4Id = '66666666-6666-4666-8666-666666666664';
  const tbl5Id = '66666666-6666-4666-8666-666666666665';
  const tbl6Id = '66666666-6666-4666-8666-666666666666';

  const terminalPrincipalA = {
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    membershipId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    tenantId,
    outletId,
    role: StaffRole.CASHIER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  const terminalPrincipalB = {
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    membershipId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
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
  let inMemorySessions: any[];
  let inMemoryPaymentAttempts: any[];

  beforeEach(() => {
    inMemoryOrders = [];
    inMemoryPaymentAttempts = [];
    inMemoryBills = [
      {
        id: billTable4Id,
        tenantId,
        outletId,
        status: 'OPEN',
        totalPaise: 125000,
        paidPaise: 0,
      },
    ];
    inMemoryTables = [
      { id: tbl4Id, tenantId, outletId, tableNumber: 'T-04', status: 'OCCUPIED', isActive: true },
      { id: tbl5Id, tenantId, outletId, tableNumber: 'T-05', status: 'AVAILABLE', isActive: true },
      { id: tbl6Id, tenantId, outletId, tableNumber: 'T-06', status: 'OCCUPIED', isActive: true },
    ];
    inMemorySessions = [
      { id: sessTable4Id, tenantId, outletId, tableId: tbl4Id, status: 'ACTIVE' },
      { id: sessOtherId, tenantId, outletId, tableId: tbl6Id, status: 'ACTIVE' },
    ];

    const mockTx = {
      outlet: {
        findFirst: jest.fn().mockResolvedValue({ id: outletId, tenantId, isActive: true }),
      },
      membership: {
        findFirst: jest.fn().mockImplementation(async (args: any) => {
          if (args.where.userId === terminalPrincipalA.userId) {
            return { id: terminalPrincipalA.membershipId, role: StaffRole.CASHIER };
          }
          if (args.where.userId === terminalPrincipalB.userId) {
            return { id: terminalPrincipalB.membershipId, role: StaffRole.WAITER };
          }
          return null;
        }),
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
          const newOrder = {
            id: `ord-${inMemoryOrders.length + 1}`,
            kotNumber: 1 + inMemoryOrders.length,
            roundNumber: 1,
            subtotalPaise: 32000,
            idempotencyKey: key,
          };
          inMemoryOrders.push(newOrder);
          return { order: newOrder, idempotentReplay: false };
        }),
    };

    const mockPaymentsService = {
      recordManualPayment: jest
        .fn()
        .mockImplementation(async (_p: any, bId: string, dto: any, key: string) => {
          const existing = inMemoryPaymentAttempts.find((a) => a.idempotencyKey === key);
          const bill = inMemoryBills.find((b) => b.id === bId)!;
          if (existing) {
            return { attempt: existing, bill, idempotentReplay: true };
          }
          if (bill.status === BillStatus.PAID) {
            throw new ConflictException({
              code: ErrorCode.BILL_ALREADY_PAID,
              message: 'Bill has already been paid in full.',
            });
          }
          const attempt = { id: `att-${inMemoryPaymentAttempts.length + 1}`, idempotencyKey: key };
          inMemoryPaymentAttempts.push(attempt);
          bill.paidPaise += dto.amountPaise;
          bill.status =
            bill.paidPaise >= bill.totalPaise ? BillStatus.PAID : BillStatus.PARTIALLY_PAID;
          return { attempt, bill, idempotentReplay: false };
        }),
    };

    const mockTableOperationsService = {
      transferTable: jest.fn().mockImplementation(async (params: any) => {
        const dest = inMemoryTables.find((t) => t.id === params.toTableId);
        if (!dest || dest.status === 'OCCUPIED') {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: 'Target table is already occupied on server.',
          });
        }
        dest.status = 'OCCUPIED';
        return {
          sessionId: sessTable4Id,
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

  it('Chaos Test 1: Network drop mid-order with exponential retry replay', async () => {
    const idempotencyKey = 'idemp_chaos_mid_order_network_drop_123';
    const mutation = {
      id: 'mut-chaos-order-1',
      type: OfflineMutationType.CREATE_ORDER,
      payload: {
        items: [{ menuItemId: menuCurryId, quantity: 1 }],
        orderType: 'DINE_IN',
        tableId: tbl4Id,
      },
      idempotencyKey,
      clientTimestamp: new Date().toISOString(),
    };

    const replay1 = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });
    expect(replay1.successCount).toBe(1);
    expect(inMemoryOrders).toHaveLength(1);

    const replay2 = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });
    expect(replay2.successCount).toBe(1);
    expect(replay2.results[0]?.data?.idempotentReplay).toBe(true);
    expect(inMemoryOrders).toHaveLength(1);
  });

  it('Chaos Test 2: Double-tap / rapid concurrent order submission', async () => {
    const idempotencyKey = 'idemp_double_tap_burst_key_777';
    const mutation = {
      id: 'mut-double-tap',
      type: OfflineMutationType.CREATE_ORDER,
      payload: {
        items: [{ menuItemId: menuBiryaniId, quantity: 2 }],
        orderType: 'TAKEAWAY',
      },
      idempotencyKey,
      clientTimestamp: new Date().toISOString(),
    };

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
    expect(inMemoryOrders).toHaveLength(1);
  });

  it('Chaos Test 3: Mid-payment network drop replays idempotently & blocks distinct-key double settlement', async () => {
    const payKey = 'idemp_payment_chaos_drop_key_999';
    const mutation = {
      id: 'mut-chaos-pay-1',
      type: OfflineMutationType.RECORD_PAYMENT,
      payload: { billId: billTable4Id, method: PaymentMethod.CASH, amountPaise: 125000 },
      idempotencyKey: payKey,
      clientTimestamp: new Date().toISOString(),
    };

    const payResult1 = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });
    expect(payResult1.successCount).toBe(1);
    expect(inMemoryBills[0].status).toBe('PAID');

    // Same idempotency key replay returns existing attempt idempotently without double allocation
    const payReplay = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [mutation],
    });
    expect(payReplay.successCount).toBe(1);
    expect(payReplay.results[0]?.data?.idempotentReplay).toBe(true);
    expect(inMemoryPaymentAttempts).toHaveLength(1);

    // Distinct idempotency key on already-paid bill conflicts cleanly
    const payConflict = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [
        { ...mutation, id: 'mut-chaos-pay-2', idempotencyKey: 'idemp_payment_chaos_drop_key_1000' },
      ],
    });
    expect(payConflict.conflictCount).toBe(1);
    expect(payConflict.results[0]?.status).toBe('CONFLICT');
  });

  it('Chaos Test 4: Two devices racing to transfer to the same destination table', async () => {
    const transferMutationA = {
      id: 'mut-transfer-terminal-a',
      type: OfflineMutationType.TRANSFER_TABLE,
      payload: { sourceSessionId: sessTable4Id, targetTableId: tbl5Id },
      idempotencyKey: 'idemp_transfer_race_terminal_a',
      clientTimestamp: new Date().toISOString(),
    };

    const transferMutationB = {
      id: 'mut-transfer-terminal-b',
      type: OfflineMutationType.TRANSFER_TABLE,
      payload: { sourceSessionId: sessOtherId, targetTableId: tbl5Id },
      idempotencyKey: 'idemp_transfer_race_terminal_b',
      clientTimestamp: new Date().toISOString(),
    };

    const resA = await offlineSyncService.processBatchReplay(terminalPrincipalA as any, {
      outletId,
      mutations: [transferMutationA],
    });
    expect(resA.successCount).toBe(1);
    expect(inMemoryTables.find((t) => t.id === tbl5Id).status).toBe('OCCUPIED');

    const resB = await offlineSyncService.processBatchReplay(terminalPrincipalB as any, {
      outletId,
      mutations: [transferMutationB],
    });
    expect(resB.conflictCount).toBe(1);
    expect(resB.results[0]?.status).toBe('CONFLICT');
    expect(resB.results[0]?.error).toContain('already occupied on server');
  });
});
