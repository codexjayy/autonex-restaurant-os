import { Injectable, Logger } from '@nestjs/common';
import { CommunicationChannel, CommunicationStatus } from '@autonex/shared';
import {
  ICommunicationAdapter,
  InboundWebhookResult,
  SendMessagePayload,
  SendMessageResult,
} from './communication-adapter.interface';

@Injectable()
export class TwilioCommunicationAdapter implements ICommunicationAdapter {
  readonly providerName = 'TWILIO';
  private readonly logger = new Logger(TwilioCommunicationAdapter.name);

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
      this.logger.log(`[Twilio] Dispatched in sandbox mode to ${payload.recipientPhone}`);
      return {
        success: true,
        providerMessageId: `TW-SBX-${Date.now()}`,
        status: CommunicationStatus.SENT,
      };
    }

    try {
      // In production, config.apiKey contains "ACCOUNT_SID:AUTH_TOKEN"
      const [accountSid, authToken] = (config.apiKey || '').split(':');
      if (!accountSid || !authToken) {
        return {
          success: false,
          status: CommunicationStatus.FAILED,
          error: 'Twilio apiKey must be in format ACCOUNT_SID:AUTH_TOKEN',
        };
      }

      const isWhatsApp = payload.channel === CommunicationChannel.WHATSAPP;
      const fromPrefix = isWhatsApp ? 'whatsapp:' : '';
      const toPrefix = isWhatsApp ? 'whatsapp:' : '';

      const from = `${fromPrefix}${config.senderNumber || '+14155238886'}`;
      const to = `${toPrefix}${payload.recipientPhone}`;

      const formData = new URLSearchParams();
      formData.append('From', from);
      formData.append('To', to);
      formData.append('Body', payload.messageBody);

      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${basicAuth}`,
        },
        body: formData.toString(),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return {
          success: false,
          status: CommunicationStatus.FAILED,
          error: `Twilio HTTP ${response.status}: ${errorText}`,
        };
      }

      const resData = (await response.json()) as { sid?: string; status?: string };
      return {
        success: true,
        providerMessageId: resData.sid || `TW-${Date.now()}`,
        status: CommunicationStatus.SENT,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[Twilio] Error dispatching message: ${errorMsg}`);
      return {
        success: false,
        status: CommunicationStatus.FAILED,
        error: errorMsg,
      };
    }
  }

  verifyWebhookSignature(headers: Record<string, string>): boolean {
    return Boolean(headers['x-twilio-signature']);
  }

  parseInboundWebhook(body: Record<string, unknown>): InboundWebhookResult {
    const messageStatus = String(body.MessageStatus || body.SmsStatus || '').toLowerCase();
    let status: CommunicationStatus = CommunicationStatus.SENT;

    if (messageStatus === 'delivered') status = CommunicationStatus.DELIVERED;
    else if (messageStatus === 'read') status = CommunicationStatus.READ;
    else if (messageStatus === 'failed' || messageStatus === 'undelivered')
      status = CommunicationStatus.FAILED;

    const messageId = String(body.MessageSid || body.SmsSid || '');
    const bodyText = String(body.Body || '').toUpperCase();
    const isOptOut = bodyText === 'STOP' || bodyText === 'UNSUBSCRIBE';
    const rawPhone = String(body.From || '').replace('whatsapp:', '');

    return {
      providerMessageId: messageId || undefined,
      status,
      isOptOut,
      phone: rawPhone || undefined,
      rawPayload: body,
    };
  }
}
