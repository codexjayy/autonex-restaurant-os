/**
 * Phase 4C: Table Reservations, Guest CRM & Waitlist Management
 * Shared helpers for reservation time slot validation, waitlist estimation,
 * and state transition enforcement.
 */

import { ReservationStatus, WaitlistStatus } from './enums';

// ──────────────────────────────────────────────────────────────
// Reservation State Machine
// ──────────────────────────────────────────────────────────────

const RESERVATION_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  [ReservationStatus.PENDING]: [ReservationStatus.CONFIRMED, ReservationStatus.CANCELLED],
  [ReservationStatus.CONFIRMED]: [
    ReservationStatus.SEATED,
    ReservationStatus.NO_SHOW,
    ReservationStatus.CANCELLED,
  ],
  [ReservationStatus.SEATED]: [ReservationStatus.COMPLETED],
  [ReservationStatus.COMPLETED]: [],
  [ReservationStatus.NO_SHOW]: [],
  [ReservationStatus.CANCELLED]: [],
};

export function canTransitionReservation(from: ReservationStatus, to: ReservationStatus): boolean {
  return RESERVATION_TRANSITIONS[from]?.includes(to) ?? false;
}

// ──────────────────────────────────────────────────────────────
// Waitlist State Machine
// ──────────────────────────────────────────────────────────────

const WAITLIST_TRANSITIONS: Record<WaitlistStatus, WaitlistStatus[]> = {
  [WaitlistStatus.WAITING]: [
    WaitlistStatus.NOTIFIED,
    WaitlistStatus.SEATED,
    WaitlistStatus.LEFT,
    WaitlistStatus.CANCELLED,
  ],
  [WaitlistStatus.NOTIFIED]: [WaitlistStatus.SEATED, WaitlistStatus.LEFT, WaitlistStatus.CANCELLED],
  [WaitlistStatus.SEATED]: [],
  [WaitlistStatus.LEFT]: [],
  [WaitlistStatus.CANCELLED]: [],
};

export function canTransitionWaitlist(from: WaitlistStatus, to: WaitlistStatus): boolean {
  return WAITLIST_TRANSITIONS[from]?.includes(to) ?? false;
}

// ──────────────────────────────────────────────────────────────
// Time Slot Helpers
// ──────────────────────────────────────────────────────────────

/**
 * Default dining duration in minutes per party size bracket.
 * Indian family dining typically runs 60-90 minutes.
 */
export function estimatedDiningDurationMinutes(partySize: number): number {
  if (partySize <= 2) return 60;
  if (partySize <= 4) return 75;
  if (partySize <= 6) return 90;
  return 120;
}

/**
 * Calculates estimated wait time in minutes based on queue position
 * and average table turnover. Indian restaurants average 45-70 min per table.
 */
export function estimateWaitTimeMinutes(
  queuePosition: number,
  avgTurnoverMinutes: number = 55,
  availableTablesMatchingCapacity: number = 1,
): number {
  if (queuePosition <= 0 || availableTablesMatchingCapacity <= 0) return 0;
  return Math.ceil(
    (queuePosition * avgTurnoverMinutes) / Math.max(availableTablesMatchingCapacity, 1),
  );
}

/**
 * Checks whether a reservation time slot overlaps with an existing reservation
 * on the same table. Returns true if there IS a conflict.
 */
export function hasTimeSlotConflict(
  newStart: Date,
  newEnd: Date,
  existingStart: Date,
  existingEnd: Date,
): boolean {
  return newStart < existingEnd && newEnd > existingStart;
}

/**
 * Generates the reservation confirmation code (e.g. "RSV-A3X7")
 * using a short alphanumeric string for phone/WhatsApp reference.
 */
export function generateReservationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `RSV-${code}`;
}

// ──────────────────────────────────────────────────────────────
// Badge Styling for Reservation & Waitlist Status
// ──────────────────────────────────────────────────────────────

export function getReservationBadgeStyle(status: string): {
  bg: string;
  text: string;
  label: string;
} {
  switch (status) {
    case ReservationStatus.PENDING:
      return { bg: 'bg-amber-100', text: 'text-amber-800', label: 'Pending' };
    case ReservationStatus.CONFIRMED:
      return { bg: 'bg-blue-100', text: 'text-blue-800', label: 'Confirmed' };
    case ReservationStatus.SEATED:
      return { bg: 'bg-green-100', text: 'text-green-800', label: 'Seated' };
    case ReservationStatus.COMPLETED:
      return { bg: 'bg-gray-100', text: 'text-gray-800', label: 'Completed' };
    case ReservationStatus.NO_SHOW:
      return { bg: 'bg-red-100', text: 'text-red-800', label: 'No Show' };
    case ReservationStatus.CANCELLED:
      return { bg: 'bg-gray-100', text: 'text-gray-500', label: 'Cancelled' };
    default:
      return { bg: 'bg-gray-100', text: 'text-gray-600', label: status };
  }
}

export function getWaitlistBadgeStyle(status: string): {
  bg: string;
  text: string;
  label: string;
} {
  switch (status) {
    case WaitlistStatus.WAITING:
      return { bg: 'bg-amber-100', text: 'text-amber-800', label: 'Waiting' };
    case WaitlistStatus.NOTIFIED:
      return { bg: 'bg-blue-100', text: 'text-blue-800', label: 'Notified' };
    case WaitlistStatus.SEATED:
      return { bg: 'bg-green-100', text: 'text-green-800', label: 'Seated' };
    case WaitlistStatus.LEFT:
      return { bg: 'bg-red-100', text: 'text-red-800', label: 'Left' };
    case WaitlistStatus.CANCELLED:
      return { bg: 'bg-gray-100', text: 'text-gray-500', label: 'Cancelled' };
    default:
      return { bg: 'bg-gray-100', text: 'text-gray-600', label: status };
  }
}
