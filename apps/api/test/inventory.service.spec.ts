import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { InventoryUnit, StockMovementType, StockTransferStatus } from '@autonex/shared';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { InventoryService } from '../src/modules/inventory/inventory.service';

describe('Inventory & Stock Management Service (Phase 8)', () => {
  let service: InventoryService;

  const mockTenantId = '69af7e31-7e90-46c7-b8a9-78c97e0ebddf';
  const mockOutletA = '299e8892-02c1-4a32-97cb-5caeb46e3b2e'; // Main Branch
  const mockOutletB = '3aaeecd1-38c2-4ace-81b3-8cb3313238fd'; // Station Road
  const mockMembershipId = '388fcdbe-82b1-4dd1-b645-7495780f7994';

  // In-memory mock database state
  let categories: any[] = [];
  let items: any[] = [];
  let outletStocks: any[] = [];
  let movements: any[] = [];
  let transfers: any[] = [];
  let transferItems: any[] = [];
  const outlets: any[] = [
    { id: mockOutletA, tenantId: mockTenantId, name: 'Main Branch', deletedAt: null },
    { id: mockOutletB, tenantId: mockTenantId, name: 'Station Road', deletedAt: null },
  ];

  const resetMockDb = () => {
    categories = [];
    items = [];
    outletStocks = [];
    movements = [];
    transfers = [];
    transferItems = [];
  };

  const mockPrismaService: any = {
    inventoryCategory: {
      findMany: jest.fn(async (args: any) => {
        return categories
          .filter((c) => c.tenantId === args?.where?.tenantId)
          .map((c) => ({
            ...c,
            _count: { items: items.filter((i) => i.categoryId === c.id).length },
          }));
      }),
      findFirst: jest.fn(async (args: any) => {
        return (
          categories.find((c) => {
            if (args.where.id && c.id !== args.where.id) return false;
            if (args.where.tenantId && c.tenantId !== args.where.tenantId) return false;
            if (
              args.where.name?.equals &&
              c.name.toLowerCase() !== args.where.name.equals.toLowerCase()
            )
              return false;
            return true;
          }) || null
        );
      }),
      create: jest.fn(async (args: any) => {
        const cat = {
          id: `cat-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        categories.push(cat);
        return cat;
      }),
      update: jest.fn(async (args: any) => {
        const cat = categories.find((c) => c.id === args.where.id);
        if (!cat) throw new Error('Not found');
        Object.assign(cat, args.data, { updatedAt: new Date() });
        return cat;
      }),
      delete: jest.fn(async (args: any) => {
        categories = categories.filter((c) => c.id !== args.where.id);
        return { id: args.where.id };
      }),
    },
    inventoryItem: {
      findMany: jest.fn(async (args: any) => {
        return items
          .filter((i) => i.tenantId === args?.where?.tenantId)
          .map((i) => ({
            ...i,
            category: categories.find((c) => c.id === i.categoryId) || null,
            outletStocks: outletStocks.filter(
              (s) =>
                s.inventoryItemId === i.id &&
                s.outletId === args.where?.outletStocks?.where?.outletId,
            ),
          }));
      }),
      findFirst: jest.fn(async (args: any) => {
        const item = items.find((i) => {
          if (args.where.id && i.id !== args.where.id) return false;
          if (args.where.tenantId && i.tenantId !== args.where.tenantId) return false;
          if (args.where.sku && i.sku !== args.where.sku) return false;
          return true;
        });
        if (!item) return null;
        return {
          ...item,
          category: categories.find((c) => c.id === item.categoryId) || null,
          outletStocks: outletStocks.filter(
            (s) =>
              s.inventoryItemId === item.id &&
              (!args.include?.outletStocks?.where?.outletId ||
                s.outletId === args.include.outletStocks.where.outletId),
          ),
          movements: movements.filter((m) => m.inventoryItemId === item.id),
        };
      }),
      create: jest.fn(async (args: any) => {
        const item = {
          id: `item-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        items.push(item);
        return item;
      }),
      update: jest.fn(async (args: any) => {
        const item = items.find((i) => i.id === args.where.id);
        if (!item) throw new Error('Not found');
        Object.assign(item, args.data, { updatedAt: new Date() });
        return item;
      }),
      delete: jest.fn(async (args: any) => {
        items = items.filter((i) => i.id !== args.where.id);
        return { id: args.where.id };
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
        return outletStocks
          .filter((s) => s.tenantId === args.where.tenantId && s.outletId === args.where.outletId)
          .map((s) => ({
            ...s,
            inventoryItem: items.find((i) => i.id === s.inventoryItemId),
          }));
      }),
      create: jest.fn(async (args: any) => {
        const stock = {
          id: `stock-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        outletStocks.push(stock);
        return stock;
      }),
      update: jest.fn(async (args: any) => {
        const stock = outletStocks.find((s) => s.id === args.where.id);
        if (!stock) throw new Error('Not found');
        Object.assign(stock, args.data, { updatedAt: new Date() });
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
        movements.push(movement);
        return movement;
      }),
      findMany: jest.fn(async (args: any) => {
        return movements
          .filter((m) => m.tenantId === args.where.tenantId && m.outletId === args.where.outletId)
          .map((m) => ({
            ...m,
            inventoryItem: items.find((i) => i.id === m.inventoryItemId),
            recordedBy: { user: { name: 'Rohan Patel' }, role: 'OWNER' },
          }));
      }),
      count: jest.fn(async (args: any) => {
        return movements.filter(
          (m) => m.tenantId === args.where.tenantId && m.outletId === args.where.outletId,
        ).length;
      }),
      aggregate: jest.fn(async (args: any) => {
        const total = movements
          .filter(
            (m) =>
              m.tenantId === args.where.tenantId &&
              m.outletId === args.where.outletId &&
              m.movementType === args.where.movementType,
          )
          .reduce((sum, m) => sum + m.totalCostPaise, 0);
        return { _sum: { totalCostPaise: total } };
      }),
    },
    stockTransfer: {
      count: jest.fn(async () => transfers.length),
      create: jest.fn(async (args: any) => {
        const transfer = {
          id: `trf-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        transfers.push(transfer);
        return transfer;
      }),
      findFirst: jest.fn(async (args: any) => {
        const t = transfers.find(
          (tr) => tr.id === args.where.id && tr.tenantId === args.where.tenantId,
        );
        if (!t) return null;
        return {
          ...t,
          items: transferItems
            .filter((ti) => ti.transferId === t.id)
            .map((ti) => ({
              ...ti,
              inventoryItem: items.find((i) => i.id === ti.inventoryItemId),
            })),
          sourceOutlet: outlets.find((o) => o.id === t.sourceOutletId),
          targetOutlet: outlets.find((o) => o.id === t.targetOutletId),
        };
      }),
      findMany: jest.fn(async (args: any) => {
        return transfers
          .filter((t) => t.tenantId === args.where.tenantId)
          .map((t) => ({
            ...t,
            sourceOutlet: outlets.find((o) => o.id === t.sourceOutletId),
            targetOutlet: outlets.find((o) => o.id === t.targetOutletId),
            initiatedBy: { user: { name: 'Rohan Patel' } },
            receivedBy: null,
            items: transferItems
              .filter((ti) => ti.transferId === t.id)
              .map((ti) => ({
                ...ti,
                inventoryItem: items.find((i) => i.id === ti.inventoryItemId),
              })),
          }));
      }),
      update: jest.fn(async (args: any) => {
        const t = transfers.find((tr) => tr.id === args.where.id);
        if (!t) throw new Error('Not found');
        Object.assign(t, args.data, { updatedAt: new Date() });
        return t;
      }),
    },
    stockTransferItem: {
      create: jest.fn(async (args: any) => {
        const ti = {
          id: `ti-${Date.now()}-${Math.random()}`,
          ...args.data,
        };
        transferItems.push(ti);
        return ti;
      }),
      update: jest.fn(async (args: any) => {
        const ti = transferItems.find((item) => item.id === args.where.id);
        if (!ti) throw new Error('Not found');
        Object.assign(ti, args.data);
        return ti;
      }),
    },
    outlet: {
      findFirst: jest.fn(async (args: any) => {
        return (
          outlets.find((o) => o.id === args.where.id && o.tenantId === args.where.tenantId) || null
        );
      }),
    },
    $transaction: jest.fn(async (callback: any) => {
      return callback(mockPrismaService);
    }),
  };

  beforeEach(async () => {
    resetMockDb();
    const module: TestingModule = await Test.createTestingModule({
      providers: [InventoryService, { provide: PrismaService, useValue: mockPrismaService }],
    }).compile();

    service = module.get<InventoryService>(InventoryService);
  });

  // ==========================================================================
  // CATEGORY TESTS
  // ==========================================================================

  it('1. Successfully creates an inventory category', async () => {
    const res = await service.createCategory(mockTenantId, {
      name: 'Dairy',
      description: 'Milk, Paneer, Cheese, Butter',
      sortOrder: 1,
    });

    expect(res.name).toBe('Dairy');
    expect(res.tenantId).toBe(mockTenantId);
    expect(categories.length).toBe(1);
  });

  it('2. Prevents duplicate category names within the same tenant', async () => {
    await service.createCategory(mockTenantId, { name: 'Dairy' });

    await expect(service.createCategory(mockTenantId, { name: 'dairy' })).rejects.toThrow(
      ConflictException,
    );
  });

  // ==========================================================================
  // ITEM MASTER & INITIAL OPENING STOCK TESTS
  // ==========================================================================

  it('3. Creates inventory item and records initial opening stock ledger movement', async () => {
    const cat = await service.createCategory(mockTenantId, { name: 'Dairy' });

    const item = await service.createItem(
      mockTenantId,
      mockOutletA,
      {
        name: 'Fresh Malai Paneer',
        categoryId: cat.id,
        sku: 'ING-PAN-01',
        unit: InventoryUnit.GRAM,
        storageUnit: InventoryUnit.KG,
        conversionFactor: 1000,
        defaultCostPaise: 35, // 35 paise per gram (₹350/kg)
        minStockLevel: 2000, // 2 kg minimum
        initialStock: 5000, // 5 kg initial
      },
      mockMembershipId,
    );

    expect(item.name).toBe('Fresh Malai Paneer');
    expect(item.currentStock).toBe(5000);
    expect(item.totalValuePaise).toBe(175000); // 5000 * 35 = ₹1,750

    // Check that OPENING stock movement was created in ledger
    expect(movements.length).toBe(1);
    expect(movements[0].movementType).toBe(StockMovementType.OPENING);
    expect(movements[0].quantityDelta).toBe(5000);
    expect(movements[0].quantityAfter).toBe(5000);
    expect(movements[0].unitCostPaise).toBe(35);
  });

  it('4. Rejects creating item with duplicate SKU within tenant', async () => {
    await service.createItem(mockTenantId, mockOutletA, {
      name: 'Item A',
      sku: 'SKU-001',
      unit: InventoryUnit.PIECES,
    });

    await expect(
      service.createItem(mockTenantId, mockOutletA, {
        name: 'Item B',
        sku: 'SKU-001',
        unit: InventoryUnit.PIECES,
      }),
    ).rejects.toThrow(ConflictException);
  });

  // ==========================================================================
  // STOCK RECEIVING & CONVERSION TESTS
  // ==========================================================================

  it('5. Successfully receives stock with unit conversion (KG -> GRAM) and updates weighted average cost', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Basmati Rice',
      unit: InventoryUnit.GRAM,
      storageUnit: InventoryUnit.KG,
      conversionFactor: 1000,
      defaultCostPaise: 10, // 10 paise per gram (₹100/kg)
      initialStock: 10000, // 10,000g = 10kg at 10 paise = 100,000 paise
    });

    // Receive 15 KG at ₹120/kg (15 * 12,000 paise = 180,000 paise total)
    const result = await service.receiveStock(mockTenantId, mockOutletA, {
      inventoryItemId: item.id,
      quantity: 15,
      unit: InventoryUnit.KG,
      totalCostPaise: 180000,
      referenceNumber: 'INV-SUP-901',
      reason: 'Weekly vendor delivery',
    });

    expect(result.baseQuantityAdded).toBe(15000); // 15kg converted to 15,000g
    expect(result.previousStock).toBe(10000);
    expect(result.newStock).toBe(25000); // 10,000 + 15,000 = 25,000g

    // Weighted average: ((10,000 * 10) + (15,000 * 12)) / 25,000 = (100,000 + 180,000) / 25,000 = 11.2 -> 11 paise/g
    expect(result.newAvgCostPaise).toBe(11);

    // Ledger entry verified
    const lastMovement = movements[movements.length - 1];
    expect(lastMovement.movementType).toBe(StockMovementType.ADDITION);
    expect(lastMovement.quantityDelta).toBe(15000);
    expect(lastMovement.quantityAfter).toBe(25000);
    expect(lastMovement.referenceNumber).toBe('INV-SUP-901');
  });

  it('6. Rejects incompatible unit conversions during stock receive (e.g. LITRE into GRAM item)', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Black Pepper',
      unit: InventoryUnit.GRAM,
    });

    await expect(
      service.receiveStock(mockTenantId, mockOutletA, {
        inventoryItemId: item.id,
        quantity: 5,
        unit: InventoryUnit.LITRE,
        totalCostPaise: 25000,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  // ==========================================================================
  // PHYSICAL STOCK ADJUSTMENT TESTS
  // ==========================================================================

  it('7. Adjusts physical stock count following audit and writes ADJUSTMENT ledger record', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Cooking Oil',
      unit: InventoryUnit.ML,
      storageUnit: InventoryUnit.LITRE,
      defaultCostPaise: 15,
      initialStock: 20000, // 20 Litres
    });

    // Audit finds physical count is 18.5 Litres (18,500 ML) -> delta -1500 ML
    const adjustment = await service.adjustStock(mockTenantId, mockOutletA, {
      inventoryItemId: item.id,
      newPhysicalQuantity: 18500,
      unit: InventoryUnit.ML,
      reason: 'Physical count audit discrepancy',
    });

    expect(adjustment.previousStock).toBe(20000);
    expect(adjustment.newStock).toBe(18500);
    expect(adjustment.quantityDelta).toBe(-1500);

    const lastMovement = movements[movements.length - 1];
    expect(lastMovement.movementType).toBe(StockMovementType.ADJUSTMENT);
    expect(lastMovement.quantityDelta).toBe(-1500);
    expect(lastMovement.quantityAfter).toBe(18500);
  });

  // ==========================================================================
  // WASTAGE & SPOILAGE TESTS
  // ==========================================================================

  it('8. Records wastage and reduces available stock with negative delta', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Tomatoes',
      unit: InventoryUnit.GRAM,
      defaultCostPaise: 4,
      initialStock: 5000, // 5kg
    });

    // 1kg spoiled
    const waste = await service.recordWastage(mockTenantId, mockOutletA, {
      inventoryItemId: item.id,
      wasteQuantity: 1,
      unit: InventoryUnit.KG,
      reason: 'Rotten during monsoon humidity',
    });

    expect(waste.baseQuantityDeducted).toBe(1000);
    expect(waste.remainingStock).toBe(4000);
    expect(waste.wasteValuePaise).toBe(4000); // 1000g * 4 paise = ₹40

    const lastMovement = movements[movements.length - 1];
    expect(lastMovement.movementType).toBe(StockMovementType.WASTAGE);
    expect(lastMovement.quantityDelta).toBe(-1000);
    expect(lastMovement.quantityAfter).toBe(4000);
  });

  it('9. Strictly prevents recording wastage that exceeds current stock', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Paneer',
      unit: InventoryUnit.GRAM,
      initialStock: 500, // only 500g available
    });

    await expect(
      service.recordWastage(mockTenantId, mockOutletA, {
        inventoryItemId: item.id,
        wasteQuantity: 2000, // attempting to waste 2000g
        unit: InventoryUnit.GRAM,
        reason: 'Test excess wastage',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  // ==========================================================================
  // INTER-OUTLET STOCK TRANSFERS
  // ==========================================================================

  it('10. Creates inter-branch stock transfer, deducting from source outlet and logging TRANSFER_OUT', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Special Biryani Masala',
      unit: InventoryUnit.PACKETS,
      defaultCostPaise: 5000,
      initialStock: 20, // 20 packets in Outlet A
    });

    // Transfer 8 packets from Outlet A to Outlet B
    const transfer = await service.createStockTransfer(
      mockTenantId,
      mockOutletA,
      {
        targetOutletId: mockOutletB,
        items: [{ inventoryItemId: item.id, quantity: 8, unit: InventoryUnit.PACKETS }],
        notes: 'Replenishing Station Road weekend rush',
      },
      mockMembershipId,
    );

    expect(transfer.transferNumber).toContain('TRF-');
    expect(transfer.status).toBe(StockTransferStatus.PENDING);

    // Source outlet stock deducted immediately (20 - 8 = 12)
    const sourceStock = outletStocks.find(
      (s) => s.outletId === mockOutletA && s.inventoryItemId === item.id,
    );
    expect(sourceStock.currentQuantity).toBe(12);

    // TRANSFER_OUT movement written
    const lastMovement = movements[movements.length - 1];
    expect(lastMovement.movementType).toBe(StockMovementType.TRANSFER_OUT);
    expect(lastMovement.quantityDelta).toBe(-8);
    expect(lastMovement.quantityAfter).toBe(12);
  });

  it('11. Prevents transfer when source outlet and target outlet are the same', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Salt',
      unit: InventoryUnit.KG,
      initialStock: 10,
    });

    await expect(
      service.createStockTransfer(
        mockTenantId,
        mockOutletA,
        {
          targetOutletId: mockOutletA, // same outlet!
          items: [{ inventoryItemId: item.id, quantity: 2, unit: InventoryUnit.KG }],
        },
        mockMembershipId,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('12. Completes stock transfer at destination outlet, crediting stock and logging TRANSFER_IN', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Basmati Rice',
      unit: InventoryUnit.KG,
      defaultCostPaise: 8000,
      initialStock: 50,
    });

    const transfer = await service.createStockTransfer(
      mockTenantId,
      mockOutletA,
      {
        targetOutletId: mockOutletB,
        items: [{ inventoryItemId: item.id, quantity: 15, unit: InventoryUnit.KG }],
      },
      mockMembershipId,
    );

    // Target outlet B confirms receipt
    const completed = await service.completeStockTransfer(
      mockTenantId,
      mockOutletB,
      transfer.id,
      { notes: 'Checked bags, seal intact' },
      mockMembershipId,
    );

    expect(completed.status).toBe(StockTransferStatus.COMPLETED);

    // Destination outlet stock should now have 15 KG
    const targetStock = outletStocks.find(
      (s) => s.outletId === mockOutletB && s.inventoryItemId === item.id,
    );
    expect(targetStock.currentQuantity).toBe(15);

    // TRANSFER_IN movement written on target outlet
    const lastMovement = movements[movements.length - 1];
    expect(lastMovement.movementType).toBe(StockMovementType.TRANSFER_IN);
    expect(lastMovement.outletId).toBe(mockOutletB);
    expect(lastMovement.quantityDelta).toBe(15);
    expect(lastMovement.quantityAfter).toBe(15);
  });

  it('13. Blocks unauthorized staff from another outlet confirming receipt of a transfer', async () => {
    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Milk',
      unit: InventoryUnit.LITRE,
      initialStock: 30,
    });

    const transfer = await service.createStockTransfer(
      mockTenantId,
      mockOutletA,
      {
        targetOutletId: mockOutletB,
        items: [{ inventoryItemId: item.id, quantity: 10, unit: InventoryUnit.LITRE }],
      },
      mockMembershipId,
    );

    // Outlet A staff attempts to complete it (only Outlet B can confirm receipt!)
    await expect(
      service.completeStockTransfer(mockTenantId, mockOutletA, transfer.id),
    ).rejects.toThrow(ForbiddenException);
  });

  // ==========================================================================
  // DASHBOARD KPI & VALUATION TESTS
  // ==========================================================================

  it('14. Accurately computes dashboard counts, low stock alerts, and total inventory valuation', async () => {
    // Item 1: High stock (10,000g, min 2000g, cost ₹0.20 = 20 paise) => ₹2,000 (200,000 paise)
    await service.createItem(mockTenantId, mockOutletA, {
      name: 'Sugar',
      unit: InventoryUnit.GRAM,
      minStockLevel: 2000,
      defaultCostPaise: 20,
      initialStock: 10000,
    });

    // Item 2: Low stock (1,500g, min 3000g, cost ₹0.50 = 50 paise) => ₹750 (75,000 paise)
    await service.createItem(mockTenantId, mockOutletA, {
      name: 'Cashews',
      unit: InventoryUnit.GRAM,
      minStockLevel: 3000,
      defaultCostPaise: 50,
      initialStock: 1500,
    });

    // Item 3: Out of stock (0g, min 1000g, cost ₹0.10) => ₹0
    await service.createItem(mockTenantId, mockOutletA, {
      name: 'Coriander Seeds',
      unit: InventoryUnit.GRAM,
      minStockLevel: 1000,
      defaultCostPaise: 10,
      initialStock: 0,
    });

    const dashboard = await service.getInventoryDashboard(mockTenantId, mockOutletA);

    expect(dashboard.totalItems).toBe(3);
    expect(dashboard.lowStockItemsCount).toBe(1); // Cashews
    expect(dashboard.outOfStockItemsCount).toBe(1); // Coriander Seeds
    expect(dashboard.totalValuationPaise).toBe(275000); // 200,000 + 75,000 = ₹2,750
  });

  // ==========================================================================
  // TENANT ISOLATION TESTS
  // ==========================================================================

  it('15. Enforces strict tenant isolation: Tenant B cannot access or modify Tenant A inventory', async () => {
    const tenantB = '99999999-9999-4999-8999-999999999999';

    const item = await service.createItem(mockTenantId, mockOutletA, {
      name: 'Exclusive Saffron',
      unit: InventoryUnit.GRAM,
      initialStock: 50,
    });

    // Tenant B attempts to fetch Tenant A item
    await expect(service.getItemById(tenantB, mockOutletA, item.id)).rejects.toThrow(
      NotFoundException,
    );

    // Tenant B attempts to adjust Tenant A item
    await expect(
      service.adjustStock(tenantB, mockOutletA, {
        inventoryItemId: item.id,
        newPhysicalQuantity: 100,
        unit: InventoryUnit.GRAM,
        reason: 'Cross-tenant breach attempt',
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
