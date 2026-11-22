import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import {
  CheckoutSessionResult,
  CreateCheckoutParams,
  SubscriptionPaymentProvider,
  SubscriptionWebhookResult,
} from './subscription-payment-provider.interface';

@Injectable()
export class RazorpaySubscriptionProvider implements SubscriptionPaymentProvider {
  readonly name = 'razorpay';
  private readonly logger = new Logger(RazorpaySubscriptionProvider.name);

  private readonly keyId = process.env.RAZORPAY_SUBSCRIPTION_KEY_ID ?? process.env.RAZORPAY_KEY_ID;
  private readonly keySecret =
    process.env.RAZORPAY_SUBSCRIPTION_KEY_SECRET ?? process.env.RAZORPAY_KEY_SECRET;
  private readonly webhookSecret = process.env.RAZORPAY_SUBSCRIPTION_WEBHOOK_SECRET;

  /**
   * Online Razorpay SaaS subscription mandates are intentionally pending live KYC verification.
   * We strictly prohibit mock/fake payments in production.
   */
  async createCheckoutSession(params: CreateCheckoutParams): Promise<CheckoutSessionResult> {
    if (!this.keyId || !this.keySecret) {
      this.logger.warn(
        `Subscription checkout requested for tenant ${params.tenantId} (${params.planCode}), but Razorpay SaaS credentials are not configured (KYC pending).`,
      );
      throw new ServiceUnavailableException({
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
        message:
          'Online SaaS subscription payment gateway is pending Razorpay merchant account activation. To activate or renew your ORDINO license immediately, please contact your AutoNex account manager or AutoNex Support.',
        planCode: params.planCode,
        amountPaise: params.totalPaise,
      });
    }

    // When live credentials become available after KYC approval:
    // This will call the Razorpay Subscriptions API (POST /v1/subscriptions)
    // with recurring plan ID, total_count, and customer notification flags.
    throw new ServiceUnavailableException({
      code: 'PAYMENT_GATEWAY_PENDING_ACTIVATION',
      message:
        'ORDINO Razorpay SaaS subscription mandates are being configured for production rollout. Offline and Admin-assisted licensing is active.',
    });
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string, secret?: string): boolean {
    const activeSecret = secret ?? this.webhookSecret;
    if (!activeSecret) {
      this.logger.error('Razorpay subscription webhook secret is not configured.');
      return false;
    }

    try {
      const hmac = crypto.createHmac('sha256', activeSecret);
      const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
      hmac.update(bodyBuffer);
      const digest = hmac.digest('hex');
      const digestBuffer = Buffer.from(digest, 'utf8');
      const signatureBuffer = Buffer.from(signature, 'utf8');
      if (digestBuffer.length !== signatureBuffer.length) {
        return false;
      }
      return crypto.timingSafeEqual(digestBuffer, signatureBuffer);
    } catch (err) {
      this.logger.error('Failed to verify Razorpay webhook signature', err);
      return false;
    }
  }

  async processWebhookEvent(payload: any): Promise<SubscriptionWebhookResult> {
    if (!payload || typeof payload !== 'object') {
      throw new BadRequestException('Invalid webhook payload structure');
    }

    const event = payload.event as string;
    const subEntity = payload.payload?.subscription?.entity;
    const paymentEntity = payload.payload?.payment?.entity;

    const providerSubscriptionId = subEntity?.id;
    const tenantId = subEntity?.notes?.tenantId;
    const paymentRef = paymentEntity?.id ?? providerSubscriptionId;
    const amountPaise = paymentEntity?.amount ?? subEntity?.plan_amount ?? 0;

    switch (event) {
      case 'subscription.charged':
      case 'subscription.activated':
        return {
          handled: true,
          eventType: event as any,
          tenantId,
          providerSubscriptionId,
          paymentRef,
          amountPaise,
          status: 'ACTIVE',
          rawEvent: payload,
        };

      case 'subscription.pending':
      case 'payment.failed':
        return {
          handled: true,
          eventType: event as any,
          tenantId,
          providerSubscriptionId,
          paymentRef,
          amountPaise,
          status: 'PAST_DUE',
          rawEvent: payload,
        };

      case 'subscription.halted':
        return {
          handled: true,
          eventType: 'subscription.halted',
          tenantId,
          providerSubscriptionId,
          status: 'EXPIRED',
          rawEvent: payload,
        };

      case 'subscription.cancelled':
        return {
          handled: true,
          eventType: 'subscription.cancelled',
          tenantId,
          providerSubscriptionId,
          status: 'CANCELLED',
          rawEvent: payload,
        };

      default:
        this.logger.log(`Unhandled Razorpay subscription webhook event: ${event}`);
        return {
          handled: false,
          eventType: event as any,
          rawEvent: payload,
        };
    }
  }

  async cancelRemoteSubscription(_providerSubscriptionId: string): Promise<boolean> {
    if (!this.keyId || !this.keySecret) {
      this.logger.warn('Remote subscription cancel requested without Razorpay credentials.');
      return false;
    }
    // Future Razorpay subscription cancel API call: POST /v1/subscriptions/:id/cancel
    return true;
  }
}
