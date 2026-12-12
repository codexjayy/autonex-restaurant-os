import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  BillLineType,
  BillStatus,
  DiningSessionStatus,
  ManagerApprovalAction,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  RefundStatus,
  StaffRole,
  TaxMode,
  TenantStatus,
} from '@autonex/shared';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { hashSecret } from '../src/common/security/crypto.util';
import { AuthService } from '../src/modules/auth/auth.service';
import { ManagerApprovalService } from '../src/modules/auth/manager-approval.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { EqualSplitBillDto, ItemSplitBillDto } from '../src/modules/billing/dto/billing.dto';
import { SplitBillService } from '../src/modules/billing/split-bill.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { TenancyService } from '../src/modules/tenancy/tenancy.service';

describe('Step 12B — HIGH Security Remediation Verification (F-02, F-03, F-06, F-12, F-13, F-15)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletA = '22222222-2222-4222-8222-222222222221';
  const outletB = '22222222-2222-4222-8222-222222222222';
  const otherTenantOutlet = '22222222-2222-4222-8222-222222222999';
  const jwtSecret = 'step12b_jwt_secret_for_tests_only_12345';

  const makeMockContext = (authHeader: string, headerOutletId?: string) => {
    const req: Record<string, unknown> = {
      headers: {
        authorization: authHeader,
        ...(headerOutletId ? { 'x-outlet-id': headerOutletId } : {}),
      },
      header(name: string) {
        return (this.headers as Record<string, string | undefined>)[name.toLowerCase()];
      },
      user: undefined,
    };
    return {
      req,
      execCtx: {
        getHandler: () => () => undefined,
        getClass: () => class DummyController {},
        switchToHttp: () => ({ getRequest: () => req }),
      } as never,
    };
  };

  describe('F-02 & F-15: JwtAuthGuard live DB, x-outlet-id membership & AuthService session revocation', () => {
    it('enforces per-outlet membership on x-outlet-id, syncs role per outlet, allows OWNER switch, and rejects stale role or revoked session', async () => {
      const jwtService = new JwtService({ secret: jwtSecret });
      const reflector = { getAllAndOverride: jest.fn(() => false) };
      const configService = {
        get: jest.fn(() => jwtSecret),
        getOrThrow: jest.fn(() => jwtSecret),
      };
      const tenantContext = {
        update: jest.fn(),
        setPrincipal: jest.fn(),
        setResolvedTenantId: jest.fn(),
      };

      const dbState = {
        tenantStatus: TenantStatus.ACTIVE,
        user: {
          id: 'u-staff-1',
          isActive: true,
          deletedAt: null as Date | null,
          passwordChangedAt: null as Date | null,
        },
        session: {
          familyId: 'fam-step12b-1',
          revokedAt: null as Date | null,
          expiresAt: new Date(Date.now() + 600_000),
        },
        memberships: [
          {
            id: 'mem-a',
            tenantId,
            outletId: outletA,
            userId: 'u-staff-1',
            role: StaffRole.MANAGER,
            isActive: true,
            deletedAt: null as Date | null,
          },
          {
            id: 'mem-b',
            tenantId,
            outletId: outletB,
            userId: 'u-staff-1',
            role: StaffRole.WAITER,
            isActive: true,
            deletedAt: null as Date | null,
          },
        ],
        outlets: [
          { id: outletA, tenantId, isActive: true, deletedAt: null },
          { id: outletB, tenantId, isActive: true, deletedAt: null },
          { id: otherTenantOutlet, tenantId: 'other-tenant', isActive: true, deletedAt: null },
        ],
      };

      const db = {
        tenant: {
          findUnique: jest.fn(async () => ({ status: dbState.tenantStatus })),
        },
        user: {
          findUnique: jest.fn(async () => dbState.user),
        },
        session: {
          findFirst: jest.fn(async () => dbState.session),
        },
        membership: {
          findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
            const m = dbState.memberships.find((row) => row.id === where.id);
            if (!m) return null;
            return {
              ...m,
              outlet: dbState.outlets.find((o) => o.id === m.outletId) ?? null,
            };
          }),
          findFirst: jest.fn(
            async ({
              where,
            }: {
              where: { tenantId?: string; userId?: string; outletId?: string };
            }) => {
              const m = dbState.memberships.find(
                (row) =>
                  (!where.tenantId || row.tenantId === where.tenantId) &&
                  (!where.userId || row.userId === where.userId) &&
                  (!where.outletId || row.outletId === where.outletId) &&
                  row.deletedAt === null,
              );
              if (!m) return null;
              return {
                ...m,
                outlet: dbState.outlets.find((o) => o.id === m.outletId) ?? null,
              };
            },
          ),
        },
        outlet: {
          findFirst: jest.fn(
            async ({ where }: { where: { id: string; tenantId: string } }) =>
              dbState.outlets.find(
                (o) => o.id === where.id && o.tenantId === where.tenantId && !o.deletedAt,
              ) ?? null,
          ),
        },
      };

      const prismaMock = {
        runAsSystemAdmin: jest.fn(async <T>(fn: (client: typeof db) => Promise<T>) => fn(db)),
      };

      const guard = new JwtAuthGuard(
        reflector as never,
        jwtService,
        configService as never,
        tenantContext as never,
        new JwtStrategy(configService as never),
        prismaMock as never,
      );

      const managerToken = await jwtService.signAsync({
        sub: 'u-staff-1',
        tenantId,
        outletId: outletA,
        membershipId: 'mem-a',
        role: StaffRole.MANAGER,
        isSuperAdmin: false,
        tenantStatus: TenantStatus.ACTIVE,
        familyId: 'fam-step12b-1',
      });

      // Multi-outlet staff switching to inactive outlet B is blocked
      dbState.outlets[1]!.isActive = false;
      const switchInactiveDenied = makeMockContext(`Bearer ${managerToken}`, outletB);
      await expect(guard.canActivate(switchInactiveDenied.execCtx)).rejects.toThrow(
        ForbiddenException,
      );
      dbState.outlets[1]!.isActive = true;

      // Multi-outlet staff switching to active outlet B syncs role down to WAITER
      const switchOk = makeMockContext(`Bearer ${managerToken}`, outletB);
      await expect(guard.canActivate(switchOk.execCtx)).resolves.toBe(true);
      expect(
        (switchOk.req.user as { outletId: string; role: string; membershipId: string }).role,
      ).toBe(StaffRole.WAITER);
      expect(
        (switchOk.req.user as { outletId: string; role: string; membershipId: string })
          .membershipId,
      ).toBe('mem-b');

      // Staff removed from outlet B cannot use x-outlet-id = outletB
      dbState.memberships = dbState.memberships.filter((m) => m.id !== 'mem-b');
      const switchDenied = makeMockContext(`Bearer ${managerToken}`, outletB);
      await expect(guard.canActivate(switchDenied.execCtx)).rejects.toThrow(ForbiddenException);

      // OWNER with no explicit outlet B membership row can still switch between own tenant outlets
      dbState.memberships[0]!.role = StaffRole.OWNER;
      const ownerToken = await jwtService.signAsync({
        sub: 'u-staff-1',
        tenantId,
        outletId: outletA,
        membershipId: 'mem-a',
        role: StaffRole.OWNER,
        isSuperAdmin: false,
        tenantStatus: TenantStatus.ACTIVE,
        familyId: 'fam-step12b-1',
      });
      const ownerSwitch = makeMockContext(`Bearer ${ownerToken}`, outletB);
      await expect(guard.canActivate(ownerSwitch.execCtx)).resolves.toBe(true);
      expect((ownerSwitch.req.user as { outletId: string }).outletId).toBe(outletB);

      // Stale-role JWT (demoted MANAGER -> CASHIER) rejected immediately
      dbState.memberships[0]!.role = StaffRole.CASHIER;
      const staleRoleCtx = makeMockContext(`Bearer ${managerToken}`);
      await expect(guard.canActivate(staleRoleCtx.execCtx)).rejects.toThrow(UnauthorizedException);

      // Revoked session rejected immediately even with matching role
      dbState.memberships[0]!.role = StaffRole.MANAGER;
      dbState.session.revokedAt = new Date();
      const revokedSessionCtx = makeMockContext(`Bearer ${managerToken}`);
      await expect(guard.canActivate(revokedSessionCtx.execCtx)).rejects.toThrow(
        UnauthorizedException,
      );

      // Assigned inactive outlet rejects non-Owner staff even without x-outlet-id, while allowing OWNER
      dbState.session.revokedAt = null;
      dbState.outlets[0]!.isActive = false;
      const inactiveOutletStaff = makeMockContext(`Bearer ${managerToken}`);
      await expect(guard.canActivate(inactiveOutletStaff.execCtx)).rejects.toThrow(
        ForbiddenException,
      );

      dbState.memberships[0]!.role = StaffRole.OWNER;
      const ownerInactiveOutlet = makeMockContext(`Bearer ${ownerToken}`);
      await expect(guard.canActivate(ownerInactiveOutlet.execCtx)).resolves.toBe(true);
    });

    it('AuthService.updateStaff revokes RefreshToken + Session on demotion/deactivation and embeds familyId in access JWT', async () => {
      const revokedRefreshWhere: Array<Record<string, unknown>> = [];
      const revokedSessionWhere: Array<Record<string, unknown>> = [];
      let signedPayload: Record<string, unknown> | undefined;

      const adminDb = {
        refreshToken: {
          create: jest.fn(async () => ({ id: 'rt-1' })),
          findUnique: jest.fn(async () => ({
            id: 'rt-old',
            userId: 'u-2',
            tenantId,
            familyId: 'fam-outlet-a',
            revokedAt: null,
            expiresAt: new Date(Date.now() + 600_000),
            user: {
              isActive: true,
              deletedAt: null,
              isSuperAdmin: false,
              memberships: [
                {
                  id: 'mem-a',
                  tenantId,
                  outletId: outletA,
                  role: StaffRole.CASHIER,
                  deletedAt: null,
                  tenant: { status: TenantStatus.ACTIVE },
                },
                {
                  id: 'mem-b',
                  tenantId,
                  outletId: outletB,
                  role: StaffRole.MANAGER,
                  deletedAt: null,
                  tenant: { status: TenantStatus.ACTIVE },
                },
              ],
            },
          })),
          update: jest.fn(async () => ({})),
          updateMany: jest.fn(async () => ({ count: 1 })),
        },
        session: {
          findFirst: jest.fn(async () => ({
            id: 'sess-a',
            familyId: 'fam-outlet-a',
            outletId: outletA,
            revokedAt: null as Date | null,
            expiresAt: new Date(Date.now() + 600_000),
          })),
          create: jest.fn(async () => ({ id: 'sess-new' })),
          update: jest.fn(async () => ({ id: 'sess-a' })),
          updateMany: jest.fn(async () => ({ count: 1 })),
        },
      };

      const tenantTx = {
        membership: {
          findFirst: jest.fn(async () => ({
            id: 'mem-target',
            tenantId,
            outletId: outletA,
            userId: 'u-target',
            role: StaffRole.MANAGER,
            isActive: true,
          })),
          update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
            id: 'mem-target',
            userId: 'u-target',
            role: data.role ?? StaffRole.MANAGER,
            isActive: data.isActive ?? true,
          })),
        },
        role: { findFirst: jest.fn(async () => ({ id: 'role-waiter' })) },
        refreshToken: {
          updateMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
            revokedRefreshWhere.push(where);
            return { count: 2 };
          }),
        },
        session: {
          updateMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
            revokedSessionWhere.push(where);
            return { count: 1 };
          }),
        },
        auditLog: { create: jest.fn(async () => ({})) },
      };

      const prismaMock = {
        runAsSystemAdmin: jest.fn(async <T>(fn: (db: typeof adminDb) => Promise<T>) => fn(adminDb)),
        runInTenantTx: jest.fn(async <T>(fn: (tx: typeof tenantTx) => Promise<T>) => fn(tenantTx)),
      };
      const jwtServiceMock = {
        signAsync: jest.fn(async (payload: Record<string, unknown>) => {
          signedPayload = payload;
          return 'mock.jwt.token';
        }),
      };
      const configServiceMock = { get: jest.fn(() => undefined) };

      const authService = new AuthService(
        prismaMock as never,
        jwtServiceMock as never,
        configServiceMock as never,
        { get: jest.fn(() => ({ ipAddress: '127.0.0.1' })) } as never,
        { sendPasswordResetEmail: jest.fn(), sendOtpEmail: jest.fn() } as never,
      );

      // Update role (demotion MANAGER -> WAITER) revokes both refresh tokens and sessions and embeds familyId
      await authService.updateStaff(
        {
          userId: 'u-owner',
          tenantId,
          outletId: outletA,
          membershipId: 'mem-owner',
          role: StaffRole.OWNER,
          isSuperAdmin: false,
        },
        'mem-target',
        { role: StaffRole.WAITER },
      );
      expect(revokedRefreshWhere).toEqual([{ tenantId, userId: 'u-target', revokedAt: null }]);
      expect(revokedSessionWhere).toEqual([{ tenantId, userId: 'u-target', revokedAt: null }]);

      // Refresh stays pinned to Session.outletId (outletA -> CASHIER) and includes familyId in signed access JWT
      await authService.refresh('raw-refresh-token-valid');
      expect(signedPayload?.outletId).toBe(outletA);
      expect(signedPayload?.role).toBe(StaffRole.CASHIER);
      expect(signedPayload?.familyId).toBe('fam-outlet-a');

      // Revoked Session blocks refresh even before refreshToken is marked revoked
      adminDb.session.findFirst.mockResolvedValueOnce({
        id: 'sess-a',
        familyId: 'fam-outlet-a',
        outletId: outletA,
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 600_000),
      });
      await expect(authService.refresh('raw-refresh-token-valid')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('F-03: Cross-outlet IDOR in TenancyService.updateOutletById', () => {
    it('blocks Manager updating another outlet, blocks Manager deactivating own outlet, and permits Owner/assigned Manager updates', async () => {
      const outlets: Record<string, Record<string, unknown>> = {
        [outletA]: {
          id: outletA,
          tenantId,
          name: 'Outlet A',
          taxMode: TaxMode.EXCLUSIVE,
          gstRateBps: 500,
          roundOffEnabled: true,
          requireWaiterApproval: true,
          tablePinEnabled: true,
          isActive: true,
          deletedAt: null,
        },
        [outletB]: {
          id: outletB,
          tenantId,
          name: 'Outlet B',
          taxMode: TaxMode.EXCLUSIVE,
          gstRateBps: 500,
          roundOffEnabled: true,
          requireWaiterApproval: true,
          tablePinEnabled: true,
          isActive: true,
          deletedAt: null,
        },
      };

      const membershipRows = [
        {
          id: 'mem-mgr-a',
          tenantId,
          outletId: outletA,
          userId: 'u-mgr',
          role: StaffRole.MANAGER,
          isActive: true,
          deletedAt: null,
        },
      ];

      const txMock = {
        outlet: {
          findFirst: jest.fn(
            async ({ where }: { where: { id: string } }) => outlets[where.id] ?? null,
          ),
          update: jest.fn(
            async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
              Object.assign(outlets[where.id]!, data);
              return outlets[where.id];
            },
          ),
        },
        membership: {
          findFirst: jest.fn(
            async ({ where }: { where: { outletId: string; userId: string } }) =>
              membershipRows.find(
                (m) => m.outletId === where.outletId && m.userId === where.userId,
              ) ?? null,
          ),
        },
        outletSettings: {
          upsert: jest.fn(async () => ({ id: 'os-1' })),
        },
        auditLog: { create: jest.fn(async () => ({})) },
      };

      const service = new TenancyService(
        {
          runInTenantTx: jest.fn(async <T>(fn: (tx: typeof txMock) => Promise<T>) => fn(txMock)),
        } as never,
        { get: jest.fn(() => ({ ipAddress: '127.0.0.1' })) } as never,
      );

      const managerPrincipal = {
        userId: 'u-mgr',
        tenantId,
        outletId: outletA,
        membershipId: 'mem-mgr-a',
        role: StaffRole.MANAGER,
        isSuperAdmin: false,
      };
      const ownerPrincipal = {
        userId: 'u-owner',
        tenantId,
        outletId: outletA,
        membershipId: 'mem-owner',
        role: StaffRole.OWNER,
        isSuperAdmin: false,
      };

      await expect(
        service.updateOutletById(managerPrincipal, outletB, { name: 'Hacked B' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateOutletById(managerPrincipal, outletA, { isActive: false }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateOutletById(managerPrincipal, outletA, { receiptFooter: 'Thank you!' }),
      ).resolves.toMatchObject({ name: 'Outlet A' });

      await expect(
        service.updateOutletById(ownerPrincipal, outletB, { isActive: false }),
      ).resolves.toMatchObject({ isActive: false });
    });
  });

  describe('F-06: Role-hierarchical discount overrides (Manager > limit requires Owner PIN) & Cashier approvals', () => {
    it('reads OutletSettings inside runInTenantTx and requires Owner PIN when Manager exceeds 20%', async () => {
      const ownerPin = '9999';
      const managerPin = '2468';
      const createdApprovals: Array<Record<string, unknown>> = [];

      const memberships = [
        {
          id: 'm-mgr',
          tenantId,
          outletId: outletA,
          isActive: true,
          role: StaffRole.MANAGER,
          staffPinHash: hashSecret(managerPin),
          lockedUntil: null,
          user: { name: 'Outlet Manager' },
        },
        {
          id: 'm-owner',
          tenantId,
          outletId: outletA,
          isActive: true,
          role: StaffRole.OWNER,
          staffPinHash: hashSecret(ownerPin),
          lockedUntil: null,
          user: { name: 'Owner' },
        },
      ];

      const prismaMock = {
        outletSettings: {
          findUnique: jest.fn(async () => {
            throw new Error('Direct outletSettings read bypasses runInTenantTx RLS!');
          }),
        },
        runInTenantTx: jest.fn(async <T>(fn: (tx: unknown) => Promise<T>) =>
          fn({
            outletSettings: {
              findUnique: jest.fn(async () => ({
                maxCashierDiscountPercent: 5,
                maxManagerDiscountPercent: 20,
              })),
            },
          }),
        ),
        runAsSystemAdmin: jest.fn(async <T>(fn: (db: unknown) => Promise<T>) =>
          fn({
            membership: {
              findMany: jest.fn(async ({ where }: { where: { role: { in: StaffRole[] } } }) =>
                memberships.filter((m) => where.role.in.includes(m.role)),
              ),
            },
            managerApproval: {
              create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
                const row = { id: 'app-1', createdAt: new Date(), ...data };
                createdApprovals.push(row);
                return row;
              }),
            },
          }),
        ),
      };

      const svc = new ManagerApprovalService(prismaMock as never);

      // Manager applying 25% (>20%) CANNOT self-approve with Manager PIN
      await expect(
        svc.enforceDiscountLimit({
          tenantId,
          outletId: outletA,
          actorRole: StaffRole.MANAGER,
          discountPercent: 25,
          managerPin,
          requestedByMembershipId: 'm-mgr',
        }),
      ).rejects.toThrow(UnauthorizedException);

      // Manager applying 25% (>20%) SUCCEEDS with Owner PIN
      const approved = await svc.enforceDiscountLimit({
        tenantId,
        outletId: outletA,
        actorRole: StaffRole.MANAGER,
        discountPercent: 25,
        managerPin: ownerPin,
        requestedByMembershipId: 'm-mgr',
      });
      expect(approved.allowed).toBe(true);
      expect(approved.managerApprovalId).toBe('app-1');
      expect(createdApprovals[0]?.actionType).toBe(ManagerApprovalAction.DISCOUNT_OVERRIDE);
    });
  });

  describe('F-12: Locking, two-phase Gateway Refund TOCTOU prevention & Refund Idempotency-Key', () => {
    it('acquires FOR UPDATE locks on manual payment, blocks duplicate refund keys, marks FAILED on gateway error, and passes fresh bill state', async () => {
      const sqlQueries: string[] = [];
      const state = {
        bill: {
          id: '55555555-5555-4555-8555-555555555555',
          tenantId,
          outletId: outletA,
          sessionId: '44444444-4444-4444-8444-444444444444',
          billNumber: 'INV-202612-00001',
          status: BillStatus.PAID,
          totalPaise: 50000,
          paidPaise: 50000,
          refundedPaise: 0,
          session: {
            id: '44444444-4444-4444-8444-444444444444',
            status: DiningSessionStatus.SETTLED,
            tableId: 't-1',
          },
          refunds: [] as Array<Record<string, unknown>>,
        },
        attempts: [
          {
            id: 'att-rzp-1',
            billId: '55555555-5555-4555-8555-555555555555',
            method: PaymentMethod.UPI_GATEWAY,
            provider: PaymentProvider.RAZORPAY,
            amountPaise: 50000,
            status: PaymentStatus.SUCCEEDED,
            gatewayPaymentId: 'pay_rzp_123',
            refunds: [] as Array<Record<string, unknown>>,
          },
        ],
        refunds: [] as Array<Record<string, unknown>>,
      };

      const tx = {
        $queryRaw: jest.fn(async (sqlObj: { strings?: readonly string[] }) => {
          sqlQueries.push((sqlObj.strings ?? []).join('?'));
          return [{ id: state.bill.id }];
        }),
        bill: {
          findFirst: jest.fn(async () => ({
            ...state.bill,
            refunds: state.refunds.filter((r) => r.status === RefundStatus.PENDING),
          })),
          update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
            Object.assign(state.bill, data);
            return state.bill;
          }),
        },
        paymentAttempt: {
          findFirst: jest.fn(async () => ({
            ...state.attempts[0]!,
            refunds: state.refunds.filter((r) => r.status !== RefundStatus.FAILED),
          })),
        },
        refund: {
          findFirst: jest.fn(
            async ({ where }: { where: { idempotencyKey?: string } }) =>
              state.refunds.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null,
          ),
          create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
            const row = { id: `ref-${state.refunds.length + 1}`, createdAt: new Date(), ...data };
            state.refunds.push(row);
            return row;
          }),
          update: jest.fn(
            async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
              const row = state.refunds.find((r) => r.id === where.id)!;
              Object.assign(row, data);
              return row;
            },
          ),
        },
        diningSession: { update: jest.fn(async () => ({})) },
        restaurantTable: { update: jest.fn(async () => ({})) },
        auditLog: { create: jest.fn(async () => ({})) },
        outboxEvent: { create: jest.fn(async () => ({})) },
      };

      const gatewayCreateRefund = jest
        .fn()
        .mockRejectedValueOnce(new Error('Razorpay timeout'))
        .mockResolvedValueOnce({ gatewayRefundId: 'rfnd_ok_1' });

      const paymentsService = new PaymentsService(
        { runInTenantTx: jest.fn(async <T>(fn: (c: typeof tx) => Promise<T>) => fn(tx)) } as never,
        { get: jest.fn(() => ({ ipAddress: '127.0.0.1' })) } as never,
        { verifyQrTokenAndGetTable: jest.fn() } as never,
        { getBill: jest.fn(async () => ({ ...state.bill })) } as never,
        { createRefund: gatewayCreateRefund } as never,
      );

      const managerPrincipal = {
        userId: 'u-mgr',
        tenantId,
        outletId: outletA,
        membershipId: 'm-mgr',
        role: StaffRole.MANAGER,
        isSuperAdmin: false,
      };

      // Gateway failure marks reserved refund FAILED without corrupting bill.refundedPaise
      await expect(
        paymentsService.issueRefund(
          managerPrincipal,
          state.bill.id,
          { paymentAttemptId: 'att-rzp-1', amountPaise: 10000, reason: 'Failed gateway test' },
          'idem-rzp-fail-1',
        ),
      ).rejects.toThrow('Razorpay timeout');
      expect(state.refunds[0]?.status).toBe(RefundStatus.FAILED);
      expect(state.bill.refundedPaise).toBe(0);

      // Failed key cannot be reused blindly (Conflict)
      await expect(
        paymentsService.issueRefund(
          managerPrincipal,
          state.bill.id,
          { paymentAttemptId: 'att-rzp-1', amountPaise: 10000, reason: 'Retry same failed key' },
          'idem-rzp-fail-1',
        ),
      ).rejects.toThrow(ConflictException);

      // Successful refund with new key transitions PENDING -> SUCCEEDED and idempotent replay does NOT call gateway again
      const ok1 = await paymentsService.issueRefund(
        managerPrincipal,
        state.bill.id,
        { paymentAttemptId: 'att-rzp-1', amountPaise: 10000, reason: 'Comp item' },
        'idem-rzp-ok-1',
      );
      expect(ok1.refund.status).toBe(RefundStatus.SUCCEEDED);
      expect(state.bill.refundedPaise).toBe(10000);
      expect(sqlQueries.some((q) => q.includes('FOR UPDATE'))).toBe(true);

      const okReplay = await paymentsService.issueRefund(
        managerPrincipal,
        state.bill.id,
        { paymentAttemptId: 'att-rzp-1', amountPaise: 10000, reason: 'Comp item' },
        'idem-rzp-ok-1',
      );
      expect(okReplay.idempotentReplay).toBe(true);
      expect(gatewayCreateRefund).toHaveBeenCalledTimes(2);
    });
  });

  describe('F-13: Split-bill ValidationPipe DTO checks & complete item coverage', () => {
    it('rejects malformed EqualSplitBillDto & ItemSplitBillDto inputs and blocks incomplete/excess item coverage in SplitBillService', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      await expect(
        pipe.transform({ splitCount: 1 }, { type: 'body', metatype: EqualSplitBillDto }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { splitCount: 2, assignments: [], extraField: 'hacked' },
          { type: 'body', metatype: ItemSplitBillDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            splitCount: 2,
            assignments: [
              { orderItemId: '55555555-5555-4555-8555-555555555555', billIndex: 0, quantity: -1 },
            ],
          },
          { type: 'body', metatype: ItemSplitBillDto },
        ),
      ).rejects.toThrow(BadRequestException);

      const mockBill = {
        id: '66666666-6666-4666-8666-666666666666',
        tenantId,
        outletId: outletA,
        billNumber: 'INV-202612-00010',
        sessionId: 'sess-split',
        status: BillStatus.OPEN,
        parentBillId: null,
        splitType: 'NONE',
        gstRateBps: 500,
        taxMode: TaxMode.EXCLUSIVE,
        discountPaise: 0,
        serviceChargeRateBps: 0,
        serviceChargeOptOut: false,
        roundOffEnabled: false,
        lines: [
          {
            lineType: BillLineType.ITEM,
            orderItemId: 'oi-1',
            description: 'Paneer Tikka',
            quantity: 2,
            unitAmountPaise: 25000,
          },
          {
            lineType: BillLineType.ITEM,
            orderItemId: 'oi-2',
            description: 'Butter Naan',
            quantity: 1,
            unitAmountPaise: 5000,
          },
        ],
        outlet: { invoiceSeq: 10 },
      };

      const splitService = new SplitBillService(
        {
          runInTenantTx: jest.fn(async <T>(fn: (tx: unknown) => Promise<T>) =>
            fn({
              $queryRaw: jest.fn(async () => [{ id: mockBill.id }]),
              bill: { findFirst: jest.fn(async () => mockBill) },
            }),
          ),
        } as never,
        { emitToOutlet: jest.fn() } as never,
      );

      // Partial item coverage (only 1 of 2 Paneer Tikka and missing Butter Naan) rejected!
      await expect(
        splitService.itemSplitBill({
          tenantId,
          outletId: outletA,
          billId: mockBill.id,
          splitCount: 2,
          assignments: [{ orderItemId: 'oi-1', billIndex: 0, quantity: 1 }],
          staffMembershipId: 'm-cashier',
        }),
      ).rejects.toThrow(BadRequestException);

      // Missing second item even with full first item quantity rejected!
      await expect(
        splitService.itemSplitBill({
          tenantId,
          outletId: outletA,
          billId: mockBill.id,
          splitCount: 2,
          assignments: [{ orderItemId: 'oi-1', billIndex: 0, quantity: 2 }],
          staffMembershipId: 'm-cashier',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
