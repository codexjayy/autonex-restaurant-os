import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { ManualAdminPaymentProvider } from '../src/modules/subscriptions/payment-provider/manual-admin-payment.provider';
import { RazorpaySubscriptionProvider } from '../src/modules/subscriptions/payment-provider/razorpay-subscription.provider';
import { SubscriptionPaymentService } from '../src/modules/subscriptions/payment-provider/subscription-payment.service';

describe('Subscription Payment Provider Abstraction (ORDINO SaaS)', () => {
  let manualProvider: ManualAdminPaymentProvider;
  let razorpayProvider: RazorpaySubscriptionProvider;
  let paymentService: SubscriptionPaymentService;

  beforeEach(() => {
    manualProvider = new ManualAdminPaymentProvider();
    razorpayProvider = new RazorpaySubscriptionProvider();
    paymentService = new SubscriptionPaymentService(manualProvider, razorpayProvider);
  });

  describe('ManualAdminPaymentProvider', () => {
    it('creates an offline/manual instruction checkout with unique reference and paise totals', async () => {
      const checkout = await manualProvider.createCheckoutSession({
        tenantId: 'tenant-123',
        planId: 'plan-starter',
        planCode: 'STARTER',
        planName: 'Starter',
        billingCycle: 'MONTHLY' as any,
        amountPaise: 99900,
        taxPaise: 17982,
        totalPaise: 117882,
        restaurantName: 'Cafe Test',
      });

      expect(checkout.provider).toBe('manual_admin');
      expect(checkout.isHosted).toBe(false);
      expect(checkout.amountPaise).toBe(117882);
      expect(checkout.currency).toBe('INR');
      expect(checkout.notes?.reference).toContain('ORDINO-OFFLINE-');
    });

    it('rejects external public webhooks on manual provider', async () => {
      expect(manualProvider.verifyWebhookSignature('payload', 'sig')).toBe(false);
      await expect(manualProvider.processWebhookEvent({})).rejects.toThrow(BadRequestException);
    });
  });

  describe('RazorpaySubscriptionProvider', () => {
    it('throws ServiceUnavailableException when credentials are not configured or pending KYC', async () => {
      delete process.env.RAZORPAY_SUBSCRIPTION_KEY_ID;
      delete process.env.RAZORPAY_KEY_ID;

      await expect(
        razorpayProvider.createCheckoutSession({
          tenantId: 'tenant-123',
          planId: 'plan-growth',
          planCode: 'GROWTH',
          planName: 'Growth',
          billingCycle: 'YEARLY' as any,
          amountPaise: 1999000,
          taxPaise: 359820,
          totalPaise: 2358820,
          restaurantName: 'Grand Restaurant',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('cryptographically validates webhook signature using timingSafeEqual', () => {
      const secret = 'test_webhook_secret_key_123';
      const body = JSON.stringify({ event: 'subscription.charged', id: 'sub_123' });
      const validSig = crypto.createHmac('sha256', secret).update(body).digest('hex');

      expect(razorpayProvider.verifyWebhookSignature(body, validSig, secret)).toBe(true);
      expect(razorpayProvider.verifyWebhookSignature(body, 'invalid_signature_hex', secret)).toBe(
        false,
      );
    });

    it('maps webhook events to normalized subscription status without faking payments', async () => {
      const chargedEvent = {
        event: 'subscription.charged',
        payload: {
          subscription: {
            entity: {
              id: 'sub_rzp_999',
              notes: { tenantId: 'tenant-456' },
            },
          },
          payment: {
            entity: {
              id: 'pay_rzp_888',
              amount: 117882,
            },
          },
        },
      };

      const result = await razorpayProvider.processWebhookEvent(chargedEvent);
      expect(result.handled).toBe(true);
      expect(result.eventType).toBe('subscription.charged');
      expect(result.status).toBe('ACTIVE');
      expect(result.tenantId).toBe('tenant-456');
      expect(result.paymentRef).toBe('pay_rzp_888');
      expect(result.amountPaise).toBe(117882);

      const haltedEvent = {
        event: 'subscription.halted',
        payload: {
          subscription: {
            entity: {
              id: 'sub_rzp_999',
              notes: { tenantId: 'tenant-456' },
            },
          },
        },
      };
      const haltedResult = await razorpayProvider.processWebhookEvent(haltedEvent);
      expect(haltedResult.status).toBe('EXPIRED');
    });
  });

  describe('SubscriptionPaymentService', () => {
    it('dispatches checkout to registered provider and throws on missing provider', async () => {
      const manualCheckout = await paymentService.createCheckout(
        {
          tenantId: 'tenant-123',
          planId: 'plan-pro',
          planCode: 'PRO',
          planName: 'Pro',
          billingCycle: 'MONTHLY' as any,
          amountPaise: 299900,
          taxPaise: 53982,
          totalPaise: 353882,
          restaurantName: 'Bistro Elite',
        },
        'manual_admin',
      );

      expect(manualCheckout.provider).toBe('manual_admin');
      expect(manualCheckout.amountPaise).toBe(353882);

      await expect(
        paymentService.createCheckout({} as any, 'unsupported_gateway'),
      ).rejects.toThrow();
    });

    it('throws UnauthorizedException when webhook signature fails verification', async () => {
      await expect(
        paymentService.handleWebhook('razorpay', 'raw_body', 'bad_sig', {}),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
