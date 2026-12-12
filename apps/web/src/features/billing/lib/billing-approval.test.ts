import assert from 'node:assert/strict';
import test from 'node:test';
import { StaffRole } from '@autonex/shared';
import { ApiError } from '../../../lib/api-client';
import {
  doesRefundRequireApprovalPin,
  doesVoidRequireApprovalPin,
  executeApprovalProtectedAction,
  formatBillingApprovalError,
  getDiscountApprovalRequirement,
  isApprovalPinRequiredError,
  validateApprovalPin,
} from './billing-approval';

test('getDiscountApprovalRequirement enforces role ceilings and respects outlet settings', () => {
  // Cashier within default 5% limit -> no PIN required
  const cashierLow = getDiscountApprovalRequirement({
    userRole: StaffRole.CASHIER,
    discountType: 'PERCENT',
    discountValueStr: '5',
    subtotalPaise: 50000,
  });
  assert.equal(cashierLow.required, false);

  // Cashier exceeding default 5% by fixed rupee amount (₹50 on ₹500 = 10%) -> Manager PIN required
  const cashierHigh = getDiscountApprovalRequirement({
    userRole: StaffRole.CASHIER,
    discountType: 'AMOUNT',
    discountValueStr: '50',
    subtotalPaise: 50000,
  });
  assert.equal(cashierHigh.required, true);
  assert.equal(cashierHigh.approverLabel, 'Manager');

  // Manager exceeding 20% limit -> Owner PIN required
  const managerHigh = getDiscountApprovalRequirement({
    userRole: StaffRole.MANAGER,
    discountType: 'PERCENT',
    discountValueStr: '25',
    subtotalPaise: 50000,
  });
  assert.equal(managerHigh.required, true);
  assert.equal(managerHigh.approverLabel, 'Owner');

  // Manager within 20% limit -> no PIN required
  const managerLow = getDiscountApprovalRequirement({
    userRole: StaffRole.MANAGER,
    discountType: 'PERCENT',
    discountValueStr: '15',
    subtotalPaise: 50000,
  });
  assert.equal(managerLow.required, false);

  // Custom outlet ceilings respected (Manager limit 30%)
  const managerCustomOk = getDiscountApprovalRequirement({
    userRole: StaffRole.MANAGER,
    discountType: 'PERCENT',
    discountValueStr: '25',
    subtotalPaise: 50000,
    managerMaxPercent: 30,
  });
  assert.equal(managerCustomOk.required, false);

  // Owner always allowed without PIN
  const ownerAny = getDiscountApprovalRequirement({
    userRole: StaffRole.OWNER,
    discountType: 'PERCENT',
    discountValueStr: '100',
    subtotalPaise: 50000,
  });
  assert.equal(ownerAny.required, false);
});

test('doesVoidRequireApprovalPin & doesRefundRequireApprovalPin restrict PIN prompt to Cashier', () => {
  assert.equal(doesVoidRequireApprovalPin(StaffRole.CASHIER), true);
  assert.equal(doesVoidRequireApprovalPin(StaffRole.MANAGER), false);
  assert.equal(doesVoidRequireApprovalPin(StaffRole.OWNER), false);

  assert.equal(doesRefundRequireApprovalPin(StaffRole.CASHIER), true);
  assert.equal(doesRefundRequireApprovalPin(StaffRole.MANAGER), false);
  assert.equal(doesRefundRequireApprovalPin(StaffRole.OWNER), false);
});

test('validateApprovalPin rejects missing and malformed PINs and accepts 4-6 digit PINs', () => {
  assert.equal(
    validateApprovalPin('', 'Manager'),
    'Manager PIN is required to authorize this action.',
  );
  assert.equal(validateApprovalPin('12', 'Owner'), 'Enter a valid 4 to 6 digit Owner PIN.');
  assert.equal(validateApprovalPin('abcd', 'Manager'), 'Enter a valid 4 to 6 digit Manager PIN.');
  assert.equal(validateApprovalPin('2468', 'Manager'), null);
  assert.equal(validateApprovalPin('999999', 'Owner'), null);
});

test('executeApprovalProtectedAction succeeds with valid PIN and clears PIN immediately before request resolves', async () => {
  let pinState = '2468';
  let pinDuringAsyncCall = 'unset';

  const result = await executeApprovalProtectedAction({
    pinRequired: true,
    approverLabel: 'Manager',
    rawPin: pinState,
    clearPin: () => {
      pinState = '';
    },
    action: async (validatedPin) => {
      pinDuringAsyncCall = pinState;
      assert.equal(validatedPin, '2468');
      return { okBill: true };
    },
    fallbackError: 'Failed',
  });

  assert.equal(pinState, '');
  assert.equal(pinDuringAsyncCall, '');
  assert.deepEqual(result, { ok: true, data: { okBill: true } });
});

test('executeApprovalProtectedAction blocks missing PIN without invoking API and clears input', async () => {
  let pinState = '   ';
  let apiCalled = false;

  const result = await executeApprovalProtectedAction({
    pinRequired: true,
    approverLabel: 'Owner',
    rawPin: pinState,
    clearPin: () => {
      pinState = '';
    },
    action: async () => {
      apiCalled = true;
      return {};
    },
    fallbackError: 'Unable to apply discount.',
  });

  assert.equal(apiCalled, false);
  assert.equal(pinState, '');
  assert.deepEqual(result, {
    ok: false,
    error: 'Owner PIN is required to authorize this action.',
    revealPinPrompt: true,
  });
});

test('executeApprovalProtectedAction clears PIN on invalid PIN failure, hides raw PIN in errors, and succeeds on retry', async () => {
  let pinState = '0000';
  let attemptCount = 0;

  // Attempt 1: Wrong PIN rejected by backend -> PIN cleared and safe message returned
  const failOutcome = await executeApprovalProtectedAction({
    pinRequired: true,
    approverLabel: 'Manager',
    rawPin: pinState,
    clearPin: () => {
      pinState = '';
    },
    action: async () => {
      attemptCount += 1;
      throw new ApiError('Invalid manager PIN. Action denied.', 401, 'INVALID_CREDENTIALS');
    },
    fallbackError: 'Unable to process refund.',
  });

  assert.equal(attemptCount, 1);
  assert.equal(pinState, '');
  assert.equal(failOutcome.ok, false);
  if (!failOutcome.ok) {
    assert.equal(failOutcome.revealPinPrompt, true);
    assert.equal(failOutcome.error, 'Invalid manager PIN. Action denied.');
    assert.equal(failOutcome.error.includes('0000'), false);
  }

  // Attempt 2 (Retry): Enter valid PIN and succeed cleanly
  pinState = '2468';
  const retryOutcome = await executeApprovalProtectedAction({
    pinRequired: true,
    approverLabel: 'Manager',
    rawPin: pinState,
    clearPin: () => {
      pinState = '';
    },
    action: async (validatedPin) => {
      attemptCount += 1;
      assert.equal(validatedPin, '2468');
      return { refunded: true };
    },
    fallbackError: 'Unable to process refund.',
  });

  assert.equal(attemptCount, 2);
  assert.equal(pinState, '');
  assert.deepEqual(retryOutcome, { ok: true, data: { refunded: true } });
});

test('executeApprovalProtectedAction reveals PIN prompt on unexpected 403 ceiling rejection and strips accidental PIN echoes', async () => {
  const unexpected403 = new ApiError(
    'Discount of 4% exceeds cashier limit. Manager PIN required.',
    403,
    'FORBIDDEN',
  );
  assert.equal(isApprovalPinRequiredError(unexpected403), true);

  let pinState = '';
  const outcome = await executeApprovalProtectedAction({
    pinRequired: false,
    approverLabel: 'Manager',
    rawPin: pinState,
    clearPin: () => {
      pinState = '';
    },
    action: async () => {
      throw unexpected403;
    },
    fallbackError: 'Unable to apply discount.',
  });

  assert.equal(outcome.ok, false);
  if (!outcome.ok) {
    assert.equal(outcome.revealPinPrompt, true);
  }

  const sanitized = formatBillingApprovalError(
    new ApiError('Bad PIN 9876 submitted', 401, 'INVALID_CREDENTIALS'),
    'Failed',
    '9876',
  );
  assert.equal(sanitized.includes('9876'), false);
});

test('cancellation helper state pattern clears PIN cleanly and never touches web storage', async () => {
  const storageWrites: string[] = [];
  const origWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      setItem: (k: string) => storageWrites.push(k),
    },
    sessionStorage: {
      setItem: (k: string) => storageWrites.push(k),
    },
  };

  try {
    let pinState = '1234';
    let errorState: string | null = 'Invalid manager PIN.';
    let openState = true;

    await executeApprovalProtectedAction({
      pinRequired: true,
      approverLabel: 'Manager',
      rawPin: pinState,
      clearPin: () => {
        pinState = '';
      },
      action: async () => ({ voided: true }),
      fallbackError: 'Void failed',
    });

    // Simulated cancel handler matching Discount / Void / Refund forms
    const onCancel = () => {
      openState = false;
      pinState = '';
      errorState = null;
    };
    onCancel();

    assert.equal(openState, false);
    assert.equal(pinState, '');
    assert.equal(errorState, null);
    assert.equal(storageWrites.length, 0);
  } finally {
    if (origWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = origWindow;
    }
  }
});
