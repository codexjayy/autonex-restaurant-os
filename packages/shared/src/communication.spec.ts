import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CommunicationChannel,
  CommunicationStatus,
  CommunicationType,
  formatCommunicationMessage,
  getCommunicationBadgeStyle,
  isOptOutKeyword,
  maskPhoneNumber,
  normalizeIndianPhoneNumber,
} from './index';

test('normalizeIndianPhoneNumber handles 10-digit, 0-prefix, and +91 formats correctly', () => {
  assert.equal(normalizeIndianPhoneNumber('9876543210'), '+919876543210');
  assert.equal(normalizeIndianPhoneNumber('09876543210'), '+919876543210');
  assert.equal(normalizeIndianPhoneNumber('+919876543210'), '+919876543210');
  assert.equal(normalizeIndianPhoneNumber('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeIndianPhoneNumber('919876543210'), '+919876543210');

  // Invalid cases
  assert.equal(normalizeIndianPhoneNumber('12345'), null);
  assert.equal(normalizeIndianPhoneNumber('5876543210'), null); // Does not start with 6-9
  assert.equal(normalizeIndianPhoneNumber(''), null);
  assert.equal(normalizeIndianPhoneNumber(undefined), null);
});

test('maskPhoneNumber masks middle digits for privacy preservation', () => {
  assert.equal(maskPhoneNumber('+919876543210'), '+91XXXXXX3210');
  assert.equal(maskPhoneNumber('9876543210'), 'XXXXXX3210');
  assert.equal(maskPhoneNumber('123'), '****');
  assert.equal(maskPhoneNumber(''), 'N/A');
});

test('formatCommunicationMessage correctly interpolates template variables', () => {
  const receiptMsg = formatCommunicationMessage(CommunicationType.DIGITAL_RECEIPT, {
    customerName: 'Aarav Mehta',
    restaurantName: 'The Royal Biryani',
    billNumber: 'INV-2026-088',
    billAmount: '1,450.00',
    receiptUrl: 'https://ordino.autonex.in/b/r-101',
  });

  assert.ok(receiptMsg.includes('Namaste Aarav Mehta!'));
  assert.ok(receiptMsg.includes('The Royal Biryani'));
  assert.ok(receiptMsg.includes('INV-2026-088'));
  assert.ok(receiptMsg.includes('₹1,450.00'));
  assert.ok(receiptMsg.includes('https://ordino.autonex.in/b/r-101'));

  const orderReadyMsg = formatCommunicationMessage(CommunicationType.ORDER_READY, {
    customerName: 'Priya Sharma',
    orderToken: 'T-042',
    restaurantName: 'Chai & Co',
  });

  assert.ok(orderReadyMsg.includes('Priya Sharma'));
  assert.ok(orderReadyMsg.includes('T-042'));
  assert.ok(orderReadyMsg.includes('Chai & Co'));
});

test('isOptOutKeyword detects standard opt-out commands', () => {
  assert.equal(isOptOutKeyword('STOP'), true);
  assert.equal(isOptOutKeyword('stop '), true);
  assert.equal(isOptOutKeyword('UNSUBSCRIBE'), true);
  assert.equal(isOptOutKeyword('cancel'), true);
  assert.equal(isOptOutKeyword('Hello please cancel my order'), false);
  assert.equal(isOptOutKeyword(''), false);
});

test('getCommunicationBadgeStyle provides consistent styling tokens', () => {
  const whatsappDelivered = getCommunicationBadgeStyle(
    CommunicationChannel.WHATSAPP,
    CommunicationStatus.DELIVERED,
  );
  assert.ok(whatsappDelivered.channelBg.includes('emerald'));
  assert.ok(whatsappDelivered.statusText.includes('emerald'));
  assert.equal(whatsappDelivered.label, 'WHATSAPP • DELIVERED');

  const smsFailed = getCommunicationBadgeStyle(
    CommunicationChannel.SMS,
    CommunicationStatus.FAILED,
  );
  assert.ok(smsFailed.channelBg.includes('blue'));
  assert.ok(smsFailed.statusText.includes('rose'));
});
