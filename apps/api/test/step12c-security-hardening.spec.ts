import 'reflect-metadata';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ManagerApprovalAction, StaffRole } from '@autonex/shared';
import { validateEnv } from '../src/common/config/env.validation';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { AdminController } from '../src/modules/admin/admin.controller';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { ManagerApproveDto } from '../src/modules/auth/dto/milestone1-auth.dto';
import { ManagerApprovalService } from '../src/modules/auth/manager-approval.service';
import { BillingController } from '../src/modules/billing/billing.controller';
import { CustomersController } from '../src/modules/customers/customers.controller';
import { OrderingService } from '../src/modules/ordering/ordering.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { ReportsService } from '../src/modules/reports/reports.service';
import { SessionsService } from '../src/modules/sessions/sessions.service';
import { SubscriptionsController } from '../src/modules/subscriptions/subscriptions.controller';
import { SubscriptionsService } from '../src/modules/subscriptions/subscriptions.service';
import { TenancyController } from '../src/modules/tenancy/tenancy.controller';

describe('Step 12C — Remaining Security Hardening (MEDIUM & LOW)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';

  it('F-05 & F-07: enforces @RequirePermissions across Billing, Tenancy, Subscriptions, Customers, Admin, and Auth.managerApprove; removes WAITER bill generation', () => {
    const reflector = new Reflector();
    const permGuard = new PermissionsGuard(reflector);

    const checkRoute = (ctrlClass: new (...args: never[]) => unknown, methodName: string) => {
      const proto = ctrlClass.prototype as Record<string, unknown>;
      const handler = proto[methodName] as (...a: unknown[]) => unknown;
      const perms = reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [handler, ctrlClass]);
      const roles = reflector.getAllAndOverride<string[]>(ROLES_KEY, [handler, ctrlClass]);
      return { perms, roles, handler };
    };

    const genBill = checkRoute(BillingController, 'generateOrRefreshBill');
    expect(genBill.perms).toEqual(['billing:manage']);
    expect(genBill.roles).not.toContain(StaffRole.WAITER);

    expect(() =>
      permGuard.canActivate({
        getHandler: () => genBill.handler,
        getClass: () => BillingController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role: StaffRole.WAITER } }) }),
      } as never),
    ).toThrow(ForbiddenException);

    expect(checkRoute(TenancyController, 'updateProfile').perms).toEqual(['outlet:update']);
    expect(checkRoute(TenancyController, 'getProfile').perms).toEqual(['outlet:read']);
    expect(checkRoute(SubscriptionsController, 'changePlan').perms).toEqual(['tenant:update']);
    expect(checkRoute(SubscriptionsController, 'changePlan').roles).toEqual([StaffRole.OWNER]);
    expect(checkRoute(CustomersController, 'updateLoyaltyConfig').perms).toEqual([
      'loyalty:manage',
    ]);
    expect(checkRoute(AdminController, 'getPlatformOverview').perms).toEqual(['admin:platform']);
    expect(checkRoute(AuthController, 'managerApprove').perms).toEqual(['order:create']);
  });

  it('F-04: ReportsService resolves tenant & outlet metadata inside runInTenantTx', async () => {
    const directTrap = jest.fn(() => {
      throw new Error('Direct prisma query bypasses FORCE RLS');
    });
    const prismaMock = {
      tenant: { findUnique: directTrap },
      outlet: { findFirst: directTrap },
      runInTenantTx: jest.fn(async <T>(cb: (tx: unknown) => Promise<T>) =>
        cb({
          tenant: { findUnique: jest.fn(async () => ({ name: 'Ordino Kitchen' })) },
          outlet: {
            findFirst: jest.fn(async () => ({ name: 'Indiranagar', timezone: 'Pacific/Auckland' })),
          },
          bill: { findMany: jest.fn(async () => []) },
          paymentAttempt: { findMany: jest.fn(async () => []) },
          billLine: { findMany: jest.fn(async () => []) },
          refund: { findMany: jest.fn(async () => []) },
        }),
      ),
    };
    const reports = new ReportsService(prismaMock as never);
    const res = await reports.getOwnerOverview(
      { userId: 'u-1', tenantId, outletId, role: StaffRole.OWNER, isSuperAdmin: false },
      { preset: 'today', outletId },
    );
    expect(directTrap).not.toHaveBeenCalled();
    expect(res.period.timezone).toBe('Pacific/Auckland');
  });

  it('F-08: blocks CASHIER from modifying PREPARING orders without Manager/Owner role', async () => {
    const tx = {
      diningSession: {
        findFirst: jest.fn(async () => ({ id: 'sess-1', status: 'ACTIVE', tableId: 't-1' })),
      },
      order: {
        findFirst: jest.fn(async () => ({
          id: 'ord-1',
          sessionId: 'sess-1',
          kitchenStatus: 'PREPARING',
          items: [{ id: 'oi-1', quantity: 2, unitPricePaise: 10000 }],
        })),
      },
    };
    const sessions = new SessionsService(
      { runInTenantTx: jest.fn(async <T>(cb: (c: typeof tx) => Promise<T>) => cb(tx)) } as never,
      { get: jest.fn(() => ({ ipAddress: '127.0.0.1' })) } as never,
      {} as never,
    );

    await expect(
      sessions.modifyOrderItems(
        {
          userId: 'u-cashier',
          tenantId,
          outletId,
          membershipId: 'm-cashier',
          role: StaffRole.CASHIER,
          isSuperAdmin: false,
        },
        'sess-1',
        'ord-1',
        { items: [{ orderItemId: 'oi-1', quantity: 1 }], reason: 'Guest changed mind' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('F-09: locks and revokes DiningSession joinCode after 5 failed attempts', async () => {
    const sessionRow = {
      id: 'sess-join-1',
      status: 'ACTIVE',
      joinCode: '4821',
      joinCodeExpiresAt: new Date(Date.now() + 600_000),
    };
    const sessionUpdate = jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(sessionRow, data);
      return sessionRow;
    });

    const ordering = new OrderingService(
      {
        runInTenantTx: jest.fn(async <T>(cb: (tx: unknown) => Promise<T>) =>
          cb({
            diningSession: {
              findFirst: jest.fn(async () => sessionRow),
              update: sessionUpdate,
            },
          }),
        ),
      } as never,
      { get: jest.fn(() => ({ ipAddress: '127.0.0.1' })) } as never,
      {
        verifyQrTokenAndGetTable: jest.fn(async () => ({
          tenant_id: tenantId,
          outlet_id: outletId,
          table_id: 'tbl-1',
          tenant_status: 'ACTIVE',
          require_waiter_approval: false,
          table_pin_enabled: true,
        })),
      } as never,
    );

    for (let i = 0; i < 5; i += 1) {
      await expect(
        ordering.joinSessionViaQr('qr-tok-1', { displayLabel: 'Guest', joinCode: '0000' }),
      ).rejects.toThrow(ForbiddenException);
    }

    expect(sessionUpdate).toHaveBeenCalledWith({
      where: { id: 'sess-join-1' },
      data: { joinCode: null, joinCodeExpiresAt: null },
    });
    await expect(
      ordering.joinSessionViaQr('qr-tok-1', { displayLabel: 'Guest', joinCode: '4821' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('F-10: verifyCustomerRazorpayPayment filters paymentAttempt by expected billId', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const payments = new PaymentsService(
      {
        runInTenantTx: jest.fn(async <T>(cb: (tx: unknown) => Promise<T>) =>
          cb({
            diningSession: {
              findFirst: jest.fn(async () => ({ id: 'sess-qr', status: 'BILL_REQUESTED' })),
            },
            sessionGuest: {
              findFirst: jest.fn(async () => ({ id: 'guest-1', status: 'APPROVED' })),
            },
            bill: {
              findFirst: jest.fn(async () => ({ id: 'bill-guest-own' })),
            },
            paymentAttempt: {
              findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
                capturedWhere = where;
                return null;
              }),
            },
          }),
        ),
      } as never,
      { get: jest.fn(() => ({ ipAddress: '127.0.0.1' })) } as never,
      {
        verifyQrTokenAndGetTable: jest.fn(async () => ({
          tenant_id: tenantId,
          outlet_id: outletId,
          table_id: 'tbl-1',
        })),
      } as never,
      {} as never,
      { verifyCheckoutSignature: jest.fn(() => true) } as never,
    );

    await expect(
      payments.verifyCustomerRazorpayPayment('qr-1', 'guest-raw-token-long-enough-12345', {
        razorpayOrderId: 'order_other_bill',
        razorpayPaymentId: 'pay_123',
        razorpaySignature: 'sig_ok',
      }),
    ).rejects.toThrow();

    expect(capturedWhere?.billId).toBe('bill-guest-own');
  });

  it('F-14: processSubscriptionWebhook deduplicates replayed events via webhook_events', async () => {
    const webhookEvents: Array<{ provider: string; providerEventId: string }> = [];
    const subUpdates = jest.fn(async () => ({}));

    const adminDb = {
      webhookEvent: {
        findFirst: jest.fn(
          async ({ where }: { where: { provider: string; providerEventId: string } }) =>
            webhookEvents.find(
              (w) => w.provider === where.provider && w.providerEventId === where.providerEventId,
            ) ?? null,
        ),
        create: jest.fn(
          async ({ data }: { data: { provider: string; providerEventId: string } }) => {
            webhookEvents.push({ provider: data.provider, providerEventId: data.providerEventId });
            return data;
          },
        ),
      },
      subscription: {
        findUnique: jest.fn(async () => ({ id: 'sub-1' })),
        update: subUpdates,
      },
    };

    const subs = new SubscriptionsService(
      {
        runAsSystemAdmin: jest.fn(async <T>(cb: (db: typeof adminDb) => Promise<T>) => cb(adminDb)),
      } as never,
      { get: jest.fn(() => undefined) } as never,
      {
        handleWebhook: jest.fn(async () => ({
          handled: true,
          eventType: 'subscription.charged',
          tenantId,
          status: 'ACTIVE',
          paymentRef: 'pay_sub_123',
        })),
      } as never,
      { emitToTenant: jest.fn() } as unknown as never,
    );

    const first = await subs.processSubscriptionWebhook('razorpay', '{}', 'sig', { id: 'evt_1' });
    const replay = await subs.processSubscriptionWebhook('razorpay', '{}', 'sig', { id: 'evt_1' });

    expect(first).toEqual({ received: true, event: 'subscription.charged', handled: true });
    expect(replay).toEqual({
      received: true,
      event: 'subscription.charged',
      handled: true,
      duplicate: true,
    });
    expect(subUpdates).toHaveBeenCalledTimes(1);
  });

  it('F-16: validates ManagerApproveDto and triggers 429 lockout after 5 failed outlet manager PIN attempts', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    await expect(
      pipe.transform(
        { actionType: 'INVALID_ACTION', managerPin: '12', reason: 'no', extra: true },
        { type: 'body', metatype: ManagerApproveDto },
      ),
    ).rejects.toThrow(BadRequestException);

    const approval = new ManagerApprovalService({
      runAsSystemAdmin: jest.fn(async <T>(cb: (db: unknown) => Promise<T>) =>
        cb({
          membership: {
            findMany: jest.fn(async () => [
              {
                id: 'm-mgr',
                role: StaffRole.MANAGER,
                staffPinHash: 'not-matching-hash',
                lockedUntil: null,
                user: { name: 'Mgr' },
              },
            ]),
          },
        }),
      ),
    } as never);

    for (let i = 0; i < 5; i += 1) {
      await expect(
        approval.authorizeAction({
          tenantId,
          outletId,
          actionType: ManagerApprovalAction.VOID_AFTER_KOT,
          managerPin: '0000',
          reason: 'Brute force attempt',
        }),
      ).rejects.toThrow();
    }

    await expect(
      approval.authorizeAction({
        tenantId,
        outletId,
        actionType: ManagerApprovalAction.VOID_AFTER_KOT,
        managerPin: '0000',
        reason: '6th attempt locked',
      }),
    ).rejects.toThrow(HttpException);
  });

  it('F-18, F-19, F-20 & V-12A-01: blocks peer MANAGER tampering, production unguarded super-admin setup, and duplicate/non-normalized production secrets', async () => {
    const authService = new AuthService(
      {
        runInTenantTx: jest.fn(async <T>(cb: (tx: unknown) => Promise<T>) =>
          cb({
            membership: {
              findFirst: jest.fn(async () => ({
                id: 'm-peer-mgr',
                userId: 'u-peer-mgr',
                role: StaffRole.MANAGER,
                isActive: true,
              })),
            },
          }),
        ),
      } as never,
      {} as never,
      { get: jest.fn((k: string) => (k === 'NODE_ENV' ? 'production' : undefined)) } as never,
      { get: jest.fn(() => ({ ipAddress: '127.0.0.1' })) } as never,
      {} as never,
    );

    await expect(
      authService.updateStaff(
        {
          userId: 'u-mgr-1',
          tenantId,
          outletId,
          membershipId: 'm-mgr-1',
          role: StaffRole.MANAGER,
          isSuperAdmin: false,
        },
        'm-peer-mgr',
        { pin: '9999', isActive: false },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      authService.setupInitialSuperAdmin({
        name: 'Admin',
        email: 'admin@test.com',
        phone: '+919876543210',
        password: 'StrongPassword123!',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(() =>
      validateEnv({
        NODE_ENV: ' PRODUCTION ',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        JWT_ACCESS_SECRET: 'prod_secret_identical_0000000000000001',
        JWT_REFRESH_SECRET: 'prod_secret_identical_0000000000000001',
        QR_SIGNING_SECRET: 'prod_secret_distinct_0000000000000002',
        RAZORPAY_KEY_ID: 'rzp_live_123456',
        RAZORPAY_KEY_SECRET: 'rzp_live_secret_xyz',
        RAZORPAY_WEBHOOK_SECRET: 'rzp_wh_live_secret_1234567890abcdef',
      }),
    ).toThrow(/distinct/i);
  });
});
