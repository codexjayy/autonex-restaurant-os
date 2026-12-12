import { UnauthorizedException } from '@nestjs/common';
import { ManagerApprovalAction, StaffRole } from '@autonex/shared';
import { ManagerApprovalService } from '../src/modules/auth/manager-approval.service';
import { FoodWasteService } from '../src/modules/kitchen/food-waste.service';
import { hashSecret } from '../src/common/security/crypto.util';

describe('Phase 1 Core POS — Manager Approval, Role Discount Limits & Food Waste Engine', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const managerMembershipId = '44444444-4444-4444-8444-444444444444';
  const staffMembershipId = '55555555-5555-4555-8555-555555555555';

  describe('ManagerApprovalService & Role Discount Ceilings', () => {
    it('authorizes sensitive action with valid manager PIN and returns approval record', async () => {
      const pin = '1234';
      const pinHash = await hashSecret(pin);

      const mockManagerMembership = {
        id: managerMembershipId,
        role: StaffRole.MANAGER,
        status: 'ACTIVE',
        staffPinHash: pinHash,
        user: { name: 'Vikram Manager' },
      };

      const prismaMock = {
        runAsSystemAdmin: jest.fn().mockImplementation((cb) =>
          cb({
            membership: {
              findMany: jest.fn().mockResolvedValue([mockManagerMembership]),
            },
            managerApproval: {
              create: jest.fn().mockResolvedValue({
                id: 'appr-101',
                actionType: ManagerApprovalAction.DISCOUNT_OVERRIDE,
                authorizedByMembershipId: managerMembershipId,
                createdAt: new Date(),
              }),
            },
          }),
        ),
      } as any;

      const service = new ManagerApprovalService(prismaMock);

      const result = await service.authorizeAction({
        tenantId,
        outletId,
        actionType: ManagerApprovalAction.DISCOUNT_OVERRIDE,
        managerPin: pin,
        reason: 'VIP guest table discount 25%',
        requestedByMembershipId: staffMembershipId,
      });

      expect(result.approvalId).toBe('appr-101');
      expect(result.authorizedByRole).toBe(StaffRole.MANAGER);
      expect(result.authorizedByStaffName).toBe('Vikram Manager');
    });

    it('rejects authorization when incorrect PIN is supplied', async () => {
      const correctPinHash = await hashSecret('9999');
      const mockManagerMembership = {
        id: managerMembershipId,
        role: StaffRole.MANAGER,
        status: 'ACTIVE',
        staffPinHash: correctPinHash,
        user: { name: 'Vikram Manager' },
      };

      const prismaMock = {
        runAsSystemAdmin: jest.fn().mockImplementation((cb) =>
          cb({
            membership: {
              findMany: jest.fn().mockResolvedValue([mockManagerMembership]),
            },
          }),
        ),
      } as any;

      const service = new ManagerApprovalService(prismaMock);

      await expect(
        service.authorizeAction({
          tenantId,
          outletId,
          actionType: ManagerApprovalAction.VOID_AFTER_KOT,
          managerPin: '0000', // Incorrect PIN
          reason: 'Item burnt in tandoor',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('enforces discount ceiling: Cashier <= 5%, Manager <= 20%, Owner unlimited', async () => {
      const prismaMock = {
        outletSettings: {
          findUnique: jest.fn().mockResolvedValue({
            maxCashierDiscountPercent: 5,
            maxManagerDiscountPercent: 20,
          }),
        },
      } as any;

      const service = new ManagerApprovalService(prismaMock);

      // Cashier asking for 5% -> allowed without PIN
      const res1 = await service.enforceDiscountLimit({
        tenantId,
        outletId,
        actorRole: StaffRole.CASHIER,
        discountPercent: 5,
      });
      expect(res1.allowed).toBe(true);
      expect(res1.requiresManagerApproval).toBe(false);

      // Cashier asking for 10% without PIN -> throws ForbiddenException
      await expect(
        service.enforceDiscountLimit({
          tenantId,
          outletId,
          actorRole: StaffRole.CASHIER,
          discountPercent: 10,
        }),
      ).rejects.toThrow();

      // Manager asking for 15% -> allowed without PIN
      const res3 = await service.enforceDiscountLimit({
        tenantId,
        outletId,
        actorRole: StaffRole.MANAGER,
        discountPercent: 15,
      });
      expect(res3.allowed).toBe(true);
      expect(res3.requiresManagerApproval).toBe(false);

      // Owner asking for 50% -> allowed unlimited
      const res5 = await service.enforceDiscountLimit({
        tenantId,
        outletId,
        actorRole: StaffRole.OWNER,
        discountPercent: 50,
      });
      expect(res5.allowed).toBe(true);
      expect(res5.requiresManagerApproval).toBe(false);
    });
  });

  describe('FoodWasteService', () => {
    it('records kitchen food waste log with waste cost in integer paise and audit log', async () => {
      const createdWaste = {
        id: 'waste-log-1',
        tenantId,
        outletId,
        menuItemId: 'item-curry-1',
        orderItemId: null,
        quantity: 2,
        reason: 'Overcooked gravies batch spoiled',
        wasteCostPaise: 45000, // ₹450
        loggedByMembershipId: staffMembershipId,
        managerApprovalId: null,
        createdAt: new Date(),
        loggedBy: { user: { name: 'Chef Suresh' } },
      };

      const prismaMock: any = {
        menuItem: {
          findFirst: jest.fn().mockResolvedValue({ id: 'item-curry-1' }),
        },
        foodWasteLog: {
          create: jest.fn().mockResolvedValue(createdWaste),
        },
        auditLog: {
          create: jest.fn().mockResolvedValue({ id: 'audit-waste-1' }),
        },
      };
      prismaMock.runInTenantTx = jest.fn(async (fn: (tx: any) => Promise<any>) => fn(prismaMock));

      const service = new FoodWasteService(prismaMock, {} as any);

      const result = await service.logWaste({
        tenantId,
        outletId,
        userId: 'user-chef-1',
        role: StaffRole.KITCHEN,
        staffMembershipId,
        dto: {
          menuItemId: 'item-curry-1',
          quantity: 2,
          reason: 'Overcooked gravies batch spoiled',
          wasteCostPaise: 45000,
        },
      });

      expect(result.id).toBe('waste-log-1');
      expect(result.quantity).toBe(2);
      expect(result.wasteCostPaise).toBe(45000);
      expect(result.loggedByStaffName).toBe('Chef Suresh');
      expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'FOOD_WASTE_LOGGED',
            entityType: 'FoodWasteLog',
          }),
        }),
      );
    });
  });
});
