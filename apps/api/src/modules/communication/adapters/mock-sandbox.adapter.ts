import { Injectable, Logger } from '@nestjs/common';
import { CommunicationStatus } from '@autonex/shared';
import {
  ICommunicationAdapter,
  InboundWebhookResult,
  SendMessagePayload,
  SendMessageResult,
} from './communication-adapter.interface';

@Injectable()
export class MockSandboxCommunicationAdapter implements ICommunicationAdapter {
  readonly providerName = 'MOCK_SANDBOX';
  private readonly logger = new Logger(MockSandboxCommunicationAdapter.name);

  async send(
    payload: SendMessagePayload,
    _config: {
      apiKey?: string | null;
      apiEndpoint?: string | null;
      senderNumber?: string | null;
      isSandbox?: boolean;
    },
  ): Promise<SendMessageResult> {
    const isFailurePhone = payload.recipientPhone?.includes('9999999999');
    const isSimulateFail = payload.messageBody?.includes('[SIMULATE_FAIL]');

    if (isFailurePhone || isSimulateFail) {
      this.logger.warn(
        `[MockSandbox] Simulated failure for recipient=${payload.recipientPhone || payload.recipientEmail} channel=${payload.channel}`,
      );
      return {
        success: false,
        status: CommunicationStatus.FAILED,
        error: 'Simulated downstream carrier rejection in sandbox mode',
      };
    }

    const providerMessageId = `MOCK-${payload.channel}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    this.logger.log(
      `[MockSandbox] Message sent successfully. id=${providerMessageId} channel=${payload.channel} to=${payload.recipientPhone || payload.recipientEmail}`,
    );

    return {
      success: true,
      providerMessageId,
      status: CommunicationStatus.SENT,
    };
  }

  verifyWebhookSignature(): boolean {
    return true;
  }

  parseInboundWebhook(body: Record<string, unknown>): InboundWebhookResult {
    const status = (body.status as CommunicationStatus) || CommunicationStatus.DELIVERED;
    const providerMessageId = (body.messageId as string) || (body.providerMessageId as string);
    const phone = body.phone as string | undefined;
    const isOptOut = body.text === 'STOP' || body.text === 'UNSUBSCRIBE';

    return {
      providerMessageId,
      status,
      isOptOut,
      phone,
      rawPayload: body,
    };
  }
}
