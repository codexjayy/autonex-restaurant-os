import { Permissions, hasPermission } from '@autonex/permissions';
import { KitchenStatus, StaffRole } from '@autonex/shared';
import type { KdsTicketPayload } from '@autonex/shared';

const OPEN_STATUSES = new Set<KitchenStatus>([
  KitchenStatus.NEW,
  KitchenStatus.ACKNOWLEDGED,
  KitchenStatus.PREPARING,
  KitchenStatus.READY,
]);

export function isOpenKdsStatus(status: KitchenStatus): boolean {
  return OPEN_STATUSES.has(status);
}

/**
 * Merges incoming KDS tickets (full snapshot or `?since=` incremental delta / WS event)
 * into active and recently-served collections without duplicates.
 */
export function mergeKdsTickets(params: {
  existingActive: KdsTicketPayload[];
  existingServed: KdsTicketPayload[];
  incoming: KdsTicketPayload[];
  incremental: boolean;
}): {
  active: KdsTicketPayload[];
  served: KdsTicketPayload[];
} {
  const activeMap = new Map<string, KdsTicketPayload>();
  const servedMap = new Map<string, KdsTicketPayload>();

  if (params.incremental) {
    for (const t of params.existingActive) activeMap.set(t.id, t);
    for (const t of params.existingServed) servedMap.set(t.id, t);
  }

  for (const ticket of params.incoming) {
    if (isOpenKdsStatus(ticket.kitchenStatus)) {
      servedMap.delete(ticket.id);
      activeMap.set(ticket.id, ticket);
    } else if (ticket.kitchenStatus === KitchenStatus.SERVED) {
      activeMap.delete(ticket.id);
      servedMap.set(ticket.id, ticket);
    } else {
      // CANCELLED
      activeMap.delete(ticket.id);
      servedMap.delete(ticket.id);
    }
  }

  const active = Array.from(activeMap.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const served = Array.from(servedMap.values())
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 15);

  return { active, served };
}

/**
 * Tracks seen `eventId`s (capped at 500) to prevent duplicate WS/polling processing.
 */
export function claimKdsEventId(seen: Set<string>, eventId: string): boolean {
  if (!eventId) return true;
  if (seen.has(eventId)) return false;
  if (seen.size >= 500) {
    const oldest = seen.values().next().value;
    if (oldest) seen.delete(oldest);
  }
  seen.add(eventId);
  return true;
}

/**
 * Returns true only for genuinely new kitchen orders that haven't chimed yet.
 * Prevents duplicate chimes on reconnect replay or ordinary status transitions.
 */
export function shouldChimeForTicket(
  chimedOrderIds: Set<string>,
  ticket: KdsTicketPayload,
  topic?: string,
): boolean {
  if (ticket.kitchenStatus !== KitchenStatus.NEW) return false;
  if (topic && topic !== 'order.created') return false;
  if (chimedOrderIds.has(ticket.id)) return false;
  if (chimedOrderIds.size >= 500) {
    const oldest = chimedOrderIds.values().next().value;
    if (oldest) chimedOrderIds.delete(oldest);
  }
  chimedOrderIds.add(ticket.id);
  return true;
}

export interface PermittedKdsAction {
  kind: 'ACKNOWLEDGE' | 'STATUS';
  targetStatus: KitchenStatus;
  label: string;
}

/**
 * Mirrors backend `KitchenController` + `KitchenService` role & permission rules.
 * Frontend checks only guide UI controls; backend guards remain authoritative.
 */
export function getPermittedKdsActions(
  role: string | undefined,
  currentStatus: KitchenStatus,
): PermittedKdsAction[] {
  if (!role || !hasPermission(role, Permissions.KITCHEN_UPDATE)) {
    return [];
  }

  if (role === StaffRole.WAITER) {
    if (currentStatus === KitchenStatus.READY) {
      return [{ kind: 'STATUS', targetStatus: KitchenStatus.SERVED, label: 'Mark Served' }];
    }
    return [];
  }

  switch (currentStatus) {
    case KitchenStatus.NEW:
      return [
        { kind: 'ACKNOWLEDGE', targetStatus: KitchenStatus.ACKNOWLEDGED, label: 'Acknowledge' },
        { kind: 'STATUS', targetStatus: KitchenStatus.PREPARING, label: 'Start Preparing' },
      ];
    case KitchenStatus.ACKNOWLEDGED:
      return [{ kind: 'STATUS', targetStatus: KitchenStatus.PREPARING, label: 'Start Preparing' }];
    case KitchenStatus.PREPARING:
      return [{ kind: 'STATUS', targetStatus: KitchenStatus.READY, label: 'Mark Ready' }];
    case KitchenStatus.READY:
      return [{ kind: 'STATUS', targetStatus: KitchenStatus.SERVED, label: 'Mark Served' }];
    default:
      return [];
  }
}

export interface ReadableKdsDuration {
  label: string;
  isStale: boolean;
}

export function computeElapsedMinutes(
  createdAtIso: string | undefined | null,
  nowMs = Date.now(),
): number {
  if (!createdAtIso) return 0;
  const parsed = new Date(createdAtIso).getTime();
  if (Number.isNaN(parsed)) return 0;
  const diff = nowMs - parsed;
  return Math.max(0, Math.floor(diff / 60_000));
}

export function formatKdsElapsedDuration(minutes: number): ReadableKdsDuration {
  const safeMin = Math.max(0, Math.floor(minutes));
  if (safeMin < 1) {
    return { label: '< 1 min', isStale: false };
  }
  if (safeMin < 60) {
    return { label: `${safeMin} min`, isStale: false };
  }
  if (safeMin < 1440) {
    const hrs = Math.floor(safeMin / 60);
    const rem = safeMin % 60;
    return {
      label: rem === 0 ? `${hrs} hr` : `${hrs} hr ${rem} min`,
      isStale: hrs >= 12,
    };
  }
  const days = Math.floor(safeMin / 1440);
  return {
    label: days === 1 ? '1 day+' : `${days} days+`,
    isStale: true,
  };
}

export function formatTicketReceivedTime(createdAtIso: string | undefined | null): string {
  if (!createdAtIso) return '—';
  const date = new Date(createdAtIso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function canManageKitchenStock(role: string | undefined): boolean {
  if (!role) return false;
  return hasPermission(role, Permissions.MENU_WRITE);
}
