import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode } from '@autonex/shared';
import type { EnvConfig } from '../../common/config/env.validation';

export interface GatewayOrderResult {
  gatewayOrderId: string;
  keyId: string;
  amountPaise: number;
  currency: 'INR';
  qrPayloadUrl: string;
  isMock: boolean;
}

export interface GatewayPaymentSnapshot {
  id: string;
  order_id: string;
  amount: number;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  error_description?: string | null;
}

export interface GatewayRefundResult {
  gatewayRefundId: string;
  status: 'processed' | 'pending';
}

export interface GatewayRefundSnapshot {
  gatewayRefundId: string;
  gatewayPaymentId: string;
  amountPaise: number;
  status: string;
  notes?: Record<string, string>;
}

export interface GatewayRefundFetchResult {
  ok: boolean;
  refunds: GatewayRefundSnapshot[];
  error?: string;
}

const MOCK_KEY_ID = 'rzp_test_autonex_mock';
const MOCK_KEY_SECRET = 'mock_razorpay_key_secret_for_dev_tests';

@Injectable()
export class RazorpayClientService {
  private readonly nodeEnv: string;
  private readonly keyId?: string;
  private readonly keySecret?: string;
  private readonly webhookSecret?: string;
  private readonly isMockMode: boolean;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.nodeEnv = String(
      this.configService.get('NODE_ENV', { infer: true }) ?? 'development',
    ).trim();
    this.keyId = this.configService.get('RAZORPAY_KEY_ID', { infer: true })?.trim() || undefined;
    this.keySecret =
      this.configService.get('RAZORPAY_KEY_SECRET', { infer: true })?.trim() || undefined;
    this.webhookSecret =
      this.configService.get('RAZORPAY_WEBHOOK_SECRET', { infer: true })?.trim() || undefined;

    const rawMockMode = this.configService.get('RAZORPAY_MOCK_MODE', { infer: true });
    const mockEnabled = rawMockMode === true || String(rawMockMode).toLowerCase() === 'true';

    if (this.nodeEnv === 'production') {
      if (mockEnabled) {
        throw new Error('RAZORPAY_MOCK_MODE cannot be enabled in production.');
      }
      if (!this.keyId || !this.keySecret || !this.webhookSecret) {
        throw new Error(
          'RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET are required in production.',
        );
      }
      if (
        this.webhookSecret.startsWith('dev_only_') ||
        this.keySecret === MOCK_KEY_SECRET ||
        this.keyId.startsWith(MOCK_KEY_ID)
      ) {
        throw new Error('Production Razorpay credentials cannot use dev/mock placeholders.');
      }
    }

    this.isMockMode = this.nodeEnv !== 'production' && mockEnabled;
  }

  getMockModeFlag(): boolean {
    return this.nodeEnv !== 'production' && this.isMockMode;
  }

  private resolveCheckoutSecret(): string | null {
    if (this.nodeEnv === 'production') {
      return this.keySecret ?? null;
    }
    if (this.keySecret) return this.keySecret;
    if (this.getMockModeFlag()) return MOCK_KEY_SECRET;
    return null;
  }

  private constantTimeHexEquals(expectedHex: string, suppliedHex?: string): boolean {
    if (!suppliedHex || expectedHex.length !== suppliedHex.length) {
      return false;
    }
    try {
      const a = Buffer.from(expectedHex, 'hex');
      const b = Buffer.from(suppliedHex, 'hex');
      return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader?: string): boolean {
    if (!this.webhookSecret || !rawBody || rawBody.length === 0 || !signatureHeader) {
      return false;
    }
    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    return this.constantTimeHexEquals(expected, signatureHeader.trim());
  }

  verifyCheckoutSignature(
    razorpayOrderId: string,
    razorpayPaymentId: string,
    signatureHex?: string,
  ): boolean {
    if (
      !this.getMockModeFlag() &&
      (razorpayOrderId.startsWith('order_mock_') || razorpayPaymentId.startsWith('pay_mock_'))
    ) {
      return false;
    }
    const secret = this.resolveCheckoutSecret();
    if (!secret || !razorpayOrderId || !razorpayPaymentId || !signatureHex) {
      return false;
    }
    const expected = createHmac('sha256', secret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    return this.constantTimeHexEquals(expected, signatureHex.trim());
  }

  computeMockCheckoutSignature(razorpayOrderId: string, razorpayPaymentId: string): string | null {
    if (!this.getMockModeFlag()) return null;
    const secret = this.resolveCheckoutSecret();
    if (!secret) return null;
    return createHmac('sha256', secret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
  }

  private basicAuthHeader(): string {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`;
  }

  async createOrder(params: {
    amountPaise: number;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<GatewayOrderResult> {
    if (this.getMockModeFlag()) {
      const gatewayOrderId = `order_mock_${randomBytes(6).toString('hex')}`;
      const rupees = (params.amountPaise / 100).toFixed(2);
      const qrPayloadUrl = `upi://pay?pa=autonex@mockupi&pn=AutoNex%20Restaurant&tr=${encodeURIComponent(gatewayOrderId)}&tn=${encodeURIComponent(params.receipt)}&am=${rupees}&cu=INR`;

      return {
        gatewayOrderId,
        keyId: this.keyId || MOCK_KEY_ID,
        amountPaise: params.amountPaise,
        currency: 'INR',
        qrPayloadUrl,
        isMock: true,
      };
    }

    if (!this.keyId || !this.keySecret) {
      throw new ServiceUnavailableException({
        code: ErrorCode.GATEWAY_ERROR,
        message: 'Razorpay payment gateway is not configured.',
      });
    }

    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: this.basicAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: 'INR',
        receipt: params.receipt.slice(0, 40),
        notes: params.notes,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ServiceUnavailableException({
        code: ErrorCode.GATEWAY_ERROR,
        message: `Razorpay order creation failed (${res.status}): ${text.slice(0, 140)}`,
      });
    }

    const data = (await res.json()) as { id: string; amount: number };
    const rupees = (params.amountPaise / 100).toFixed(2);
    return {
      gatewayOrderId: data.id,
      keyId: this.keyId,
      amountPaise: data.amount,
      currency: 'INR',
      qrPayloadUrl: `upi://pay?pa=merchant@razorpay&pn=AutoNex&tr=${encodeURIComponent(data.id)}&tn=${encodeURIComponent(params.receipt)}&am=${rupees}&cu=INR`,
      isMock: false,
    };
  }

  async fetchOrderPayments(gatewayOrderId: string): Promise<GatewayPaymentSnapshot[]> {
    if (this.getMockModeFlag()) {
      return [];
    }
    if (!this.keyId || !this.keySecret || gatewayOrderId.startsWith('order_mock_')) {
      return [];
    }

    const res = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(gatewayOrderId)}/payments`,
      {
        method: 'GET',
        headers: {
          Authorization: this.basicAuthHeader(),
        },
      },
    );
    if (!res.ok) {
      return [];
    }
    const data = (await res.json()) as { items?: GatewayPaymentSnapshot[] };
    return Array.isArray(data.items) ? data.items : [];
  }

  async fetchPaymentRefunds(gatewayPaymentId: string): Promise<GatewayRefundFetchResult> {
    if (this.getMockModeFlag()) {
      return { ok: false, refunds: [], error: 'Payment gateway is in mock mode.' };
    }
    if (!this.keyId || !this.keySecret) {
      return { ok: false, refunds: [], error: 'Razorpay gateway is not configured.' };
    }

    try {
      const res = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(gatewayPaymentId)}/refunds`,
        {
          method: 'GET',
          headers: { Authorization: this.basicAuthHeader() },
        },
      );
      if (!res.ok) {
        return {
          ok: false,
          refunds: [],
          error: `Gateway returned HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as {
        items?: Array<{
          id?: string;
          payment_id?: string;
          amount?: number;
          status?: string;
          notes?: Record<string, unknown>;
        }>;
      };
      const items = Array.isArray(data.items) ? data.items : [];
      const refunds: GatewayRefundSnapshot[] = items
        .filter((item) => typeof item.id === 'string')
        .map((item) => {
          const notes: Record<string, string> = {};
          if (item.notes && typeof item.notes === 'object') {
            for (const [k, v] of Object.entries(item.notes)) {
              if (typeof v === 'string') {
                notes[k] = v;
              }
            }
          }
          return {
            gatewayRefundId: item.id!,
            gatewayPaymentId: item.payment_id ?? gatewayPaymentId,
            amountPaise: typeof item.amount === 'number' ? item.amount : 0,
            status: item.status ?? 'pending',
            notes,
          };
        });
      return { ok: true, refunds };
    } catch (err) {
      return {
        ok: false,
        refunds: [],
        error: err instanceof Error ? err.message : 'Refund fetch error',
      };
    }
  }

  async createRefund(
    gatewayPaymentId: string,
    amountPaise: number,
    reason: string,
    metadata?: { refundId?: string; idempotencyKey?: string },
  ): Promise<GatewayRefundResult> {
    if (this.getMockModeFlag()) {
      return {
        gatewayRefundId: `rfnd_mock_${randomBytes(6).toString('hex')}`,
        status: 'processed',
      };
    }

    if (!this.keyId || !this.keySecret) {
      throw new ServiceUnavailableException({
        code: ErrorCode.GATEWAY_ERROR,
        message: 'Razorpay payment gateway is not configured.',
      });
    }

    if (gatewayPaymentId.startsWith('pay_mock_')) {
      throw new ServiceUnavailableException({
        code: ErrorCode.GATEWAY_ERROR,
        message: 'Mock payment IDs cannot be refunded when Razorpay mock mode is disabled.',
      });
    }

    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(gatewayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: this.basicAuthHeader(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          notes: {
            reason,
            ...(metadata?.refundId ? { refundId: metadata.refundId } : {}),
            ...(metadata?.idempotencyKey ? { idempotencyKey: metadata.idempotencyKey } : {}),
          },
        }),
      },
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ServiceUnavailableException({
        code: ErrorCode.GATEWAY_ERROR,
        message: `Razorpay refund failed (${res.status}): ${text.slice(0, 140)}`,
      });
    }

    const data = (await res.json()) as { id: string; status?: string };
    return {
      gatewayRefundId: data.id,
      status: data.status === 'processed' ? 'processed' : 'pending',
    };
  }
}
