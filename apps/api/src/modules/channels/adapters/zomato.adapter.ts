/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable } from '@nestjs/common';
import {
  ChannelActionResponse,
  NormalizedChannelOrder,
  OrderChannel,
  verifyChannelWebhookSignature,
} from '@autonex/shared';
import { IChannelAdapter } from './channel-adapter.interface';

@Injectable()
export class ZomatoChannelAdapter implements IChannelAdapter {
  readonly channel = OrderChannel.ZOMATO;

  validateSignature(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string | Buffer,
    secret: string,
  ): boolean {
    const signature =
      (headers['x-zomato-signature'] as string) ||
      (headers['x-signature'] as string) ||
      (headers['signature'] as string);
    return verifyChannelWebhookSignature(rawBody, signature, secret);
  }

  parseWebhookPayload(rawBody: any): NormalizedChannelOrder {
    const orderId = String(rawBody.order_id || rawBody.orderId || `ZOM-${Date.now()}`);
    const customer = rawBody.customer || {};
    const delivery = rawBody.delivery_address || rawBody.deliveryAddress || {};
    const rawItems = Array.isArray(rawBody.order_items)
      ? rawBody.order_items
      : Array.isArray(rawBody.items)
        ? rawBody.items
        : [];

    const items = rawItems.map((item: any, idx: number) => ({
      externalItemId: String(item.item_id || item.id || `item-${idx}`),
      name: String(item.name || 'Dish'),
      quantity: Number(item.quantity || 1),
      pricePaise: Number(item.price_paise || Math.round(Number(item.price || 0) * 100)),
      notes: item.notes || item.special_instructions,
      modifiers: Array.isArray(item.customizations)
        ? item.customizations.map((c: any) => ({
            name: c.name,
            pricePaise: Math.round(Number(c.price || 0) * 100),
          }))
        : undefined,
    }));

    const subtotalPaise =
      rawBody.subtotal_paise ||
      items.reduce((sum: number, it: any) => sum + it.pricePaise * it.quantity, 0);
    const packagingChargePaise = Number(
      rawBody.packaging_charge_paise || Math.round(Number(rawBody.charges?.packaging || 0) * 100),
    );
    const deliveryChargePaise = Number(
      rawBody.delivery_charge_paise || Math.round(Number(rawBody.charges?.delivery || 0) * 100),
    );
    const taxesPaise = Number(
      rawBody.taxes_paise || Math.round(Number(rawBody.charges?.tax || 0) * 100),
    );
    const totalPaise =
      rawBody.total_paise ||
      subtotalPaise + packagingChargePaise + deliveryChargePaise + taxesPaise;

    return {
      channel: this.channel,
      channelOrderId: orderId,
      customerName: customer.name || 'Zomato Customer',
      customerPhone: customer.phone || customer.phone_number,
      deliveryAddress: typeof delivery === 'string' ? delivery : delivery.address_line1,
      orderType: 'DELIVERY',
      items,
      subtotalPaise,
      packagingChargePaise,
      deliveryChargePaise,
      taxesPaise,
      totalPaise,
      notes: rawBody.instructions || rawBody.notes,
      prepTimeMinutes: rawBody.prep_time_minutes || 20,
      riderName: rawBody.rider?.name,
      riderPhone: rawBody.rider?.phone,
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
      action: 'ORDER_ACCEPTED',
      timestamp: new Date().toISOString(),
      details: {
        prepTimeMinutes,
        isSandbox: integration?.isSandbox ?? true,
        zomatoAckCode: `ACK_${Date.now()}`,
      },
    };
  }

  async rejectOrder(order: any, reason: string, integration: any): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'ORDER_REJECTED',
      timestamp: new Date().toISOString(),
      details: {
        reason,
        isSandbox: integration?.isSandbox ?? true,
      },
    };
  }

  async markReady(order: any, integration: any): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'FOOD_READY_FOR_PICKUP',
      timestamp: new Date().toISOString(),
      details: {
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
      action: 'RIDER_STATUS_UPDATED',
      timestamp: new Date().toISOString(),
      details: {
        rider,
        isSandbox: integration?.isSandbox ?? true,
      },
    };
  }
}
