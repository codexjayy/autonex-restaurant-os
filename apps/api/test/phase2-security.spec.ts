import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permissions } from '@autonex/permissions';
import { ErrorCode, StaffRole, TenantStatus } from '@autonex/shared';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { TenantStatusGuard } from '../src/common/guards/tenant-status.guard';
import { MenusController } from '../src/modules/menus/menus.controller';
import { SubscriptionsController } from '../src/modules/subscriptions/subscriptions.controller';
import { TablesController } from '../src/modules/tables/tables.controller';

function makeContext(
  cls: new (...args: never[]) => unknown,
  handlerName: string,
  method: string,
  user: Record<string, unknown>,
) {
  const proto = cls.prototype as Record<string, (...args: unknown[]) => unknown>;
  const handler = proto[handlerName];
  if (!handler) {
    throw new Error(`Handler ${cls.name}.${handlerName} not found`);
  }
  return {
    getClass: () => cls,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => ({ method, user }),
    }),
  } as any;
}

describe('Phase 2 Step 2 — Guards, Permissions & Tenant Status Hardening', () => {
  const reflector = new Reflector();
  const statusGuard = new TenantStatusGuard(reflector);
  const permissionsGuard = new PermissionsGuard(reflector);

  describe('TenantStatusGuard LOCKED and PENDING_APPROVAL enforcement', () => {
    const lockedOwner = {
      userId: 'user-1',
      tenantId: 'tenant-1',
      outletId: 'outlet-1',
      role: StaffRole.OWNER,
      isSuperAdmin: false,
      tenantStatus: TenantStatus.LOCKED,
    };

    const pendingOwner = {
      ...lockedOwner,
      tenantStatus: TenantStatus.PENDING_APPROVAL,
    };

    it('blocks LOCKED tenant mutations on MenusController & TablesController even with @AllowPendingTenant', () => {
      const writeTargets: Array<[new (...a: never[]) => unknown, string, string]> = [
        [MenusController, 'createCategory', 'POST'],
        [MenusController, 'createMenuItem', 'POST'],
        [MenusController, 'toggleItemStock', 'PATCH'],
        [MenusController, 'deleteMenuItem', 'DELETE'],
        [MenusController, 'uploadImage', 'POST'],
        [TablesController, 'createTable', 'POST'],
        [TablesController, 'updateTable', 'PATCH'],
        [TablesController, 'rotateQrToken', 'POST'],
        [TablesController, 'revokeQrToken', 'POST'],
        [TablesController, 'deleteTable', 'DELETE'],
        [TablesController, 'transferTable', 'POST'],
        [TablesController, 'mergeTables', 'POST'],
      ];

      for (const [cls, handler, method] of writeTargets) {
        const ctx = makeContext(cls, handler, method, lockedOwner);
        try {
          statusGuard.canActivate(ctx);
          throw new Error(`Expected ForbiddenException for LOCKED ${cls.name}.${handler}`);
        } catch (err) {
          expect(err).toBeInstanceOf(ForbiddenException);
          expect((err as ForbiddenException).getResponse()).toMatchObject({
            code: ErrorCode.SUBSCRIPTION_LOCKED,
          });
        }
      }
    });

    it('allows LOCKED tenant read-only GET requests and @AllowDuringLockOrSettlement routes', () => {
      expect(
        statusGuard.canActivate(makeContext(MenusController, 'getFullMenu', 'GET', lockedOwner)),
      ).toBe(true);
      expect(
        statusGuard.canActivate(makeContext(TablesController, 'listTables', 'GET', lockedOwner)),
      ).toBe(true);
      expect(
        statusGuard.canActivate(
          makeContext(TablesController, 'downloadBulkQrPdf', 'GET', lockedOwner),
        ),
      ).toBe(true);
      expect(
        statusGuard.canActivate(
          makeContext(SubscriptionsController, 'changePlan', 'POST', lockedOwner),
        ),
      ).toBe(true);
    });

    it('preserves PENDING_APPROVAL onboarding setup on Menus/Tables while blocking live table transfer/merge', () => {
      expect(
        statusGuard.canActivate(
          makeContext(MenusController, 'createCategory', 'POST', pendingOwner),
        ),
      ).toBe(true);
      expect(
        statusGuard.canActivate(makeContext(TablesController, 'createTable', 'POST', pendingOwner)),
      ).toBe(true);

      for (const handler of ['transferTable', 'mergeTables']) {
        try {
          statusGuard.canActivate(makeContext(TablesController, handler, 'POST', pendingOwner));
          throw new Error(`Expected ForbiddenException for PENDING ${handler}`);
        } catch (err) {
          expect(err).toBeInstanceOf(ForbiddenException);
          expect((err as ForbiddenException).getResponse()).toMatchObject({
            code: ErrorCode.TENANT_NOT_APPROVED,
          });
        }
      }
    });
  });

  describe('PermissionsGuard enforcement on MenusController & TablesController', () => {
    it('requires MENU_READ for menu reads and MENU_WRITE for menu mutations/stock', () => {
      const waiter = { userId: 'u-w', role: StaffRole.WAITER, isSuperAdmin: false };
      const cashier = { userId: 'u-c', role: StaffRole.CASHIER, isSuperAdmin: false };
      const kitchen = { userId: 'u-k', role: StaffRole.KITCHEN, isSuperAdmin: false };

      expect(
        permissionsGuard.canActivate(makeContext(MenusController, 'getFullMenu', 'GET', waiter)),
      ).toBe(true);

      expect(() =>
        permissionsGuard.canActivate(
          makeContext(MenusController, 'createMenuItem', 'POST', waiter),
        ),
      ).toThrow(ForbiddenException);

      expect(() =>
        permissionsGuard.canActivate(
          makeContext(MenusController, 'toggleItemStock', 'PATCH', cashier),
        ),
      ).toThrow(ForbiddenException);

      expect(
        permissionsGuard.canActivate(
          makeContext(MenusController, 'toggleItemStock', 'PATCH', kitchen),
        ),
      ).toBe(true);
    });

    it('requires TABLE_READ, TABLE_WRITE, and TABLE_OPERATIONS on TablesController handlers', () => {
      const waiter = { userId: 'u-w', role: StaffRole.WAITER, isSuperAdmin: false };
      const manager = { userId: 'u-m', role: StaffRole.MANAGER, isSuperAdmin: false };

      expect(
        permissionsGuard.canActivate(makeContext(TablesController, 'listTables', 'GET', waiter)),
      ).toBe(true);

      expect(() =>
        permissionsGuard.canActivate(makeContext(TablesController, 'createTable', 'POST', waiter)),
      ).toThrow(ForbiddenException);

      expect(() =>
        permissionsGuard.canActivate(
          makeContext(TablesController, 'rotateQrToken', 'POST', waiter),
        ),
      ).toThrow(ForbiddenException);

      expect(() =>
        permissionsGuard.canActivate(
          makeContext(TablesController, 'downloadBulkQrPdf', 'GET', waiter),
        ),
      ).toThrow(ForbiddenException);

      expect(
        permissionsGuard.canActivate(
          makeContext(TablesController, 'assignWaiter', 'PATCH', waiter),
        ),
      ).toBe(true);
      expect(
        permissionsGuard.canActivate(
          makeContext(TablesController, 'transferTable', 'POST', waiter),
        ),
      ).toBe(true);
      expect(
        permissionsGuard.canActivate(makeContext(TablesController, 'mergeTables', 'POST', waiter)),
      ).toBe(true);
      expect(
        permissionsGuard.canActivate(makeContext(TablesController, 'createTable', 'POST', manager)),
      ).toBe(true);

      // Confirm explicit metadata matches Permissions constants
      const createTableMeta = reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
        TablesController.prototype.createTable,
        TablesController,
      ]);
      expect(createTableMeta).toEqual([Permissions.TABLE_WRITE]);
    });
  });
});
