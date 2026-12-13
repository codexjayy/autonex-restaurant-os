import { Module } from '@nestjs/common';
import { ManualAdminPaymentProvider } from './payment-provider/manual-admin-payment.provider';
import { RazorpaySubscriptionProvider } from './payment-provider/razorpay-subscription.provider';
import { SubscriptionPaymentService } from './payment-provider/subscription-payment.service';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionUpiService } from './subscription-upi.service';
import { SupportCasesService } from './support-cases.service';

@Module({
  controllers: [SubscriptionsController],
  providers: [
    SubscriptionsService,
    SubscriptionUpiService,
    SupportCasesService,
    ManualAdminPaymentProvider,
    RazorpaySubscriptionProvider,
    SubscriptionPaymentService,
  ],
  exports: [
    SubscriptionsService,
    SubscriptionUpiService,
    SupportCasesService,
    SubscriptionPaymentService,
    ManualAdminPaymentProvider,
    RazorpaySubscriptionProvider,
  ],
})
export class SubscriptionsModule {}
