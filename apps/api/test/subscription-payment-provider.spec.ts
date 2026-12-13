import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ManualAdminPaymentProvider } from '../src/modules/subscriptions/payment-provider/manual-admin-payment.provider';
import { SubscriptionPaymentService } from '../src/modules/subscriptions/payment-provider/subscription-payment.service';

describe('Subscription Payment Provider Abstraction (ORDINO SaaS — Direct UPI / Manual Admin)', () => {
  let manualProvider: ManualAdminPaymentProvider;
  let paymentService: SubscriptionPaymentService;

  beforeEach(() => {
    manualProvider = new ManualAdminPaymentProvider();
    paymentService = new SubscriptionPaymentService(manualProvider);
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

  describe('SubscriptionPaymentService', () => {
    it('dispatches checkout to manual_admin by default and rejects removed razorpay provider', async () => {
      const manualCheckout = await paymentService.createCheckout({
        tenantId: 'tenant-123',
        planId: 'plan-pro',
        planCode: 'PRO',
        planName: 'Pro',
        billingCycle: 'MONTHLY' as any,
        amountPaise: 299900,
        taxPaise: 53982,
        totalPaise: 353882,
        restaurantName: 'Bistro Elite',
      });

      expect(manualCheckout.provider).toBe('manual_admin');
      expect(manualCheckout.amountPaise).toBe(353882);

      await expect(paymentService.createCheckout({} as any, 'razorpay')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejects unauthorized webhook attempts on manual_admin provider', async () => {
      await expect(
        paymentService.handleWebhook('manual_admin', 'raw_body', 'bad_sig', {}),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
