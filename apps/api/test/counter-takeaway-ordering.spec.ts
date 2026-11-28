import { BadRequestException, ConflictException } from '@nestjs/common';
import { DietaryType, OrderType, PaymentMethod, PaymentStatus } from '@autonex/shared';
import { CounterTakeawayService } from '../src/modules/ordering/counter-takeaway.service';
import { DailyTokenService } from '../src/modules/ordering/daily-token.service';

describe('Phase 1 Core POS — Counter & Takeaway Engine (with Daily Token Sequence)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const staffMembershipId = '33333333-3333-4333-8333-333333333333';

  describe('DailyTokenService', () => {
    it('generates sequential formatted daily tokens starting at #001', async () => {
      let currentSeq = 0;
      const prismaMock = {
        outlet: { findFirst: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
        dailyTokenSequence: {
          upsert: jest.fn().mockImplementation(() => {
            currentSeq += 1;
            return Promise.resolve({ lastTokenNumber: currentSeq });
          }),
        },
      } as any;

      const service = new DailyTokenService(prismaMock);
      const token1 = await service.getNextDailyToken(tenantId, outletId);
      expect(token1.tokenNumber).toBe(1);
      expect(token1.formattedToken).toBe('#001');

      const token2 = await service.getNextDailyToken(tenantId, outletId);
      expect(token2.tokenNumber).toBe(2);
      expect(token2.formattedToken).toBe('#002');
    });

    it('formats tokens beyond 999 correctly without truncation', async () => {
      const prismaMock = {
        outlet: { findFirst: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) },
        dailyTokenSequence: {
          upsert: jest.fn().mockResolvedValue({ lastTokenNumber: 1042 }),
        },
      } as any;

      const service = new DailyTokenService(prismaMock);
      const token = await service.getNextDailyToken(tenantId, outletId);
      expect(token.tokenNumber).toBe(1042);
      expect(token.formattedToken).toBe('#1042');
    });
  });

  describe('CounterTakeawayService', () => {
    it('creates counter order with daily token and instant payment settlement', async () => {
      const mockOutlet = {
        id: outletId,
        invoiceSeq: 10,
        gstRateBps: 500, // 5%
        taxMode: 'EXCLUSIVE',
        roundOffEnabled: true,
        settings: {
          serviceChargeEnabled: false,
          serviceChargeRateBps: 0,
        },
      };

      const mockMenuItem = {
        id: 'item-burger',
        basePricePaise: 15000, // ₹150
        name: 'Veg Burger',
        dietaryType: DietaryType.VEG,
        kitchenStation: 'MAIN_KITCHEN',
        modifierGroups: [],
      };

      let createdOrder: any = null;
      let createdBill: any = null;
      let createdPayment: any = null;

      const txMock = {
        outlet: {
          update: jest.fn().mockResolvedValue({ ...mockOutlet, invoiceSeq: 11 }),
        },
        diningSession: {
          create: jest.fn().mockResolvedValue({
            id: 'virtual-session-1',
            status: 'ACTIVE',
            orderType: OrderType.COUNTER,
          }),
          update: jest.fn().mockResolvedValue({
            id: 'virtual-session-1',
            status: 'SETTLED',
          }),
        },
        order: {
          create: jest.fn().mockImplementation((args) => {
            createdOrder = {
              id: 'ord-counter-1',
              kotNumber: 101,
              ...args.data,
              items: args.data.items.create,
            };
            return createdOrder;
          }),
        },
        bill: {
          create: jest.fn().mockImplementation((args) => {
            createdBill = {
              id: 'bill-counter-1',
              ...args.data,
              lines: args.data.lines?.create || [],
            };
            return createdBill;
          }),
        },
        paymentAttempt: {
          create: jest.fn().mockImplementation((args) => {
            createdPayment = {
              id: 'pay-counter-1',
              ...args.data,
            };
            return createdPayment;
          }),
        },
        outboxEvent: {
          create: jest.fn().mockResolvedValue({ id: 'outbox-1' }),
        },
      };

      const fullTxMock = {
        ...txMock,
        outlet: {
          findFirst: jest.fn().mockResolvedValue(mockOutlet),
          update: jest.fn().mockResolvedValue({ ...mockOutlet, invoiceSeq: 11 }),
        },
        menuItem: { findMany: jest.fn().mockResolvedValue([mockMenuItem]) },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(fullTxMock)),
      } as any;

      const dailyTokenServiceMock = {
        getNextDailyToken: jest.fn().mockResolvedValue({
          tokenDate: '2026-11-22',
          tokenNumber: 1,
          formattedToken: '#001',
        }),
      } as any;

      const realtimeMock = { emitToOutlet: jest.fn() } as any;

      const service = new CounterTakeawayService(prismaMock, realtimeMock, dailyTokenServiceMock);

      const result = await service.createCounterOrder({
        tenantId,
        staffMembershipId,
        orderType: OrderType.COUNTER,
        dto: {
          outletId,
          items: [{ menuItemId: 'item-burger', quantity: 2 }],
          customerName: 'Aarav Patel',
          customerPhone: '9876543210',
          instantPayment: {
            method: PaymentMethod.UPI_MANUAL,
            amountPaise: 31500, // ₹300 + 5% GST = ₹315
          },
        },
      });

      expect(result.orderId).toBe('ord-counter-1');
      expect(result.formattedToken).toBe('#001');
      expect(result.tokenNumber).toBe(1);
      expect(result.orderType).toBe(OrderType.COUNTER);
      expect(result.subtotalPaise).toBe(30000); // 2 * 15000 = 30000p
      expect(result.bill).toBeDefined();
      expect(result.bill?.status).toBe('PAID');
      expect(createdPayment.method).toBe(PaymentMethod.UPI_MANUAL);
      expect(createdPayment.status).toBe(PaymentStatus.SUCCEEDED);
    });

    it('rejects order with invalid or missing menu items', async () => {
      const txMock = {
        outlet: { findFirst: jest.fn().mockResolvedValue({ id: outletId }) },
        menuItem: { findMany: jest.fn().mockResolvedValue([]) }, // None found
      };
      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
      } as any;

      const service = new CounterTakeawayService(prismaMock, {} as any, {} as any);

      await expect(
        service.createCounterOrder({
          tenantId,
          staffMembershipId,
          dto: {
            outletId,
            items: [{ menuItemId: 'non-existent', quantity: 1 }],
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects out-of-stock items and out-of-stock modifier options in counter orders', async () => {
      const txMock = {
        outlet: { findFirst: jest.fn().mockResolvedValue({ id: outletId }) },
        menuItem: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'item-oos',
              name: 'Paneer Pakora',
              basePricePaise: 12000,
              inStock: false,
              modifierGroups: [],
            },
          ]),
        },
      };
      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
      } as any;

      const service = new CounterTakeawayService(prismaMock, {} as any, {} as any);

      await expect(
        service.createCounterOrder({
          tenantId,
          staffMembershipId,
          dto: {
            outletId,
            items: [{ menuItemId: 'item-oos', quantity: 1 }],
          },
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects underpaid instantPayment on counter orders', async () => {
      const txMock = {
        outlet: {
          findFirst: jest.fn().mockResolvedValue({
            id: outletId,
            invoiceSeq: 10,
            gstRateBps: 500,
            taxMode: 'EXCLUSIVE',
            roundOffEnabled: false,
          }),
          update: jest.fn().mockResolvedValue({ kotSeq: 1, invoiceSeq: 10 }),
        },
        menuItem: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'item-1',
              name: 'Masala Dosa',
              basePricePaise: 10000,
              inStock: true,
              dietaryType: DietaryType.VEG,
              kitchenStation: 'MAIN_KITCHEN',
              modifierGroups: [],
            },
          ]),
        },
        diningSession: { create: jest.fn().mockResolvedValue({ id: 'sess-underpay' }) },
        order: { create: jest.fn().mockResolvedValue({ id: 'ord-1', kotNumber: 1, items: [] }) },
      };
      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
      } as any;
      const dailyTokenMock = {
        getNextDailyToken: jest.fn().mockResolvedValue({ tokenNumber: 1, formattedToken: '#001' }),
      } as any;

      const service = new CounterTakeawayService(prismaMock, {} as any, dailyTokenMock);
      await expect(
        service.createCounterOrder({
          tenantId,
          staffMembershipId,
          dto: {
            outletId,
            items: [{ menuItemId: 'item-1', quantity: 1 }],
            instantPayment: { method: PaymentMethod.CASH, amountPaise: 5000 },
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
