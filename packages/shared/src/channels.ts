import * as crypto from 'crypto';
import { OrderChannel } from './enums';

export interface CalculateAggregatorPayoutParams {
  grossItemTotalPaise: number;
  packagingChargePaise?: number;
  taxesPaise?: number;
  deliveryFeePaidByCustomerPaise?: number;
  commissionRateBps: number; // e.g. 1800 for 18.00%
  restaurantDiscountFundedPaise?: number;
  includeTds?: boolean; // Section 194-O 1% TDS
}

export interface AggregatorPayoutBreakdown {
  grossItemTotalPaise: number;
  packagingChargePaise: number;
  taxesPaise: number;
  deliveryFeePaidByCustomerPaise: number;
  grossOrderValuePaise: number;
  commissionRateBps: number;
  baseCommissionPaise: number;
  gstOnCommissionPaise: number; // 18% GST on aggregator commission
  tcsPaise: number; // 1% TCS under GST Section 52
  tdsPaise: number; // 1% TDS under Section 194-O
  restaurantDiscountFundedPaise: number;
  totalDeductionsPaise: number;
  netPayoutPaise: number;
}

/**
 * Calculates deterministic aggregator settlement payout in integer paise
 * adhering to Indian commercial F&B taxation rules (18% GST on Commission + 1% TCS).
 */
export function calculateAggregatorPayoutPaise(
  params: CalculateAggregatorPayoutParams,
): AggregatorPayoutBreakdown {
  const grossItemTotalPaise = Math.max(0, Math.round(params.grossItemTotalPaise));
  const packagingChargePaise = Math.max(0, Math.round(params.packagingChargePaise ?? 0));
  const taxesPaise = Math.max(0, Math.round(params.taxesPaise ?? 0));
  const deliveryFeePaidByCustomerPaise = Math.max(
    0,
    Math.round(params.deliveryFeePaidByCustomerPaise ?? 0),
  );
  const commissionRateBps = Math.max(0, Math.round(params.commissionRateBps));
  const restaurantDiscountFundedPaise = Math.max(
    0,
    Math.round(params.restaurantDiscountFundedPaise ?? 0),
  );

  const grossOrderValuePaise =
    grossItemTotalPaise + packagingChargePaise + taxesPaise + deliveryFeePaidByCustomerPaise;

  // 1. Base aggregator commission on net items (gross items minus funded discount)
  const commissionableAmountPaise = Math.max(
    0,
    grossItemTotalPaise - restaurantDiscountFundedPaise,
  );
  const baseCommissionPaise = Math.round((commissionableAmountPaise * commissionRateBps) / 10000);

  // 2. 18% GST on aggregator service fee/commission (9% CGST + 9% SGST / 18% IGST)
  const gstOnCommissionPaise = Math.round((baseCommissionPaise * 1800) / 10000);

  // 3. 1% Tax Collected at Source (TCS) under Section 52 of CGST Act on net taxable value
  const tcsPaise = Math.round((commissionableAmountPaise * 100) / 10000);

  // 4. 1% Tax Deducted at Source (TDS) under Section 194-O if applicable
  const tdsPaise = params.includeTds ? Math.round((commissionableAmountPaise * 100) / 10000) : 0;

  const totalDeductionsPaise =
    baseCommissionPaise +
    gstOnCommissionPaise +
    tcsPaise +
    tdsPaise +
    restaurantDiscountFundedPaise;

  const netPayoutPaise = Math.max(0, grossOrderValuePaise - totalDeductionsPaise);

  return {
    grossItemTotalPaise,
    packagingChargePaise,
    taxesPaise,
    deliveryFeePaidByCustomerPaise,
    grossOrderValuePaise,
    commissionRateBps,
    baseCommissionPaise,
    gstOnCommissionPaise,
    tcsPaise,
    tdsPaise,
    restaurantDiscountFundedPaise,
    totalDeductionsPaise,
    netPayoutPaise,
  };
}

export interface NormalizedChannelOrderItem {
  externalItemId: string;
  name: string;
  quantity: number;
  pricePaise: number;
  notes?: string;
  modifiers?: Array<{
    name: string;
    pricePaise: number;
  }>;
}

export interface NormalizedChannelOrder {
  channel: OrderChannel;
  channelOrderId: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  orderType: 'DELIVERY' | 'TAKEAWAY' | 'DINE_IN';
  items: NormalizedChannelOrderItem[];
  subtotalPaise: number;
  packagingChargePaise: number;
  deliveryChargePaise: number;
  taxesPaise: number;
  totalPaise: number;
  notes?: string;
  prepTimeMinutes?: number;
  riderName?: string;
  riderPhone?: string;
  rawPayload?: Record<string, unknown>;
}

export interface ChannelActionResponse {
  success: boolean;
  channel: OrderChannel;
  channelOrderId: string;
  action: string;
  timestamp: string;
  details?: Record<string, unknown>;
}

export interface ChannelBadgeStyle {
  label: string;
  badgeBg: string;
  badgeText: string;
  borderColor: string;
}

export function getChannelBadgeStyle(channel: OrderChannel): ChannelBadgeStyle {
  switch (channel) {
    case OrderChannel.ZOMATO:
      return {
        label: 'Zomato',
        badgeBg: 'bg-red-500/10 text-red-500 hover:bg-red-500/20',
        badgeText: 'text-red-500',
        borderColor: 'border-red-500/30',
      };
    case OrderChannel.SWIGGY:
      return {
        label: 'Swiggy',
        badgeBg: 'bg-orange-500/10 text-orange-500 hover:bg-orange-500/20',
        badgeText: 'text-orange-500',
        borderColor: 'border-orange-500/30',
      };
    case OrderChannel.ONDC:
      return {
        label: 'ONDC Network',
        badgeBg: 'bg-blue-500/10 text-blue-500 hover:bg-blue-500/20',
        badgeText: 'text-blue-500',
        borderColor: 'border-blue-500/30',
      };
    case OrderChannel.MAGICPIN:
      return {
        label: 'Magicpin',
        badgeBg: 'bg-purple-500/10 text-purple-500 hover:bg-purple-500/20',
        badgeText: 'text-purple-500',
        borderColor: 'border-purple-500/30',
      };
    case OrderChannel.DIRECT_ONLINE:
      return {
        label: 'Direct Online',
        badgeBg: 'bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20',
        badgeText: 'text-emerald-500',
        borderColor: 'border-emerald-500/30',
      };
    case OrderChannel.DINE_IN_QR:
      return {
        label: 'Table QR',
        badgeBg: 'bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20',
        badgeText: 'text-indigo-500',
        borderColor: 'border-indigo-500/30',
      };
    case OrderChannel.POS:
    default:
      return {
        label: 'POS Counter',
        badgeBg: 'bg-slate-500/10 text-slate-400 hover:bg-slate-500/20',
        badgeText: 'text-slate-400',
        borderColor: 'border-slate-500/30',
      };
  }
}

/**
 * Validates HMAC SHA-256 webhook signatures from aggregators using timing-safe comparison.
 */
export function verifyChannelWebhookSignature(
  rawBody: string | Buffer,
  providedSignature: string | undefined,
  secret: string,
): boolean {
  if (!providedSignature || !secret) return false;

  const bodyStr = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(bodyStr);
  const expectedSignature = hmac.digest('hex');

  // Also support base64 encoded signatures if provided
  const expectedBase64 = hmac.digest('base64');

  const cleanProvided = providedSignature.replace(/^sha256=/, '').trim();

  try {
    const bufA = Buffer.from(cleanProvided);
    const bufB = Buffer.from(expectedSignature);
    if (bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)) {
      return true;
    }

    const bufC = Buffer.from(expectedBase64);
    if (bufA.length === bufC.length && crypto.timingSafeEqual(bufA, bufC)) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}
