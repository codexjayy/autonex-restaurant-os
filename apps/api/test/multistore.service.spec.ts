import {
  FranchiseModel,
  FranchiseSettlementStatus,
  IndentStatus,
  OutletType,
  ProductionBatchStatus,
} from '@autonex/shared';
import { CentralKitchenService } from '../src/modules/multistore/central-kitchen.service';
import { FranchiseService } from '../src/modules/multistore/franchise.service';
import { MultistoreCatalogService } from '../src/modules/multistore/multistore-catalog.service';

describe('Phase 6: Multi-Store, Central Kitchen & Franchise Management', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const principal = {
    userId: 'user-owner-1',
    role: 'OWNER',
    tenantId,
    outletId: 'outlet-store-1',
    membershipId: 'mem-1',
  } as any;

  // ==========================================================================
  // CENTRAL KITCHEN SERVICE
  // ==========================================================================
  describe('CentralKitchenService', () => {
    it('creates replenishment indent with sequential number and estimated total cost in integer paise', async () => {
      const ckOutlet = {
        id: 'ck-outlet-1',
        name: 'Central Commissary',
        outletType: OutletType.CENTRAL_KITCHEN,
      };
      const reqOutlet = { id: 'store-outlet-1', name: 'Indiranagar Store' };
      const invItem = { id: 'inv-gravy-1', name: 'Makhani Gravy Base', defaultCostPaise: 25000 };

      const txMock = {
        outlet: {
          findFirst: jest.fn().mockImplementation((args) => {
            if (args.where.id === 'ck-outlet-1') return ckOutlet;
            if (args.where.id === 'store-outlet-1') return reqOutlet;
            return null;
          }),
        },
        centralKitchenIndent: {
          count: jest.fn().mockResolvedValue(4),
          create: jest.fn().mockImplementation((args) => ({
            id: 'indent-1',
            ...args.data,
            requestingOutlet: reqOutlet,
            centralKitchenOutlet: ckOutlet,
            items: [
              {
                id: 'item-1',
                inventoryItemId: 'inv-gravy-1',
                requestedQuantity: 20,
                approvedQuantity: 20,
                unitCostPaise: 25000,
                inventoryItem: invItem,
              },
            ],
          })),
        },
        inventoryItem: {
          findFirst: jest.fn().mockResolvedValue(invItem),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation((cb) => cb(txMock)),
      } as any;

      const service = new CentralKitchenService(prismaMock);

      const result = await service.createIndent(principal, {
        requestingOutletId: 'store-outlet-1',
        centralKitchenOutletId: 'ck-outlet-1',
        requestedDeliveryDate: '2026-11-26',
        notes: 'Urgent weekend batch',
        items: [{ inventoryItemId: 'inv-gravy-1', requestedQuantity: 20, unitCostPaise: 25000 }],
      });

      expect(result.indentNumber).toMatch(/^IND-\d{6}-0005$/);
      // 20 kg * 25,000 paise = 500,000 paise (₹5,000)
      expect(result.totalEstimatedCostPaise).toBe(500000);
      expect(result.status).toBe(IndentStatus.SUBMITTED);
    });

    it('processes RECEIVED indent by crediting receiving store stock and logging stock movement audit', async () => {
      const existingIndent = {
        id: 'indent-1',
        tenantId,
        indentNumber: 'IND-202611-0001',
        requestingOutletId: 'store-outlet-1',
        centralKitchenOutletId: 'ck-outlet-1',
        status: IndentStatus.DISPATCHED,
        items: [
          {
            id: 'it-1',
            inventoryItemId: 'inv-gravy-1',
            requestedQuantity: 20,
            approvedQuantity: 20,
            dispatchedQuantity: 20,
            receivedQuantity: 19.5, // 0.5kg transit loss
            unitCostPaise: 25000,
          },
        ],
      };

      let stockUpdated = false;
      let movementLogged = false;

      const txMock = {
        centralKitchenIndent: {
          findFirst: jest.fn().mockResolvedValue(existingIndent),
          update: jest.fn().mockImplementation((args) => ({
            ...existingIndent,
            ...args.data,
            requestingOutlet: { id: 'store-outlet-1', name: 'Store 1' },
            centralKitchenOutlet: { id: 'ck-outlet-1', name: 'CK' },
            totalEstimatedCostPaise: BigInt(500000),
          })),
        },
        centralKitchenIndentItem: {
          findMany: jest.fn().mockResolvedValue(existingIndent.items),
          update: jest.fn().mockResolvedValue({}),
        },
        outletStock: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'stock-1',
            currentQuantity: 10,
          }),
          update: jest.fn().mockImplementation((args) => {
            stockUpdated = true;
            return args.data;
          }),
        },
        stockMovement: {
          create: jest.fn().mockImplementation((args) => {
            movementLogged = true;
            return args.data;
          }),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation((cb) => cb(txMock)),
      } as any;

      const service = new CentralKitchenService(prismaMock);
      const res = await service.updateIndentStatus(principal, 'indent-1', {
        status: IndentStatus.RECEIVED,
      });

      expect(stockUpdated).toBe(true);
      expect(movementLogged).toBe(true);
      expect(res.status).toBe(IndentStatus.RECEIVED);
    });

    it('creates and completes commissary production batch, crediting yielded stock', async () => {
      let batchStockCredited = false;
      let productionMovementLogged = false;

      const existingBatch = {
        id: 'batch-1',
        tenantId,
        outletId: 'ck-outlet-1',
        batchNumber: 'BATCH-202611-0001',
        producedInventoryItemId: 'inv-gravy-1',
        targetQuantity: 50,
        actualYield: 49.2,
        totalCostPaise: 1250000,
        status: ProductionBatchStatus.IN_PROGRESS,
        completedAt: null,
      };

      const txMock = {
        productionBatch: {
          findFirst: jest.fn().mockResolvedValue(existingBatch),
          update: jest.fn().mockImplementation((args) => ({
            ...existingBatch,
            ...args.data,
            producedInventoryItem: { id: 'inv-gravy-1', name: 'Gravy Base' },
            recipe: null,
            outlet: { id: 'ck-outlet-1', name: 'CK' },
          })),
        },
        outletStock: {
          findFirst: jest.fn().mockResolvedValue({ id: 'stock-ck-1', currentQuantity: 0 }),
          update: jest.fn().mockImplementation(() => {
            batchStockCredited = true;
          }),
        },
        stockMovement: {
          create: jest.fn().mockImplementation(() => {
            productionMovementLogged = true;
          }),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation((cb) => cb(txMock)),
      } as any;

      const service = new CentralKitchenService(prismaMock);
      const updated = await service.updateProductionBatch(principal, 'batch-1', {
        status: ProductionBatchStatus.COMPLETED,
        actualYield: 49.2,
        qcNotes: 'Passed sensory and temperature check (84C)',
      });

      expect(batchStockCredited).toBe(true);
      expect(productionMovementLogged).toBe(true);
      expect(updated.status).toBe(ProductionBatchStatus.COMPLETED);
    });
  });

  // ==========================================================================
  // FRANCHISE SERVICE
  // ==========================================================================
  describe('FranchiseService', () => {
    it('generates franchise royalty settlement from paid bills with integer paise precision', async () => {
      const franchiseOutlet = {
        id: 'frn-outlet-1',
        name: 'HSR Layout Franchise',
        franchiseModel: FranchiseModel.FOFO,
        royaltyFeeBps: 500, // 5%
        marketingFeeBps: 200, // 2%
      };

      // 2 bills: subtotal ₹4,00,000 and ₹1,00,000 (total ₹5,00,000 net)
      const mockBills = [
        { totalPaise: 42000000, subtotalPaise: 40000000, discountPaise: 0 },
        { totalPaise: 10500000, subtotalPaise: 10000000, discountPaise: 0 },
      ];

      const txMock = {
        outlet: {
          findFirst: jest.fn().mockResolvedValue(franchiseOutlet),
        },
        bill: {
          findMany: jest.fn().mockResolvedValue(mockBills),
        },
        franchiseSettlement: {
          count: jest.fn().mockResolvedValue(1),
          create: jest.fn().mockImplementation((args) => ({
            id: 'settlement-1',
            ...args.data,
            outlet: franchiseOutlet,
          })),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation((cb) => cb(txMock)),
      } as any;

      const service = new FranchiseService(prismaMock);

      const res = await service.generateSettlement(principal, {
        outletId: 'frn-outlet-1',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        techFeePaise: 300000, // ₹3,000 tech fee
      });

      expect(res.settlementNumber).toMatch(/^FRN-\d{6}-0002$/);
      // Net sales = 50,000,000 paise (₹5,00,000)
      expect(res.netSalesPaise).toBe(50000000);
      // Royalty 5% = 2,500,000 paise (₹25,000)
      expect(res.royaltyFeePaise).toBe(2500000);
      // Marketing 2% = 1,000,000 paise (₹10,000)
      expect(res.marketingFeePaise).toBe(1000000);
      expect(res.techFeePaise).toBe(300000);
      // Total payable = 25,000 + 10,000 + 3,000 = ₹38,000 (3,800,000 paise)
      expect(res.totalPayablePaise).toBe(3800000);
      expect(res.balancePaise).toBe(3800000);
      expect(res.status).toBe(FranchiseSettlementStatus.INVOICED);
    });

    it('records franchise payment and transitions status to PAID when balance reaches zero', async () => {
      const settlement = {
        id: 'settlement-1',
        settlementNumber: 'FRN-202611-0001',
        totalPayablePaise: 3800000,
        paidPaise: 1800000,
        balancePaise: 2000000,
        status: FranchiseSettlementStatus.INVOICED,
        grossSalesPaise: BigInt(52500000),
        netSalesPaise: BigInt(50000000),
      };

      const txMock = {
        franchiseSettlement: {
          findFirst: jest.fn().mockResolvedValue(settlement),
          update: jest.fn().mockImplementation((args) => ({
            ...settlement,
            ...args.data,
            outlet: { id: 'frn-outlet-1', name: 'HSR' },
          })),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation((cb) => cb(txMock)),
      } as any;

      const service = new FranchiseService(prismaMock);
      const paidRes = await service.recordPayment(principal, 'settlement-1', {
        amountPaidPaise: 2000000, // Complete remaining balance
        paymentReference: 'UPI-REF-998877',
      });

      expect(paidRes.paidPaise).toBe(3800000);
      expect(paidRes.balancePaise).toBe(0);
      expect(paidRes.status).toBe(FranchiseSettlementStatus.PAID);
    });
  });

  // ==========================================================================
  // MULTISTORE CATALOG SERVICE
  // ==========================================================================
  describe('MultistoreCatalogService', () => {
    it('upserts outlet-specific menu item price override and resolves effective price', async () => {
      const menuItem = { id: 'item-biryani-1', name: 'Chicken Biryani', basePricePaise: 28000 };
      const outlet = { id: 'outlet-airport-1', name: 'Airport Express Kiosk' };

      const txMock = {
        outlet: { findFirst: jest.fn().mockResolvedValue(outlet) },
        menuItem: { findFirst: jest.fn().mockResolvedValue(menuItem) },
        outletMenuOverride: {
          upsert: jest.fn().mockImplementation((args) => ({
            id: 'ov-1',
            ...args.create,
            menuItem,
            outlet,
          })),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation((cb) => cb(txMock)),
      } as any;

      const service = new MultistoreCatalogService(prismaMock);
      const result = await service.upsertMenuOverride(principal, {
        outletId: 'outlet-airport-1',
        menuItemId: 'item-biryani-1',
        pricePaise: 33000, // ₹330 markup at airport
        isAvailable: true,
      });

      expect(result.effectivePricePaise).toBe(33000);
      expect(result.isAvailable).toBe(true);
    });
  });
});
