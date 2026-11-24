import { ChannelActionResponse, NormalizedChannelOrder, OrderChannel } from '@autonex/shared';

export interface IChannelAdapter {
  readonly channel: OrderChannel;

  /**
   * Validates webhook signature sent by the aggregator.
   */
  validateSignature(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string | Buffer,
    secret: string,
  ): boolean;

  /**
   * Normalizes the aggregator-specific raw webhook body into a standard internal order.
   */
  parseWebhookPayload(rawBody: any): NormalizedChannelOrder;

  /**
   * Acknowledges / accepts an order with preparation time in minutes.
   */
  acceptOrder(
    order: any,
    prepTimeMinutes: number,
    integration: any,
  ): Promise<ChannelActionResponse>;

  /**
   * Rejects an order with reason.
   */
  rejectOrder(order: any, reason: string, integration: any): Promise<ChannelActionResponse>;

  /**
   * Marks food ready for pickup.
   */
  markReady(order: any, integration: any): Promise<ChannelActionResponse>;

  /**
   * Receives / updates rider status.
   */
  updateRiderStatus(
    order: any,
    rider: { name: string; phone: string; status: string },
    integration: any,
  ): Promise<ChannelActionResponse>;
}
