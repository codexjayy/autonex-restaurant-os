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
export class SwiggyChannelAdapter implements IChannelAdapter {
  readonly channel = OrderChannel.SWIGGY;

  validateSignature(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string | Buffer,
    secret: string,
  ): boolean {
    const signature =
      (headers['x-swiggy-signature'] as string) ||
      (headers['x-swiggy-hmac-sha256'] as string) ||
      (headers['signature'] as string);
    return verifyChannelWebhookSignature(rawBody, signature, secret);
  }

  parseWebhookPayload(rawBody: any): NormalizedChannelOrder {
    const orderId = String(rawBody.orderId || rawBody.order_id || `SWG-${Date.now()}`);
    const customer = rawBody.customerDetails || rawBody.customer || {};
    const delivery = rawBody.deliveryAddress || rawBody.address || {};
    const cart = rawBody.cart || {};
    const rawItems = Array.isArray(cart.items)
      ? cart.items
      : Array.isArray(rawBody.items)
        ? rawBody.items
        : [];

    const items = rawItems.map((item: any, idx: number) => ({
      externalItemId: String(item.itemId || item.id || `item-${idx}`),
      name: String(item.itemName || item.name || 'Dish'),
      quantity: Number(item.quantity || 1),
      pricePaise: Number(item.subTotalPaise || Math.round(Number(item.price || 0) * 100)),
      notes: item.instructions || item.notes,
      modifiers: Array.isArray(item.addons)
        ? item.addons.map((a: any) => ({
            name: a.addonName || a.name,
            pricePaise: Math.round(Number(a.price || 0) * 100),
          }))
        : undefined,
    }));

    const subtotalPaise =
      cart.subTotalPaise ||
      rawBody.subtotalPaise ||
      items.reduce((sum: number, it: any) => sum + it.pricePaise * it.quantity, 0);
    const packagingChargePaise = Number(
      cart.packingChargePaise || Math.round(Number(rawBody.packingCharge || 0) * 100),
    );
    const deliveryChargePaise = Number(
      cart.deliveryChargePaise || Math.round(Number(rawBody.deliveryCharge || 0) * 100),
    );
    const taxesPaise = Number(cart.gstPaise || Math.round(Number(rawBody.totalGst || 0) * 100));
    const totalPaise =
      rawBody.finalBillPaise ||
      subtotalPaise + packagingChargePaise + deliveryChargePaise + taxesPaise;

    return {
      channel: this.channel,
      channelOrderId: orderId,
      customerName: customer.name || 'Swiggy Customer',
      customerPhone: customer.contactNumber || customer.phone,
      deliveryAddress:
        typeof delivery === 'string'
          ? delivery
          : `${delivery.line1 || ''} ${delivery.landmark || ''}`.trim(),
      orderType: 'DELIVERY',
      items,
      subtotalPaise,
      packagingChargePaise,
      deliveryChargePaise,
      taxesPaise,
      totalPaise,
      notes: rawBody.specialInstructions || rawBody.notes,
      prepTimeMinutes: rawBody.prepTimeMinutes || 20,
      riderName: rawBody.deliveryExecutive?.name,
      riderPhone: rawBody.deliveryExecutive?.phone,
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
      action: 'ORDER_CONFIRMED',
      timestamp: new Date().toISOString(),
      details: {
        prepTimeMinutes,
        isSandbox: integration?.isSandbox ?? true,
        swiggyConfirmationId: `SWG_CONF_${Date.now()}`,
      },
    };
  }

  async rejectOrder(order: any, reason: string, integration: any): Promise<ChannelActionResponse> {
    return {
      success: true,
      channel: this.channel,
      channelOrderId: order.channelOrderId,
      action: 'ORDER_CANCELLED',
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
      action: 'ORDER_READY',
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
      action: 'DELIVERY_PARTNER_UPDATED',
      timestamp: new Date().toISOString(),
      details: {
        rider,
        isSandbox: integration?.isSandbox ?? true,
      },
    };
  }
}
