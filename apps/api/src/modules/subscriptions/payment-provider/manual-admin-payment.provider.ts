import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  CheckoutSessionResult,
  CreateCheckoutParams,
  SubscriptionPaymentProvider,
  SubscriptionWebhookResult,
} from './subscription-payment-provider.interface';

export interface ManualPaymentParams {
  tenantId: string;
  planId: string;
  adminUserId: string;
  adminRole: string;
  paymentMethod: 'BANK_TRANSFER' | 'UPI_MANUAL' | 'CASH' | 'CHEQUE' | 'PROMOTIONAL_GRANT';
  paymentReference: string;
  amountPaise: number;
  notes?: string;
}

@Injectable()
export class ManualAdminPaymentProvider implements SubscriptionPaymentProvider {
  readonly name = 'manual_admin';
  private readonly logger = new Logger(ManualAdminPaymentProvider.name);

  async createCheckoutSession(params: CreateCheckoutParams): Promise<CheckoutSessionResult> {
    // For manual/admin or offline bank transfer, instructions and payment references are issued.
    const offlineRef = `ORDINO-OFFLINE-${Date.now().toString(36).toUpperCase()}`;

    return {
      provider: this.name,
      sessionId: offlineRef,
      providerSubscriptionId: offlineRef,
      amountPaise: params.totalPaise,
      currency: 'INR',
      isHosted: false,
      notes: {
        instructions:
          'Please complete payment via NEFT/RTGS or Company UPI and share the reference with AutoNex billing to activate your subscription.',
        reference: offlineRef,
        tenantId: params.tenantId,
        planCode: params.planCode,
      },
    };
  }

  verifyWebhookSignature(_rawBody: string | Buffer, _signature: string, _secret?: string): boolean {
    // Manual admin provider does not receive external webhook callbacks
    return false;
  }

  async processWebhookEvent(_payload: unknown): Promise<SubscriptionWebhookResult> {
    throw new BadRequestException('Manual payment provider does not process public webhooks.');
  }

  async cancelRemoteSubscription(_providerSubscriptionId: string): Promise<boolean> {
    return true;
  }
}
