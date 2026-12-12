import { Permissions, hasPermission } from '@autonex/permissions';
import { DiningSessionStatus, KitchenStatus, StaffRole } from '@autonex/shared';
import type { KdsTicketPayload } from '@autonex/shared';
import type { FloorSessionTableDto } from '../../../lib/api-client';

export type LiveFloorStatus = 'AVAILABLE' | 'OCCUPIED' | 'BILL_REQUESTED' | 'SETTLED';

export interface ReadyToServeAlert {
  orderId: string;
  kotNumber: number;
  roundNumber: number;
  isAddOn: boolean;
  sessionId: string;
  tableId: string;
  tableNumber: string;
  tableLabel: string | null;
  readyAt: string;
  createdAt: string;
  itemCount: number;
  summary: string;
}

export interface ReadyToServeTableGroup {
  tableId: string;
  tableNumber: string;
  tableLabel: string | null;
  oldestReadyAt: string;
  alerts: ReadyToServeAlert[];
}

export interface FloorSectionSummary {
  id: string;
  name: string;
  totalCount: number;
  occupiedCount: number;
  readyCount: number;
}

export interface ReadableDuration {
  label: string;
  isStale: boolean;
}

export function deriveTableVisualStatus(table: FloorSessionTableDto): LiveFloorStatus {
  const sessionStatus = table.activeSession?.status;
  if (sessionStatus === DiningSessionStatus.BILL_REQUESTED) return 'BILL_REQUESTED';
  if (sessionStatus === DiningSessionStatus.SETTLED) return 'SETTLED';
  if (sessionStatus === DiningSessionStatus.ACTIVE) return 'OCCUPIED';
  if (table.tableStatus === 'BILL_REQUESTED') return 'BILL_REQUESTED';
  if (table.tableStatus === 'OCCUPIED') return 'OCCUPIED';
  return 'AVAILABLE';
}

export function computeSessionElapsedMinutes(
  openedAtIso: string | undefined,
  nowMs = Date.now(),
): number {
  if (!openedAtIso) return 0;
  const parsed = new Date(openedAtIso).getTime();
  if (Number.isNaN(parsed)) return 0;
  const diff = nowMs - parsed;
  return Math.max(0, Math.floor(diff / 60_000));
}

export function formatReadableDuration(minutes: number): ReadableDuration {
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

export function formatKitchenStatusLabel(status: string): string {
  switch (status) {
    case KitchenStatus.NEW:
      return 'Queued';
    case KitchenStatus.ACKNOWLEDGED:
      return 'Accepted';
    case KitchenStatus.PREPARING:
      return 'Cooking';
    case KitchenStatus.READY:
      return 'Ready at Pass';
    case KitchenStatus.SERVED:
      return 'Served';
    case KitchenStatus.CANCELLED:
      return 'Cancelled';
    default:
      return status;
  }
}

export function groupFloorSections(tables: FloorSessionTableDto[]): FloorSectionSummary[] {
  const bySection = new Map<
    string,
    { totalCount: number; occupiedCount: number; readyCount: number }
  >();

  for (const t of tables) {
    const name = t.floorSection?.trim() || 'Main Floor';
    const cur = bySection.get(name) ?? { totalCount: 0, occupiedCount: 0, readyCount: 0 };
    cur.totalCount += 1;
    if (deriveTableVisualStatus(t) !== 'AVAILABLE') {
      cur.occupiedCount += 1;
    }
    if ((t.activeSession?.readyToServeCount ?? 0) > 0) {
      cur.readyCount += 1;
    }
    bySection.set(name, cur);
  }

  return Array.from(bySection.entries()).map(([name, counts]) => ({
    id: name,
    name,
    ...counts,
  }));
}

/**
 * Builds Ready-to-Serve alerts ONLY from live KDS `READY` tickets belonging to
 * active floor tables and their currently open dining session.
 * Historical tickets from closed sessions or deactivated tables are excluded.
 */
export function deriveReadyToServeAlerts(
  tables: FloorSessionTableDto[],
  kdsTickets: KdsTicketPayload[],
): ReadyToServeAlert[] {
  const tableById = new Map<string, FloorSessionTableDto>();
  for (const t of tables) {
    tableById.set(t.id, t);
  }

  const seenOrderIds = new Set<string>();
  const alerts: ReadyToServeAlert[] = [];
  for (const ticket of kdsTickets) {
    if (ticket.kitchenStatus !== KitchenStatus.READY) continue;
    if (seenOrderIds.has(ticket.id)) continue;

    const tbl = tableById.get(ticket.tableId);
    // Exclude tickets belonging to deactivated/archived tables or closed historical sessions
    if (!tbl || !tbl.activeSession || tbl.activeSession.id !== ticket.sessionId) {
      continue;
    }

    seenOrderIds.add(ticket.id);
    const activeItems = ticket.items.filter((i) => i.status !== 'CANCELLED' && i.quantity > 0);
    const summary = activeItems
      .slice(0, 3)
      .map((i) => `${i.quantity}× ${i.itemNameSnapshot}`)
      .join(', ');

    alerts.push({
      orderId: ticket.id,
      kotNumber: ticket.kotNumber,
      roundNumber: ticket.roundNumber,
      isAddOn: ticket.isAddOn,
      sessionId: ticket.sessionId,
      tableId: ticket.tableId,
      tableNumber: tbl.tableNumber,
      tableLabel: tbl.label ?? ticket.tableLabel ?? null,
      readyAt: ticket.readyAt ?? ticket.updatedAt,
      createdAt: ticket.createdAt,
      itemCount: activeItems.reduce((sum, i) => sum + i.quantity, 0),
      summary: activeItems.length > 3 ? `${summary} +${activeItems.length - 3} more` : summary,
    });
  }

  return alerts.sort((a, b) => new Date(a.readyAt).getTime() - new Date(b.readyAt).getTime());
}

/**
 * Groups Ready-to-Serve alerts by table so multiple KOTs for the same table
 * appear under one clear table header with individual Mark Served actions.
 */
export function groupReadyToServeAlertsByTable(
  alerts: ReadyToServeAlert[],
): ReadyToServeTableGroup[] {
  const map = new Map<string, ReadyToServeTableGroup>();

  for (const alert of alerts) {
    const existing = map.get(alert.tableId);
    if (existing) {
      existing.alerts.push(alert);
      if (new Date(alert.readyAt).getTime() < new Date(existing.oldestReadyAt).getTime()) {
        existing.oldestReadyAt = alert.readyAt;
      }
    } else {
      map.set(alert.tableId, {
        tableId: alert.tableId,
        tableNumber: alert.tableNumber,
        tableLabel: alert.tableLabel,
        oldestReadyAt: alert.readyAt,
        alerts: [alert],
      });
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(a.oldestReadyAt).getTime() - new Date(b.oldestReadyAt).getTime(),
  );
}

export function canMarkOrderServed(role: string | undefined): boolean {
  if (!role) return false;
  return hasPermission(role, Permissions.KITCHEN_UPDATE);
}

export function canPerformSessionOrderAction(role: string | undefined): boolean {
  if (!role) return false;
  return hasPermission(role, Permissions.ORDER_CREATE);
}

export function canAccessBilling(role: string | undefined): boolean {
  if (!role) return false;
  return hasPermission(role, Permissions.BILLING_MANAGE);
}

export function canViewFloorAmounts(role: string | undefined): boolean {
  if (!role) return false;
  return (
    role === StaffRole.OWNER ||
    role === StaffRole.MANAGER ||
    role === StaffRole.CASHIER ||
    role === StaffRole.WAITER
  );
}
