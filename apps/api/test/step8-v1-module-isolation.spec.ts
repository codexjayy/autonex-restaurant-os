import 'reflect-metadata';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { AppModule } from '../src/app.module';
import { MenusService } from '../src/modules/menus/menus.service';
import type { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';

describe('Step 8 — Out-of-Scope Backend Modules Removal & V1 Isolation', () => {
  it('registers all required V1 modules and excludes all 8 removed out-of-scope modules', () => {
    type ModuleCtor = new (...args: never[]) => unknown;
    const rawImports = (Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule) ?? []) as Array<
      ModuleCtor | { module?: ModuleCtor } | undefined
    >;
    const importedNames = rawImports
      .map((entry) => {
        if (typeof entry === 'function') return entry.name;
        if (entry && typeof entry === 'object' && typeof entry.module === 'function') {
          return entry.module.name;
        }
        return '';
      })
      .filter(Boolean);

    const requiredV1Modules = [
      'HealthModule',
      'AuthModule',
      'TenancyModule',
      'AdminModule',
      'SubscriptionsModule',
      'MenusModule',
      'TablesModule',
      'OrderingModule',
      'SessionsModule',
      'KitchenModule',
      'BillingModule',
      'PaymentsModule',
      'CustomersModule',
      'ReportsModule',
      'OfflineSyncModule',
    ];

    for (const mod of requiredV1Modules) {
      expect(importedNames).toContain(mod);
    }

    const removedModules = [
      'DrawerModule',
      'InventoryModule',
      'RecipesModule',
      'ReservationsModule',
      'MultistoreModule',
      'PrintersModule',
      'ChannelsModule',
      'CommunicationModule',
      'ServiceRequestsModule',
    ];

    for (const mod of removedModules) {
      expect(importedNames).not.toContain(mod);
    }
  });

  it('preserves menu item and modifier option stock toggling without InventoryModule or Recipe delegates', async () => {
    const emittedEvents: unknown[] = [];
    const auditLogs: unknown[] = [];

    const tx = {
      menuItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'item-1',
          outletId: 'outlet-1',
          name: 'Paneer Tikka',
          inStock: true,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'item-1',
          outletId: 'outlet-1',
          name: 'Paneer Tikka',
          inStock: false,
        }),
      },
      modifierOption: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'opt-1',
          name: 'Extra Cheese',
          inStock: true,
          modifierGroup: { menuItemId: 'item-1' },
        }),
        update: jest.fn().mockResolvedValue({
          id: 'opt-1',
          name: 'Extra Cheese',
          inStock: false,
        }),
      },
      auditLog: {
        create: jest.fn().mockImplementation(async ({ data }) => {
          auditLogs.push(data);
          return { id: `audit-${auditLogs.length}` };
        }),
      },
      inventoryItem: {
        findMany: jest.fn(() => {
          throw new Error('MenusService must not access inventoryItem');
        }),
      },
      outletStock: {
        findMany: jest.fn(() => {
          throw new Error('MenusService must not access outletStock');
        }),
      },
      recipe: {
        findMany: jest.fn(() => {
          throw new Error('MenusService must not access recipe');
        }),
      },
    };

    const prismaMock = {
      runInTenantTx: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    };
    const tenantContextMock = {
      get: jest.fn().mockReturnValue({ ipAddress: '127.0.0.1' }),
    };
    const realtimeEventsMock = {
      emit: jest.fn((event: unknown) => emittedEvents.push(event)),
    };

    const service = new MenusService(
      prismaMock as never,
      tenantContextMock as never,
      realtimeEventsMock as never,
    );

    const kitchenPrincipal = {
      userId: 'user-kitchen-1',
      tenantId: 'tenant-1',
      outletId: 'outlet-1',
      role: 'KITCHEN',
      membershipId: 'mem-1',
      permissions: ['MENU_WRITE'],
    } as unknown as AuthenticatedPrincipal;

    const updatedItem = await service.toggleItemStock(kitchenPrincipal, 'item-1', false);
    expect(updatedItem.inStock).toBe(false);

    const updatedOpt = await service.toggleModifierOptionStock(kitchenPrincipal, 'opt-1', false);
    expect(updatedOpt.inStock).toBe(false);

    expect(auditLogs).toHaveLength(2);
    expect(emittedEvents).toHaveLength(2);
    expect(tx.inventoryItem.findMany).not.toHaveBeenCalled();
    expect(tx.outletStock.findMany).not.toHaveBeenCalled();
    expect(tx.recipe.findMany).not.toHaveBeenCalled();
  });
});
