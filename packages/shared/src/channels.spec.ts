import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import { OrderChannel } from './enums';
import {
  calculateAggregatorPayoutPaise,
  getChannelBadgeStyle,
  verifyChannelWebhookSignature,
} from './channels';

describe('Channel Abstraction & Indian Aggregator Economics (Phase 4A)', () => {
  it('calculates Zomato 18% commission and Indian GST / TCS deductions in exact paise', () => {
    // ₹1,000 order value (100,000 paise) + ₹20 packaging + ₹50 tax + ₹40 delivery fee
    const result = calculateAggregatorPayoutPaise({
      grossItemTotalPaise: 100000,
      packagingChargePaise: 2000,
      taxesPaise: 5000,
      deliveryFeePaidByCustomerPaise: 4000,
      commissionRateBps: 1800, // 18.00%
      includeTds: false,
    });

    assert.equal(result.grossOrderValuePaise, 111000); // ₹1,110.00
    // Base commission = 18% of 100,000 = 18,000 paise (₹180.00)
    assert.equal(result.baseCommissionPaise, 18000);
    // 18% GST on aggregator commission = 18% of 18,000 = 3,240 paise (₹32.40)
    assert.equal(result.gstOnCommissionPaise, 3240);
    // 1% TCS on gross items = 1% of 100,000 = 1,000 paise (₹10.00)
    assert.equal(result.tcsPaise, 1000);
    assert.equal(result.tdsPaise, 0);

    // Total deductions = 18,000 + 3,240 + 1,000 = 22,240 paise (₹222.40)
    assert.equal(result.totalDeductionsPaise, 22240);
    // Net payout = 111,000 - 22,240 = 88,760 paise (₹887.60)
    assert.equal(result.netPayoutPaise, 88760);
  });

  it('calculates Swiggy 22% commission with restaurant-funded coupon discount and 1% TDS', () => {
    // ₹1,500 order with ₹200 discount funded by restaurant
    const result = calculateAggregatorPayoutPaise({
      grossItemTotalPaise: 150000,
      restaurantDiscountFundedPaise: 20000,
      packagingChargePaise: 3000,
      taxesPaise: 6500,
      deliveryFeePaidByCustomerPaise: 0,
      commissionRateBps: 2200, // 22.00%
      includeTds: true, // 1% TDS under Section 194-O
    });

    // Net commissionable amount = 150,000 - 20,000 = 130,000 paise (₹1,300)
    // Base commission = 22% of 130,000 = 28,600 paise (₹286.00)
    assert.equal(result.baseCommissionPaise, 28600);
    // 18% GST on commission = 18% of 28,600 = 5,148 paise (₹51.48)
    assert.equal(result.gstOnCommissionPaise, 5148);
    // 1% TCS = 1,300 paise (₹13.00)
    assert.equal(result.tcsPaise, 1300);
    // 1% TDS = 1,300 paise (₹13.00)
    assert.equal(result.tdsPaise, 1300);

    // Total deductions = 28,600 + 5,148 + 1,300 + 1,300 + 20,000 = 56,348 paise (₹563.48)
    assert.equal(result.totalDeductionsPaise, 56348);
    // Gross = 150,000 + 3,000 + 6,500 = 159,500 paise
    // Net payout = 159,500 - 56,348 = 103,152 paise (₹1,031.52)
    assert.equal(result.netPayoutPaise, 103152);
  });

  it('provides high-contrast channel badges for POS and KDS screens', () => {
    const zomato = getChannelBadgeStyle(OrderChannel.ZOMATO);
    assert.equal(zomato.label, 'Zomato');
    assert.ok(zomato.badgeText.includes('text-red-500'));

    const swiggy = getChannelBadgeStyle(OrderChannel.SWIGGY);
    assert.equal(swiggy.label, 'Swiggy');
    assert.ok(swiggy.badgeText.includes('text-orange-500'));

    const ondc = getChannelBadgeStyle(OrderChannel.ONDC);
    assert.equal(ondc.label, 'ONDC Network');
    assert.ok(ondc.badgeText.includes('text-blue-500'));

    const direct = getChannelBadgeStyle(OrderChannel.DIRECT_ONLINE);
    assert.equal(direct.label, 'Direct Online');
    assert.ok(direct.badgeText.includes('text-emerald-500'));
  });

  it('validates HMAC SHA-256 webhook signatures with timing-safe comparison', () => {
    const secret = 'super_secret_zomato_webhook_key_12345';
    const payload = JSON.stringify({
      order_id: 'ZOM-98213',
      status: 'PLACED',
      amount: 45000,
    });

    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    // Valid signature matches
    assert.equal(verifyChannelWebhookSignature(payload, signature, secret), true);
    // Signature prefixed with sha256= also matches
    assert.equal(verifyChannelWebhookSignature(payload, `sha256=${signature}`, secret), true);

    // Tampered payload fails
    assert.equal(verifyChannelWebhookSignature(payload + 'tampered', signature, secret), false);
    // Wrong secret fails
    assert.equal(verifyChannelWebhookSignature(payload, signature, 'wrong_secret'), false);
    // Missing signature fails
    assert.equal(verifyChannelWebhookSignature(payload, undefined, secret), false);
  });
});
