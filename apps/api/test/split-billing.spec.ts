import { BadRequestException } from '@nestjs/common';
import { SplitType } from '@autonex/shared';
import { SplitBillService } from '../src/modules/billing/split-bill.service';

describe('Phase 1 Core POS — Split Billing Engine (Equal & Item Split)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const staffMembershipId = '33333333-3333-4333-8333-333333333333';

  it('splits an open bill into 3 equal shares with exact integer paise distribution', async () => {
    // ₹1000 total: 33333 + 33333 + 33334 = 100000 paise
    const parentBill = {
      id: 'parent-bill-1',
      billNumber: 'INV-2026-001',
      tenantId,
      outletId,
      status: 'OPEN',
      parentBillId: null,
      subtotalPaise: 80000,
      discountPaise: 0,
      serviceChargePaise: 4000,
      cgstPaise: 2000,
      sgstPaise: 2000,
      deliveryChargePaise: 0,
      tipPaise: 0,
      roundOffPaise: 0,
      totalPaise: 88000,
      outlet: { invoiceSeq: 100 },
      lines: [],
      session: { table: { tableNumber: 'T5' } },
    };

    const createdChildBills: any[] = [];

    const txMock = {
      bill: {
        update: jest.fn().mockResolvedValue({ ...parentBill, splitType: SplitType.EQUAL_SPLIT }),
        create: jest.fn().mockImplementation((args) => {
          const child = { id: `child-${createdChildBills.length + 1}`, ...args.data };
          createdChildBills.push(child);
          return child;
        }),
      },
      outlet: {
        update: jest.fn().mockResolvedValue({ id: outletId, invoiceSeq: 103 }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-split-1' }),
      },
    };

    const prismaMock = {
      bill: {
        findFirst: jest.fn().mockResolvedValue(parentBill),
      },
      $transaction: jest.fn().mockImplementation(async (callback) => callback(txMock)),
    } as any;

    const realtimeMock = { emitToOutlet: jest.fn() } as any;

    const service = new SplitBillService(prismaMock, realtimeMock);

    const result = await service.equalSplitBill({
      tenantId,
      outletId,
      billId: 'parent-bill-1',
      splitCount: 3,
      staffMembershipId,
    });

    expect(result.parentBillId).toBe('parent-bill-1');
    expect(result.childBills.length).toBe(3);

    // Sum of child bill totals must exactly equal parent bill total (88000 paise)
    const sumTotalPaise = result.childBills.reduce((acc: number, b: any) => acc + b.totalPaise, 0);
    expect(sumTotalPaise).toBe(88000);

    // Verify split indices (0-indexed)
    const child0 = result.childBills[0];
    const child1 = result.childBills[1];
    const child2 = result.childBills[2];
    expect(child0?.splitShareIndex).toBe(0);
    expect(child1?.splitShareIndex).toBe(1);
    expect(child2?.splitShareIndex).toBe(2);
  });

  it('rejects splitting an already-split child bill', async () => {
    const childBill = {
      id: 'child-bill-1',
      tenantId,
      outletId,
      status: 'OPEN',
      parentBillId: 'parent-bill-1', // Already a child!
      lines: [],
    };

    const prismaMock = {
      bill: { findFirst: jest.fn().mockResolvedValue(childBill) },
    } as any;

    const service = new SplitBillService(prismaMock, {} as any);

    await expect(
      service.equalSplitBill({
        tenantId,
        outletId,
        billId: 'child-bill-1',
        splitCount: 2,
        staffMembershipId,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('splits bill item-by-item with correct individual share assignments', async () => {
    const parentBill = {
      id: 'parent-bill-item',
      billNumber: 'INV-2026-002',
      tenantId,
      outletId,
      status: 'OPEN',
      parentBillId: null,
      subtotalPaise: 50000,
      discountPaise: 0,
      serviceChargePaise: 0,
      cgstPaise: 1250,
      sgstPaise: 1250,
      deliveryChargePaise: 0,
      tipPaise: 0,
      roundOffPaise: 0,
      totalPaise: 52500,
      gstRateBps: 500,
      taxMode: 'EXCLUSIVE',
      serviceChargeRateBps: 0,
      serviceChargeOptOut: false,
      outlet: { invoiceSeq: 200, gstRateBps: 500, taxMode: 'EXCLUSIVE', roundOffEnabled: true },
      lines: [
        {
          id: 'line-1',
          lineType: 'ITEM',
          orderItemId: 'item-biryani-1',
          description: 'Biryani',
          quantity: 1,
          unitAmountPaise: 30000,
          lineAmountPaise: 30000,
        },
        {
          id: 'line-2',
          lineType: 'ITEM',
          orderItemId: 'item-paneer-1',
          description: 'Paneer Tikka',
          quantity: 1,
          unitAmountPaise: 20000,
          lineAmountPaise: 20000,
        },
      ],
      session: { table: { tableNumber: 'T2' } },
    };

    const createdChildBills: any[] = [];

    const txMock = {
      bill: {
        update: jest.fn().mockResolvedValue({ ...parentBill, splitType: SplitType.ITEM_SPLIT }),
        create: jest.fn().mockImplementation((args) => {
          const child = { id: `child-item-${createdChildBills.length + 1}`, ...args.data };
          createdChildBills.push(child);
          return child;
        }),
      },
      outlet: {
        update: jest.fn().mockResolvedValue({ id: outletId, invoiceSeq: 202 }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-item-split-1' }),
      },
    };

    const prismaMock = {
      bill: { findFirst: jest.fn().mockResolvedValue(parentBill) },
      $transaction: jest.fn().mockImplementation(async (callback) => callback(txMock)),
    } as any;

    const realtimeMock = { emitToOutlet: jest.fn() } as any;

    const service = new SplitBillService(prismaMock, realtimeMock);

    const result = await service.itemSplitBill({
      tenantId,
      outletId,
      billId: 'parent-bill-item',
      splitCount: 2,
      staffMembershipId,
      assignments: [
        { billIndex: 0, orderItemId: 'item-biryani-1', quantity: 1 },
        { billIndex: 1, orderItemId: 'item-paneer-1', quantity: 1 },
      ],
    });

    expect(result.parentBillId).toBe('parent-bill-item');
    expect(result.childBills.length).toBe(2);

    const itemChild0 = result.childBills[0];
    const itemChild1 = result.childBills[1];
    expect(itemChild0).toBeDefined();
    expect(itemChild1).toBeDefined();

    // Child bill 0: Biryani (30000 + 5% GST = 31500)
    expect(itemChild0?.subtotalPaise).toBe(30000);
    expect(itemChild0?.totalPaise).toBe(31500);

    // Child bill 1: Paneer (20000 + 5% GST = 21000)
    expect(itemChild1?.subtotalPaise).toBe(20000);
    expect(itemChild1?.totalPaise).toBe(21000);

    // Sum of both child bills equals parent total (31500 + 21000 = 52500)
    expect((itemChild0?.totalPaise ?? 0) + (itemChild1?.totalPaise ?? 0)).toBe(52500);
  });

  it('rejects item-splitting an already-split child bill or re-splitting an already-split parent bill', async () => {
    const childBill = {
      id: 'child-item-1',
      tenantId,
      outletId,
      status: 'OPEN',
      parentBillId: 'parent-bill-item',
      lines: [],
    };
    const alreadySplitParent = {
      id: 'parent-already-split',
      tenantId,
      outletId,
      status: 'OPEN',
      parentBillId: null,
      splitType: SplitType.EQUAL_SPLIT,
      lines: [],
    };

    const childPrismaMock = {
      bill: { findFirst: jest.fn().mockResolvedValue(childBill) },
    } as any;
    const parentPrismaMock = {
      bill: { findFirst: jest.fn().mockResolvedValue(alreadySplitParent) },
    } as any;

    const childService = new SplitBillService(childPrismaMock, {} as any);
    await expect(
      childService.itemSplitBill({
        tenantId,
        outletId,
        billId: 'child-item-1',
        splitCount: 2,
        assignments: [],
        staffMembershipId,
      }),
    ).rejects.toThrow(BadRequestException);

    const parentService = new SplitBillService(parentPrismaMock, {} as any);
    await expect(
      parentService.equalSplitBill({
        tenantId,
        outletId,
        billId: 'parent-already-split',
        splitCount: 2,
        staffMembershipId,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('executes split queries inside runInTenantTx when available', async () => {
    const parentBill = {
      id: 'parent-rls-1',
      billNumber: 'INV-2026-010',
      tenantId,
      outletId,
      sessionId: 'sess-rls-1',
      status: 'OPEN',
      orderType: 'DINE_IN',
      parentBillId: null,
      splitType: SplitType.NONE,
      subtotalPaise: 20000,
      discountPaise: 0,
      serviceChargePaise: 0,
      cgstPaise: 500,
      sgstPaise: 500,
      deliveryChargePaise: 0,
      tipPaise: 0,
      roundOffPaise: 0,
      totalPaise: 21000,
      outlet: { invoiceSeq: 50 },
      lines: [],
      session: { table: { tableNumber: 'T1' } },
    };

    const txMock = {
      bill: {
        findFirst: jest.fn().mockResolvedValue(parentBill),
        update: jest.fn().mockResolvedValue({ ...parentBill, splitType: SplitType.EQUAL_SPLIT }),
        create: jest
          .fn()
          .mockImplementation((args) => ({ id: `c-${args.data.splitShareIndex}`, ...args.data })),
      },
      outlet: { update: jest.fn().mockResolvedValue({ id: outletId, invoiceSeq: 52 }) },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-rls-1' }) },
    };
    const runInTenantTx = jest.fn(async (cb: (tx: unknown) => Promise<unknown>, tid: string) => {
      expect(tid).toBe(tenantId);
      return cb(txMock);
    });

    const service = new SplitBillService(
      { runInTenantTx } as any,
      { emitToOutlet: jest.fn() } as any,
    );
    const res = await service.equalSplitBill({
      tenantId,
      outletId,
      billId: 'parent-rls-1',
      splitCount: 2,
      staffMembershipId,
      actorUserId: '44444444-4444-4444-8444-444444444444',
      actorRole: 'OWNER',
    });

    expect(runInTenantTx).toHaveBeenCalledTimes(1);
    expect(res.childBills).toHaveLength(2);
    expect(txMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorUserId: '44444444-4444-4444-8444-444444444444',
          actorRole: 'OWNER',
        }),
      }),
    );
  });
});
