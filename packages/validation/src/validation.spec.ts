import assert from 'node:assert/strict';
import test from 'node:test';
import { StaffRole } from '@autonex/types';
import {
  createInvitationSchema,
  createOutletSchema,
  loginSchema,
  registerRestaurantSchema,
  createCounterOrderSchema,
  createDirectDeliveryOrderSchema,
  tableTransferSchema,
  tableMergeSchema,
  equalSplitBillSchema,
  itemSplitBillSchema,
  managerApprovalSchema,
  foodWasteLogSchema,
} from './index';

test('registerRestaurantSchema accepts valid restaurant onboarding payload', () => {
  const parsed = registerRestaurantSchema.safeParse({
    restaurantName: 'Gujarat Thali House',
    outletName: 'CG Road Branch',
    ownerName: 'Mahesh Desai',
    email: 'mahesh@thali.in',
    phone: '+919825012345',
    password: 'StrongPassword123!',
    pin: '1234',
    address: 'CG Road, Ahmedabad',
  });
  assert.equal(parsed.success, true);
});

test('registerRestaurantSchema rejects invalid phone or short PIN', () => {
  const bad = registerRestaurantSchema.safeParse({
    restaurantName: 'Test',
    outletName: 'Main',
    ownerName: 'Owner',
    email: 'not-an-email',
    phone: '123',
    password: 'short',
    pin: '12',
  });
  assert.equal(bad.success, false);
});

test('loginSchema and createOutletSchema validate cleanly', () => {
  assert.equal(
    loginSchema.safeParse({ identifier: 'owner@thali.in', password: 'Password123' }).success,
    true,
  );
  assert.equal(
    createOutletSchema.safeParse({ name: 'Satellite Branch', contactPhone: '+919876543210' })
      .success,
    true,
  );
  assert.equal(
    createInvitationSchema.safeParse({
      name: 'Ramesh',
      phone: '+919811112222',
      role: StaffRole.WAITER,
    }).success,
    true,
  );
});

test('Phase 1 POS schemas validate counter, delivery, table ops, split bill and manager approvals', () => {
  const dummyUuid1 = '11111111-1111-4111-8111-111111111111';
  const dummyUuid2 = '22222222-2222-4222-8222-222222222222';

  // Counter order
  const validCounter = createCounterOrderSchema.safeParse({
    outletId: dummyUuid1,
    items: [{ menuItemId: dummyUuid2, quantity: 2, prepNotes: 'Extra spicy' }],
    customerName: 'Aman',
    customerPhone: '+919876543210',
    instantPayment: { method: 'CASH', amountPaise: 45000 },
  });
  assert.equal(validCounter.success, true);

  // Delivery order
  const validDelivery = createDirectDeliveryOrderSchema.safeParse({
    outletId: dummyUuid1,
    customerName: 'Priya Sharma',
    customerPhone: '+919876543210',
    deliveryAddress: 'Flat 402, Sunshine Heights, Vastrapur',
    deliveryChargePaise: 4000,
    items: [{ menuItemId: dummyUuid2, quantity: 1 }],
  });
  assert.equal(validDelivery.success, true);

  // Table transfer & merge
  const validTransfer = tableTransferSchema.safeParse({
    fromTableId: dummyUuid1,
    toTableId: dummyUuid2,
    reason: 'Guest requested window seat',
  });
  assert.equal(validTransfer.success, true);

  const validMerge = tableMergeSchema.safeParse({
    sourceTableIds: [dummyUuid1],
    targetTableId: dummyUuid2,
    reason: 'Large party of 8',
  });
  assert.equal(validMerge.success, true);

  // Split bill
  const validEqualSplit = equalSplitBillSchema.safeParse({
    billId: dummyUuid1,
    splitCount: 3,
  });
  assert.equal(validEqualSplit.success, true);

  const validItemSplit = itemSplitBillSchema.safeParse({
    billId: dummyUuid1,
    splitCount: 2,
    assignments: [
      { billIndex: 0, orderItemId: dummyUuid1, quantity: 1 },
      { billIndex: 1, orderItemId: dummyUuid2, quantity: 1 },
    ],
  });
  assert.equal(validItemSplit.success, true);

  // Manager approval & waste
  const validApproval = managerApprovalSchema.safeParse({
    outletId: dummyUuid1,
    actionType: 'DISCOUNT_OVERRIDE',
    managerPin: '1234',
    reason: 'VIP guest courtesy 25%',
  });
  assert.equal(validApproval.success, true);

  const validWaste = foodWasteLogSchema.safeParse({
    outletId: dummyUuid1,
    menuItemId: dummyUuid2,
    quantity: 2,
    reason: 'Burnt during rush',
    wasteCostPaise: 35000,
  });
  assert.equal(validWaste.success, true);
});
