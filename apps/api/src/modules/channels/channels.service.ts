/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  calculateAggregatorPayoutPaise,
  ChannelOrderStatus,
  ErrorCode,
  OrderChannel,
  OrderSource,
  OrderType,
} from '@autonex/shared';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import {
  AcceptChannelOrderDto,
  DirectOnlineCheckoutDto,
  RejectChannelOrderDto,
  SimulateWebhookDto,
  UpdateChannelIntegrationDto,
  UpdateRiderStatusDto,
} from './dto/channel.dto';
import { ZomatoChannelAdapter } from './adapters/zomato.adapter';
import { SwiggyChannelAdapter } from './adapters/swiggy.adapter';
import { OndcChannelAdapter } from './adapters/ondc.adapter';
import { DirectOnlineAdapter } from './adapters/direct-online.adapter';
import { IChannelAdapter } from './adapters/channel-adapter.interface';

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);
  private readonly adapters: Map<OrderChannel, IChannelAdapter> = new Map();

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeEventsService,
    private readonly zomatoAdapter: ZomatoChannelAdapter,
    private readonly swiggyAdapter: SwiggyChannelAdapter,
    private readonly ondcAdapter: OndcChannelAdapter,
    private readonly directOnlineAdapter: DirectOnlineAdapter,
  ) {
    this.adapters.set(OrderChannel.ZOMATO, zomatoAdapter);
    this.adapters.set(OrderChannel.SWIGGY, swiggyAdapter);
    this.adapters.set(OrderChannel.ONDC, ondcAdapter);
    this.adapters.set(OrderChannel.DIRECT_ONLINE, directOnlineAdapter);
  }

  getAdapter(channel: OrderChannel): IChannelAdapter {
    const adapter = this.adapters.get(channel);
    if (!adapter) {
      throw new BadRequestException(`No adapter registered for channel: ${channel}`);
    }
    return adapter;
  }

  /**
   * Lists all available channels and their integration configuration for an outlet.
   */
  async listIntegrations(principal: AuthenticatedPrincipal, outletId: string) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const existing = await tx.channelIntegration.findMany({
        where: { tenantId: principal.tenantId, outletId },
      });

      const allChannels = [
        OrderChannel.DIRECT_ONLINE,
        OrderChannel.ZOMATO,
        OrderChannel.SWIGGY,
        OrderChannel.ONDC,
        OrderChannel.MAGICPIN,
      ];

      return allChannels.map((ch) => {
        const found = existing.find((e: any) => e.channel === ch);
        if (found) return found;

        return {
          id: `virtual-${ch.toLowerCase()}`,
          tenantId: principal.tenantId,
          outletId,
          channel: ch,
          isEnabled: ch === OrderChannel.DIRECT_ONLINE,
          isSandbox: true,
          merchantId: null,
          commissionRateBps:
            ch === OrderChannel.DIRECT_ONLINE
              ? 0
              : ch === OrderChannel.ZOMATO
                ? 1800
                : ch === OrderChannel.SWIGGY
                  ? 2200
                  : 1200,
          autoAcceptOrders: false,
          defaultPrepMinutes: 20,
          metadataJson: {},
        };
      });
    }, principal.tenantId);
  }

  /**
   * Retrieves single channel integration settings.
   */
  async getIntegration(principal: AuthenticatedPrincipal, outletId: string, channel: OrderChannel) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      let integration = await tx.channelIntegration.findUnique({
        where: {
          tenantId_outletId_channel: {
            tenantId: principal.tenantId,
            outletId,
            channel,
          },
        },
      });

      if (!integration) {
        integration = await tx.channelIntegration.create({
          data: {
            tenantId: principal.tenantId,
            outletId,
            channel,
            isEnabled: channel === OrderChannel.DIRECT_ONLINE,
            isSandbox: true,
            commissionRateBps:
              channel === OrderChannel.DIRECT_ONLINE
                ? 0
                : channel === OrderChannel.ZOMATO
                  ? 1800
                  : channel === OrderChannel.SWIGGY
                    ? 2200
                    : 1200,
            autoAcceptOrders: false,
            defaultPrepMinutes: 20,
          },
        });
      }

      return integration;
    }, principal.tenantId);
  }

  /**
   * Updates channel integration with subscription feature entitlement checks.
   */
  async updateIntegration(
    principal: AuthenticatedPrincipal,
    outletId: string,
    channel: OrderChannel,
    dto: UpdateChannelIntegrationDto,
  ) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      // Plan Feature Gating Check
      if (dto.isEnabled) {
        const subscription = await tx.subscription.findUnique({
          where: { tenantId: principal.tenantId },
          include: { plan: true },
        });

        const planCode = subscription?.plan?.code?.toUpperCase() || 'STARTER';
        const isTrial = subscription?.status === 'TRIAL';

        if (!isTrial) {
          if (
            channel === OrderChannel.DIRECT_ONLINE &&
            planCode !== 'GROWTH' &&
            planCode !== 'PRO'
          ) {
            throw new ForbiddenException({
              code: ErrorCode.FORBIDDEN,
              message:
                'Direct Online Ordering requires the Growth or Pro subscription plan. Please upgrade to enable.',
            });
          }

          if (
            [
              OrderChannel.ZOMATO,
              OrderChannel.SWIGGY,
              OrderChannel.ONDC,
              OrderChannel.MAGICPIN,
            ].includes(channel) &&
            planCode !== 'PRO'
          ) {
            throw new ForbiddenException({
              code: ErrorCode.FORBIDDEN,
              message:
                'Third-party delivery aggregators (Zomato/Swiggy/ONDC) require the Pro subscription plan. Please upgrade to enable.',
            });
          }
        }
      }

      return tx.channelIntegration.upsert({
        where: {
          tenantId_outletId_channel: {
            tenantId: principal.tenantId,
            outletId,
            channel,
          },
        },
        create: {
          tenantId: principal.tenantId,
          outletId,
          channel,
          isEnabled: dto.isEnabled ?? false,
          isSandbox: dto.isSandbox ?? true,
          merchantId: dto.merchantId,
          apiKey: dto.apiKey,
          webhookSecret: dto.webhookSecret,
          commissionRateBps: dto.commissionRateBps ?? 1800,
          autoAcceptOrders: dto.autoAcceptOrders ?? false,
          defaultPrepMinutes: dto.defaultPrepMinutes ?? 20,
          metadataJson: dto.metadataJson ?? {},
        },
        update: {
          ...(dto.isEnabled !== undefined && { isEnabled: dto.isEnabled }),
          ...(dto.isSandbox !== undefined && { isSandbox: dto.isSandbox }),
          ...(dto.merchantId !== undefined && { merchantId: dto.merchantId }),
          ...(dto.apiKey !== undefined && { apiKey: dto.apiKey }),
          ...(dto.webhookSecret !== undefined && { webhookSecret: dto.webhookSecret }),
          ...(dto.commissionRateBps !== undefined && { commissionRateBps: dto.commissionRateBps }),
          ...(dto.autoAcceptOrders !== undefined && { autoAcceptOrders: dto.autoAcceptOrders }),
          ...(dto.defaultPrepMinutes !== undefined && {
            defaultPrepMinutes: dto.defaultPrepMinutes,
          }),
          ...(dto.metadataJson !== undefined && { metadataJson: dto.metadataJson }),
        },
      });
    }, principal.tenantId);
  }

  /**
   * Public webhook receiver for delivery aggregators (Zomato / Swiggy / ONDC).
   */
  async ingestWebhook(
    channel: OrderChannel,
    headers: Record<string, string | string[] | undefined>,
    rawBody: any,
  ) {
    const adapter = this.getAdapter(channel);
    const normalized = adapter.parseWebhookPayload(rawBody);

    // Look up active integration by merchant ID or active outlet channel
    const merchantId = (rawBody.merchant_id ||
      rawBody.store_id ||
      rawBody.outlet_id ||
      headers['x-merchant-id']) as string | undefined;

    let integration: any = null;
    if (merchantId) {
      integration = await this.prisma.appClient.channelIntegration.findFirst({
        where: { channel, merchantId, isEnabled: true },
        include: { outlet: true, tenant: true },
      });
    }

    if (!integration) {
      integration = await this.prisma.appClient.channelIntegration.findFirst({
        where: { channel, isEnabled: true },
        include: { outlet: true, tenant: true },
      });
    }

    if (!integration) {
      throw new NotFoundException(
        `Active integration for channel ${channel} not found or disabled.`,
      );
    }

    // Validate signature if webhookSecret is configured and either not in sandbox or signature header is provided
    const hasSignatureHeader = Boolean(
      headers['x-zomato-signature'] ||
      headers['x-signature'] ||
      headers['x-swiggy-signature'] ||
      headers['signature'] ||
      headers['authorization'],
    );

    if (integration.webhookSecret && (!integration.isSandbox || hasSignatureHeader)) {
      const isValid = adapter.validateSignature(
        headers,
        typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody),
        integration.webhookSecret,
      );
      if (!isValid) {
        throw new ForbiddenException('Invalid aggregator webhook signature.');
      }
    }

    const { tenantId, outletId } = integration;

    return this.prisma.runInTenantTx(async (tx: any) => {
      // Enforce idempotency: channelOrderId must be unique per tenant + channel
      const idempotencyKey = `channel_${channel.toLowerCase()}_${normalized.channelOrderId}`;

      const existingOrder = await tx.order.findFirst({
        where: { tenantId, idempotencyKey },
        include: { items: true },
      });

      if (existingOrder) {
        this.logger.log(
          `Idempotent duplicate webhook for channel ${channel} order ${normalized.channelOrderId}. Returning existing.`,
        );
        return {
          status: 'ALREADY_EXISTS',
          orderId: existingOrder.id,
          channelOrderId: existingOrder.channelOrderId,
        };
      }

      // Calculate aggregator commission and net payout
      const payout = calculateAggregatorPayoutPaise({
        grossItemTotalPaise: normalized.subtotalPaise,
        packagingChargePaise: normalized.packagingChargePaise,
        taxesPaise: normalized.taxesPaise,
        deliveryFeePaidByCustomerPaise: normalized.deliveryChargePaise,
        commissionRateBps: integration.commissionRateBps,
      });

      // Update KOT sequence for outlet
      const updatedOutlet = await tx.outlet.update({
        where: { id: outletId },
        data: { kotSeq: { increment: 1 } },
        select: { kotSeq: true },
      });
      const kotNumber = updatedOutlet.kotSeq;

      // Create virtual session for delivery/takeaway
      const session = await tx.diningSession.create({
        data: {
          tenantId,
          outletId,
          orderType: normalized.orderType === 'TAKEAWAY' ? OrderType.TAKEAWAY : OrderType.DELIVERY,
          tableId: null,
          status: 'ACTIVE',
        },
      });

      const nextToken = (kotNumber % 999) + 1;

      const order = await tx.order.create({
        data: {
          tenantId,
          outletId,
          sessionId: session.id,
          orderType: normalized.orderType === 'TAKEAWAY' ? OrderType.TAKEAWAY : OrderType.DELIVERY,
          source: OrderSource.STAFF_POS,
          channel,
          channelOrderStatus: integration.autoAcceptOrders
            ? ChannelOrderStatus.ACCEPTED
            : ChannelOrderStatus.PLACED,
          channelOrderId: normalized.channelOrderId,
          channelCommissionPaise: payout.baseCommissionPaise,
          channelGstOnCommissionPaise: payout.gstOnCommissionPaise,
          channelTcsPaise: payout.tcsPaise,
          channelNetPayoutPaise: payout.netPayoutPaise,
          prepTimeMinutes: normalized.prepTimeMinutes || integration.defaultPrepMinutes,
          tokenNumber: nextToken,
          kotNumber,
          customerName: normalized.customerName,
          customerPhone: normalized.customerPhone,
          deliveryAddress: normalized.deliveryAddress,
          deliveryChargePaise: normalized.deliveryChargePaise,
          riderName: normalized.riderName,
          riderPhone: normalized.riderPhone,
          idempotencyKey,
          subtotalPaise: normalized.subtotalPaise,
          notes: normalized.notes,
          items: {
            create: normalized.items.map((it) => ({
              tenantId,
              name: it.name,
              quantity: it.quantity,
              pricePaise: it.pricePaise,
              notes: it.notes,
              modifiersSnapshotJson: it.modifiers ?? [],
            })),
          },
        },
        include: { items: true },
      });

      // Emit outbox event for KDS live receipt
      await tx.outboxEvent.create({
        data: {
          tenantId,
          topic: 'channel.order_placed',
          aggregateType: 'Order',
          aggregateId: order.id,
          payloadJson: {
            orderId: order.id,
            channel,
            channelOrderId: order.channelOrderId,
            kotNumber: order.kotNumber,
            tokenNumber: order.tokenNumber,
            itemsCount: order.items.length,
            netPayoutPaise: order.channelNetPayoutPaise,
          },
        },
      });

      // Realtime websocket notification to kitchen terminals
      this.realtime.emit({
        type: 'order.created',
        tenantId,
        outletId,
        payload: {
          orderId: order.id,
          channel,
          channelOrderId: order.channelOrderId,
          kotNumber: order.kotNumber,
          customerName: order.customerName,
          totalPaise: normalized.totalPaise,
        },
      });

      return {
        status: 'SUCCESS',
        orderId: order.id,
        channelOrderId: order.channelOrderId,
        kotNumber: order.kotNumber,
        tokenNumber: order.tokenNumber,
        netPayoutPaise: order.channelNetPayoutPaise,
      };
    }, tenantId);
  }

  /**
   * Acknowledges and accepts an aggregator order with confirmed preparation time.
   */
  async acceptChannelOrder(
    principal: AuthenticatedPrincipal,
    orderId: string,
    dto: AcceptChannelOrderDto,
  ) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId: principal.tenantId },
        include: { outlet: true },
      });

      if (!order) {
        throw new NotFoundException(`Order ${orderId} not found`);
      }

      const prepTimeMinutes = dto.prepTimeMinutes || order.prepTimeMinutes || 20;

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          channelOrderStatus: ChannelOrderStatus.ACCEPTED,
          prepTimeMinutes,
          acceptedAt: new Date(),
        },
      });

      const adapter = this.adapters.get(order.channel as OrderChannel);
      let adapterResponse: any = null;
      if (adapter) {
        adapterResponse = await adapter.acceptOrder(order, prepTimeMinutes, null);
      }

      this.realtime.emit({
        type: 'order.updated',
        tenantId: order.tenantId,
        outletId: order.outletId,
        payload: { orderId, channel: order.channel, prepTimeMinutes, status: 'ACCEPTED' },
      });

      return {
        success: true,
        orderId: updated.id,
        channelOrderStatus: updated.channelOrderStatus,
        prepTimeMinutes,
        adapterResponse,
      };
    }, principal.tenantId);
  }

  /**
   * Rejects an aggregator order with documented reason.
   */
  async rejectChannelOrder(
    principal: AuthenticatedPrincipal,
    orderId: string,
    dto: RejectChannelOrderDto,
  ) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId: principal.tenantId },
      });

      if (!order) {
        throw new NotFoundException(`Order ${orderId} not found`);
      }

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          channelOrderStatus: ChannelOrderStatus.REJECTED,
          notes: `${order.notes ? order.notes + ' | ' : ''}Rejected: ${dto.reason}`,
        },
      });

      const adapter = this.adapters.get(order.channel as OrderChannel);
      let adapterResponse: any = null;
      if (adapter) {
        adapterResponse = await adapter.rejectOrder(order, dto.reason, null);
      }

      return {
        success: true,
        orderId: updated.id,
        channelOrderStatus: updated.channelOrderStatus,
        reason: dto.reason,
        adapterResponse,
      };
    }, principal.tenantId);
  }

  /**
   * Marks food packaged and ready for rider pickup.
   */
  async markChannelOrderReady(principal: AuthenticatedPrincipal, orderId: string) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId: principal.tenantId },
      });

      if (!order) {
        throw new NotFoundException(`Order ${orderId} not found`);
      }

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          channelOrderStatus: ChannelOrderStatus.READY_FOR_PICKUP,
          readyAt: new Date(),
        },
      });

      const adapter = this.adapters.get(order.channel as OrderChannel);
      let adapterResponse: any = null;
      if (adapter) {
        adapterResponse = await adapter.markReady(order, null);
      }

      return {
        success: true,
        orderId: updated.id,
        channelOrderStatus: updated.channelOrderStatus,
        adapterResponse,
      };
    }, principal.tenantId);
  }

  /**
   * Updates rider details and movement status.
   */
  async updateRiderStatus(
    principal: AuthenticatedPrincipal,
    orderId: string,
    dto: UpdateRiderStatusDto,
  ) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId: principal.tenantId },
      });

      if (!order) {
        throw new NotFoundException(`Order ${orderId} not found`);
      }

      const newStatus =
        dto.status === 'DISPATCHED'
          ? ChannelOrderStatus.DISPATCHED
          : dto.status === 'DELIVERED'
            ? ChannelOrderStatus.DELIVERED
            : order.channelOrderStatus;

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          riderName: dto.riderName,
          riderPhone: dto.riderPhone,
          channelOrderStatus: newStatus,
          ...(dto.status === 'DELIVERED' && { servedAt: new Date() }),
        },
      });

      return {
        success: true,
        orderId: updated.id,
        riderName: updated.riderName,
        riderPhone: updated.riderPhone,
        channelOrderStatus: updated.channelOrderStatus,
      };
    }, principal.tenantId);
  }

  /**
   * Simulates an aggregator webhook in sandbox mode for testing the live KDS flow.
   */
  async simulateSandboxWebhook(
    principal: AuthenticatedPrincipal,
    outletId: string,
    dto: SimulateWebhookDto,
  ) {
    const rawPayload = {
      order_id:
        dto.channelOrderId || `${dto.channel.substring(0, 3)}-${Date.now().toString().slice(-6)}`,
      customer: {
        name: dto.customerName || 'Sandbox Test Customer',
        phone: dto.customerPhone || '+919876543210',
      },
      delivery_address: dto.deliveryAddress || '102, Connaught Place, New Delhi',
      order_type: dto.orderType || 'DELIVERY',
      order_items: dto.items.map((i, idx) => ({
        id: `mock-item-${idx}`,
        name: i.name,
        quantity: i.quantity,
        price_paise: i.pricePaise,
        notes: i.notes,
      })),
      subtotal_paise: dto.items.reduce((acc, it) => acc + it.pricePaise * it.quantity, 0),
      packaging_charge_paise: dto.packagingChargePaise || 2000,
      taxes_paise: dto.taxesPaise || 4500,
      delivery_charge_paise: dto.deliveryChargePaise || 3000,
      instructions: dto.notes || 'Handle with care. Test order.',
    };

    return this.ingestWebhook(dto.channel, {}, rawPayload);
  }

  /**
   * Customer-facing Direct Online Checkout flow (public endpoint).
   */
  async directOnlineCheckout(dto: DirectOnlineCheckoutDto) {
    const outlet = await this.prisma.appClient.outlet.findUnique({
      where: { id: dto.outletId },
      include: { tenant: true },
    });

    if (!outlet) {
      throw new NotFoundException(`Outlet ${dto.outletId} not found`);
    }

    const tenantId = outlet.tenantId;

    return this.prisma.runInTenantTx(async (tx: any) => {
      // Validate menu items, outlet scope, stock & calculate subtotal server-side
      const uniqueMenuItemIds = [...new Set(dto.items.map((i) => i.menuItemId))];
      if (uniqueMenuItemIds.length === 0) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Order must contain at least one menu item.',
        });
      }

      const dbItems = await tx.menuItem.findMany({
        where: {
          id: { in: uniqueMenuItemIds },
          tenantId,
          outletId: dto.outletId,
          isActive: true,
        },
      });

      const foundById = new Map<string, any>(dbItems.map((dbi: any) => [dbi.id, dbi]));
      for (const reqId of uniqueMenuItemIds) {
        if (!foundById.has(reqId)) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message:
              'One or more menu items are invalid, inactive, or unavailable for this outlet.',
          });
        }
      }

      let subtotalPaise = 0;
      const orderItemsData = dto.items.map((it) => {
        const found = foundById.get(it.menuItemId);
        if (!found) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Menu item not found in this outlet.',
          });
        }
        if (found.inStock === false) {
          throw new ConflictException({
            code: ErrorCode.OUT_OF_STOCK,
            message: `"${found.name}" is currently out of stock.`,
            details: { menuItemId: found.id },
          });
        }
        const price = found.basePricePaise;
        subtotalPaise += price * it.quantity;
        return {
          tenantId,
          menuItemId: found.id,
          name: found.name,
          quantity: it.quantity,
          pricePaise: price,
          notes: it.notes,
        };
      });

      // Update outlet KOT sequence
      const updatedOutlet = await tx.outlet.update({
        where: { id: dto.outletId },
        data: { kotSeq: { increment: 1 } },
        select: { kotSeq: true },
      });
      const kotNumber = updatedOutlet.kotSeq;
      const nextToken = (kotNumber % 999) + 1;

      // Virtual session for online ordering
      const session = await tx.diningSession.create({
        data: {
          tenantId,
          outletId: dto.outletId,
          orderType: dto.orderType === 'TAKEAWAY' ? OrderType.TAKEAWAY : OrderType.DELIVERY,
          tableId: null,
          status: 'ACTIVE',
        },
      });

      const orderNumber = `ONL-${Date.now().toString().slice(-6)}-${kotNumber}`;
      const idempotencyKey = `direct_online_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      const order = await tx.order.create({
        data: {
          tenantId,
          outletId: dto.outletId,
          sessionId: session.id,
          orderType: dto.orderType === 'TAKEAWAY' ? OrderType.TAKEAWAY : OrderType.DELIVERY,
          source: OrderSource.STAFF_POS,
          channel: OrderChannel.DIRECT_ONLINE,
          channelOrderStatus: ChannelOrderStatus.PLACED,
          channelOrderId: orderNumber,
          channelCommissionPaise: 0, // 0% commission on direct online orders!
          channelGstOnCommissionPaise: 0,
          channelTcsPaise: 0,
          channelNetPayoutPaise: subtotalPaise,
          tokenNumber: nextToken,
          kotNumber,
          customerName: dto.customerName,
          customerPhone: dto.customerPhone,
          deliveryAddress: dto.deliveryAddress,
          idempotencyKey,
          subtotalPaise,
          notes: dto.notes,
          items: {
            create: orderItemsData,
          },
        },
        include: { items: true },
      });

      // Emit KDS notification
      this.realtime.emit({
        type: 'order.created',
        tenantId,
        outletId: dto.outletId,
        payload: {
          orderId: order.id,
          channel: OrderChannel.DIRECT_ONLINE,
          channelOrderId: order.channelOrderId,
          kotNumber: order.kotNumber,
          customerName: order.customerName,
          totalPaise: subtotalPaise,
        },
      });

      return {
        success: true,
        orderId: order.id,
        orderNumber,
        tokenNumber: nextToken,
        kotNumber,
        subtotalPaise,
        status: 'PLACED',
      };
    }, tenantId);
  }

  /**
   * Exports outlet menu formatted for aggregator catalog sync.
   */
  async exportMenuCatalog(
    principal: AuthenticatedPrincipal,
    outletId: string,
    channel: OrderChannel,
  ) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const categories = await tx.category.findMany({
        where: { tenantId: principal.tenantId, outletId, isActive: true },
        include: {
          items: {
            where: { isActive: true },
            include: {
              modifierGroups: {
                include: { options: true },
              },
            },
          },
        },
        orderBy: { sortOrder: 'asc' },
      });

      return {
        channel,
        outletId,
        generatedAt: new Date().toISOString(),
        categoriesCount: categories.length,
        categories: categories.map((cat: any) => ({
          id: cat.id,
          name: cat.name,
          items: cat.items.map((it: any) => ({
            id: it.id,
            name: it.name,
            description: it.description,
            pricePaise: it.basePricePaise,
            dietaryType: it.dietaryType,
            isAvailable: it.isActive,
            customizations: it.modifierGroups.map((mg: any) => ({
              groupName: mg.name,
              minSelect: mg.minSelect,
              maxSelect: mg.maxSelect,
              options: mg.options.map((opt: any) => ({
                id: opt.id,
                name: opt.name,
                priceDeltaPaise: opt.priceDeltaPaise,
              })),
            })),
          })),
        })),
      };
    }, principal.tenantId);
  }
}
