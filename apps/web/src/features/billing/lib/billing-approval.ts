import {
  StaffRole,
  validateDiscountAuthorization,
  type DiscountLimitConfig,
} from '@autonex/shared';
import { ApiError } from '../../../lib/api-client';
import { extractBillingErrorMessage } from './billing-helpers';

export type ApproverRoleLabel = 'Manager' | 'Owner';

export interface DiscountApprovalRequirement {
  required: boolean;
  approverLabel: ApproverRoleLabel;
  maxAllowedPercent: number;
  computedPercent: number;
  reason?: string;
}

const PIN_PATTERN = /^\d{4,12}$/;

/**
 * Computes whether a discount requires Manager or Owner approval PIN for the current role
 * using the same shared percentage ceiling rules enforced by the backend.
 */
export function getDiscountApprovalRequirement(params: {
  userRole?: string;
  discountType: 'AMOUNT' | 'PERCENT';
  discountValueStr: string;
  subtotalPaise: number;
  cashierMaxPercent?: number;
  managerMaxPercent?: number;
}): DiscountApprovalRequirement {
  const config: DiscountLimitConfig = {
    cashierMaxPercent: params.cashierMaxPercent ?? 5,
    managerMaxPercent: params.managerMaxPercent ?? 20,
  };
  const approverLabel: ApproverRoleLabel =
    params.userRole === StaffRole.MANAGER ? 'Owner' : 'Manager';

  if (!params.userRole || params.userRole === StaffRole.OWNER) {
    return {
      required: false,
      approverLabel: 'Owner',
      maxAllowedPercent: 100,
      computedPercent: 0,
    };
  }

  const rawNum = Number(params.discountValueStr);
  let computedPercent = 0;
  if (Number.isFinite(rawNum) && rawNum > 0) {
    if (params.discountType === 'PERCENT') {
      computedPercent = rawNum;
    } else if (params.subtotalPaise > 0) {
      const paise = Math.round(rawNum * 100);
      computedPercent = Number(((paise / params.subtotalPaise) * 100).toFixed(4));
    }
  }

  const auth = validateDiscountAuthorization(params.userRole, computedPercent, config);
  return {
    required: !auth.allowed,
    approverLabel,
    maxAllowedPercent: auth.maxAllowedPercent,
    computedPercent,
    reason: auth.reason,
  };
}

export function doesVoidRequireApprovalPin(userRole?: string): boolean {
  return userRole === StaffRole.CASHIER;
}

export function doesRefundRequireApprovalPin(userRole?: string): boolean {
  return userRole === StaffRole.CASHIER;
}

/**
 * Validates that an entered approval PIN matches numeric 4-6+ digit staff PIN format.
 */
export function validateApprovalPin(
  rawPin: string,
  approverLabel: ApproverRoleLabel = 'Manager',
): string | null {
  const trimmed = rawPin.trim();
  if (!trimmed) {
    return `${approverLabel} PIN is required to authorize this action.`;
  }
  if (!PIN_PATTERN.test(trimmed)) {
    return `Enter a valid 4 to 6 digit ${approverLabel} PIN.`;
  }
  return null;
}

export function isApprovalPinRequiredError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.status !== 403 && err.status !== 401) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('pin') ||
    msg.includes('approval') ||
    msg.includes('limit') ||
    msg.includes('override')
  );
}

/**
 * Extracts a safe user-facing error message without ever echoing sensitive PIN inputs.
 */
export function formatBillingApprovalError(
  err: unknown,
  fallback: string,
  submittedPin?: string,
): string {
  const base = extractBillingErrorMessage(err, fallback);
  const trimmedPin = submittedPin?.trim();
  if (trimmedPin && trimmedPin.length >= 3 && base.includes(trimmedPin)) {
    return 'Approval PIN verification failed. Check the PIN and try again.';
  }
  if (err instanceof ApiError && err.status === 401) {
    return base || 'Invalid approval PIN. Action denied.';
  }
  return base;
}

export async function executeApprovalProtectedAction<T>(params: {
  pinRequired: boolean;
  approverLabel: ApproverRoleLabel;
  rawPin: string;
  clearPin: () => void;
  action: (validatedPin?: string) => Promise<T>;
  fallbackError: string;
}): Promise<{ ok: true; data: T } | { ok: false; error: string; revealPinPrompt: boolean }> {
  const trimmedPin = params.rawPin.trim();
  // Clear PIN state immediately upon submission regardless of validation/network outcome
  params.clearPin();

  if (params.pinRequired) {
    const pinValidationError = validateApprovalPin(trimmedPin, params.approverLabel);
    if (pinValidationError) {
      return {
        ok: false,
        error: pinValidationError,
        revealPinPrompt: true,
      };
    }
  } else if (trimmedPin && !PIN_PATTERN.test(trimmedPin)) {
    return {
      ok: false,
      error: `Enter a valid 4 to 6 digit ${params.approverLabel} PIN.`,
      revealPinPrompt: true,
    };
  }

  try {
    const data = await params.action(trimmedPin || undefined);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: formatBillingApprovalError(err, params.fallbackError, trimmedPin),
      revealPinPrompt: isApprovalPinRequiredError(err),
    };
  }
}
