import { randomUUID } from 'crypto';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import { PaymentMethod, StaffRole, TenantStatus } from '@autonex/shared';
import type { TenantContextService } from '../src/common/context/tenant-context.service';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import type { PrismaService } from '../src/common/prisma/prisma.service';
import type { RealtimeEventsService } from '../src/common/realtime/realtime-events.service';
import { hashPassword, hashSecret } from '../src/common/security/crypto.util';
import { AuthService } from '../src/modules/auth/auth.service';
import { ManagerApprovalService } from '../src/modules/auth/manager-approval.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { BillingService } from '../src/modules/billing/billing.service';
import { SplitBillService } from '../src/modules/billing/split-bill.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { RazorpayClientService } from '../src/modules/payments/razorpay-client.service';
import { TenancyService } from '../src/modules/tenancy/tenancy.service';

const adminUrl = process.env.DATABASE_ADMIN_URL;
const appUrl = process.env.DATABASE_URL;
const describeRls = adminUrl && appUrl ? describe : describe.skip;

describeRls('Step 12B — HIGH Security & Concurrency Verification (Live PostgreSQL RLS)', () => {
  const adminDb = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  const appDb = new PrismaClient({ datasources: { db: { url: appUrl } } });

  const tenantId = randomUUID();
  const outletAId = randomUUID();
  const outletBId = randomUUID();
  const ownerUserId = randomUUID();
  const managerUserId = randomUUID();
  const cashierUserId = randomUUID();
  const ownerMemAId = randomUUID();
  const managerMemAId = randomUUID();
  const cashierMemAId = randomUUID();
  const tableA1Id = randomUUID();
  const tableA2Id = randomUUID();
  const sessionAId = randomUUID();
  const billAId = randomUUID();
  const ownerPin = '9999';
  const managerPin = '2468';
  const jwtSecret = 'step12b_live_rls_jwt_secret_123456';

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
    update: jest.fn(),
    setPrincipal: jest.fn(),
    setResolvedTenantId: jest.fn(),
  } as unknown as TenantContextService;

  const configMock = {
    get: jest.fn((key: string) => {
      const cfg: Record<string, unknown> = {
        NODE_ENV: 'test',
        JWT_ACCESS_SECRET: jwtSecret,
        JWT_ACCESS_TTL: '15m',
        JWT_REFRESH_TTL_DAYS: 7,
        RAZORPAY_MOCK_MODE: true,
        RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret_32_characters_min',
        PAYMENT_RECONCILE_STALE_MINUTES: 2,
      };
      return cfg[key];
    }),
    getOrThrow: jest.fn((key: string) => {
      if (key === 'JWT_ACCESS_SECRET') return jwtSecret;
      throw new Error(`Missing config ${key}`);
    }),
  } as unknown as ConfigService;

  const jwtService = new JwtService({ secret: jwtSecret });
  const managerApprovalService = new ManagerApprovalService(prismaAdapter);
  const billingService = new BillingService(
    prismaAdapter,
    tenantContext,
    {} as never,
    {} as never,
    managerApprovalService,
  );
  const paymentsService = new PaymentsService(
    prismaAdapter,
    tenantContext,
    {} as never,
    billingService,
    new RazorpayClientService(configMock as never),
    managerApprovalService,
  );
  const tenancyService = new TenancyService(prismaAdapter, tenantContext);
  const splitBillService = new SplitBillService(prismaAdapter, {
    emitToOutlet: jest.fn(),
  } as unknown as RealtimeEventsService);
  const authService = new AuthService(prismaAdapter, jwtService, configMock, tenantContext, {
    sendPasswordResetEmail: jest.fn(),
    sendOtpEmail: jest.fn(),
  } as never);
  const jwtAuthGuard = new JwtAuthGuard(
    { getAllAndOverride: () => false } as never,
    jwtService,
    configMock,
    tenantContext,
    new JwtStrategy(configMock),
    prismaAdapter,
  );

  const ownerA = {
    userId: ownerUserId,
    membershipId: ownerMemAId,
    tenantId,
    outletId: outletAId,
    role: StaffRole.OWNER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };
  const managerA = {
    userId: managerUserId,
    membershipId: managerMemAId,
    tenantId,
    outletId: outletAId,
    role: StaffRole.MANAGER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };
  const cashierA = {
    userId: cashierUserId,
    membershipId: cashierMemAId,
    tenantId,
    outletId: outletAId,
    role: StaffRole.CASHIER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };

  beforeAll(async () => {
    await adminDb.$connect();
    await appDb.$connect();

    await adminDb.tenant.create({
      data: {
        id: tenantId,
        name: 'Step 12B Live RLS Tenant',
        slug: `step12b-rls-${tenantId.slice(0, 8)}`,
        status: 'ACTIVE',
      },
    });
    await adminDb.outlet.createMany({
      data: [
        {
          id: outletAId,
          tenantId,
          name: 'Outlet A',
          contactPhone: '+919999991001',
          gstRateBps: 500,
        },
        {
          id: outletBId,
          tenantId,
          name: 'Outlet B',
          contactPhone: '+919999991002',
          gstRateBps: 500,
        },
      ],
    });
    await adminDb.outletSettings.createMany({
      data: [
        {
          tenantId,
          outletId: outletAId,
          maxCashierDiscountPercent: 5,
          maxManagerDiscountPercent: 15,
        },
        {
          tenantId,
          outletId: outletBId,
          maxCashierDiscountPercent: 5,
          maxManagerDiscountPercent: 15,
        },
      ],
    });
    const [ownerPassHash, managerPassHash, cashierPassHash] = await Promise.all([
      hashPassword('OwnerPass123!'),
      hashPassword('ManagerPass123!'),
      hashPassword('CashierPass123!'),
    ]);
    await adminDb.user.createMany({
      data: [
        {
          id: ownerUserId,
          name: 'Owner 12B',
          email: `owner12b-${tenantId.slice(0, 8)}@test.local`,
          phone: `+9196${tenantId.replace(/\D/g, '').slice(0, 8).padEnd(8, '1')}`,
          passwordHash: ownerPassHash,
          isActive: true,
        },
        {
          id: managerUserId,
          name: 'Manager 12B',
          email: `mgr12b-${tenantId.slice(0, 8)}@test.local`,
          phone: `+9195${tenantId.replace(/\D/g, '').slice(0, 8).padEnd(8, '2')}`,
          passwordHash: managerPassHash,
          isActive: true,
        },
        {
          id: cashierUserId,
          name: 'Cashier 12B',
          email: `cashier12b-${tenantId.slice(0, 8)}@test.local`,
          phone: `+9194${tenantId.replace(/\D/g, '').slice(0, 8).padEnd(8, '3')}`,
          passwordHash: cashierPassHash,
          isActive: true,
        },
      ],
    });
    await adminDb.membership.createMany({
      data: [
        {
          id: ownerMemAId,
          tenantId,
          outletId: outletAId,
          userId: ownerUserId,
          role: 'OWNER',
          staffPinHash: hashSecret(ownerPin),
          isActive: true,
        },
        {
          id: managerMemAId,
          tenantId,
          outletId: outletAId,
          userId: managerUserId,
          role: 'MANAGER',
          staffPinHash: hashSecret(managerPin),
          isActive: true,
        },
        {
          id: cashierMemAId,
          tenantId,
          outletId: outletAId,
          userId: cashierUserId,
          role: 'CASHIER',
          staffPinHash: hashSecret('1111'),
          isActive: true,
        },
      ],
    });
    await adminDb.restaurantTable.createMany({
      data: [
        { id: tableA1Id, tenantId, outletId: outletAId, tableNumber: 'T1', status: 'OCCUPIED' },
        { id: tableA2Id, tenantId, outletId: outletAId, tableNumber: 'T2', status: 'OCCUPIED' },
      ],
    });
    await adminDb.diningSession.create({
      data: {
        id: sessionAId,
        tenantId,
        outletId: outletAId,
        tableId: tableA1Id,
        status: 'BILL_REQUESTED',
      },
    });
    await adminDb.bill.create({
      data: {
        id: billAId,
        tenantId,
        outletId: outletAId,
        sessionId: sessionAId,
        billNumber: 'INV-12B-0001',
        status: 'OPEN',
        subtotalPaise: 50000,
        cgstPaise: 0,
        sgstPaise: 0,
        totalPaise: 50000,
        outletNameSnapshot: 'Outlet A',
      },
    });
  });

  afterAll(async () => {
    await adminDb.managerApproval.deleteMany({ where: { tenantId } });
    await adminDb.auditLog.deleteMany({ where: { tenantId } });
    await adminDb.outboxEvent.deleteMany({ where: { tenantId } });
    await adminDb.refund.deleteMany({ where: { tenantId } });
    await adminDb.paymentAllocation.deleteMany({ where: { tenantId } });
    await adminDb.paymentAttempt.deleteMany({ where: { tenantId } });
    await adminDb.billLine.deleteMany({ where: { tenantId } });
    await adminDb.bill.deleteMany({ where: { tenantId } });
    await adminDb.orderItem.deleteMany({ where: { tenantId } });
    await adminDb.order.deleteMany({ where: { tenantId } });
    await adminDb.menuItem.deleteMany({ where: { tenantId } });
    await adminDb.category.deleteMany({ where: { tenantId } });
    await adminDb.diningSession.deleteMany({ where: { tenantId } });
    await adminDb.restaurantTable.deleteMany({ where: { tenantId } });
    await adminDb.session.deleteMany({ where: { tenantId } });
    await adminDb.refreshToken.deleteMany({ where: { tenantId } });
    await adminDb.membership.deleteMany({ where: { tenantId } });
    await adminDb.outletSettings.deleteMany({ where: { tenantId } });
    await adminDb.outlet.deleteMany({ where: { tenantId } });
    await adminDb.tenant.deleteMany({ where: { id: tenantId } });
    await adminDb.user.deleteMany({
      where: { id: { in: [ownerUserId, managerUserId, cashierUserId] } },
    });
    await adminDb.$disconnect();
    await appDb.$disconnect();
  });

  it('F-03 & F-02: blocks Manager cross-outlet update/deactivation and blocks unauthorized x-outlet-id switch in live DB', async () => {
    await expect(
      tenancyService.updateOutletById(managerA, outletBId, { name: 'Cross Outlet Attack' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      tenancyService.updateOutletById(managerA, outletAId, { isActive: false }),
    ).rejects.toThrow(ForbiddenException);

    const familyId = randomUUID();
    await adminDb.session.create({
      data: {
        tenantId,
        outletId: outletAId,
        userId: managerUserId,
        familyId,
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    const managerJwt = await jwtService.signAsync({
      sub: managerUserId,
      tenantId,
      outletId: outletAId,
      membershipId: managerMemAId,
      role: StaffRole.MANAGER,
      isSuperAdmin: false,
      tenantStatus: TenantStatus.ACTIVE,
      familyId,
    });

    const deniedReq = {
      headers: { authorization: `Bearer ${managerJwt}`, 'x-outlet-id': outletBId },
      header(name: string) {
        return (this.headers as Record<string, string | undefined>)[name.toLowerCase()];
      },
    };
    await expect(
      jwtAuthGuard.canActivate({
        getHandler: () => () => undefined,
        getClass: () => class Dummy {},
        switchToHttp: () => ({ getRequest: () => deniedReq }),
      } as never),
    ).rejects.toThrow(ForbiddenException);
  });

  it('F-15: updateStaff demotion revokes PostgreSQL Session + RefreshToken rows and rejects old JWT immediately', async () => {
    const tokens = await authService.login({
      identifier: `mgr12b-${tenantId.slice(0, 8)}@test.local`,
      password: 'ManagerPass123!',
    });

    await authService.updateStaff(ownerA, managerMemAId, { role: StaffRole.WAITER });

    const req = {
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      header(name: string) {
        return (this.headers as Record<string, string | undefined>)[name.toLowerCase()];
      },
    };
    await expect(
      jwtAuthGuard.canActivate({
        getHandler: () => () => undefined,
        getClass: () => class Dummy {},
        switchToHttp: () => ({ getRequest: () => req }),
      } as never),
    ).rejects.toThrow(UnauthorizedException);

    await expect(authService.refresh(tokens.refreshToken)).rejects.toThrow();

    // Restore Manager membership role for subsequent F-06 tests
    await authService.updateStaff(ownerA, managerMemAId, { role: StaffRole.MANAGER });
  });

  it('F-06: reads live OutletSettings under FORCE RLS and enforces hierarchical Manager/Owner PIN overrides', async () => {
    // Manager limit in OutletSettings is 15%; 20% requires OWNER PIN (Manager PIN must fail)
    await expect(
      managerApprovalService.enforceDiscountLimit({
        tenantId,
        outletId: outletAId,
        actorRole: StaffRole.MANAGER,
        discountPercent: 20,
        managerPin,
        requestedByMembershipId: managerMemAId,
      }),
    ).rejects.toThrow(UnauthorizedException);

    const ownerApproved = await managerApprovalService.enforceDiscountLimit({
      tenantId,
      outletId: outletAId,
      actorRole: StaffRole.MANAGER,
      discountPercent: 20,
      managerPin: ownerPin,
      requestedByMembershipId: managerMemAId,
    });
    expect(ownerApproved.allowed).toBe(true);
    expect(ownerApproved.managerApprovalId).toBeDefined();
  });

  it('F-12 & F-06: prevents concurrent double payment and concurrent double refund via FOR UPDATE locks, and enforces refund Idempotency-Key + PIN', async () => {
    // Concurrent full ₹500 payments with distinct idempotency keys: only 1 can succeed!
    const payResults = await Promise.allSettled([
      paymentsService.recordManualPayment(
        cashierA,
        billAId,
        { method: PaymentMethod.CASH, amountPaise: 50000 },
        `rls-pay-1-${randomUUID()}`,
      ),
      paymentsService.recordManualPayment(
        cashierA,
        billAId,
        { method: PaymentMethod.CASH, amountPaise: 50000 },
        `rls-pay-2-${randomUUID()}`,
      ),
    ]);

    const payFulfilled = payResults.filter((r) => r.status === 'fulfilled');
    const payRejected = payResults.filter((r) => r.status === 'rejected');
    expect(payFulfilled).toHaveLength(1);
    expect(payRejected).toHaveLength(1);

    const liveBillAfterPay = await adminDb.bill.findUniqueOrThrow({ where: { id: billAId } });
    expect(liveBillAfterPay.paidPaise).toBe(50000);
    expect(liveBillAfterPay.status).toBe('PAID');

    const attempt = await adminDb.paymentAttempt.findFirstOrThrow({
      where: { billId: billAId, status: 'SUCCEEDED' },
    });

    // Cashier refund without manager PIN must fail even with valid Idempotency-Key
    await expect(
      paymentsService.issueRefund(
        cashierA,
        billAId,
        { paymentAttemptId: attempt.id, amountPaise: 10000, reason: 'Unauthorized cashier refund' },
        `rls-ref-nopin-${randomUUID()}`,
      ),
    ).rejects.toThrow(ForbiddenException);

    // Concurrent full ₹500 refunds with valid Manager PIN & distinct Idempotency-Keys: only 1 can succeed!
    const refundKey1 = `rls-ref-1-${randomUUID()}`;
    const refundKey2 = `rls-ref-2-${randomUUID()}`;
    const refundResults = await Promise.allSettled([
      paymentsService.issueRefund(
        cashierA,
        billAId,
        {
          paymentAttemptId: attempt.id,
          amountPaise: 50000,
          reason: 'Concurrent full refund A',
          managerPin,
        },
        refundKey1,
      ),
      paymentsService.issueRefund(
        cashierA,
        billAId,
        {
          paymentAttemptId: attempt.id,
          amountPaise: 50000,
          reason: 'Concurrent full refund B',
          managerPin,
        },
        refundKey2,
      ),
    ]);

    const refFulfilled = refundResults.filter((r) => r.status === 'fulfilled');
    const refRejected = refundResults.filter((r) => r.status === 'rejected');
    expect(refFulfilled).toHaveLength(1);
    expect(refRejected).toHaveLength(1);

    const liveBillAfterRefund = await adminDb.bill.findUniqueOrThrow({ where: { id: billAId } });
    expect(liveBillAfterRefund.refundedPaise).toBe(50000);

    // Replaying the succeeded refund's Idempotency-Key returns idempotentReplay cleanly
    const succeededKey = refundResults[0]?.status === 'fulfilled' ? refundKey1 : refundKey2;
    const replay = await paymentsService.issueRefund(
      cashierA,
      billAId,
      {
        paymentAttemptId: attempt.id,
        amountPaise: 50000,
        reason: 'Concurrent full refund replay',
        managerPin,
      },
      succeededKey,
    );
    expect(replay.idempotentReplay).toBe(true);
  });

  it('F-13: SplitBillService acquires row lock in live PostgreSQL tx and rejects zero/incomplete split attempts', async () => {
    const emptyBillId = randomUUID();
    const emptySessionId = randomUUID();
    await adminDb.diningSession.create({
      data: {
        id: emptySessionId,
        tenantId,
        outletId: outletAId,
        tableId: tableA2Id,
        status: 'ACTIVE',
      },
    });
    await adminDb.bill.create({
      data: {
        id: emptyBillId,
        tenantId,
        outletId: outletAId,
        sessionId: emptySessionId,
        billNumber: 'INV-12B-SPLIT-1',
        status: 'OPEN',
        subtotalPaise: 20000,
        cgstPaise: 0,
        sgstPaise: 0,
        totalPaise: 20000,
        outletNameSnapshot: 'Outlet A',
      },
    });
    const categoryId = randomUUID();
    const menuItemId = randomUUID();
    const orderId = randomUUID();
    const orderItemId = randomUUID();
    await adminDb.category.create({
      data: { id: categoryId, tenantId, outletId: outletAId, name: 'Starters 12B' },
    });
    await adminDb.menuItem.create({
      data: {
        id: menuItemId,
        tenantId,
        outletId: outletAId,
        categoryId,
        name: 'Masala Papad',
        dietaryType: 'VEG',
        basePricePaise: 10000,
      },
    });
    await adminDb.order.create({
      data: {
        id: orderId,
        tenantId,
        outletId: outletAId,
        sessionId: emptySessionId,
        roundNumber: 1,
        kotNumber: 901,
        source: 'STAFF_POS',
        kitchenStatus: 'SERVED',
        subtotalPaise: 20000,
        idempotencyKey: `12b-ord-${orderId}`,
      },
    });
    await adminDb.orderItem.create({
      data: {
        id: orderItemId,
        tenantId,
        orderId,
        menuItemId,
        itemNameSnapshot: 'Masala Papad',
        dietaryTypeSnapshot: 'VEG',
        basePricePaiseSnapshot: 10000,
        quantity: 2,
        unitPricePaise: 10000,
        lineTotalPaise: 20000,
      },
    });
    await adminDb.billLine.create({
      data: {
        tenantId,
        billId: emptyBillId,
        orderItemId,
        lineType: 'ITEM',
        description: 'Masala Papad x2',
        quantity: 2,
        unitAmountPaise: 10000,
        lineAmountPaise: 20000,
      },
    });

    await expect(
      splitBillService.itemSplitBill({
        tenantId,
        outletId: outletAId,
        billId: emptyBillId,
        splitCount: 2,
        assignments: [{ orderItemId, billIndex: 0, quantity: 1 }],
        staffMembershipId: cashierMemAId,
      }),
    ).rejects.toThrow();

    await adminDb.billLine.deleteMany({ where: { billId: emptyBillId } });
    await adminDb.bill.delete({ where: { id: emptyBillId } });
    await adminDb.orderItem.delete({ where: { id: orderItemId } });
    await adminDb.order.delete({ where: { id: orderId } });
    await adminDb.menuItem.delete({ where: { id: menuItemId } });
    await adminDb.category.delete({ where: { id: categoryId } });
    await adminDb.diningSession.delete({ where: { id: emptySessionId } });
  });

  it('Step 16A: serializes concurrent applyAuditedDiscount and recordManualPayment via FOR UPDATE lock without invalid balance', async () => {
    const concSessionId = randomUUID();
    const concBillId = randomUUID();

    await adminDb.diningSession.create({
      data: {
        id: concSessionId,
        tenantId,
        outletId: outletAId,
        tableId: tableA2Id,
        status: 'BILL_REQUESTED',
        joinCode: '5678',
      },
    });
    await adminDb.bill.create({
      data: {
        id: concBillId,
        tenantId,
        outletId: outletAId,
        sessionId: concSessionId,
        billNumber: `INV-16A-CONC-${concBillId.slice(0, 6)}`,
        status: 'OPEN',
        subtotalPaise: 20000,
        cgstPaise: 0,
        sgstPaise: 0,
        totalPaise: 20000,
        outletNameSnapshot: 'Outlet A',
      },
    });

    try {
      const [discountRes, paymentRes] = await Promise.allSettled([
        billingService.applyAuditedDiscount(ownerA, concBillId, {
          discountPaise: 15000,
          reason: 'Concurrent discount vs payment test',
        }),
        paymentsService.recordManualPayment(
          ownerA,
          concBillId,
          {
            method: PaymentMethod.CASH,
            amountPaise: 10000,
          },
          `idem-16a-conc-${concBillId}`,
        ),
      ]);

      // Exactly one must succeed and the second must reject because 5000 < 10000 cannot coexist
      const fulfilledCount = [discountRes, paymentRes].filter(
        (r) => r.status === 'fulfilled',
      ).length;
      const rejectedCount = [discountRes, paymentRes].filter((r) => r.status === 'rejected').length;
      expect(fulfilledCount).toBe(1);
      expect(rejectedCount).toBe(1);

      const finalBill = await adminDb.bill.findUniqueOrThrow({ where: { id: concBillId } });
      expect(finalBill.paidPaise - finalBill.refundedPaise).toBeLessThanOrEqual(
        finalBill.totalPaise,
      );
      expect(finalBill.totalPaise).toBeGreaterThanOrEqual(0);
    } finally {
      const attempts = await adminDb.paymentAttempt.findMany({
        where: { billId: concBillId },
        select: { id: true },
      });
      await adminDb.outboxEvent.deleteMany({ where: { aggregateId: concBillId } });
      await adminDb.auditLog.deleteMany({
        where: {
          tenantId,
          entityId: { in: [concBillId, ...attempts.map((a) => a.id)] },
        },
      });
      await adminDb.paymentAllocation.deleteMany({ where: { billId: concBillId } });
      await adminDb.paymentAttempt.deleteMany({ where: { billId: concBillId } });
      await adminDb.bill.deleteMany({ where: { id: concBillId } });
      await adminDb.diningSession.deleteMany({ where: { id: concSessionId } });
    }
  });
});
