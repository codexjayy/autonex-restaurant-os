import { CommunicationChannel, CommunicationStatus, CommunicationType } from '@autonex/shared';

export interface SendMessagePayload {
  tenantId: string;
  outletId?: string;
  recipientPhone?: string;
  recipientEmail?: string;
  channel: CommunicationChannel;
  type: CommunicationType;
  messageBody: string;
  templateName: string;
  variables: Record<string, string | number>;
}

export interface SendMessageResult {
  success: boolean;
  providerMessageId?: string;
  status: CommunicationStatus;
  error?: string;
}

export interface InboundWebhookResult {
  providerMessageId?: string;
  status?: CommunicationStatus;
  isOptOut?: boolean;
  phone?: string;
  rawPayload?: Record<string, unknown>;
}

export interface ICommunicationAdapter {
  readonly providerName: string;

  send(
    payload: SendMessagePayload,
    config: {
      apiKey?: string | null;
      apiEndpoint?: string | null;
      senderNumber?: string | null;
      isSandbox?: boolean;
    },
  ): Promise<SendMessageResult>;

  verifyWebhookSignature(headers: Record<string, string>, rawBody: string, secret: string): boolean;

  parseInboundWebhook(body: Record<string, unknown>): InboundWebhookResult;
}
