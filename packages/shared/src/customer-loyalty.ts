import { CouponApplicableType, CouponDiscountType, ErrorCode } from './enums';

/**
 * Normalizes Indian mobile phone numbers.
 * Strips whitespace, dashes, leading 0 or +91 / 91 country codes.
 * Ensures remaining 10 digits begin with valid Indian mobile prefix [6-9].
 * Returns formatted standard international phone e.g. "+919876543210".
 */
export function normalizeIndianPhone(input: string): string {
  if (!input || typeof input !== 'string') {
    throw new Error(ErrorCode.INVALID_PHONE_NUMBER);
  }

  // Remove whitespace, dashes, parentheses
  let cleaned = input.trim().replace(/[\s\-()]/g, '');

  // Strip leading plus
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  }

  // Handle leading 91 or 0
  if (cleaned.startsWith('91') && cleaned.length === 12) {
    cleaned = cleaned.substring(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.substring(1);
  }

  // Validate exactly 10 digits starting with 6, 7, 8, or 9
  if (!/^[6-9]\d{9}$/.test(cleaned)) {
    throw new Error(ErrorCode.INVALID_PHONE_NUMBER);
  }

  return `+91${cleaned}`;
}

/**
 * Masks phone number for public or non-privileged displays (e.g. +91 98765 *****).
 */
export function maskIndianPhone(phone: string): string {
  if (!phone) return '';
  const normalized = phone.replace(/[^\d+]/g, '');
  if (normalized.length >= 10) {
    const visibleStart = normalized.slice(0, normalized.length - 5);
    return `${visibleStart}*****`;
  }
  return '*****';
}

export interface LoyaltyConfigModel {
  isEnabled: boolean;
  pointsPerHundredRupees: number;
  minOrderValuePaise: number;
  redemptionValuePaisePerPoint: number;
  maxRedemptionPercent: number;
  minPointsToRedeem: number;
}

/**
 * Calculates loyalty points earned on a purchase.
 * Integer-safe: points are calculated on each full ₹100 spent.
 */
export function calculateLoyaltyPointsEarned(
  subtotalPaise: number,
  config?: LoyaltyConfigModel | null,
): number {
  if (!config || !config.isEnabled) return 0;
  if (subtotalPaise < config.minOrderValuePaise) return 0;

  const hundredsSpent = Math.floor(subtotalPaise / 10000); // 10000 paise = ₹100
  return Math.max(0, hundredsSpent * config.pointsPerHundredRupees);
}

/**
 * Calculates loyalty points redemption discount.
 */
export function calculateLoyaltyPointsRedemption(params: {
  pointsToRedeem: number;
  availablePoints: number;
  subtotalPaise: number;
  config?: LoyaltyConfigModel | null;
}): {
  pointsRedeemed: number;
  discountPaise: number;
} {
  const { pointsToRedeem, availablePoints, subtotalPaise, config } = params;
  if (!config || !config.isEnabled || pointsToRedeem <= 0) {
    return { pointsRedeemed: 0, discountPaise: 0 };
  }

  if (pointsToRedeem < config.minPointsToRedeem) {
    throw new Error(ErrorCode.INSUFFICIENT_LOYALTY_POINTS);
  }

  if (pointsToRedeem > availablePoints) {
    throw new Error(ErrorCode.INSUFFICIENT_LOYALTY_POINTS);
  }

  // Max discount allowed by config percentage
  const maxAllowedDiscountPaise = Math.floor(
    (subtotalPaise * Math.min(100, Math.max(0, config.maxRedemptionPercent))) / 100,
  );

  const potentialDiscountPaise = pointsToRedeem * config.redemptionValuePaisePerPoint;

  if (potentialDiscountPaise > maxAllowedDiscountPaise) {
    throw new Error(ErrorCode.LOYALTY_REDEMPTION_LIMIT_EXCEEDED);
  }

  const effectiveDiscountPaise = Math.min(subtotalPaise, potentialDiscountPaise);

  return {
    pointsRedeemed: pointsToRedeem,
    discountPaise: effectiveDiscountPaise,
  };
}

export interface CouponModel {
  id: string;
  code: string;
  discountType: CouponDiscountType | string;
  discountValue: number;
  minBillAmountPaise: number;
  maxDiscountPaise?: number | null;
  validFrom: Date;
  validUntil: Date;
  usageLimitTotal?: number | null;
  timesUsed: number;
  applicableType: CouponApplicableType | string;
  targetCustomerId?: string | null;
  isActive: boolean;
}

/**
 * Validates and calculates coupon discount.
 */
export function calculateCouponDiscount(params: {
  coupon: CouponModel;
  subtotalPaise: number;
  customerId?: string | null;
  customerTotalVisits?: number;
  now?: Date;
}): {
  discountPaise: number;
} {
  const { coupon, subtotalPaise, customerId, customerTotalVisits = 0 } = params;
  const now = params.now ?? new Date();

  if (!coupon.isActive) {
    throw new Error(ErrorCode.COUPON_INACTIVE);
  }

  if (now < new Date(coupon.validFrom) || now > new Date(coupon.validUntil)) {
    throw new Error(ErrorCode.COUPON_EXPIRED);
  }

  if (subtotalPaise < coupon.minBillAmountPaise) {
    throw new Error(ErrorCode.COUPON_MIN_ORDER_NOT_MET);
  }

  if (coupon.usageLimitTotal != null && coupon.timesUsed >= coupon.usageLimitTotal) {
    throw new Error(ErrorCode.COUPON_USAGE_LIMIT_EXCEEDED);
  }

  // Customer targeting
  if (coupon.targetCustomerId && coupon.targetCustomerId !== customerId) {
    throw new Error(ErrorCode.COUPON_CUSTOMER_INELIGIBLE);
  }

  // First order only
  if (coupon.applicableType === CouponApplicableType.FIRST_ORDER_ONLY && customerTotalVisits > 0) {
    throw new Error(ErrorCode.COUPON_CUSTOMER_INELIGIBLE);
  }

  // Repeat customer only
  if (
    coupon.applicableType === CouponApplicableType.REPEAT_CUSTOMER_ONLY &&
    customerTotalVisits === 0
  ) {
    throw new Error(ErrorCode.COUPON_CUSTOMER_INELIGIBLE);
  }

  let discountPaise = 0;
  if (coupon.discountType === CouponDiscountType.FLAT_AMOUNT) {
    discountPaise = Math.min(subtotalPaise, coupon.discountValue);
  } else if (coupon.discountType === CouponDiscountType.PERCENTAGE) {
    // discountValue is in basis points (100 bps = 1%)
    const rawDiscount = Math.floor((subtotalPaise * coupon.discountValue) / 10000);
    discountPaise =
      coupon.maxDiscountPaise != null
        ? Math.min(rawDiscount, coupon.maxDiscountPaise)
        : rawDiscount;
    discountPaise = Math.min(subtotalPaise, discountPaise);
  }

  return { discountPaise };
}
