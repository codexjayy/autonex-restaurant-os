import 'reflect-metadata';
import { ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permissions } from '@autonex/permissions';
import { StaffRole, TenantStatus } from '@autonex/shared';
import { ALLOW_DURING_LOCK_KEY } from '../src/common/decorators/allow-during-lock.decorator';
import { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantStatusGuard } from '../src/common/guards/tenant-status.guard';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { ManagerApprovalService } from '../src/modules/auth/manager-approval.service';
import { LogFoodWasteDto } from '../src/modules/kitchen/dto/kds.dto';
import { FoodWasteService } from '../src/modules/kitchen/food-waste.service';
import { KitchenController } from '../src/modules/kitchen/kitchen.controller';

describe('Phase 4 Step 1 — KDS & Food Waste Security Hardening', () => {
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);
  const permissionsGuard = new PermissionsGuard(reflector);
  const tenantStatusGuard = new TenantStatusGuard(reflector);

  function mockContext(handler: object, user: AuthenticatedPrincipal, method = 'POST') {
    return {
      getHandler: () => handler,
      getClass: () => KitchenController,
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

  describe('KitchenController Permissions & Guards', () => {
    it('applies @RequirePermissions to every KitchenController endpoint', () => {
      const proto = KitchenController.prototype;
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.getKdsBoard)).toEqual([
        Permissions.ORDER_READ,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.getKdsTicket)).toEqual([
        Permissions.ORDER_READ,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.acknowledgeOrder)).toEqual([
        Permissions.KITCHEN_UPDATE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.transitionStatus)).toEqual([
        Permissions.KITCHEN_UPDATE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.logWaste)).toEqual([
        Permissions.WASTE_MANAGE,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.listWaste)).toEqual([
        Permissions.WASTE_MANAGE,
      ]);
    });

    it('blocks CASHIER from acknowledgeOrder and transitionStatus via PermissionsGuard', () => {
      const cashier = makePrincipal(StaffRole.CASHIER);
      const proto = KitchenController.prototype;

      expect(() =>
        permissionsGuard.canActivate(mockContext(proto.acknowledgeOrder, cashier)),
      ).toThrow(ForbiddenException);
      expect(() =>
        permissionsGuard.canActivate(mockContext(proto.transitionStatus, cashier)),
      ).toThrow(ForbiddenException);
    });

    it('allows KITCHEN on acknowledgeOrder, transitionStatus, logWaste, and listWaste', () => {
      const kitchen = makePrincipal(StaffRole.KITCHEN);
      const proto = KitchenController.prototype;

      for (const fn of [
        proto.getKdsBoard,
        proto.acknowledgeOrder,
        proto.transitionStatus,
        proto.logWaste,
        proto.listWaste,
      ]) {
        expect(rolesGuard.canActivate(mockContext(fn, kitchen))).toBe(true);
        expect(permissionsGuard.canActivate(mockContext(fn, kitchen))).toBe(true);
      }
    });

    it('blocks WAITER from logWaste and listWaste', () => {
      const waiter = makePrincipal(StaffRole.WAITER);
      const proto = KitchenController.prototype;

      expect(() => rolesGuard.canActivate(mockContext(proto.logWaste, waiter))).toThrow(
        ForbiddenException,
      );
      expect(() => permissionsGuard.canActivate(mockContext(proto.logWaste, waiter))).toThrow(
        ForbiddenException,
      );
      expect(() =>
        permissionsGuard.canActivate(mockContext(proto.listWaste, waiter, 'GET')),
      ).toThrow(ForbiddenException);
    });

    it('blocks POST /kds/waste when tenant is LOCKED while allowing KDS status settlement', () => {
      const lockedKitchen = makePrincipal(StaffRole.KITCHEN, TenantStatus.LOCKED);
      const proto = KitchenController.prototype;

      expect(Reflect.getMetadata(ALLOW_DURING_LOCK_KEY, proto.logWaste)).toBeUndefined();
      expect(() =>
        tenantStatusGuard.canActivate(mockContext(proto.logWaste, lockedKitchen, 'POST')),
      ).toThrow(ForbiddenException);

      expect(
        tenantStatusGuard.canActivate(mockContext(proto.transitionStatus, lockedKitchen, 'PATCH')),
      ).toBe(true);
    });
  });

  describe('LogFoodWasteDto Validation', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    it('rejects client-supplied outletId and invalid quantities/costs', async () => {
      await expect(
        pipe.transform(
          {
            outletId: '99999999-9999-4999-8999-999999999999',
            quantity: 2,
            reason: 'Spoiled paneer',
            wasteCostPaise: 25000,
          },
          { type: 'body', metatype: LogFoodWasteDto },
        ),
      ).rejects.toThrow();

      await expect(
        pipe.transform(
          {
            quantity: 0,
            reason: 'Spoiled paneer',
            wasteCostPaise: -10,
          },
          { type: 'body', metatype: LogFoodWasteDto },
        ),
      ).rejects.toThrow();
    });
  });

  describe('FoodWasteService Tenant Tx, Isolation & Audit Identity', () => {
    function createWasteHarness(opts: { menuFound?: boolean; orderItemFound?: boolean } = {}) {
      const runInTenantTx = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          menuItem: {
            findFirst: jest.fn(async () => (opts.menuFound ? { id: 'menu-1' } : null)),
          },
          orderItem: {
            findFirst: jest.fn(async () => (opts.orderItemFound ? { id: 'oi-1' } : null)),
          },
          foodWasteLog: {
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
              id: 'waste-1',
              ...data,
              createdAt: new Date('2026-11-29T10:00:00.000Z'),
              loggedBy: { user: { name: 'Chef Suresh' } },
            })),
            findMany: jest.fn(async () => []),
          },
          auditLog: {
            create: jest.fn(async () => ({ id: 'audit-1' })),
          },
        };
        return fn(tx);
      });

      const prisma = { runInTenantTx } as unknown as PrismaService;
      const managerApproval = {
        authorizeAction: jest.fn(async () => ({ approvalId: 'appr-1' })),
      } as unknown as ManagerApprovalService;

      return {
        service: new FoodWasteService(prisma, managerApproval),
        runInTenantTx,
        managerApproval,
      };
    }

    it('rejects cross-outlet/cross-tenant menuItemId and orderItemId inside runInTenantTx', async () => {
      const { service } = createWasteHarness({ menuFound: false, orderItemFound: false });

      await expect(
        service.logWaste({
          tenantId: 'tenant-1',
          outletId: 'outlet-1',
          userId: 'user-1',
          role: StaffRole.KITCHEN,
          staffMembershipId: 'mem-1',
          dto: {
            menuItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            quantity: 1,
            reason: 'Burnt',
            wasteCostPaise: 15000,
          },
        }),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.logWaste({
          tenantId: 'tenant-1',
          outletId: 'outlet-1',
          userId: 'user-1',
          role: StaffRole.KITCHEN,
          staffMembershipId: 'mem-1',
          dto: {
            orderItemId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            quantity: 1,
            reason: 'Dropped plate',
            wasteCostPaise: 20000,
          },
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('executes logWaste and listWasteLogs inside runInTenantTx and records userId in AuditLog', async () => {
      const auditCalls: Array<Record<string, unknown>> = [];
      const runInTenantTx = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          menuItem: { findFirst: jest.fn(async () => ({ id: 'menu-1' })) },
          orderItem: { findFirst: jest.fn(async () => ({ id: 'oi-1' })) },
          foodWasteLog: {
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
              id: 'waste-1',
              ...data,
              createdAt: new Date('2026-11-29T10:00:00.000Z'),
              loggedBy: { user: { name: 'Chef Suresh' } },
            })),
            findMany: jest.fn(async () => []),
          },
          auditLog: {
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              auditCalls.push(data);
              return { id: 'audit-1' };
            }),
          },
        };
        return fn(tx);
      });

      const prisma = { runInTenantTx } as unknown as PrismaService;
      const managerApproval = {
        authorizeAction: jest.fn(async () => ({ approvalId: 'appr-1' })),
      } as unknown as ManagerApprovalService;
      const service = new FoodWasteService(prisma, managerApproval);

      const res = await service.logWaste({
        tenantId: 'tenant-1',
        outletId: 'outlet-1',
        userId: 'user-real-id',
        role: StaffRole.MANAGER,
        staffMembershipId: 'membership-id',
        dto: {
          menuItemId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          quantity: 2,
          reason: '  Expired cream  ',
          wasteCostPaise: 30000,
          managerPin: '1234',
        },
      });

      expect(res.reason).toBe('Expired cream');
      expect(runInTenantTx).toHaveBeenCalledWith(expect.any(Function), 'tenant-1');
      expect(auditCalls[0]?.actorUserId).toBe('user-real-id');
      expect(auditCalls[0]?.actorRole).toBe(StaffRole.MANAGER);

      await service.listWasteLogs('tenant-1', 'outlet-1');
      expect(runInTenantTx).toHaveBeenCalledTimes(2);
    });
  });
});
