import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CouponApplicableType, CouponDiscountType, ErrorCode } from './enums';
import {
  calculateCouponDiscount,
  calculateLoyaltyPointsEarned,
  calculateLoyaltyPointsRedemption,
  maskIndianPhone,
  normalizeIndianPhone,
} from './customer-loyalty';

describe('Customer & Loyalty Shared Utilities', () => {
  describe('normalizeIndianPhone', () => {
    it('normalizes 10 digit Indian numbers', () => {
      assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
      assert.equal(normalizeIndianPhone(' 9876543210 '), '+919876543210');
      assert.equal(normalizeIndianPhone('+919876543210'), '+919876543210');
      assert.equal(normalizeIndianPhone('09876543210'), '+919876543210');
      assert.equal(normalizeIndianPhone('919876543210'), '+919876543210');
      assert.equal(normalizeIndianPhone('+91 98765-43210'), '+919876543210');
    });

    it('rejects invalid numbers', () => {
      assert.throws(() => normalizeIndianPhone('1234567890'), {
        message: ErrorCode.INVALID_PHONE_NUMBER,
      });
      assert.throws(() => normalizeIndianPhone('98765'), {
        message: ErrorCode.INVALID_PHONE_NUMBER,
      });
      assert.throws(() => normalizeIndianPhone('abcdefghij'), {
        message: ErrorCode.INVALID_PHONE_NUMBER,
      });
    });
  });

  describe('maskIndianPhone', () => {
    it('masks the last 5 digits', () => {
      assert.equal(maskIndianPhone('+919876543210'), '+9198765*****');
    });
  });

  describe('calculateLoyaltyPointsEarned', () => {
    const config = {
      isEnabled: true,
      pointsPerHundredRupees: 5,
      minOrderValuePaise: 10000, // ₹100
      redemptionValuePaisePerPoint: 100, // 1 point = ₹1
      maxRedemptionPercent: 50,
      minPointsToRedeem: 20,
    };

    it('earns correct points on eligible subtotal', () => {
      // ₹550 = 55000 paise -> 5 hundreds -> 5 * 5 = 25 points
      assert.equal(calculateLoyaltyPointsEarned(55000, config), 25);
    });

    it('returns 0 when below minimum order value', () => {
      assert.equal(calculateLoyaltyPointsEarned(8000, config), 0);
    });

    it('returns 0 when loyalty program is disabled', () => {
      assert.equal(calculateLoyaltyPointsEarned(55000, { ...config, isEnabled: false }), 0);
    });
  });

  describe('calculateLoyaltyPointsRedemption', () => {
    const config = {
      isEnabled: true,
      pointsPerHundredRupees: 5,
      minOrderValuePaise: 10000,
      redemptionValuePaisePerPoint: 100, // 1 pt = ₹1 = 100 paise
      maxRedemptionPercent: 50, // max 50%
      minPointsToRedeem: 20,
    };

    it('allows valid redemption', () => {
      const res = calculateLoyaltyPointsRedemption({
        pointsToRedeem: 30,
        availablePoints: 50,
        subtotalPaise: 50000,
        config,
      });
      assert.equal(res.pointsRedeemed, 30);
      assert.equal(res.discountPaise, 3000);
    });

    it('rejects below minPointsToRedeem', () => {
      assert.throws(
        () =>
          calculateLoyaltyPointsRedemption({
            pointsToRedeem: 15,
            availablePoints: 50,
            subtotalPaise: 50000,
            config,
          }),
        { message: ErrorCode.INSUFFICIENT_LOYALTY_POINTS },
      );
    });

    it('rejects more than available points', () => {
      assert.throws(
        () =>
          calculateLoyaltyPointsRedemption({
            pointsToRedeem: 60,
            availablePoints: 50,
            subtotalPaise: 50000,
            config,
          }),
        { message: ErrorCode.INSUFFICIENT_LOYALTY_POINTS },
      );
    });

    it('rejects exceeding maxRedemptionPercent', () => {
      assert.throws(
        () =>
          calculateLoyaltyPointsRedemption({
            pointsToRedeem: 60,
            availablePoints: 100,
            subtotalPaise: 10000,
            config,
          }),
        { message: ErrorCode.LOYALTY_REDEMPTION_LIMIT_EXCEEDED },
      );
    });
  });

  describe('calculateCouponDiscount', () => {
    const now = new Date('2026-11-18T12:00:00Z');
    const flatCoupon = {
      id: 'c-1',
      code: 'FLAT50',
      discountType: CouponDiscountType.FLAT_AMOUNT,
      discountValue: 5000, // ₹50
      minBillAmountPaise: 20000, // ₹200
      maxDiscountPaise: null,
      validFrom: new Date('2026-11-01T00:00:00Z'),
      validUntil: new Date('2026-11-30T23:59:59Z'),
      timesUsed: 5,
      usageLimitTotal: 100,
      applicableType: CouponApplicableType.ALL,
      isActive: true,
    };

    const pctCoupon = {
      id: 'c-2',
      code: 'SAVE20',
      discountType: CouponDiscountType.PERCENTAGE,
      discountValue: 2000, // 20%
      minBillAmountPaise: 30000, // ₹300
      maxDiscountPaise: 10000, // ₹100 max cap
      validFrom: new Date('2026-11-01T00:00:00Z'),
      validUntil: new Date('2026-11-30T23:59:59Z'),
      timesUsed: 10,
      usageLimitTotal: 50,
      applicableType: CouponApplicableType.ALL,
      isActive: true,
    };

    it('applies flat discount when min order is met', () => {
      const res = calculateCouponDiscount({
        coupon: flatCoupon,
        subtotalPaise: 25000, // ₹250
        now,
      });
      assert.equal(res.discountPaise, 5000);
    });

    it('throws when order subtotal is below minimum', () => {
      assert.throws(
        () =>
          calculateCouponDiscount({
            coupon: flatCoupon,
            subtotalPaise: 15000, // ₹150 < ₹200
            now,
          }),
        { message: ErrorCode.COUPON_MIN_ORDER_NOT_MET },
      );
    });

    it('applies percentage discount capped by maxDiscountPaise', () => {
      const res = calculateCouponDiscount({
        coupon: pctCoupon,
        subtotalPaise: 100000, // ₹1000
        now,
      });
      assert.equal(res.discountPaise, 10000);
    });

    it('respects first-order and repeat customer targeting', () => {
      const firstOrderCoupon = {
        ...flatCoupon,
        code: 'WELCOME',
        applicableType: CouponApplicableType.FIRST_ORDER_ONLY,
      };

      const res1 = calculateCouponDiscount({
        coupon: firstOrderCoupon,
        subtotalPaise: 25000,
        customerTotalVisits: 0,
        now,
      });
      assert.equal(res1.discountPaise, 5000);

      assert.throws(
        () =>
          calculateCouponDiscount({
            coupon: firstOrderCoupon,
            subtotalPaise: 25000,
            customerTotalVisits: 2,
            now,
          }),
        { message: ErrorCode.COUPON_CUSTOMER_INELIGIBLE },
      );
    });
  });
});
