import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { InventoryUnit, StockMovementType, StockDeductionStatus } from '@autonex/shared';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RecipesService } from '../src/modules/recipes/recipes.service';

describe('Recipes & Food Costing Service (Phase 9)', () => {
  let service: RecipesService;

  const mockTenantId = '69af7e31-7e90-46c7-b8a9-78c97e0ebddf';
  const otherTenantId = '77bf7e31-7e90-46c7-b8a9-78c97e0ebaaa';
  const mockOutletA = '299e8892-02c1-4a32-97cb-5caeb46e3b2e';
  const mockMembershipId = '388fcdbe-82b1-4dd1-b645-7495780f7994';

  // In-memory mock database state
  let recipes: any[] = [];
  let recipeItems: any[] = [];
  let recipeHistories: any[] = [];
  let menuItems: any[] = [];
  let inventoryItems: any[] = [];
  let outletStocks: any[] = [];
  let stockMovements: any[] = [];
  let orders: any[] = [];
  let orderStockDeductions: any[] = [];
  const outlets: any[] = [
    { id: mockOutletA, tenantId: mockTenantId, name: 'Main Branch', deletedAt: null },
  ];

  const resetMockDb = () => {
    recipes = [];
    recipeItems = [];
    recipeHistories = [];
    menuItems = [
      {
        id: 'menu-item-paneer-butter-masala',
        tenantId: mockTenantId,
        outletId: mockOutletA,
        name: 'Paneer Butter Masala',
        basePricePaise: 35000, // ₹350.00
        category: { id: 'cat-curries', name: 'Curries' },
        deletedAt: null,
        isActive: true,
      },
      {
        id: 'menu-item-dal-makhani',
        tenantId: mockTenantId,
        outletId: mockOutletA,
        name: 'Dal Makhani',
        basePricePaise: 28000, // ₹280.00
        category: { id: 'cat-curries', name: 'Curries' },
        deletedAt: null,
        isActive: true,
      },
      {
        id: 'menu-item-foreign',
        tenantId: otherTenantId,
        outletId: 'other-outlet',
        name: 'Foreign Dish',
        basePricePaise: 50000,
        category: { id: 'cat-foreign', name: 'Foreign' },
        deletedAt: null,
        isActive: true,
      },
    ];
    inventoryItems = [
      {
        id: 'inv-paneer',
        tenantId: mockTenantId,
        name: 'Fresh Malai Paneer',
        sku: 'PAN-01',
        unit: InventoryUnit.KG,
        costPricePaise: 38000, // ₹380 per kg
        defaultCostPaise: 38000,
        isActive: true,
      },
      {
        id: 'inv-butter',
        tenantId: mockTenantId,
        name: 'Amul Butter',
        sku: 'BUT-01',
        unit: InventoryUnit.GRAM,
        costPricePaise: 55, // ₹0.55 per gram = ₹550/kg
        defaultCostPaise: 55,
        isActive: true,
      },
      {
        id: 'inv-cream',
        tenantId: mockTenantId,
        name: 'Fresh Dairy Cream',
        sku: 'CRM-01',
        unit: InventoryUnit.ML,
        costPricePaise: 30, // ₹0.30 per ml
        defaultCostPaise: 30,
        isActive: true,
      },
      {
        id: 'inv-tomatoes',
        tenantId: mockTenantId,
        name: 'Hybrid Tomatoes',
        sku: 'TOM-01',
        unit: InventoryUnit.KG,
        costPricePaise: 3500, // ₹35 per kg
        defaultCostPaise: 3500,
        isActive: true,
      },
      {
        id: 'inv-foreign',
        tenantId: otherTenantId,
        name: 'Foreign Spice',
        sku: 'FOR-01',
        unit: InventoryUnit.GRAM,
        costPricePaise: 100,
        defaultCostPaise: 100,
        isActive: true,
      },
    ];
    outletStocks = [
      {
        id: 'stock-paneer',
        tenantId: mockTenantId,
        outletId: mockOutletA,
        inventoryItemId: 'inv-paneer',
        currentQuantity: 10.0, // 10 kg
        avgCostPaise: 38000, // ₹380 per kg
      },
      {
        id: 'stock-butter',
        tenantId: mockTenantId,
        outletId: mockOutletA,
        inventoryItemId: 'inv-butter',
        currentQuantity: 5000, // 5000 grams
        avgCostPaise: 55, // ₹0.55 per g
      },
      {
        id: 'stock-cream',
        tenantId: mockTenantId,
        outletId: mockOutletA,
        inventoryItemId: 'inv-cream',
        currentQuantity: 2000, // 2000 ml
        avgCostPaise: 30,
      },
      {
        id: 'stock-tomatoes',
        tenantId: mockTenantId,
        outletId: mockOutletA,
        inventoryItemId: 'inv-tomatoes',
        currentQuantity: 25.0, // 25 kg
        avgCostPaise: 3500, // ₹35/kg
      },
    ];
    stockMovements = [];
    orders = [];
    orderStockDeductions = [];
  };

  const mockPrismaService: any = {
    $executeRaw: jest.fn(async () => 1),
    $transaction: jest.fn(async (cb: any) => cb(mockPrismaService)),
    outlet: {
      findFirst: jest.fn(async (args: any) => {
        return (
          outlets.find((o) => o.id === args.where.id && o.tenantId === args.where.tenantId) || null
        );
      }),
    },
    menuItem: {
      findFirst: jest.fn(async (args: any) => {
        return (
          menuItems.find((m) => {
            if (args.where.id && m.id !== args.where.id) return false;
            if (args.where.tenantId && m.tenantId !== args.where.tenantId) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return menuItems.filter((m) => m.tenantId === args.where.tenantId);
      }),
      count: jest.fn(async (args: any) => {
        return menuItems.filter((m) => {
          if (m.tenantId !== args.where.tenantId) return false;
          if (args.where.outletId && m.outletId !== args.where.outletId) return false;
          if (args.where.isActive !== undefined && m.isActive !== args.where.isActive) return false;
          return true;
        }).length;
      }),
    },
    inventoryItem: {
      findFirst: jest.fn(async (args: any) => {
        return (
          inventoryItems.find((i) => {
            if (args.where.id && i.id !== args.where.id) return false;
            if (args.where.tenantId && i.tenantId !== args.where.tenantId) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return inventoryItems.filter((i) => {
          if (args.where.tenantId && i.tenantId !== args.where.tenantId) return false;
          if (args.where.id?.in && !args.where.id.in.includes(i.id)) return false;
          return true;
        });
      }),
    },
    outletStock: {
      findUnique: jest.fn(async (args: any) => {
        const query = args.where.outletId_inventoryItemId;
        if (query) {
          return (
            outletStocks.find(
              (s) => s.outletId === query.outletId && s.inventoryItemId === query.inventoryItemId,
            ) || null
          );
        }
        return outletStocks.find((s) => s.id === args.where.id) || null;
      }),
      findMany: jest.fn(async (args: any) => {
        return outletStocks.filter(
          (s) => s.tenantId === args.where.tenantId && s.outletId === args.where.outletId,
        );
      }),
      update: jest.fn(async (args: any) => {
        const stock = outletStocks.find((s) => s.id === args.where.id);
        if (!stock) throw new Error('Stock not found');
        if (args.data.currentQuantity?.increment !== undefined) {
          stock.currentQuantity += args.data.currentQuantity.increment;
        } else if (args.data.currentQuantity?.decrement !== undefined) {
          stock.currentQuantity -= args.data.currentQuantity.decrement;
        } else if (typeof args.data.currentQuantity === 'number') {
          stock.currentQuantity = args.data.currentQuantity;
        }
        return stock;
      }),
      create: jest.fn(async (args: any) => {
        const stock = { id: `stock-${Date.now()}-${Math.random()}`, ...args.data };
        outletStocks.push(stock);
        return stock;
      }),
    },
    stockMovement: {
      create: jest.fn(async (args: any) => {
        const movement = {
          id: `mov-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
        };
        stockMovements.push(movement);
        return movement;
      }),
    },
    recipe: {
      findFirst: jest.fn(async (args: any) => {
        const r = recipes.find((rec) => {
          if (args.where.id && rec.id !== args.where.id) return false;
          if (args.where.tenantId && rec.tenantId !== args.where.tenantId) return false;
          if (args.where.menuItemId && rec.menuItemId !== args.where.menuItemId) return false;
          if (args.where.isSubRecipe !== undefined && rec.isSubRecipe !== args.where.isSubRecipe)
            return false;
          return true;
        });
        if (!r) return null;
        return {
          ...r,
          menuItem: menuItems.find((m) => m.id === r.menuItemId) || null,
          items: recipeItems
            .filter((ri) => ri.recipeId === r.id)
            .map((ri) => ({
              ...ri,
              inventoryItem: inventoryItems.find((ii) => ii.id === ri.inventoryItemId) || null,
              subRecipe: recipes.find((sub) => sub.id === ri.subRecipeId) || null,
            })),
        };
      }),
      findUnique: jest.fn(async (args: any) => {
        const r = recipes.find((rec) => rec.id === args.where.id);
        if (!r) return null;
        return {
          ...r,
          menuItem: menuItems.find((m) => m.id === r.menuItemId) || null,
          items: recipeItems
            .filter((ri) => ri.recipeId === r.id)
            .map((ri) => ({
              ...ri,
              inventoryItem: inventoryItems.find((ii) => ii.id === ri.inventoryItemId) || null,
              subRecipe: recipes.find((sub) => sub.id === ri.subRecipeId) || null,
            })),
        };
      }),
      findMany: jest.fn(async (args: any) => {
        return recipes
          .filter((rec) => {
            if (rec.tenantId !== args.where.tenantId) return false;
            if (args.where.isSubRecipe !== undefined && rec.isSubRecipe !== args.where.isSubRecipe)
              return false;
            if (args.where.isActive !== undefined && rec.isActive !== args.where.isActive)
              return false;
            return true;
          })
          .map((r) => ({
            ...r,
            menuItem: menuItems.find((m) => m.id === r.menuItemId) || null,
            items: recipeItems
              .filter((ri) => ri.recipeId === r.id)
              .map((ri) => ({
                ...ri,
                inventoryItem: inventoryItems.find((ii) => ii.id === ri.inventoryItemId) || null,
                subRecipe: recipes.find((sub) => sub.id === ri.subRecipeId) || null,
              })),
          }));
      }),
      create: jest.fn(async (args: any) => {
        const id = `recipe-${Date.now()}-${Math.random()}`;
        const createdRecipe = {
          id,
          tenantId: args.data.tenantId,
          outletId: args.data.outletId || null,
          menuItemId: args.data.menuItemId || null,
          name: args.data.name,
          description: args.data.description || null,
          yieldServings: args.data.yieldServings || 1,
          servingSize: args.data.servingSize || null,
          prepInstructions: args.data.prepInstructions || null,
          isSubRecipe: args.data.isSubRecipe || false,
          isActive: args.data.isActive !== undefined ? args.data.isActive : true,
          version: args.data.version || 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        recipes.push(createdRecipe);

        if (args.data.items?.create) {
          for (const itemData of args.data.items.create) {
            recipeItems.push({
              id: `ri-${Date.now()}-${Math.random()}`,
              tenantId: args.data.tenantId,
              recipeId: id,
              inventoryItemId: itemData.inventoryItemId || null,
              subRecipeId: itemData.subRecipeId || null,
              quantity: itemData.quantity,
              unit: itemData.unit,
              wastePercentage: itemData.wastePercentage || 0,
              sortOrder: itemData.sortOrder || 0,
            });
          }
        }

        return {
          ...createdRecipe,
          menuItem: menuItems.find((m) => m.id === createdRecipe.menuItemId) || null,
          items: recipeItems
            .filter((ri) => ri.recipeId === id)
            .map((ri) => ({
              ...ri,
              inventoryItem: inventoryItems.find((ii) => ii.id === ri.inventoryItemId) || null,
              subRecipe: recipes.find((sub) => sub.id === ri.subRecipeId) || null,
            })),
        };
      }),
      update: jest.fn(async (args: any) => {
        const r = recipes.find((rec) => rec.id === args.where.id);
        if (!r) throw new Error('Recipe not found');
        Object.assign(r, args.data, { updatedAt: new Date() });
        return {
          ...r,
          menuItem: menuItems.find((m) => m.id === r.menuItemId) || null,
          items: recipeItems
            .filter((ri) => ri.recipeId === r.id)
            .map((ri) => ({
              ...ri,
              inventoryItem: inventoryItems.find((ii) => ii.id === ri.inventoryItemId) || null,
              subRecipe: recipes.find((sub) => sub.id === ri.subRecipeId) || null,
            })),
        };
      }),
      delete: jest.fn(async (args: any) => {
        recipes = recipes.filter((r) => r.id !== args.where.id);
        recipeItems = recipeItems.filter((ri) => ri.recipeId !== args.where.id);
        return { id: args.where.id };
      }),
    },
    recipeItem: {
      deleteMany: jest.fn(async (args: any) => {
        recipeItems = recipeItems.filter((ri) => ri.recipeId !== args.where.recipeId);
        return { count: 1 };
      }),
      createMany: jest.fn(async (args: any) => {
        for (const item of args.data) {
          recipeItems.push({
            id: `ri-${Date.now()}-${Math.random()}`,
            ...item,
          });
        }
        return { count: args.data.length };
      }),
    },
    recipeHistory: {
      create: jest.fn(async (args: any) => {
        const hist = {
          id: `hist-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
        };
        recipeHistories.push(hist);
        return hist;
      }),
      findMany: jest.fn(async (args: any) => {
        return recipeHistories
          .filter((h) => h.recipeId === args.where.recipeId && h.tenantId === args.where.tenantId)
          .sort((a, b) => b.version - a.version)
          .map((h) => ({
            ...h,
            changedByMembership: {
              user: { name: 'Rohan Patel', email: 'owner@autonex.com' },
            },
          }));
      }),
    },
    order: {
      findFirst: jest.fn(async (args: any) => {
        const o = orders.find((ord) => {
          if (args.where.id && ord.id !== args.where.id) return false;
          if (args.where.tenantId && ord.tenantId !== args.where.tenantId) return false;
          if (args.where.outletId && ord.outletId !== args.where.outletId) return false;
          return true;
        });
        if (!o) return null;
        return {
          ...o,
          items: (o.items || []).map((oi: any) => {
            const m = menuItems.find((mi) => mi.id === oi.menuItemId);
            const r = recipes.find((rec) => rec.menuItemId === oi.menuItemId);
            return {
              ...oi,
              menuItem: m
                ? {
                    ...m,
                    recipe: r
                      ? {
                          ...r,
                          items: recipeItems
                            .filter((ri) => ri.recipeId === r.id)
                            .map((ri) => ({
                              ...ri,
                              inventoryItem:
                                inventoryItems.find((ii) => ii.id === ri.inventoryItemId) || null,
                              subRecipe: recipes.find((sub) => sub.id === ri.subRecipeId) || null,
                            })),
                        }
                      : null,
                  }
                : null,
            };
          }),
          stockDeduction: orderStockDeductions.find((d) => d.orderId === o.id) || null,
        };
      }),
    },
    orderStockDeduction: {
      findUnique: jest.fn(async (args: any) => {
        const d = orderStockDeductions.find((ded) => ded.orderId === args.where.orderId);
        if (!d) return null;
        return {
          ...d,
          order: orders.find((o) => o.id === d.orderId) || null,
        };
      }),
      create: jest.fn(async (args: any) => {
        const deduction = {
          id: `osd-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        orderStockDeductions.push(deduction);
        return deduction;
      }),
      upsert: jest.fn(async (args: any) => {
        let deduction = orderStockDeductions.find((d) => d.orderId === args.where.orderId);
        if (deduction) {
          Object.assign(deduction, args.update, { updatedAt: new Date() });
          return deduction;
        }
        deduction = {
          id: `osd-${Date.now()}-${Math.random()}`,
          ...args.create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        orderStockDeductions.push(deduction);
        return deduction;
      }),
      update: jest.fn(async (args: any) => {
        const deduction = orderStockDeductions.find((d) => d.id === args.where.id);
        if (!deduction) throw new Error('Deduction not found');
        Object.assign(deduction, args.data, { updatedAt: new Date() });
        return deduction;
      }),
    },
  };

  beforeEach(async () => {
    resetMockDb();
    const module: TestingModule = await Test.createTestingModule({
      providers: [RecipesService, { provide: PrismaService, useValue: mockPrismaService }],
    }).compile();

    service = module.get<RecipesService>(RecipesService);
  });

  // ==========================================================================
  // 1. RECIPE CREATION & INGREDIENT COSTING
  // ==========================================================================
  describe('Recipe Creation & Ingredient Costing', () => {
    it('1. Successfully creates a recipe for a menu item with multiple ingredients', async () => {
      const res = await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Paneer Butter Masala Standard',
          menuItemId: 'menu-item-paneer-butter-masala',
          yieldServings: 1,
          servingSize: '1 Handi (350g)',
          prepInstructions: 'Slow cook tomato gravy with butter and fresh paneer cubes.',
          items: [
            {
              inventoryItemId: 'inv-paneer',
              quantity: 200,
              unit: InventoryUnit.GRAM, // Base unit is KG, conversion applies!
              wastePercentage: 5, // 5% trimming waste
            },
            {
              inventoryItemId: 'inv-butter',
              quantity: 50,
              unit: InventoryUnit.GRAM,
              wastePercentage: 0,
            },
            {
              inventoryItemId: 'inv-cream',
              quantity: 30,
              unit: InventoryUnit.ML,
              wastePercentage: 0,
            },
          ],
        },
        mockMembershipId,
      );

      expect(res).toBeDefined();
      expect(res.name).toBe('Paneer Butter Masala Standard');
      expect(res.version).toBe(1);
      expect(res.items.length).toBe(3);
      expect(res.isSubRecipe).toBe(false);

      // Verify that version 1 history snapshot was recorded
      expect(recipeHistories.length).toBe(1);
      expect(recipeHistories[0].recipeId).toBe(res.id);
      expect(recipeHistories[0].version).toBe(1);
    });

    it('2. Prevents creating a duplicate recipe for the same menu item', async () => {
      // First creation
      await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Paneer Butter Masala Standard',
          menuItemId: 'menu-item-paneer-butter-masala',
          yieldServings: 1,
          items: [
            {
              inventoryItemId: 'inv-paneer',
              quantity: 200,
              unit: InventoryUnit.GRAM,
            },
          ],
        },
        mockMembershipId,
      );

      // Attempt second creation for same menu item
      await expect(
        service.createRecipe(
          mockTenantId,
          mockOutletA,
          {
            name: 'Another Paneer Recipe',
            menuItemId: 'menu-item-paneer-butter-masala',
            yieldServings: 1,
            items: [
              {
                inventoryItemId: 'inv-paneer',
                quantity: 200,
                unit: InventoryUnit.GRAM,
              },
            ],
          },
          mockMembershipId,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('3. Rejects recipe creation with foreign/unauthorized tenant menu item or ingredient', async () => {
      // Foreign menu item
      await expect(
        service.createRecipe(
          mockTenantId,
          mockOutletA,
          {
            name: 'Hacked Recipe',
            menuItemId: 'menu-item-foreign',
            yieldServings: 1,
            items: [{ inventoryItemId: 'inv-paneer', quantity: 100, unit: InventoryUnit.GRAM }],
          },
          mockMembershipId,
        ),
      ).rejects.toThrow(NotFoundException);

      // Foreign ingredient item
      await expect(
        service.createRecipe(
          mockTenantId,
          mockOutletA,
          {
            name: 'Hacked Recipe',
            menuItemId: 'menu-item-dal-makhani',
            yieldServings: 1,
            items: [{ inventoryItemId: 'inv-foreign', quantity: 10, unit: InventoryUnit.GRAM }],
          },
          mockMembershipId,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ==========================================================================
  // 2. SUB-RECIPES & CIRCULAR DEPENDENCY CHECKS
  // ==========================================================================
  describe('Sub-Recipes (Prep Batches) & Circular Checks', () => {
    it('4. Successfully creates a sub-recipe (Tomato Makhani Gravy batch)', async () => {
      const gravy = await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Makhani Gravy Base 5L Batch',
          isSubRecipe: true,
          menuItemId: undefined,
          yieldServings: 5,
          servingSize: '1 Litre base batch',
          items: [
            {
              inventoryItemId: 'inv-tomatoes',
              quantity: 6, // 6 kg
              unit: InventoryUnit.KG,
              wastePercentage: 10, // 10% pulp waste
            },
            {
              inventoryItemId: 'inv-butter',
              quantity: 500, // 500 g
              unit: InventoryUnit.GRAM,
              wastePercentage: 0,
            },
          ],
        },
        mockMembershipId,
      );

      expect(gravy.isSubRecipe).toBe(true);
      expect(gravy.menuItemId).toBeNull();
      expect(gravy.items.length).toBe(2);
    });

    it('5. Allows parent recipe to use sub-recipe and computes nested cost accurately', async () => {
      // Create sub-recipe: 5L Gravy Batch
      const gravy = await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Makhani Gravy Base',
          isSubRecipe: true,
          yieldServings: 5,
          items: [
            {
              inventoryItemId: 'inv-tomatoes',
              quantity: 6,
              unit: InventoryUnit.KG,
              wastePercentage: 10,
            },
            {
              inventoryItemId: 'inv-butter',
              quantity: 500,
              unit: InventoryUnit.GRAM,
              wastePercentage: 0,
            },
          ],
        },
        mockMembershipId,
      );

      // Now create parent recipe using 250 ML of this gravy
      const dish = await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Dal Makhani with Gravy Base',
          menuItemId: 'menu-item-dal-makhani',
          yieldServings: 1,
          servingSize: '1 Portion',
          items: [
            {
              subRecipeId: gravy.id,
              quantity: 250,
              unit: InventoryUnit.ML,
              wastePercentage: 0,
            },
            {
              inventoryItemId: 'inv-butter',
              quantity: 30,
              unit: InventoryUnit.GRAM,
              wastePercentage: 0,
            },
          ],
        },
        mockMembershipId,
      );

      expect(dish.items.length).toBe(2);

      // Verify detailed cost breakdown
      const detailed = await service.getRecipeById(mockTenantId, mockOutletA, dish.id);
      expect(detailed.totalRecipeCostPaise).toBeGreaterThan(0);
      expect(detailed.costPerServingPaise).toBeGreaterThan(0);
      expect(detailed.grossProfitPaise).toBe(28000 - detailed.costPerServingPaise);
    });

    it('6. Rejects circular dependencies between sub-recipes', async () => {
      const subA = await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Sub-Recipe A',
          isSubRecipe: true,
          yieldServings: 1,
          items: [{ inventoryItemId: 'inv-butter', quantity: 100, unit: InventoryUnit.GRAM }],
        },
        mockMembershipId,
      );

      // Attempt to link subA to itself
      await expect(
        service.updateRecipe(
          mockTenantId,
          mockOutletA,
          subA.id,
          {
            items: [{ subRecipeId: subA.id, quantity: 1, unit: InventoryUnit.KG }],
          },
          mockMembershipId,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ==========================================================================
  // 3. RECIPE UPDATE & VERSION HISTORY
  // ==========================================================================
  describe('Recipe Versioning & History', () => {
    it('7. Updating recipe items increments version number and saves historical snapshot', async () => {
      const created = await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Paneer Butter Masala',
          menuItemId: 'menu-item-paneer-butter-masala',
          yieldServings: 1,
          items: [{ inventoryItemId: 'inv-paneer', quantity: 200, unit: InventoryUnit.GRAM }],
        },
        mockMembershipId,
      );
      expect(created.version).toBe(1);

      // Update recipe with extra butter
      const updated = await service.updateRecipe(
        mockTenantId,
        mockOutletA,
        created.id,
        {
          items: [
            { inventoryItemId: 'inv-paneer', quantity: 200, unit: InventoryUnit.GRAM },
            { inventoryItemId: 'inv-butter', quantity: 50, unit: InventoryUnit.GRAM },
          ],
          changeReason: 'Added butter garnish as per chef review',
        },
        mockMembershipId,
      );

      expect(updated.version).toBe(2);
      expect(updated.items.length).toBe(2);

      // Verify history logs
      const history = await service.getRecipeHistory(mockTenantId, created.id);
      expect(history.length).toBe(2);
      expect(history[0].version).toBe(2);
      expect(history[0].reason).toContain('Added butter garnish');
      expect(history[1].version).toBe(1);
    });

    it('8. Toggling recipe active state preserves version if items do not change', async () => {
      const created = await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Paneer Butter Masala',
          menuItemId: 'menu-item-paneer-butter-masala',
          yieldServings: 1,
          items: [{ inventoryItemId: 'inv-paneer', quantity: 200, unit: InventoryUnit.GRAM }],
        },
        mockMembershipId,
      );

      const updated = await service.updateRecipe(
        mockTenantId,
        mockOutletA,
        created.id,
        {
          isActive: false,
        },
        mockMembershipId,
      );

      expect(updated.isActive).toBe(false);
      expect(updated.version).toBe(1); // Not incremented because items didn't change
    });
  });

  // ==========================================================================
  // 4. ORDER CONSUMPTION PREVIEW & CONTROLLED STOCK DEDUCTION
  // ==========================================================================
  describe('Order Consumption Preview & Controlled Stock Deduction', () => {
    beforeEach(async () => {
      // Create recipe for Paneer Butter Masala (200g paneer, 50g butter)
      await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Paneer Butter Masala Recipe',
          menuItemId: 'menu-item-paneer-butter-masala',
          yieldServings: 1,
          items: [
            {
              inventoryItemId: 'inv-paneer',
              quantity: 200,
              unit: InventoryUnit.GRAM,
              wastePercentage: 0,
            },
            {
              inventoryItemId: 'inv-butter',
              quantity: 50,
              unit: InventoryUnit.GRAM,
              wastePercentage: 0,
            },
          ],
        },
        mockMembershipId,
      );

      // Mock an order with 2 portions of Paneer Butter Masala
      orders.push({
        id: 'order-101',
        orderNumber: 'ORD-101',
        tenantId: mockTenantId,
        outletId: mockOutletA,
        status: 'COMPLETED',
        createdAt: new Date(),
        items: [
          {
            id: 'oi-1',
            menuItemId: 'menu-item-paneer-butter-masala',
            quantity: 2,
            menuItem: { id: 'menu-item-paneer-butter-masala', name: 'Paneer Butter Masala' },
          },
        ],
      });
    });

    it('9. Correctly previews order ingredient consumption and stock availability', async () => {
      const preview = await service.previewOrderConsumption(mockTenantId, mockOutletA, 'order-101');

      expect(preview.orderId).toBe('order-101');
      expect(preview.items.length).toBe(2);

      // For 2 portions of Paneer: 2 * 200g = 400g = 0.4 kg
      const paneerPreview = preview.items.find((i) => i.inventoryItemId === 'inv-paneer');
      expect(paneerPreview).toBeDefined();
      expect(paneerPreview?.requiredQuantity).toBe(0.4);
      expect(paneerPreview?.currentStock).toBe(10.0);
      expect(paneerPreview?.isSufficientStock).toBe(true);

      // For 2 portions of Butter: 2 * 50g = 100g
      const butterPreview = preview.items.find((i) => i.inventoryItemId === 'inv-butter');
      expect(butterPreview).toBeDefined();
      expect(butterPreview?.requiredQuantity).toBe(100);
      expect(butterPreview?.currentStock).toBe(5000);
      expect(butterPreview?.isSufficientStock).toBe(true);
    });

    it('10. Deducts inventory stock accurately with CONSUMPTION ledger movements', async () => {
      const initialPaneerStock = outletStocks.find(
        (s) => s.inventoryItemId === 'inv-paneer',
      )?.currentQuantity;
      const initialButterStock = outletStocks.find(
        (s) => s.inventoryItemId === 'inv-butter',
      )?.currentQuantity;

      const result = await service.deductOrderStock(
        mockTenantId,
        mockOutletA,
        'order-101',
        mockMembershipId,
      );

      expect(result.status).toBe(StockDeductionStatus.DEDUCTED);
      expect(result.itemCount).toBe(2);

      // Verify outlet stocks decremented
      const updatedPaneerStock = outletStocks.find(
        (s) => s.inventoryItemId === 'inv-paneer',
      )?.currentQuantity;
      const updatedButterStock = outletStocks.find(
        (s) => s.inventoryItemId === 'inv-butter',
      )?.currentQuantity;

      expect(updatedPaneerStock).toBeCloseTo(initialPaneerStock - 0.4);
      expect(updatedButterStock).toBeCloseTo(initialButterStock - 100);

      // Verify stock movement ledger records created
      expect(stockMovements.length).toBe(2);
      expect(stockMovements[0].movementType).toBe(StockMovementType.CONSUMPTION);
      expect(stockMovements[0].referenceNumber).toBe('order-101');
    });

    it('11. Idempotency: Rejects duplicate stock deduction on the same order', async () => {
      // First deduction
      await service.deductOrderStock(mockTenantId, mockOutletA, 'order-101', mockMembershipId);

      // Second deduction attempt
      await expect(
        service.deductOrderStock(mockTenantId, mockOutletA, 'order-101', mockMembershipId),
      ).rejects.toThrow(ConflictException);
    });

    it('12. Reverses stock deduction upon order cancellation with ADDITION movements', async () => {
      // First deduct
      await service.deductOrderStock(mockTenantId, mockOutletA, 'order-101', mockMembershipId);

      const stockBeforeReversal = outletStocks.find(
        (s) => s.inventoryItemId === 'inv-paneer',
      )?.currentQuantity;

      // Now reverse
      const reversal = await service.reverseOrderStockDeduction(
        mockTenantId,
        mockOutletA,
        'order-101',
        'Customer cancelled order after food prep error',
        mockMembershipId,
      );

      expect(reversal.status).toBe(StockDeductionStatus.REVERSED);

      // Verify stock restored
      const stockAfterReversal = outletStocks.find(
        (s) => s.inventoryItemId === 'inv-paneer',
      )?.currentQuantity;
      expect(stockAfterReversal).toBeCloseTo(stockBeforeReversal + 0.4);

      // Verify reversal ADDITION movements
      const additionMovements = stockMovements.filter(
        (m) => m.movementType === StockMovementType.ADDITION,
      );
      expect(additionMovements.length).toBe(2);
      expect(additionMovements[0].reason).toContain('Customer cancelled order');
    });

    it('13. Rejects stock reversal if order was never deducted or already reversed', async () => {
      // Order not deducted yet
      await expect(
        service.reverseOrderStockDeduction(
          mockTenantId,
          mockOutletA,
          'order-101',
          'Test',
          mockMembershipId,
        ),
      ).rejects.toThrow(BadRequestException);

      // Deduct then reverse once
      await service.deductOrderStock(mockTenantId, mockOutletA, 'order-101', mockMembershipId);
      await service.reverseOrderStockDeduction(
        mockTenantId,
        mockOutletA,
        'order-101',
        'Test',
        mockMembershipId,
      );

      // Second reversal attempt
      await expect(
        service.reverseOrderStockDeduction(
          mockTenantId,
          mockOutletA,
          'order-101',
          'Duplicate reversal',
          mockMembershipId,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ==========================================================================
  // 5. DASHBOARD METRICS & FOOD COST ANALYTICS
  // ==========================================================================
  describe('Dashboard Metrics & Food Cost Analytics', () => {
    it('14. Computes comprehensive recipe dashboard metrics and identifies low margin dishes', async () => {
      // Create high-margin recipe (Paneer Butter Masala: Cost ~₹100, Selling ₹350 -> Food Cost ~28.5%, Margin ~71.5%)
      await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Paneer Butter Masala',
          menuItemId: 'menu-item-paneer-butter-masala',
          yieldServings: 1,
          items: [
            { inventoryItemId: 'inv-paneer', quantity: 200, unit: InventoryUnit.GRAM },
            { inventoryItemId: 'inv-butter', quantity: 50, unit: InventoryUnit.GRAM },
          ],
        },
        mockMembershipId,
      );

      // Create low-margin recipe (Dal Makhani: Cost ₹220, Selling ₹280 -> Food Cost ~78.5%, Margin ~21.5% - Low margin warning!)
      await service.createRecipe(
        mockTenantId,
        mockOutletA,
        {
          name: 'Expensive Dal Makhani',
          menuItemId: 'menu-item-dal-makhani',
          yieldServings: 1,
          items: [
            { inventoryItemId: 'inv-butter', quantity: 400, unit: InventoryUnit.GRAM }, // 400g * 0.55 = ₹220
          ],
        },
        mockMembershipId,
      );

      const overview = await service.getDashboardOverview(mockTenantId, mockOutletA);

      expect(overview.totalRecipes).toBe(2);
      expect(overview.averageFoodCostPercentage).toBeGreaterThan(0);
      expect(overview.highestCostRecipes.length).toBeGreaterThan(0);
      expect(overview.lowMarginRecipes.length).toBe(1);
      expect(overview.lowMarginRecipes[0].menuItemName).toBe('Dal Makhani');
      expect(overview.lowMarginRecipes[0].grossMarginPercentage).toBeLessThan(65);
    });
  });
});
