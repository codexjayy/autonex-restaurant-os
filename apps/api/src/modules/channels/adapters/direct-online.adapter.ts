/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable } from '@nestjs/common';
import { ChannelActionResponse, NormalizedChannelOrder, OrderChannel } from '@autonex/shared';
import { IChannelAdapter } from './channel-adapter.interface';

/**
 * Adapter for Restaurant's own direct online ordering web portal
 */
@Injectable()
export class DirectOnlineAdapter implements IChannelAdapter {
  readonly channel = OrderChannel.DIRECT_ONLINE;

  validateSignature(): boolean {
    // Direct online orders originate from the web application with session / CSRF validation
    return true;
  }

  parseWebhookPayload(rawBody: any): NormalizedChannelOrder {
    const orderId = String(rawBody.orderId || `ORDINO-ONL-${Date.now()}`);
    const items = Array.isArray(rawBody.items)
      ? rawBody.items.map((it: any) => ({
          externalItemId: it.menuItemId || it.id,
          name: it.name,
          quantity: it.quantity || 1,
          pricePaise: it.pricePaise || 0,
          notes: it.notes,
          modifiers: it.modifiers,
        }))
      : [];

    const subtotalPaise =
      rawBody.subtotalPaise ||
      items.reduce((sum: number, it: any) => sum + it.pricePaise * it.quantity, 0);

    return {
      channel: this.channel,
      channelOrderId: orderId,
      customerName: rawBody.customerName || 'Online Customer',
      customerPhone: rawBody.customerPhone,
      deliveryAddress: rawBody.deliveryAddress,
      orderType: rawBody.orderType || 'DELIVERY',
      items,
      subtotalPaise,
      packagingChargePaise: rawBody.packagingChargePaise || 0,
      deliveryChargePaise: rawBody.deliveryChargePaise || 0,
      taxesPaise: rawBody.taxesPaise || 0,
      totalPaise:
        rawBody.totalPaise ||
        subtotalPaise +
          (rawBody.packagingChargePaise || 0) +
          (rawBody.deliveryChargePaise || 0) +
          (rawBody.taxesPaise || 0),
      notes: rawBody.notes,
      prepTimeMinutes: rawBody.prepTimeMinutes || 20,
      rawPayload: rawBody,
    };
  }

  async acceptOrder(order: any, prepTimeMinutes: number): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'DIRECT_ORDER_ACCEPTED',
      timestamp: new Date().toISOString(),
      details: { prepTimeMinutes },
    };
  }

  async rejectOrder(order: any, reason: string): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'DIRECT_ORDER_REJECTED',
      timestamp: new Date().toISOString(),
      details: { reason },
    };
  }

  async markReady(order: any): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'DIRECT_ORDER_READY',
      timestamp: new Date().toISOString(),
    };
  }

  async updateRiderStatus(
    order: any,
    rider: { name: string; phone: string; status: string },
  ): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'DIRECT_RIDER_UPDATED',
      timestamp: new Date().toISOString(),
      details: { rider },
    };
  }
}
