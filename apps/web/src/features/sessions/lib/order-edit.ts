import { Permissions, hasPermission } from '@autonex/permissions';
import { DiningSessionStatus, KitchenStatus, StaffRole } from '@autonex/shared';
import type { OrderItemSnapshotDto } from '../../../lib/api-client';

const PREPARING_OVERRIDE_ROLES = new Set<string>([
  StaffRole.OWNER,
  StaffRole.MANAGER,
  StaffRole.CASHIER,
]);

export interface OrderEditEligibility {
  canEdit: boolean;
  requiresOverrideReason: boolean;
  lockReason: string | null;
}

export interface OrderEditChangedLine {
  orderItemId: string;
  itemName: string;
  fromQty: number;
  toQty: number;
  unitPricePaise: number;
}

export interface OrderEditDiff {
  changedLines: OrderEditChangedLine[];
  previousSubtotalPaise: number;
  nextSubtotalPaise: number;
  remainingActiveQty: number;
  willCancelWholeOrder: boolean;
}

/**
 * Mirrors `SessionsService.modifyOrderItems` + `SessionsController` permissions.
 * Frontend checks guide UI only; backend guards remain authoritative.
 */
export function getOrderEditEligibility(
  role: string | undefined,
  sessionStatus: DiningSessionStatus,
  kitchenStatus: KitchenStatus,
): OrderEditEligibility {
  if (!role || !hasPermission(role, Permissions.ORDER_CREATE)) {
    return {
      canEdit: false,
      requiresOverrideReason: false,
      lockReason: 'Your role has read-only access to orders.',
    };
  }

  if (sessionStatus !== DiningSessionStatus.ACTIVE) {
    return {
      canEdit: false,
      requiresOverrideReason: false,
      lockReason: 'Session is locked for checkout or closed.',
    };
  }

  if (
    kitchenStatus === KitchenStatus.READY ||
    kitchenStatus === KitchenStatus.SERVED ||
    kitchenStatus === KitchenStatus.CANCELLED
  ) {
    return {
      canEdit: false,
      requiresOverrideReason: false,
      lockReason: `Order is ${kitchenStatus} and can no longer be edited.`,
    };
  }

  if (kitchenStatus === KitchenStatus.PREPARING) {
    if (!PREPARING_OVERRIDE_ROLES.has(role)) {
      return {
        canEdit: false,
        requiresOverrideReason: false,
        lockReason: 'Kitchen is already preparing. Ask a Manager or Cashier to override.',
      };
    }
    return {
      canEdit: true,
      requiresOverrideReason: true,
      lockReason: null,
    };
  }

  return {
    canEdit: true,
    requiresOverrideReason: false,
    lockReason: null,
  };
}

export function computeOrderEditDiff(
  items: OrderItemSnapshotDto[],
  draftQtyById: Record<string, number>,
): OrderEditDiff {
  const changedLines: OrderEditChangedLine[] = [];
  let previousSubtotalPaise = 0;
  let nextSubtotalPaise = 0;
  let remainingActiveQty = 0;

  for (const item of items) {
    const isAlreadyCancelled = item.status === 'CANCELLED' || item.quantity === 0;
    const fromQty = isAlreadyCancelled ? 0 : item.quantity;
    const rawDraft = draftQtyById[item.id];
    const toQty = isAlreadyCancelled
      ? 0
      : Math.max(0, Math.min(50, rawDraft !== undefined ? rawDraft : fromQty));

    previousSubtotalPaise += item.unitPricePaise * fromQty;
    nextSubtotalPaise += item.unitPricePaise * toQty;
    remainingActiveQty += toQty;

    if (toQty !== fromQty) {
      changedLines.push({
        orderItemId: item.id,
        itemName: item.itemNameSnapshot,
        fromQty,
        toQty,
        unitPricePaise: item.unitPricePaise,
      });
    }
  }

  return {
    changedLines,
    previousSubtotalPaise,
    nextSubtotalPaise,
    remainingActiveQty,
    willCancelWholeOrder: remainingActiveQty === 0 && changedLines.length > 0,
  };
}

export function validateOrderEditDraft(
  eligibility: OrderEditEligibility,
  diff: OrderEditDiff,
  reason: string,
): string | null {
  if (!eligibility.canEdit) {
    return eligibility.lockReason ?? 'Order cannot be edited.';
  }
  if (diff.changedLines.length === 0) {
    return 'Adjust at least one item quantity before reviewing.';
  }
  if (eligibility.requiresOverrideReason && reason.trim().length < 3) {
    return 'An override reason (minimum 3 characters) is required when editing a PREPARING order.';
  }
  return null;
}
