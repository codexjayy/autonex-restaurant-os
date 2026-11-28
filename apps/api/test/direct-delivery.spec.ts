import { ConflictException, NotFoundException } from '@nestjs/common';
import { DeliveryStatus, DietaryType, OrderType } from '@autonex/shared';
import { DirectDeliveryService } from '../src/modules/ordering/direct-delivery.service';

describe('Phase 1 Core POS — Direct Delivery Management Engine', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const staffMembershipId = '33333333-3333-4333-8333-333333333333';

  it('creates direct delivery order with customer details, delivery charge, and KOT dispatch', async () => {
    const mockOutlet = { id: outletId, invoiceSeq: 5 };
    const mockMenuItem = {
      id: 'item-pizza',
      basePricePaise: 35000, // ₹350
      name: 'Farmhouse Pizza',
      dietaryType: DietaryType.VEG,
      kitchenStation: 'PIZZA_STATION',
      modifierGroups: [],
    };

    let createdOrder: any = null;

    const txMock = {
      outlet: {
        update: jest.fn().mockResolvedValue({ ...mockOutlet, invoiceSeq: 6 }),
      },
      diningSession: {
        create: jest.fn().mockResolvedValue({
          id: 'delivery-session-1',
          status: 'ACTIVE',
          orderType: OrderType.DELIVERY,
        }),
      },
      order: {
        create: jest.fn().mockImplementation((args) => {
          createdOrder = {
            id: 'ord-delivery-1',
            ...args.data,
            items: args.data.items.create,
          };
          return createdOrder;
        }),
      },
      outboxEvent: {
        create: jest.fn().mockResolvedValue({ id: 'outbox-delivery-1' }),
      },
    };

    const fullTxMock = {
      ...txMock,
      outlet: {
        findFirst: jest.fn().mockResolvedValue(mockOutlet),
        update: jest.fn().mockResolvedValue({ ...mockOutlet, invoiceSeq: 6 }),
      },
      menuItem: { findMany: jest.fn().mockResolvedValue([mockMenuItem]) },
    };

    const prismaMock = {
      runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(fullTxMock)),
    } as any;

    const realtimeMock = { emitToOutlet: jest.fn() } as any;

    const service = new DirectDeliveryService(prismaMock, realtimeMock);

    const result = await service.createDeliveryOrder({
      tenantId,
      staffMembershipId,
      dto: {
        outletId,
        items: [{ menuItemId: 'item-pizza', quantity: 2 }],
        customerName: 'Priya Verma',
        customerPhone: '9876543210',
        deliveryAddress: 'Flat 402, Sunshine Apartments, MG Road, Bengaluru',
        deliveryChargePaise: 4000, // ₹40
        riderName: 'Vikram',
        riderPhone: '9123456780',
      },
    });

    expect(result.orderId).toBe('ord-delivery-1');
    expect(result.orderType).toBe(OrderType.DELIVERY);
    expect(result.subtotalPaise).toBe(70000); // 2 * 35000 = 70000p
    expect(result.deliveryChargePaise).toBe(4000);
    expect(result.deliveryStatus).toBe(DeliveryStatus.PENDING);
    expect(createdOrder.customerName).toBe('Priya Verma');
    expect(createdOrder.deliveryAddress).toContain('Sunshine Apartments');
    expect(createdOrder.riderName).toBe('Vikram');
  });

  it('updates delivery status and assigns rider with audit logging inside runInTenantTx', async () => {
    const existingOrder = {
      id: 'ord-delivery-1',
      tenantId,
      outletId,
      deliveryStatus: DeliveryStatus.PENDING,
      riderName: null,
      riderPhone: null,
    };

    const updatedOrder = {
      ...existingOrder,
      deliveryStatus: DeliveryStatus.DISPATCHED,
      riderName: 'Sunil Rider',
      riderPhone: '9811122233',
    };

    const txMock = {
      order: {
        findFirst: jest.fn().mockResolvedValue(existingOrder),
        update: jest.fn().mockResolvedValue(updatedOrder),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-delivery-1' }),
      },
    };

    const prismaMock = {
      runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
    } as any;

    const realtimeMock = { emitToOutlet: jest.fn() } as any;

    const service = new DirectDeliveryService(prismaMock, realtimeMock);

    const actorUserId = '99999999-9999-4999-8999-999999999999';
    const result = await service.updateDeliveryStatus({
      tenantId,
      outletId,
      staffMembershipId,
      actorUserId,
      orderId: 'ord-delivery-1',
      dto: {
        deliveryStatus: DeliveryStatus.DISPATCHED,
        riderName: 'Sunil Rider',
        riderPhone: '9811122233',
      },
    });

    expect(result.id).toBe('ord-delivery-1');
    expect(result.deliveryStatus).toBe(DeliveryStatus.DISPATCHED);
    expect(result.riderName).toBe('Sunil Rider');
    expect(txMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorUserId,
          action: 'DELIVERY_STATUS_UPDATE',
          entityType: 'Order',
        }),
      }),
    );
  });

  it('rejects status update for non-existent delivery order', async () => {
    const txMock = {
      order: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const prismaMock = {
      runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
    } as any;

    const service = new DirectDeliveryService(prismaMock, {} as any);

    await expect(
      service.updateDeliveryStatus({
        tenantId,
        outletId,
        staffMembershipId,
        orderId: 'missing-order',
        dto: { deliveryStatus: DeliveryStatus.DELIVERED },
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects out-of-stock menu items in direct delivery orders', async () => {
    const txMock = {
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: outletId }) },
      menuItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'item-oos',
            name: 'Garlic Naan',
            basePricePaise: 5000,
            inStock: false,
            modifierGroups: [],
          },
        ]),
      },
    };
    const prismaMock = {
      runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
    } as any;

    const service = new DirectDeliveryService(prismaMock, {} as any);

    await expect(
      service.createDeliveryOrder({
        tenantId,
        staffMembershipId,
        dto: {
          outletId,
          customerName: 'Rohan',
          customerPhone: '9876543210',
          deliveryAddress: 'Bopal, Ahmedabad',
          deliveryChargePaise: 0,
          items: [{ menuItemId: 'item-oos', quantity: 2 }],
        },
      }),
    ).rejects.toThrow(ConflictException);
  });
});
