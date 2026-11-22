/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  calculateDrawerExpectedCash,
  calculateDrawerVariance,
  CashDrawerStatus,
  CashMovementType,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
  TenantStatus,
} from '@autonex/shared';
import { DrawerService } from '../src/modules/drawer/drawer.service';
import { PaymentsService } from '../src/modules/payments/payments.service';

describe('Cash Drawer Sessions & Daily Z-Report Module (Phase 1)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const otherOutletId = '99999999-9999-4999-8999-999999999999';

  const cashier1Principal = {
    userId: 'u-cashier-1',
    membershipId: 'm-cashier-1',
    tenantId,
    outletId,
    role: StaffRole.CASHIER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  const cashier2Principal = {
    userId: 'u-cashier-2',
    membershipId: 'm-cashier-2',
    tenantId,
    outletId,
    role: StaffRole.CASHIER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  const managerPrincipal = {
    userId: 'u-manager',
    membershipId: 'm-manager',
    tenantId,
    outletId,
    role: StaffRole.MANAGER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  const ownerPrincipal = {
    userId: 'u-owner',
    membershipId: 'm-owner',
    tenantId,
    outletId,
    role: StaffRole.OWNER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  function createDrawerHarness() {
    let idSeq = 1;
    const nextId = () => `dddddddd-dddd-4ddd-8ddd-${String(idSeq++).padStart(12, '0')}`;

    const state = {
      sessions: [] as Array<Record<string, unknown>>,
      movements: [] as Array<Record<string, unknown>>,
      zReports: [] as Array<Record<string, unknown>>,
      paymentAttempts: [] as Array<Record<string, unknown>>,
      bills: [] as Array<Record<string, unknown>>,
      auditLogs: [] as Array<Record<string, unknown>>,
      memberships: [
        {
          id: 'm-cashier-1',
          tenantId,
          outletId,
          userId: 'u-cashier-1',
          role: StaffRole.CASHIER,
          user: { name: 'Cashier One' },
        },
        {
          id: 'm-cashier-2',
          tenantId,
          outletId,
          userId: 'u-cashier-2',
          role: StaffRole.CASHIER,
          user: { name: 'Cashier Two' },
        },
        {
          id: 'm-manager',
          tenantId,
          outletId,
          userId: 'u-manager',
          role: StaffRole.MANAGER,
          user: { name: 'Manager Bob' },
        },
        {
          id: 'm-owner',
          tenantId,
          outletId,
          userId: 'u-owner',
          role: StaffRole.OWNER,
          user: { name: 'Owner Alice' },
        },
      ],
      outlets: [
        {
          id: outletId,
          tenantId,
          name: 'Main Branch',
          timezone: 'Asia/Kolkata',
          address: '123 Main St',
          gstin: '24AAACC1206D1ZM',
        },
        {
          id: otherOutletId,
          tenantId,
          name: 'Other Branch',
          timezone: 'Asia/Kolkata',
          address: '456 Side St',
          gstin: null,
        },
      ],
    };

    const dbClient = {
      cashDrawerSession: {
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.sessions.find((s) => {
              if (where.id && s.id !== where.id) return false;
              if (where.tenantId && s.tenantId !== where.tenantId) return false;
              if (where.outletId && s.outletId !== where.outletId) return false;
              if (where.status && s.status !== where.status) return false;
              return true;
            }) || null
          );
        }),
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
          return state.sessions.find((s) => s.id === where.id) || null;
        }),
        findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return state.sessions.filter((s) => {
            if (where.tenantId && s.tenantId !== where.tenantId) return false;
            if (where.outletId && s.outletId !== where.outletId) return false;
            return true;
          });
        }),
        count: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return state.sessions.filter((s) => {
            if (where.tenantId && s.tenantId !== where.tenantId) return false;
            if (where.outletId && s.outletId !== where.outletId) return false;
            return true;
          }).length;
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: nextId(),
            ...data,
            openedAt: new Date(),
            closedAt: null,
            closingActualPaise: null,
            closingExpectedPaise: null,
            variancePaise: null,
            movements: [],
            openedByMembership:
              state.memberships.find((m) => m.id === data.openedByMembershipId) || null,
            closedByMembership: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          state.sessions.push(created);
          return created;
        }),
        update: jest.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const idx = state.sessions.findIndex((s) => s.id === where.id);
            if (idx === -1) throw new Error('Session not found');
            const target = state.sessions[idx]!;
            Object.assign(target, data);
            return {
              ...target,
              openedByMembership:
                state.memberships.find((m) => m.id === target.openedByMembershipId) || null,
              closedByMembership:
                state.memberships.find((m) => m.id === target.closedByMembershipId) || null,
            };
          },
        ),
      },
      cashMovement: {
        findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return state.movements.filter((m) => {
            if (where.drawerSessionId && m.drawerSessionId !== where.drawerSessionId) return false;
            return true;
          });
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const mem = state.memberships.find((m) => m.id === data.membershipId);
          const created = {
            id: nextId(),
            ...data,
            createdAt: new Date(),
            membership: mem,
          };
          state.movements.push(created);
          return created;
        }),
        upsert: jest.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: Record<string, unknown>;
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            const compoundKey = where.drawerSessionId_paymentAttemptId as
              { drawerSessionId: string; paymentAttemptId: string } | undefined;
            const existing = state.movements.find(
              (m) =>
                compoundKey &&
                m.drawerSessionId === compoundKey.drawerSessionId &&
                m.paymentAttemptId === compoundKey.paymentAttemptId,
            );
            if (existing) {
              Object.assign(existing, update);
              return existing;
            }
            const mem = state.memberships.find((m) => m.id === create.membershipId);
            const created = {
              id: nextId(),
              ...create,
              createdAt: new Date(),
              membership: mem,
            };
            state.movements.push(created);
            return created;
          },
        ),
      },
      zReport: {
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.zReports.find((r) => {
              if (where.id && r.id !== where.id) return false;
              if (where.tenantId && r.tenantId !== where.tenantId) return false;
              if (where.outletId && r.outletId !== where.outletId) return false;
              return true;
            }) || null
          );
        }),
        findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return state.zReports.filter((r) => {
            if (where.tenantId && r.tenantId !== where.tenantId) return false;
            if (where.outletId && r.outletId !== where.outletId) return false;
            return true;
          });
        }),
        count: jest.fn(async () => state.zReports.length),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: nextId(),
            ...data,
            createdAt: new Date(),
          };
          state.zReports.push(created);
          return created;
        }),
      },
      membership: {
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.memberships.find((m) => {
              if (where.userId && m.userId !== where.userId) return false;
              if (where.outletId && m.outletId !== where.outletId) return false;
              if (where.tenantId && m.tenantId !== where.tenantId) return false;
              return true;
            }) || null
          );
        }),
      },
      outlet: {
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
          return state.outlets.find((o) => o.id === where.id) || null;
        }),
      },
      bill: {
        findMany: jest.fn(async () => state.bills),
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          return state.bills.find((b) => b.id === where.id) || null;
        }),
        update: jest.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const b = state.bills.find((x) => x.id === where.id);
            if (b) Object.assign(b, data);
            return b;
          },
        ),
      },
      paymentAttempt: {
        findMany: jest.fn(async () => state.paymentAttempts),
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          const found = state.paymentAttempts.find((p) => {
            if (where.id && p.id !== where.id) return false;
            if (where.idempotencyKey && p.idempotencyKey !== where.idempotencyKey) return false;
            return true;
          });
          if (!found) return null;
          const bill = state.bills.find((b) => b.id === found.billId);
          return {
            ...found,
            bill: bill
              ? {
                  ...bill,
                  session: bill.session || { id: 'sess-1', status: 'ACTIVE', tableId: 't-1' },
                }
              : null,
          };
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = { id: nextId(), ...data, createdAt: new Date() };
          state.paymentAttempts.push(created);
          return created;
        }),
        update: jest.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const pa = state.paymentAttempts.find((x) => x.id === where.id);
            if (pa) Object.assign(pa, data);
            const bill = pa ? state.bills.find((b) => b.id === pa.billId) : null;
            return {
              ...pa,
              bill: bill
                ? {
                    ...bill,
                    session: bill.session || { id: 'sess-1', status: 'ACTIVE', tableId: 't-1' },
                  }
                : null,
            };
          },
        ),
      },
      paymentAllocation: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => data),
      },
      diningSession: {
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => data),
        findFirst: jest.fn(async () => null),
      },
      orderItem: {
        count: jest.fn(async () => 0),
      },
      auditLog: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          state.auditLogs.push(data);
          return data;
        }),
      },
      outboxEvent: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => data),
      },
    };

    const prismaMock = {
      appClient: dbClient,
      adminClient: dbClient,
      runInTenantTx: jest.fn(async (callback: (tx: typeof dbClient) => Promise<unknown>) => {
        return callback(dbClient);
      }),
    };

    const tenantContextMock = {
      get: jest.fn(() => ({ ipAddress: '127.0.0.1' })),
      getTenantIdOrThrow: jest.fn(() => tenantId),
    };

    const zReportPdfMock = {
      buildZReportPdf: jest.fn(async () => Buffer.from('%PDF-1.4 Mock Z-Report PDF')),
    };

    const drawerService = new DrawerService(
      prismaMock as any,
      tenantContextMock as any,
      zReportPdfMock as any,
    );

    const paymentsService = new PaymentsService(
      prismaMock as any,
      tenantContextMock as any,
      { findById: jest.fn() } as any,
      { getBill: jest.fn(async () => ({ id: 'bill-1' })) } as any,
      { createOrder: jest.fn(), fetchOrder: jest.fn() } as any,
    );

    return { drawerService, paymentsService, state, dbClient };
  }

  // --------------------------------------------------------------------------
  // 1. OPENING SESSIONS
  // --------------------------------------------------------------------------
  it('1. Successfully opens cash drawer session with valid opening float in integer paise', async () => {
    const { drawerService, state } = createDrawerHarness();

    const result = await drawerService.openSession(cashier1Principal, {
      openingFloatPaise: 200000, // ₹2,000.00
      notes: 'Morning shift opening float',
    });

    expect(result.status).toBe(CashDrawerStatus.OPEN);
    expect(result.openingFloatPaise).toBe(200000);
    expect(result.expectedCashPaise).toBe(200000);
    expect(result.openedByMembershipId).toBe('m-cashier-1');
    expect(state.sessions).toHaveLength(1);
    expect(state.auditLogs).toHaveLength(1);
    expect(state.auditLogs[0]!.action).toBe('DRAWER_OPENED');
  });

  it('2. Fails when opening float is negative or non-integer', async () => {
    const { drawerService } = createDrawerHarness();

    await expect(
      drawerService.openSession(cashier1Principal, { openingFloatPaise: -100 }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      drawerService.openSession(cashier1Principal, { openingFloatPaise: 100.5 as any }),
    ).rejects.toThrow(BadRequestException);
  });

  it('3. Rejects opening duplicate session when one is already OPEN in outlet', async () => {
    const { drawerService } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 200000 });

    await expect(
      drawerService.openSession(cashier2Principal, { openingFloatPaise: 150000 }),
    ).rejects.toThrow(ConflictException);
  });

  // --------------------------------------------------------------------------
  // 2. CASH PAYMENTS & DRAWER MOVEMENTS
  // --------------------------------------------------------------------------
  it('4. Rejects cash payment when no drawer session is open for the outlet', async () => {
    const { paymentsService, state } = createDrawerHarness();

    state.bills.push({
      id: 'bill-test-1',
      tenantId,
      outletId,
      sessionId: 'sess-1',
      status: 'OPEN',
      totalPaise: 50000,
      paidPaise: 0,
      refundedPaise: 0,
      taxMode: 'EXCLUSIVE',
      subtotalPaise: 50000,
      cgstPaise: 0,
      sgstPaise: 0,
      discountPaise: 0,
      billNumber: 'INV-001',
      session: { id: 'sess-1', status: 'ACTIVE', tableId: 't-1' },
      lines: [],
    });

    await expect(
      paymentsService.recordManualPayment(
        cashier1Principal,
        'bill-test-1',
        { method: PaymentMethod.CASH, amountPaise: 50000 },
        'IDEM-TEST-12345678',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('5. Successfully records cash sale movement linked to active drawer on manual cash settlement', async () => {
    const { drawerService, paymentsService, state } = createDrawerHarness();

    // Open drawer
    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 }); // ₹1,000 float

    state.bills.push({
      id: 'bill-cash-1',
      tenantId,
      outletId,
      sessionId: 'sess-1',
      status: 'OPEN',
      totalPaise: 45000, // ₹450
      paidPaise: 0,
      refundedPaise: 0,
      taxMode: 'EXCLUSIVE',
      subtotalPaise: 45000,
      cgstPaise: 0,
      sgstPaise: 0,
      discountPaise: 0,
      billNumber: 'INV-002',
      session: { id: 'sess-1', status: 'ACTIVE', tableId: 't-1' },
      lines: [],
    });

    await paymentsService.recordManualPayment(
      cashier1Principal,
      'bill-cash-1',
      { method: PaymentMethod.CASH, amountPaise: 45000 },
      'IDEM-CASH-PAY-0001',
    );

    // Verify CashMovement created with type SALE
    expect(state.movements).toHaveLength(1);
    expect(state.movements[0]!.movementType).toBe(CashMovementType.SALE);
    expect(state.movements[0]!.amountPaise).toBe(45000);

    // Check live drawer balance
    const current = await drawerService.getCurrentSession(cashier1Principal);
    expect(current.session?.cashSalesPaise).toBe(45000);
    expect(current.session?.expectedCashPaise).toBe(145000); // 100000 float + 45000 cash sale
  });

  it('6. Idempotent cash sales: payment retry does not duplicate cash movement', async () => {
    const { drawerService, paymentsService, state } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 });

    state.bills.push({
      id: 'bill-idem-1',
      tenantId,
      outletId,
      sessionId: 'sess-1',
      status: 'OPEN',
      totalPaise: 25000,
      paidPaise: 0,
      refundedPaise: 0,
      taxMode: 'EXCLUSIVE',
      subtotalPaise: 25000,
      cgstPaise: 0,
      sgstPaise: 0,
      discountPaise: 0,
      billNumber: 'INV-003',
      session: { id: 'sess-1', status: 'ACTIVE', tableId: 't-1' },
      lines: [],
    });

    // First call
    await paymentsService.recordManualPayment(
      cashier1Principal,
      'bill-idem-1',
      { method: PaymentMethod.CASH, amountPaise: 25000 },
      'IDEM-CASH-RETRY-01',
    );

    // Replay with identical idempotency key
    await paymentsService.recordManualPayment(
      cashier1Principal,
      'bill-idem-1',
      { method: PaymentMethod.CASH, amountPaise: 25000 },
      'IDEM-CASH-RETRY-01',
    );

    expect(state.movements).toHaveLength(1);
    expect(state.movements[0]!.amountPaise).toBe(25000);
  });

  it('7. Excludes non-cash payments (UPI/Card) from drawer cash movements', async () => {
    const { drawerService, paymentsService, state } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 });

    state.bills.push({
      id: 'bill-upi-1',
      tenantId,
      outletId,
      sessionId: 'sess-1',
      status: 'OPEN',
      totalPaise: 30000,
      paidPaise: 0,
      refundedPaise: 0,
      taxMode: 'EXCLUSIVE',
      subtotalPaise: 30000,
      cgstPaise: 0,
      sgstPaise: 0,
      discountPaise: 0,
      billNumber: 'INV-004',
      session: { id: 'sess-1', status: 'ACTIVE', tableId: 't-1' },
      lines: [],
    });

    // Record manual UPI settlement
    await paymentsService.recordManualPayment(
      cashier1Principal,
      'bill-upi-1',
      { method: PaymentMethod.UPI_MANUAL, amountPaise: 30000 },
      'IDEM-UPI-PAY-0001',
    );

    // Verify NO cash movement created
    expect(state.movements).toHaveLength(0);

    const current = await drawerService.getCurrentSession(cashier1Principal);
    expect(current.session?.cashSalesPaise).toBe(0);
    expect(current.session?.expectedCashPaise).toBe(100000); // Only initial float
  });

  // --------------------------------------------------------------------------
  // 3. MANUAL MOVEMENTS: ADDITIONS, EXPENSES, PAYOUTS, DROPS
  // --------------------------------------------------------------------------
  it('8. Recording cash addition increases expected cash in drawer', async () => {
    const { drawerService } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 }); // ₹1,000

    const { movement, expectedCashPaise } = await drawerService.recordMovement(cashier1Principal, {
      movementType: 'ADDITION' as any,
      amountPaise: 50000, // +₹500 change added
      reason: 'Added extra change from vault',
    });

    expect(movement.movementType).toBe(CashMovementType.ADDITION);
    expect(movement.amountPaise).toBe(50000);
    expect(expectedCashPaise).toBe(150000); // 1000 + 500
  });

  it('9. Recording petty cash expense and vendor payouts decreases expected cash', async () => {
    const { drawerService } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 200000 }); // ₹2,000

    // Petty cash expense
    await drawerService.recordMovement(cashier1Principal, {
      movementType: 'EXPENSE' as any,
      amountPaise: 35000, // -₹350 cleaning supplies
      reason: 'Cleaning supplies',
    });

    // Vendor payout
    const { expectedCashPaise } = await drawerService.recordMovement(cashier1Principal, {
      movementType: 'VENDOR_PAYOUT' as any,
      amountPaise: 65000, // -₹650 milk vendor
      reason: 'Daily milk payout',
    });

    expect(expectedCashPaise).toBe(100000); // 2000 - 350 - 650 = 1000
  });

  it('10. Strict integer calculation of expected drawer cash', () => {
    const expected = calculateDrawerExpectedCash({
      openingFloatPaise: 200000, // ₹2,000.00
      cashSalesPaise: 145000, // +₹1,450.00
      cashAdditionsPaise: 50000, // +₹500.00
      cashExpensesPaise: 35000, // -₹350.00
      vendorPayoutsPaise: 65000, // -₹650.00
      cashWithdrawalsPaise: 40000, // -₹400.00
    });

    expect(expected).toBe(255000); // ₹2,550.00 exact paise
  });

  // --------------------------------------------------------------------------
  // 4. SHIFT CLOSING, VARIANCE & Z-REPORT
  // --------------------------------------------------------------------------
  it('11. Calculates exact variance (Balanced, Over, Short) on shift close', () => {
    // Test Balanced: Expected 2000, Actual 2000 -> Variance 0
    expect(calculateDrawerVariance(200000, 200000)).toBe(0);

    // Test Over: Expected 2000, Actual 2050 -> Variance +50
    expect(calculateDrawerVariance(205000, 200000)).toBe(5000);

    // Test Short: Expected 2000, Actual 1920 -> Variance -80
    expect(calculateDrawerVariance(192000, 200000)).toBe(-8000);
  });

  it('12. Prevents unauthorized staff from closing another cashier’s shift', async () => {
    const { drawerService } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 });

    // Cashier 2 attempts to close Cashier 1's drawer -> FORBIDDEN
    await expect(
      drawerService.closeSession(cashier2Principal, { closingActualPaise: 100000 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('13. Allows Manager or Owner override handover to close shift', async () => {
    const { drawerService, state } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 });

    // Manager closes Cashier 1's shift -> SUCCESS
    const { session, zReport } = await drawerService.closeSession(managerPrincipal, {
      closingActualPaise: 105000,
      notes: 'Manager end-of-shift handover verification',
    });

    expect(session.status).toBe(CashDrawerStatus.CLOSED);
    expect(session.closedByMembershipId).toBe('m-manager');
    expect(session.closingActualPaise).toBe(105000);
    expect(session.variancePaise).toBe(5000); // ₹50.00 over
    expect(zReport).toBeDefined();
    expect(zReport.reportNumber).toMatch(/^ZR-\d{8}-[A-Z0-9]+$/);
    expect(state.zReports).toHaveLength(1);

    // Also verify Owner override handover
    const harness2 = createDrawerHarness();
    await harness2.drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 });
    const ownerClose = await harness2.drawerService.closeSession(ownerPrincipal, {
      closingActualPaise: 100000,
      notes: 'Owner handover close',
    });
    expect(ownerClose.session.closedByMembershipId).toBe('m-owner');
  });

  it('14. Closing an already closed session throws NOT_FOUND / NO_ACTIVE_DRAWER', async () => {
    const { drawerService } = createDrawerHarness();

    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 100000 });
    await drawerService.closeSession(cashier1Principal, { closingActualPaise: 100000 });

    // Attempt second close
    await expect(
      drawerService.closeSession(cashier1Principal, { closingActualPaise: 100000 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('15. Z-Report contains exact financial reconciliation and tax totals', async () => {
    const { drawerService, state } = createDrawerHarness();

    // 1. Open shift with ₹2,000 float
    await drawerService.openSession(cashier1Principal, { openingFloatPaise: 200000 });

    // 2. Add sample movements
    const firstSession = state.sessions[0]!;
    state.movements.push({
      id: 'm-sale-1',
      drawerSessionId: firstSession.id,
      membershipId: 'm-cashier-1',
      movementType: CashMovementType.SALE,
      amountPaise: 80000, // ₹800
      createdAt: new Date(),
    });

    state.movements.push({
      id: 'm-exp-1',
      drawerSessionId: firstSession.id,
      membershipId: 'm-cashier-1',
      movementType: CashMovementType.EXPENSE,
      amountPaise: 15000, // ₹150
      createdAt: new Date(),
    });

    // 3. Add paid bills in window
    state.bills.push({
      id: 'b-1',
      tenantId,
      outletId,
      subtotalPaise: 120000, // ₹1,200
      discountPaise: 10000, // ₹100
      refundedPaise: 0,
      totalPaise: 115500, // ₹1,100 + ₹55 GST
      taxMode: 'EXCLUSIVE',
      cgstPaise: 2750, // ₹27.50
      sgstPaise: 2750, // ₹27.50
      paidAt: new Date(),
      lines: [],
    });

    // 4. Add UPI payment in window
    state.paymentAttempts.push({
      id: 'pa-upi',
      tenantId,
      outletId,
      method: PaymentMethod.UPI_GATEWAY,
      status: PaymentStatus.SUCCEEDED,
      amountPaise: 35500, // ₹355
      completedAt: new Date(),
    });

    // Expected cash: 200000 (float) + 80000 (sale) - 15000 (exp) = 265000 (₹2,650)
    // Counted actual: 265000 -> variance 0
    const { zReport } = await drawerService.closeSession(cashier1Principal, {
      closingActualPaise: 265000,
    });

    expect(zReport.openingFloatPaise).toBe(200000);
    expect(zReport.cashSalesPaise).toBe(80000);
    expect(zReport.cashExpensesPaise).toBe(15000);
    expect(zReport.expectedCashPaise).toBe(265000);
    expect(zReport.actualCashPaise).toBe(265000);
    expect(zReport.variancePaise).toBe(0);

    expect(zReport.grossSalesPaise).toBe(120000);
    expect(zReport.discountPaise).toBe(10000);
    expect(zReport.taxablePaise).toBe(110000); // 120000 - 10000
    expect(zReport.cgstPaise).toBe(2750);
    expect(zReport.sgstPaise).toBe(2750);
    expect(zReport.upiSalesPaise).toBe(35500);
  });
});
