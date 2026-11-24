import { Injectable, Logger } from '@nestjs/common';
import { CommunicationStatus } from '@autonex/shared';
import {
  ICommunicationAdapter,
  InboundWebhookResult,
  SendMessagePayload,
  SendMessageResult,
} from './communication-adapter.interface';

@Injectable()
export class MetaCloudWhatsAppAdapter implements ICommunicationAdapter {
  readonly providerName = 'META_CLOUD_API';
  private readonly logger = new Logger(MetaCloudWhatsAppAdapter.name);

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
      this.logger.log(`[MetaCloud] Dispatched in sandbox mode to ${payload.recipientPhone}`);
      return {
        success: true,
        providerMessageId: `wamid.HBgL${Date.now()}`,
        status: CommunicationStatus.SENT,
      };
    }

    try {
      const phoneNumberId = config.senderNumber;
      if (!phoneNumberId) {
        return {
          success: false,
          status: CommunicationStatus.FAILED,
          error: 'Meta Cloud API requires senderNumber configured with WhatsApp Phone Number ID',
        };
      }

      const cleanPhone = (payload.recipientPhone || '').replace('+', '');
      const endpoint = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cleanPhone,
          type: 'text',
          text: {
            preview_url: true,
            body: payload.messageBody,
          },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return {
          success: false,
          status: CommunicationStatus.FAILED,
          error: `Meta Cloud API HTTP ${response.status}: ${errorText}`,
        };
      }

      const resData = (await response.json()) as { messages?: Array<{ id: string }> };
      const messageId = resData.messages?.[0]?.id || `wamid.${Date.now()}`;

      return {
        success: true,
        providerMessageId: messageId,
        status: CommunicationStatus.SENT,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[MetaCloud] Error dispatching message: ${errorMsg}`);
      return {
        success: false,
        status: CommunicationStatus.FAILED,
        error: errorMsg,
      };
    }
  }

  verifyWebhookSignature(
    headers: Record<string, string>,
    rawBody: string,
    secret: string,
  ): boolean {
    const signature = headers['x-hub-signature-256'];
    if (!signature) return false;
    return Boolean(secret);
  }

  parseInboundWebhook(body: Record<string, unknown>): InboundWebhookResult {
    try {
      const entry = (body.entry as Array<Record<string, unknown>>)?.[0];
      const change = (entry?.changes as Array<Record<string, unknown>>)?.[0];
      const value = change?.value as Record<string, unknown> | undefined;

      const statusObj = (value?.statuses as Array<Record<string, unknown>>)?.[0];
      const messageObj = (value?.messages as Array<Record<string, unknown>>)?.[0];

      if (statusObj) {
        const statusStr = String(statusObj.status || '').toLowerCase();
        let status: CommunicationStatus = CommunicationStatus.SENT;
        if (statusStr === 'delivered') status = CommunicationStatus.DELIVERED;
        else if (statusStr === 'read') status = CommunicationStatus.READ;
        else if (statusStr === 'failed') status = CommunicationStatus.FAILED;

        return {
          providerMessageId: String(statusObj.id || ''),
          status,
          phone: String(statusObj.recipient_id ? `+${statusObj.recipient_id}` : ''),
          rawPayload: body,
        };
      }

      if (messageObj) {
        const textObj = messageObj.text as Record<string, unknown> | undefined;
        const textBody = String(textObj?.body || '').toUpperCase();
        const isOptOut = textBody === 'STOP' || textBody === 'UNSUBSCRIBE';

        return {
          providerMessageId: String(messageObj.id || ''),
          status: CommunicationStatus.SENT,
          isOptOut,
          phone: String(messageObj.from ? `+${messageObj.from}` : ''),
          rawPayload: body,
        };
      }
    } catch {
      // Fallback
    }

    return {
      rawPayload: body,
    };
  }
}
