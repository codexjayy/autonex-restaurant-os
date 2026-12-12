import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permissions } from '@autonex/permissions';
import { KitchenStatus, StaffRole, TenantStatus } from '@autonex/shared';
import { DiningSessionStatus } from '@prisma/client';
import { ALLOW_DURING_LOCK_KEY } from '../src/common/decorators/allow-during-lock.decorator';
import { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantStatusGuard } from '../src/common/guards/tenant-status.guard';
import { TenantContextService } from '../src/common/context/tenant-context.service';
import { PrismaService } from '../src/common/prisma/prisma.service';
import {
  CloseSessionDto,
  ModifyOrderItemsDto,
  SettleSessionDto,
} from '../src/modules/sessions/dto/session-lifecycle.dto';
import { SessionsController } from '../src/modules/sessions/sessions.controller';
import { SessionsService } from '../src/modules/sessions/sessions.service';
import { TablesService } from '../src/modules/tables/tables.service';

describe('Phase 5 Step 1 — Dining Sessions Security & Concurrency Hardening', () => {
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);
  const permissionsGuard = new PermissionsGuard(reflector);
  const tenantStatusGuard = new TenantStatusGuard(reflector);

  function mockContext(handler: object, user: AuthenticatedPrincipal, method = 'POST') {
    return {
      getHandler: () => handler,
      getClass: () => SessionsController,
      switchToHttp: () => ({
        getRequest: () => ({ user, method }),
      }),
    } as never;
  }

  function makePrincipal(
    role: StaffRole,
    tenantStatus: TenantStatus = TenantStatus.ACTIVE,
  ): AuthenticatedPrincipal {
    return {
      userId: '11111111-1111-4111-8111-111111111111',
      tenantId: '22222222-2222-4222-8222-222222222222',
      outletId: '33333333-3333-4333-8333-333333333333',
      membershipId: '44444444-4444-4444-8444-444444444444',
      role,
      isSuperAdmin: false,
      tenantStatus,
    };
  }

  describe('SessionsController Permissions & Guards', () => {
    it('enforces @RequirePermissions on all 7 SessionsController endpoints', () => {
      const proto = SessionsController.prototype;
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.getSessionSummary)).toEqual([
        Permissions.ORDER_READ,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.revokeJoinCode)).toEqual([
        Permissions.ORDER_CREATE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.modifyOrderItems)).toEqual([
        Permissions.ORDER_CREATE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.lockSessionForCheckout)).toEqual([
        Permissions.ORDER_CREATE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.reopenSession)).toEqual([
        Permissions.ORDER_CREATE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.markSessionSettled)).toEqual([
        Permissions.BILLING_MANAGE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.closeAndResetSession)).toEqual([
        Permissions.ORDER_CREATE,
      ]);
    });

    it('blocks KITCHEN from all SessionsController mutations and WAITER from markSessionSettled', () => {
      const kitchen = makePrincipal(StaffRole.KITCHEN);
      const waiter = makePrincipal(StaffRole.WAITER);
      const proto = SessionsController.prototype;

      expect(() =>
        rolesGuard.canActivate(mockContext(proto.getSessionSummary, kitchen, 'GET')),
      ).toThrow(ForbiddenException);
      expect(() =>
        permissionsGuard.canActivate(mockContext(proto.modifyOrderItems, kitchen, 'PATCH')),
      ).toThrow(ForbiddenException);

      expect(() => rolesGuard.canActivate(mockContext(proto.markSessionSettled, waiter))).toThrow(
        ForbiddenException,
      );
      expect(() =>
        permissionsGuard.canActivate(mockContext(proto.markSessionSettled, waiter)),
      ).toThrow(ForbiddenException);

      expect(
        permissionsGuard.canActivate(mockContext(proto.modifyOrderItems, waiter, 'PATCH')),
      ).toBe(true);
      expect(
        permissionsGuard.canActivate(
          mockContext(proto.markSessionSettled, makePrincipal(StaffRole.CASHIER)),
        ),
      ).toBe(true);
    });

    it('blocks modifyOrderItems and reopenSession on LOCKED tenants while allowing settlement', () => {
      const lockedManager = makePrincipal(StaffRole.MANAGER, TenantStatus.LOCKED);
      const proto = SessionsController.prototype;

      expect(Reflect.getMetadata(ALLOW_DURING_LOCK_KEY, proto.modifyOrderItems)).toBeUndefined();
      expect(Reflect.getMetadata(ALLOW_DURING_LOCK_KEY, proto.reopenSession)).toBeUndefined();

      expect(() =>
        tenantStatusGuard.canActivate(mockContext(proto.modifyOrderItems, lockedManager, 'PATCH')),
      ).toThrow(ForbiddenException);
      expect(() =>
        tenantStatusGuard.canActivate(mockContext(proto.reopenSession, lockedManager, 'POST')),
      ).toThrow(ForbiddenException);

      expect(
        tenantStatusGuard.canActivate(mockContext(proto.markSessionSettled, lockedManager, 'POST')),
      ).toBe(true);
    });
  });

  describe('DTO Validation Hardening', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    it('rejects unknown fields (outletId/tenantId/subtotalPaise) and invalid quantities', async () => {
      await expect(
        pipe.transform(
          {
            outletId: '99999999-9999-4999-8999-999999999999',
            items: [{ orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', quantity: 1 }],
          },
          { type: 'body', metatype: ModifyOrderItemsDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            items: [{ orderItemId: 'not-a-uuid', quantity: 0 }],
          },
          { type: 'body', metatype: ModifyOrderItemsDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          { tenantId: '22222222-2222-4222-8222-222222222222', note: 'Settled' },
          { type: 'body', metatype: SettleSessionDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          { extraField: true, reason: 'Done' },
          { type: 'body', metatype: CloseSessionDto },
        ),
      ).rejects.toThrow();
    });
  });

  describe('SessionsService Isolation, Pre-Prep Rules & Audit Identity', () => {
    function createServiceHarness(opts: {
      session?: Record<string, unknown> | null;
      order?: Record<string, unknown> | null;
    }) {
      const auditCalls: Array<Record<string, unknown>> = [];
      const outboxCalls: Array<Record<string, unknown>> = [];

      const runInTenantTx = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          diningSession: {
            findFirst: jest.fn(async () => opts.session ?? null),
            update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
              ...(opts.session ?? {}),
              ...data,
            })),
          },
          order: {
            findFirst: jest.fn(async () => opts.order ?? null),
            update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
              ...(opts.order ?? {}),
              ...data,
              createdAt: new Date('2026-11-30T10:00:00.000Z'),
              updatedAt: new Date('2026-11-30T10:01:00.000Z'),
              session: { id: 'sess-1', table: { id: 'tbl-1', tableNumber: 'T1', label: null } },
              guest: null,
              placedByMembership: null,
              acknowledgedByMembership: null,
              items: [],
            })),
          },
          orderItem: {
            update: jest.fn(async () => ({})),
          },
          orderEvent: {
            create: jest.fn(async () => ({})),
          },
          auditLog: {
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              auditCalls.push(data);
              return { id: 'audit-1' };
            }),
          },
          outboxEvent: {
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              outboxCalls.push(data);
              return { id: 'outbox-1' };
            }),
          },
        };
        return fn(tx);
      });

      const prisma = { runInTenantTx } as unknown as PrismaService;
      const tenantContext = {
        get: () => ({ ipAddress: '127.0.0.1' }),
      } as unknown as TenantContextService;
      const tablesService = {} as unknown as TablesService;

      return {
        service: new SessionsService(prisma, tenantContext, tablesService),
        runInTenantTx,
        auditCalls,
        outboxCalls,
      };
    }

    it('rejects cross-outlet/missing session lookup with NotFoundException', async () => {
      const { service } = createServiceHarness({ session: null });
      await expect(
        service.getSessionSummary(makePrincipal(StaffRole.WAITER), 'sess-other-outlet'),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects order modification when order does not belong to session/outlet', async () => {
      const { service } = createServiceHarness({
        session: { id: 'sess-1', status: DiningSessionStatus.ACTIVE, tableId: 'tbl-1' },
        order: null,
      });

      await expect(
        service.modifyOrderItems(makePrincipal(StaffRole.MANAGER), 'sess-1', 'ord-other', {
          items: [{ orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', quantity: 0 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('enforces PREPARING override role and reason, and blocks READY order edits', async () => {
      const preparingOrder = {
        id: 'ord-1',
        sessionId: 'sess-1',
        outletId: '33333333-3333-4333-8333-333333333333',
        kitchenStatus: KitchenStatus.PREPARING,
        subtotalPaise: 25000,
        kotNumber: 1,
        items: [
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            itemNameSnapshot: 'Paneer Tikka',
            quantity: 1,
            unitPricePaise: 25000,
            status: 'ACTIVE',
          },
        ],
      };

      const waiterHarness = createServiceHarness({
        session: { id: 'sess-1', status: DiningSessionStatus.ACTIVE, tableId: 'tbl-1' },
        order: preparingOrder,
      });
      await expect(
        waiterHarness.service.modifyOrderItems(makePrincipal(StaffRole.WAITER), 'sess-1', 'ord-1', {
          items: [{ orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', quantity: 0 }],
          reason: 'Guest changed mind',
        }),
      ).rejects.toThrow(ForbiddenException);

      const managerHarness = createServiceHarness({
        session: { id: 'sess-1', status: DiningSessionStatus.ACTIVE, tableId: 'tbl-1' },
        order: preparingOrder,
      });
      await expect(
        managerHarness.service.modifyOrderItems(
          makePrincipal(StaffRole.MANAGER),
          'sess-1',
          'ord-1',
          {
            items: [{ orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', quantity: 0 }],
            reason: '  ',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      const readyHarness = createServiceHarness({
        session: { id: 'sess-1', status: DiningSessionStatus.ACTIVE, tableId: 'tbl-1' },
        order: { ...preparingOrder, kitchenStatus: KitchenStatus.READY },
      });
      await expect(
        readyHarness.service.modifyOrderItems(makePrincipal(StaffRole.OWNER), 'sess-1', 'ord-1', {
          items: [{ orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', quantity: 0 }],
          reason: 'Override',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('records ctx.userId (never membershipId) in AuditLog on pre-prep order cancel', async () => {
      const prePrepOrder = {
        id: 'ord-1',
        sessionId: 'sess-1',
        outletId: '33333333-3333-4333-8333-333333333333',
        kitchenStatus: KitchenStatus.NEW,
        subtotalPaise: 25000,
        kotNumber: 1,
        items: [
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            itemNameSnapshot: 'Paneer Tikka',
            quantity: 1,
            unitPricePaise: 25000,
            status: 'ACTIVE',
          },
        ],
      };

      const { service, auditCalls, outboxCalls, runInTenantTx } = createServiceHarness({
        session: { id: 'sess-1', status: DiningSessionStatus.ACTIVE, tableId: 'tbl-1' },
        order: prePrepOrder,
      });
      const waiter = makePrincipal(StaffRole.WAITER);

      const res = await service.modifyOrderItems(waiter, 'sess-1', 'ord-1', {
        items: [{ orderItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', quantity: 0 }],
        reason: 'Guest cancelled before prep',
      });

      expect(res.cancelledWholeOrder).toBe(true);
      expect(runInTenantTx).toHaveBeenCalledWith(expect.any(Function), waiter.tenantId);
      expect(auditCalls[0]?.actorUserId).toBe(waiter.userId);
      expect(auditCalls[0]?.actorUserId).not.toBe(waiter.membershipId);
      expect(outboxCalls[0]?.topic).toBe('kot.updated');
    });
  });
});
