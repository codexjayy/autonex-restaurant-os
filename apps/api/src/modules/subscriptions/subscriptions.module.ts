import { Module } from '@nestjs/common';
import { ManualAdminPaymentProvider } from './payment-provider/manual-admin-payment.provider';
import { RazorpaySubscriptionProvider } from './payment-provider/razorpay-subscription.provider';
import { SubscriptionPaymentService } from './payment-provider/subscription-payment.service';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';
import { SupportCasesService } from './support-cases.service';

@Module({
  controllers: [SubscriptionsController],
  providers: [
    SubscriptionsService,
    SupportCasesService,
    ManualAdminPaymentProvider,
    RazorpaySubscriptionProvider,
    SubscriptionPaymentService,
  ],
  exports: [
    SubscriptionsService,
    SupportCasesService,
    SubscriptionPaymentService,
    ManualAdminPaymentProvider,
    RazorpaySubscriptionProvider,
  ],
})
export class SubscriptionsModule {}

