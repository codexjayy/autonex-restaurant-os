/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable } from '@nestjs/common';
import {
  ChannelActionResponse,
  NormalizedChannelOrder,
  OrderChannel,
  verifyChannelWebhookSignature,
} from '@autonex/shared';
import { IChannelAdapter } from './channel-adapter.interface';

/**
 * Adapter for Open Network for Digital Commerce (ONDC) Beckn protocol
 */
@Injectable()
export class OndcChannelAdapter implements IChannelAdapter {
  readonly channel = OrderChannel.ONDC;

  validateSignature(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string | Buffer,
    secret: string,
  ): boolean {
    const authHeader =
      (headers['authorization'] as string) || (headers['x-gateway-authorization'] as string);
    // In production ONDC uses Ed25519 Beckn signatures; in sandbox fallback uses HMAC SHA-256
    return verifyChannelWebhookSignature(rawBody, authHeader, secret);
  }

  parseWebhookPayload(rawBody: any): NormalizedChannelOrder {
    const message = rawBody.message || {};
    const order = message.order || rawBody;
    const orderId = String(order.id || `ONDC-${Date.now()}`);
    const billing = order.billing || {};
    const fulfillment = Array.isArray(order.fulfillments)
      ? order.fulfillments[0]
      : order.fulfillment || {};
    const rawItems = Array.isArray(order.items) ? order.items : [];

    const items = rawItems.map((item: any, idx: number) => ({
      externalItemId: String(item.id || `item-${idx}`),
      name: String(item.descriptor?.name || item.name || 'Dish'),
      quantity: Number(item.quantity?.count || item.quantity || 1),
      pricePaise: Number(
        item.price?.value_paise || Math.round(Number(item.price?.value || 0) * 100),
      ),
      notes: item.tags?.instructions,
    }));

    const quoteBreakup = order.quote?.breakup || [];
    let subtotalPaise = 0;
    let packagingChargePaise = 0;
    let deliveryChargePaise = 0;
    let taxesPaise = 0;

    for (const b of quoteBreakup) {
      const valPaise = Math.round(Number(b.price?.value || 0) * 100);
      if (b['@ondc/org/title_type'] === 'item') subtotalPaise += valPaise;
      else if (b['@ondc/org/title_type'] === 'packing') packagingChargePaise += valPaise;
      else if (b['@ondc/org/title_type'] === 'delivery') deliveryChargePaise += valPaise;
      else if (b['@ondc/org/title_type'] === 'tax') taxesPaise += valPaise;
    }

    if (subtotalPaise === 0) {
      subtotalPaise = items.reduce((sum: number, it: any) => sum + it.pricePaise * it.quantity, 0);
    }
    const totalPaise = subtotalPaise + packagingChargePaise + deliveryChargePaise + taxesPaise;

    return {
      channel: this.channel,
      channelOrderId: orderId,
      customerName: billing.name || 'ONDC Buyer',
      customerPhone: billing.phone,
      deliveryAddress: fulfillment.end?.location?.address?.full || 'ONDC Delivery Address',
      orderType: 'DELIVERY',
      items,
      subtotalPaise,
      packagingChargePaise,
      deliveryChargePaise,
      taxesPaise,
      totalPaise,
      notes: order.instructions,
      prepTimeMinutes: 25,
      rawPayload: rawBody,
    };
  }

  async acceptOrder(
    order: any,
    prepTimeMinutes: number,
    integration: any,
  ): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'on_confirm',
      timestamp: new Date().toISOString(),
      details: {
        prepTimeMinutes,
        becknState: 'Accepted',
        isSandbox: integration?.isSandbox ?? true,
      },
    };
  }

  async rejectOrder(order: any, reason: string, integration: any): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'on_cancel',
      timestamp: new Date().toISOString(),
      details: {
        reason,
        becknState: 'Cancelled',
        isSandbox: integration?.isSandbox ?? true,
      },
    };
  }

  async markReady(order: any, integration: any): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'on_status_ready',
      timestamp: new Date().toISOString(),
      details: {
        becknState: 'Packed',
        isSandbox: integration?.isSandbox ?? true,
      },
    };
  }

  async updateRiderStatus(
    order: any,
    rider: { name: string; phone: string; status: string },
    integration: any,
  ): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'on_status_agent_assigned',
      timestamp: new Date().toISOString(),
      details: {
        rider,
        becknState: 'Agent_Assigned',
        isSandbox: integration?.isSandbox ?? true,
      },
    };
  }
}
