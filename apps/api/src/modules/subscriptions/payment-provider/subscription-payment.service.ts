import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ManualAdminPaymentProvider } from './manual-admin-payment.provider';
import { RazorpaySubscriptionProvider } from './razorpay-subscription.provider';
import {
  CheckoutSessionResult,
  CreateCheckoutParams,
  SubscriptionPaymentProvider,
  SubscriptionWebhookResult,
} from './subscription-payment-provider.interface';

@Injectable()
export class SubscriptionPaymentService {
  private readonly logger = new Logger(SubscriptionPaymentService.name);
  private readonly providers = new Map<string, SubscriptionPaymentProvider>();

  constructor(
    private readonly manualAdminProvider: ManualAdminPaymentProvider,
    private readonly razorpayProvider: RazorpaySubscriptionProvider,
  ) {
    this.registerProvider(this.manualAdminProvider);
    this.registerProvider(this.razorpayProvider);
  }

  registerProvider(provider: SubscriptionPaymentProvider): void {
    this.providers.set(provider.name.toLowerCase(), provider);
  }

  getProvider(name = 'razorpay'): SubscriptionPaymentProvider {
    const provider = this.providers.get(name.toLowerCase());
    if (!provider) {
      throw new NotFoundException(`Subscription payment provider '${name}' not supported.`);
    }
    return provider;
  }

  async createCheckout(
    params: CreateCheckoutParams,
    providerName = 'razorpay',
  ): Promise<CheckoutSessionResult> {
    const provider = this.getProvider(providerName);
    return provider.createCheckoutSession(params);
  }

  async handleWebhook(
    providerName: string,
    rawBody: string | Buffer,
    signature: string,
    payload: unknown,
  ): Promise<SubscriptionWebhookResult> {
    const provider = this.getProvider(providerName);

    const isValid = provider.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      this.logger.warn(`Invalid webhook signature from provider: ${providerName}`);
      throw new UnauthorizedException('Invalid subscription webhook signature');
    }

    return provider.processWebhookEvent(payload);
  }
}
