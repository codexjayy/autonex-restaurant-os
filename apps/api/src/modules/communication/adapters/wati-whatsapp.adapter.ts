import { Injectable, Logger } from '@nestjs/common';
import { CommunicationStatus } from '@autonex/shared';
import {
  ICommunicationAdapter,
  InboundWebhookResult,
  SendMessagePayload,
  SendMessageResult,
} from './communication-adapter.interface';

@Injectable()
export class WatiWhatsAppAdapter implements ICommunicationAdapter {
  readonly providerName = 'WATI';
  private readonly logger = new Logger(WatiWhatsAppAdapter.name);

  async send(
    payload: SendMessagePayload,
    config: {
      apiKey?: string | null;
      apiEndpoint?: string | null;
      senderNumber?: string | null;
      isSandbox?: boolean;
    },
  ): Promise<SendMessageResult> {
    if (!config.apiKey || config.isSandbox) {
      this.logger.log(`[WATI] Dispatched in sandbox mode to ${payload.recipientPhone}`);
      return {
        success: true,
        providerMessageId: `WATI-SBX-${Date.now()}`,
        status: CommunicationStatus.SENT,
      };
    }

    try {
      const endpoint = config.apiEndpoint || 'https://live-server-api.wati.io';
      const cleanPhone = payload.recipientPhone?.replace('+', '') || '';

      const parameters = Object.entries(payload.variables).map(([name, value]) => ({
        name,
        value: String(value),
      }));

      const response = await fetch(
        `${endpoint}/api/v1/sendTemplateMessage?whatsappNumber=${cleanPhone}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            template_name: payload.templateName,
            broadcast_name: `ORDINO_${payload.type}`,
            parameters,
          }),
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        return {
          success: false,
          status: CommunicationStatus.FAILED,
          error: `WATI HTTP ${response.status}: ${errorText}`,
        };
      }

      const resData = (await response.json()) as {
        result?: boolean;
        messageId?: string;
        info?: string;
      };
      return {
        success: Boolean(resData.result),
        providerMessageId: resData.messageId || `WATI-${Date.now()}`,
        status: CommunicationStatus.SENT,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[WATI] Error dispatching message: ${errorMsg}`);
      return {
        success: false,
        status: CommunicationStatus.FAILED,
        error: errorMsg,
      };
    }
  }

  verifyWebhookSignature(
    headers: Record<string, string>,
    _rawBody: string,
    secret: string,
  ): boolean {
    const signature = headers['x-wati-signature'] || headers['authorization'];
    if (!signature) return false;
    return signature === secret || signature.includes(secret);
  }

  parseInboundWebhook(body: Record<string, unknown>): InboundWebhookResult {
    const statusStr = String(body.status || body.eventType || '').toUpperCase();
    let status: CommunicationStatus = CommunicationStatus.SENT;

    if (statusStr.includes('DELIVERED')) status = CommunicationStatus.DELIVERED;
    else if (statusStr.includes('READ')) status = CommunicationStatus.READ;
    else if (statusStr.includes('FAILED')) status = CommunicationStatus.FAILED;

    const messageId = String(body.id || body.messageId || body.whatsappMessageId || '');
    const text = String(body.text || body.messageText || '').toUpperCase();
    const isOptOut = text === 'STOP' || text === 'UNSUBSCRIBE';
    const phone = String(body.waId || body.senderPhone || '');

    return {
      providerMessageId: messageId || undefined,
      status,
      isOptOut,
      phone: phone || undefined,
      rawPayload: body,
    };
  }
}
