/* eslint-disable @typescript-eslint/no-explicit-any */
import { ForbiddenException } from '@nestjs/common';
import { OrderChannel, StaffRole, TenantStatus } from '@autonex/shared';
import { ChannelsService } from '../src/modules/channels/channels.service';
import { ZomatoChannelAdapter } from '../src/modules/channels/adapters/zomato.adapter';
import { SwiggyChannelAdapter } from '../src/modules/channels/adapters/swiggy.adapter';
import { OndcChannelAdapter } from '../src/modules/channels/adapters/ondc.adapter';
import { DirectOnlineAdapter } from '../src/modules/channels/adapters/direct-online.adapter';

describe('Channels & Aggregator Integration Engine (Phase 4A)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';

  const managerPrincipal = {
    userId: 'u-manager-1',
    membershipId: 'm-manager-1',
    tenantId,
    outletId,
    role: StaffRole.MANAGER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  let channelsService: ChannelsService;
  let mockPrisma: any;
  let mockRealtime: any;
  let inMemoryIntegrations: any[];
  let inMemoryOrders: any[];
  let inMemorySessions: any[];
  let inMemoryOutbox: any[];
  let inMemorySubscriptions: any[];

  beforeEach(() => {
    inMemoryIntegrations = [
      {
        id: 'ci-1',
        tenantId,
        outletId,
        channel: OrderChannel.ZOMATO,
        isEnabled: true,
        isSandbox: true,
        merchantId: 'ZOM_MKT_001',
        webhookSecret: 'zomato_test_secret_key_123',
        commissionRateBps: 1800,
        autoAcceptOrders: false,
        defaultPrepMinutes: 20,
      },
      {
        id: 'ci-2',
        tenantId,
        outletId,
        channel: OrderChannel.DIRECT_ONLINE,
        isEnabled: true,
        isSandbox: false,
        commissionRateBps: 0,
        autoAcceptOrders: true,
        defaultPrepMinutes: 15,
      },
    ];

    inMemoryOrders = [];
    inMemorySessions = [];
    inMemoryOutbox = [];
    inMemorySubscriptions = [
      {
        tenantId,
        status: 'ACTIVE',
        plan: { code: 'PRO', name: 'Pro Plan' },
      },
    ];

    const mockTx = {
      channelIntegration: {
        findMany: jest.fn().mockImplementation(async (args: any) => {
          return inMemoryIntegrations.filter(
            (i) => i.tenantId === args.where.tenantId && i.outletId === args.where.outletId,
          );
        }),
        findUnique: jest.fn().mockImplementation(async (args: any) => {
          const w = args.where.tenantId_outletId_channel;
          return (
            inMemoryIntegrations.find(
              (i) =>
                i.tenantId === w.tenantId && i.outletId === w.outletId && i.channel === w.channel,
            ) || null
          );
        }),
        upsert: jest.fn().mockImplementation(async (args: any) => {
          const w = args.where.tenantId_outletId_channel;
          const idx = inMemoryIntegrations.findIndex(
            (i) =>
              i.tenantId === w.tenantId && i.outletId === w.outletId && i.channel === w.channel,
          );
          if (idx !== -1) {
            inMemoryIntegrations[idx] = { ...inMemoryIntegrations[idx], ...args.update };
            return inMemoryIntegrations[idx];
          }
          const created = { id: `ci-${Date.now()}`, ...args.create };
          inMemoryIntegrations.push(created);
          return created;
        }),
      },
      subscription: {
        findUnique: jest.fn().mockImplementation(async () => inMemorySubscriptions[0]),
      },
      outlet: {
        findFirst: jest.fn().mockResolvedValue({ id: outletId, name: 'Connaught Place' }),
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: outletId, tenantId, name: 'Connaught Place' }),
        update: jest.fn().mockImplementation(async () => ({ kotSeq: inMemoryOrders.length + 1 })),
      },
      diningSession: {
        create: jest.fn().mockImplementation(async (args: any) => {
          const sess = { id: `sess-${Date.now()}`, ...args.data };
          inMemorySessions.push(sess);
          return sess;
        }),
      },
      order: {
        findFirst: jest.fn().mockImplementation(async (args: any) => {
          return (
            inMemoryOrders.find(
              (o) =>
                (args.where.id && o.id === args.where.id) ||
                (args.where.idempotencyKey && o.idempotencyKey === args.where.idempotencyKey),
            ) || null
          );
        }),
        create: jest.fn().mockImplementation(async (args: any) => {
          const ord = { id: `ord-${Date.now()}`, ...args.data };
          inMemoryOrders.push(ord);
          return ord;
        }),
        update: jest.fn().mockImplementation(async (args: any) => {
          const o = inMemoryOrders.find((ord) => ord.id === args.where.id);
          if (o) Object.assign(o, args.data);
          return o;
        }),
      },
      menuItem: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'mi-1', name: 'Butter Chicken', basePricePaise: 45000, isActive: true },
          { id: 'mi-2', name: 'Garlic Naan', basePricePaise: 9000, isActive: true },
        ]),
      },
      category: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cat-1',
            name: 'Main Course',
            items: [
              {
                id: 'mi-1',
                name: 'Butter Chicken',
                basePricePaise: 45000,
                isActive: true,
                modifierGroups: [],
              },
            ],
          },
        ]),
      },
      outboxEvent: {
        create: jest.fn().mockImplementation(async (args: any) => {
          inMemoryOutbox.push(args.data);
          return args.data;
        }),
      },
    };

    mockPrisma = {
      appClient: {
        channelIntegration: {
          findFirst: jest.fn().mockImplementation(async (args: any) => {
            return (
              inMemoryIntegrations.find((i) => i.channel === args.where.channel && i.isEnabled) ||
              null
            );
          }),
        },
        outlet: {
          findUnique: jest.fn().mockResolvedValue({ id: outletId, tenantId }),
        },
      },
      runInTenantTx: jest.fn().mockImplementation(async (fn: any, _tId?: string) => {
        return fn(mockTx);
      }),
    };

    mockRealtime = {
      emit: jest.fn(),
    };

    channelsService = new ChannelsService(
      mockPrisma as any,
      mockRealtime as any,
      new ZomatoChannelAdapter(),
      new SwiggyChannelAdapter(),
      new OndcChannelAdapter(),
      new DirectOnlineAdapter(),
    );
  });

  it('lists channel integrations and populates default unconfigured channels', async () => {
    const list = await channelsService.listIntegrations(managerPrincipal as any, outletId);
    expect(list).toHaveLength(5);
    const zomato = list.find((c) => c.channel === OrderChannel.ZOMATO);
    expect(zomato.isEnabled).toBe(true);
    expect(zomato.commissionRateBps).toBe(1800);

    const ondc = list.find((c) => c.channel === OrderChannel.ONDC);
    expect(ondc.channel).toBe(OrderChannel.ONDC);
  });

  it('enforces subscription plan gating when enabling aggregators on Starter plan', async () => {
    inMemorySubscriptions[0].plan.code = 'STARTER';

    await expect(
      channelsService.updateIntegration(managerPrincipal as any, outletId, OrderChannel.ZOMATO, {
        isEnabled: true,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('ingests Zomato webhook payload, creates order, and calculates Indian tax/commission', async () => {
    const rawPayload = {
      order_id: 'ZOM-87219',
      merchant_id: 'ZOM_MKT_001',
      customer: { name: 'Aarav Sharma', phone: '+919876543210' },
      delivery_address: 'Flat 402, Green Glen Layout, Bengaluru',
      order_items: [
        { id: 'item-1', name: 'Butter Chicken', quantity: 1, price_paise: 45000 },
        { id: 'item-2', name: 'Garlic Naan', quantity: 2, price_paise: 9000 },
      ],
      subtotal_paise: 63000,
      packaging_charge_paise: 2500,
      taxes_paise: 3150,
      delivery_charge_paise: 4000,
      instructions: 'Extra spicy, do not ring bell',
    };

    const res = await channelsService.ingestWebhook(OrderChannel.ZOMATO, {}, rawPayload);

    expect(res.status).toBe('SUCCESS');
    expect(res.channelOrderId).toBe('ZOM-87219');
    expect(inMemoryOrders).toHaveLength(1);

    const created = inMemoryOrders[0];
    expect(created.channel).toBe(OrderChannel.ZOMATO);
    expect(created.customerName).toBe('Aarav Sharma');
    expect(created.subtotalPaise).toBe(63000);

    // 18% commission on 63,000 = 11,340 paise
    expect(created.channelCommissionPaise).toBe(11340);
    // 18% GST on commission = 2,041 paise
    expect(created.channelGstOnCommissionPaise).toBe(2041);
    // 1% TCS = 630 paise
    expect(created.channelTcsPaise).toBe(630);

    // Verified KDS event broadcast
    expect(mockRealtime.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'order.created',
        tenantId,
        outletId,
        payload: expect.objectContaining({ channelOrderId: 'ZOM-87219' }),
      }),
    );
  });

  it('enforces idempotency on repeated aggregator webhooks', async () => {
    const rawPayload = {
      order_id: 'ZOM-REPEAT-999',
      merchant_id: 'ZOM_MKT_001',
      customer: { name: 'Pooja Singh', phone: '+919988776655' },
      order_items: [{ id: 'item-1', name: 'Dal Tadka', quantity: 1, price_paise: 25000 }],
      subtotal_paise: 25000,
    };

    const res1 = await channelsService.ingestWebhook(OrderChannel.ZOMATO, {}, rawPayload);
    expect(res1.status).toBe('SUCCESS');
    expect(inMemoryOrders).toHaveLength(1);

    // Second webhook with exact same order_id
    const res2 = await channelsService.ingestWebhook(OrderChannel.ZOMATO, {}, rawPayload);
    expect(res2.status).toBe('ALREADY_EXISTS');
    expect(inMemoryOrders).toHaveLength(1); // Strictly 1 order!
  });

  it('rejects webhooks with invalid HMAC signatures when signature header is present', async () => {
    const rawPayload = {
      order_id: 'ZOM-BAD-SIG',
      merchant_id: 'ZOM_MKT_001',
      order_items: [{ id: 'item-1', name: 'Biryani', quantity: 1, price_paise: 30000 }],
    };

    await expect(
      channelsService.ingestWebhook(
        OrderChannel.ZOMATO,
        { 'x-zomato-signature': 'invalid_forged_signature_hex' },
        rawPayload,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('accepts channel order and notifies kitchen and aggregator', async () => {
    inMemoryOrders.push({
      id: 'ord-zom-1',
      tenantId,
      outletId,
      channel: OrderChannel.ZOMATO,
      channelOrderId: 'ZOM-87219',
      channelOrderStatus: 'PLACED',
      prepTimeMinutes: 20,
    });

    const res = await channelsService.acceptChannelOrder(managerPrincipal as any, 'ord-zom-1', {
      prepTimeMinutes: 30,
    });

    expect(res.success).toBe(true);
    expect(res.channelOrderStatus).toBe('ACCEPTED');
    expect(res.prepTimeMinutes).toBe(30);
    expect(res.adapterResponse?.action).toBe('ORDER_ACCEPTED');
  });

  it('processes direct online customer checkout with 0% aggregator commission', async () => {
    const checkoutDto = {
      outletId,
      customerName: 'Rahul Verma',
      customerPhone: '+919811223344',
      deliveryAddress: 'Sector 62, Noida',
      orderType: 'DELIVERY' as const,
      items: [{ menuItemId: 'mi-1', quantity: 2 }],
      notes: 'Please provide extra mint chutney',
    };

    const res = await channelsService.directOnlineCheckout(checkoutDto);
    expect(res.success).toBe(true);
    expect(res.orderNumber).toContain('ONL-');
    expect(res.subtotalPaise).toBe(90000); // 2 x 45,000

    const directOrder = inMemoryOrders.find((o) => o.channel === OrderChannel.DIRECT_ONLINE);
    expect(directOrder).toBeDefined();
    expect(directOrder.channelCommissionPaise).toBe(0);
    expect(directOrder.channelNetPayoutPaise).toBe(90000);
  });

  it('rejects direct online checkout when menu item is out of stock or missing from outlet', async () => {
    await expect(
      channelsService.directOnlineCheckout({
        outletId,
        customerName: 'Rahul Verma',
        customerPhone: '+919811223344',
        orderType: 'TAKEAWAY',
        items: [{ menuItemId: 'unknown-item-id', quantity: 1 }],
      }),
    ).rejects.toThrow();

    const originalTx = mockPrisma.runInTenantTx;
    mockPrisma.runInTenantTx = jest.fn(async (fn: any) =>
      fn({
        menuItem: {
          findMany: jest.fn(async () => [
            { id: 'mi-oos', name: 'Sold Out Curry', basePricePaise: 25000, inStock: false },
          ]),
        },
      }),
    );

    await expect(
      channelsService.directOnlineCheckout({
        outletId,
        customerName: 'Rahul Verma',
        customerPhone: '+919811223344',
        orderType: 'TAKEAWAY',
        items: [{ menuItemId: 'mi-oos', quantity: 1 }],
      }),
    ).rejects.toThrow('Sold Out Curry');

    mockPrisma.runInTenantTx = originalTx;
  });
});
