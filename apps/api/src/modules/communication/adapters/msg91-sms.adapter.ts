import { Injectable, Logger } from '@nestjs/common';
import { CommunicationStatus } from '@autonex/shared';
import {
  ICommunicationAdapter,
  InboundWebhookResult,
  SendMessagePayload,
  SendMessageResult,
} from './communication-adapter.interface';

@Injectable()
export class Msg91SmsAdapter implements ICommunicationAdapter {
  readonly providerName = 'MSG91';
  private readonly logger = new Logger(Msg91SmsAdapter.name);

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
      this.logger.log(`[MSG91] Dispatched in sandbox mode to ${payload.recipientPhone}`);
      return {
        success: true,
        providerMessageId: `MSG91-SBX-${Date.now()}`,
        status: CommunicationStatus.SENT,
      };
    }

    try {
      const cleanPhone = (payload.recipientPhone || '').replace('+', '');
      const endpoint = config.apiEndpoint || 'https://control.msg91.com/api/v5/flow';

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authkey: config.apiKey,
        },
        body: JSON.stringify({
          template_id: payload.templateName,
          short_url: '0',
          recipients: [
            {
              mobiles: cleanPhone,
              ...payload.variables,
            },
          ],
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return {
          success: false,
          status: CommunicationStatus.FAILED,
          error: `MSG91 HTTP ${response.status}: ${errorText}`,
        };
      }

      const resData = (await response.json()) as { type?: string; message?: string };
      return {
        success: resData.type === 'success',
        providerMessageId: resData.message || `MSG91-${Date.now()}`,
        status: CommunicationStatus.SENT,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[MSG91] Error dispatching message: ${errorMsg}`);
      return {
        success: false,
        status: CommunicationStatus.FAILED,
        error: errorMsg,
      };
    }
  }

  verifyWebhookSignature(): boolean {
    return true;
  }

  parseInboundWebhook(body: Record<string, unknown>): InboundWebhookResult {
    const statusStr = String(body.status || body.desc || '').toLowerCase();
    let status: CommunicationStatus = CommunicationStatus.SENT;

    if (statusStr.includes('delivered') || statusStr === '1')
      status = CommunicationStatus.DELIVERED;
    else if (statusStr.includes('failed') || statusStr === '2') status = CommunicationStatus.FAILED;

    const messageId = String(body.requestId || body.request_id || '');
    const phone = String(body.mobile || body.sender || '');

    return {
      providerMessageId: messageId || undefined,
      status,
      phone: phone ? `+${phone}` : undefined,
      rawPayload: body,
    };
  }
}
