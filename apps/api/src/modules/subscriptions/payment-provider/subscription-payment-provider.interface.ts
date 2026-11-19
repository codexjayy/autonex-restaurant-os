import { SubscriptionBillingCycle } from '@autonex/shared';

export interface CreateCheckoutParams {
  tenantId: string;
  planId: string;
  planCode: string;
  planName: string;
  billingCycle: SubscriptionBillingCycle;
  amountPaise: number;
  taxPaise: number;
  totalPaise: number;
  restaurantName: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  returnUrl?: string;
}

export interface CheckoutSessionResult {
  provider: string;
  sessionId?: string;
  checkoutUrl?: string;
  providerSubscriptionId?: string;
  amountPaise: number;
  currency: string;
  keyId?: string;
  notes?: Record<string, string>;
  isHosted: boolean;
}

export type WebhookSubscriptionEventType =
  | 'subscription.authenticated'
  | 'subscription.activated'
  | 'subscription.charged'
  | 'subscription.pending'
  | 'subscription.halted'
  | 'subscription.cancelled'
  | 'subscription.completed'
  | 'payment.failed';

export interface SubscriptionWebhookResult {
  handled: boolean;
  eventType: WebhookSubscriptionEventType;
  tenantId?: string;
  subscriptionId?: string;
  providerSubscriptionId?: string;
  paymentRef?: string;
  amountPaise?: number;
  periodStart?: Date;
  periodEnd?: Date;
  status?: 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';
  rawEvent?: unknown;
}

export interface SubscriptionPaymentProvider {
  readonly name: string;

  /**
   * Generates a checkout session or subscription mandate registration token.
   */
  createCheckoutSession(params: CreateCheckoutParams): Promise<CheckoutSessionResult>;

  /**
   * Verifies the cryptographic webhook signature from the payment provider.
   */
  verifyWebhookSignature(rawBody: string | Buffer, signature: string, secret?: string): boolean;

  /**
   * Processes an incoming verified webhook payload into normalized subscription state updates.
   */
  processWebhookEvent(payload: unknown): Promise<SubscriptionWebhookResult>;

  /**
   * Cancels a recurring subscription at the provider level.
   */
  cancelRemoteSubscription?(providerSubscriptionId: string): Promise<boolean>;
}
