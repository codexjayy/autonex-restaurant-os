import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permissions } from '@autonex/permissions';
import { ErrorCode, OrderType, StaffRole, TenantStatus } from '@autonex/shared';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantStatusGuard } from '../src/common/guards/tenant-status.guard';
import {
  CreateCounterOrderDto,
  CreateDirectDeliveryOrderDto,
  HoldTicketDto,
  UpdateDeliveryStatusDto,
} from '../src/modules/ordering/dto/pos-ordering.dto';
import { HoldRecallService } from '../src/modules/ordering/hold-recall.service';
import { OrderingController } from '../src/modules/ordering/ordering.controller';
import { PublicOrderingController } from '../src/modules/ordering/public-ordering.controller';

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

describe('Phase 3 Step 1 — OrderingController RBAC, Permissions, DTO Validation & Tenant/RLS Hardening', () => {
  const reflector = new Reflector();
  const statusGuard = new TenantStatusGuard(reflector);
  const permissionsGuard = new PermissionsGuard(reflector);
  const rolesGuard = new RolesGuard(reflector);
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletAId = '22222222-2222-4222-8222-222222222222';
  const outletBId = '33333333-3333-4333-8333-333333333333';
  const userId = '44444444-4444-4444-8444-444444444444';
  const membershipId = '55555555-5555-4555-8555-555555555555';

  describe('OrderingController Permissions, Roles & LOCKED Tenant Enforcement', () => {
    const lockedCashier = {
      userId,
      tenantId,
      outletId: outletAId,
      membershipId,
      role: StaffRole.CASHIER,
      isSuperAdmin: false,
      tenantStatus: TenantStatus.LOCKED,
    };

    it('enforces @RequirePermissions across all OrderingController handlers while preserving PublicOrderingController', () => {
      const readHandlers = [
        'listFloorSessions',
        'getSessionOrders',
        'listDeliveryOrders',
        'listHeldTickets',
      ] as const;
      const writeHandlers = [
        'openTableSession',
        'rotateJoinCode',
        'approveGuest',
        'revokeGuest',
        'placeStaffOrder',
        'createCounterOrder',
        'createDeliveryOrder',
        'updateDeliveryStatus',
        'holdTicket',
        'recallTicket',
      ] as const;

      for (const h of readHandlers) {
        const meta = reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
          OrderingController.prototype[h],
          OrderingController,
        ]);
        expect(meta).toEqual([Permissions.ORDER_READ]);
      }

      for (const h of writeHandlers) {
        const meta = reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
          OrderingController.prototype[h],
          OrderingController,
        ]);
        expect(meta).toEqual([Permissions.ORDER_CREATE]);
      }

      const publicMeta = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
        PublicOrderingController.prototype.placeOrder,
        PublicOrderingController,
      ]);
      expect(publicMeta).toBe(true);
    });

    it('enforces role boundaries: KITCHEN reads session orders only; WAITER cannot place counter/delivery', () => {
      const kitchen = { userId, role: StaffRole.KITCHEN, isSuperAdmin: false };
      const waiter = { userId, role: StaffRole.WAITER, isSuperAdmin: false };
      const cashier = { userId, role: StaffRole.CASHIER, isSuperAdmin: false };

      // KITCHEN allowed ORDER_READ on getSessionOrders, blocked from ORDER_CREATE on placeStaffOrder
      expect(
        permissionsGuard.canActivate(
          makeContext(OrderingController, 'getSessionOrders', 'GET', kitchen),
        ),
      ).toBe(true);
      expect(() =>
        permissionsGuard.canActivate(
          makeContext(OrderingController, 'placeStaffOrder', 'POST', kitchen),
        ),
      ).toThrow(ForbiddenException);

      // WAITER allowed placeStaffOrder, blocked by RolesGuard on createCounterOrder & createDeliveryOrder
      expect(
        permissionsGuard.canActivate(
          makeContext(OrderingController, 'placeStaffOrder', 'POST', waiter),
        ),
      ).toBe(true);
      expect(() =>
        rolesGuard.canActivate(
          makeContext(OrderingController, 'createCounterOrder', 'POST', waiter),
        ),
      ).toThrow(ForbiddenException);
      expect(() =>
        rolesGuard.canActivate(
          makeContext(OrderingController, 'createDeliveryOrder', 'POST', waiter),
        ),
      ).toThrow(ForbiddenException);

      // CASHIER allowed counter & delivery
      expect(
        permissionsGuard.canActivate(
          makeContext(OrderingController, 'createCounterOrder', 'POST', cashier),
        ),
      ).toBe(true);
      expect(
        rolesGuard.canActivate(
          makeContext(OrderingController, 'createCounterOrder', 'POST', cashier),
        ),
      ).toBe(true);
    });

    it('blocks LOCKED tenant mutations on ordering endpoints while permitting GET reads', () => {
      const blockedWriteTargets: Array<[string, string]> = [
        ['openTableSession', 'POST'],
        ['placeStaffOrder', 'POST'],
        ['createCounterOrder', 'POST'],
        ['createDeliveryOrder', 'POST'],
        ['updateDeliveryStatus', 'PATCH'],
        ['holdTicket', 'POST'],
        ['recallTicket', 'POST'],
      ];

      for (const [handler, method] of blockedWriteTargets) {
        try {
          statusGuard.canActivate(makeContext(OrderingController, handler, method, lockedCashier));
          throw new Error(`Expected SUBSCRIPTION_LOCKED for LOCKED ${handler}`);
        } catch (err) {
          expect(err).toBeInstanceOf(ForbiddenException);
          expect((err as ForbiddenException).getResponse()).toMatchObject({
            code: ErrorCode.SUBSCRIPTION_LOCKED,
          });
        }
      }

      for (const readHandler of ['listFloorSessions', 'listDeliveryOrders', 'listHeldTickets']) {
        expect(
          statusGuard.canActivate(
            makeContext(OrderingController, readHandler, 'GET', lockedCashier),
          ),
        ).toBe(true);
      }
    });
  });

  describe('DTO Validation & Client outletId Bypass Prevention', () => {
    it('rejects cross-outlet dto.outletId spoofing and uses trusted ctx.outletId when omitted', async () => {
      const counterService = { createCounterOrder: jest.fn(async (arg) => arg) };
      const deliveryService = {
        createDeliveryOrder: jest.fn(async (arg) => arg),
        updateDeliveryStatus: jest.fn(async (arg) => arg),
        listDeliveryOrders: jest.fn(async () => []),
      };
      const holdService = {
        holdTicket: jest.fn(async (arg) => arg),
        listHeldTickets: jest.fn(async () => []),
        recallTicket: jest.fn(async () => ({})),
      };

      const controller = new OrderingController(
        {} as any,
        counterService as any,
        deliveryService as any,
        holdService as any,
      );

      const cashierPrincipal = {
        userId,
        tenantId,
        outletId: outletAId,
        membershipId,
        role: StaffRole.CASHIER,
        isSuperAdmin: false,
        tenantStatus: TenantStatus.ACTIVE,
      };

      expect(() =>
        controller.createCounterOrder(cashierPrincipal, {
          outletId: outletBId,
          items: [{ menuItemId: '66666666-6666-4666-8666-666666666666', quantity: 1 }],
        }),
      ).toThrow(ForbiddenException);

      expect(() =>
        controller.createDeliveryOrder(cashierPrincipal, {
          outletId: outletBId,
          customerName: 'Aarav',
          customerPhone: '9876543210',
          deliveryAddress: '123 CG Road, Ahmedabad',
          items: [{ menuItemId: '66666666-6666-4666-8666-666666666666', quantity: 1 }],
        }),
      ).toThrow(ForbiddenException);

      expect(() =>
        controller.holdTicket(cashierPrincipal, {
          outletId: outletBId,
          holdReason: 'Customer stepped out',
          ticketSnapshot: { items: [] },
        }),
      ).toThrow(ForbiddenException);

      // Omitting outletId derives outletAId from authenticated JWT context cleanly
      await controller.holdTicket(cashierPrincipal, {
        holdReason: 'Customer stepped out',
        ticketSnapshot: { items: [] },
      });
      expect(holdService.holdTicket).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId,
          actorUserId: userId,
          dto: expect.objectContaining({ outletId: outletAId }),
        }),
      );
    });

    it('rejects malformed payloads, bad UUIDs, non-whitelisted fields, and invalid quantities via ValidationPipe', async () => {
      await expect(
        validationPipe.transform(
          {
            items: [{ menuItemId: 'not-a-uuid', quantity: 0 }],
            maliciousField: true,
          },
          { type: 'body', metatype: CreateCounterOrderDto },
        ),
      ).rejects.toThrow();

      await expect(
        validationPipe.transform(
          {
            customerName: 'X',
            customerPhone: 'bad-phone',
            deliveryAddress: '12',
            items: [{ menuItemId: '66666666-6666-4666-8666-666666666666', quantity: 2 }],
          },
          { type: 'body', metatype: CreateDirectDeliveryOrderDto },
        ),
      ).rejects.toThrow();

      await expect(
        validationPipe.transform(
          { deliveryStatus: 'INVALID_STATUS' },
          { type: 'body', metatype: UpdateDeliveryStatusDto },
        ),
      ).rejects.toThrow();

      await expect(
        validationPipe.transform(
          { holdReason: 'a', ticketSnapshot: 'not-an-object' },
          { type: 'body', metatype: HoldTicketDto },
        ),
      ).rejects.toThrow();
    });
  });

  describe('HoldRecallService Tenant Transaction & Outlet Isolation', () => {
    it('executes inside runInTenantTx, records actorUserId, blocks cross-outlet recall & double-recall', async () => {
      const heldId = '77777777-7777-4777-8777-777777777777';
      const txMock = {
        restaurantTable: { findFirst: jest.fn().mockResolvedValue(null) },
        auditLog: {
          create: jest.fn(async ({ data }) => ({
            id: heldId,
            createdAt: new Date(),
            ...data,
          })),
          findFirst: jest.fn(),
          update: jest.fn(async () => ({})),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn(async (fn) => fn(txMock)),
      } as any;

      const service = new HoldRecallService(prismaMock);

      // Cross-outlet tableId rejected
      await expect(
        service.holdTicket({
          tenantId,
          staffMembershipId: membershipId,
          actorUserId: userId,
          actorRole: StaffRole.WAITER,
          dto: {
            outletId: outletAId,
            orderType: OrderType.DINE_IN as never,
            tableId: '88888888-8888-4888-8888-888888888888',
            holdReason: 'Waiting for family',
            ticketSnapshot: {},
          },
        }),
      ).rejects.toThrow(NotFoundException);

      // Hold without tableId stores actorUserId cleanly
      await service.holdTicket({
        tenantId,
        staffMembershipId: membershipId,
        actorUserId: userId,
        actorRole: StaffRole.WAITER,
        dto: {
          outletId: outletAId,
          orderType: OrderType.DINE_IN as never,
          holdReason: 'Waiting for family',
          ticketSnapshot: { items: [] },
        },
      });
      expect(txMock.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorUserId: userId,
            actorRole: StaffRole.WAITER,
          }),
        }),
      );

      // Recall from wrong outlet is rejected with NotFoundException
      txMock.auditLog.findFirst.mockResolvedValueOnce({
        id: heldId,
        afterJson: { outletId: outletBId, isRecalled: false, ticketSnapshot: {} },
      });
      await expect(service.recallTicket(tenantId, outletAId, heldId)).rejects.toThrow(
        NotFoundException,
      );

      // Double-recall is rejected with ConflictException
      txMock.auditLog.findFirst.mockResolvedValueOnce({
        id: heldId,
        afterJson: { outletId: outletAId, isRecalled: true, ticketSnapshot: {} },
      });
      await expect(service.recallTicket(tenantId, outletAId, heldId)).rejects.toThrow(
        ConflictException,
      );
    });
  });
});
