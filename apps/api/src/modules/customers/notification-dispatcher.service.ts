import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface CustomerNotificationPayload {
  tenantId: string;
  customerId: string;
  phoneMasked: string;
  eventType: 'POINTS_EARNED' | 'POINTS_REDEEMED' | 'COUPON_OFFER';
  templateParameters: Record<string, string | number>;
}

export interface NotificationProvider {
  name: string;
  isConfigured(): boolean;
  send(payload: CustomerNotificationPayload): Promise<{ success: boolean; messageId?: string }>;
}

/**
 * Safe, privacy-preserving notification dispatcher.
 * Future integration point for WhatsApp Business Cloud API / SMS gateways.
 * Stays inactive by default without logging raw customer phone numbers or secrets.
 */
@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);
  private readonly smsEnabled: boolean;
  private readonly whatsappEnabled: boolean;

  constructor(private readonly config: ConfigService) {
    this.smsEnabled = this.config.get<string>('NOTIFICATIONS_SMS_ENABLED') === 'true';
    this.whatsappEnabled = this.config.get<string>('NOTIFICATIONS_WHATSAPP_ENABLED') === 'true';
  }

  async dispatch(payload: CustomerNotificationPayload): Promise<void> {
    if (!this.smsEnabled && !this.whatsappEnabled) {
      // Safe no-op when provider is not configured/approved
      return;
    }

    try {
      this.logger.debug(
        `[NotificationReady] Event=${payload.eventType} Customer=${payload.customerId} Destination=${payload.phoneMasked}`,
      );
    } catch {
      // Ignore background notification exceptions to never break transactional ordering/billing
    }
  }
}

