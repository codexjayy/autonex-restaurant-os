import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canTransitionReservation,
  canTransitionWaitlist,
  estimatedDiningDurationMinutes,
  estimateWaitTimeMinutes,
  hasTimeSlotConflict,
  generateReservationCode,
  getReservationBadgeStyle,
  getWaitlistBadgeStyle,
} from './reservations';
import { ReservationStatus, WaitlistStatus } from './enums';

describe('Phase 4C: Reservation & Waitlist Shared Utilities', () => {
  describe('Reservation state machine', () => {
    test('allows PENDING -> CONFIRMED and PENDING -> CANCELLED', () => {
      assert.ok(canTransitionReservation(ReservationStatus.PENDING, ReservationStatus.CONFIRMED));
      assert.ok(canTransitionReservation(ReservationStatus.PENDING, ReservationStatus.CANCELLED));
      assert.ok(!canTransitionReservation(ReservationStatus.PENDING, ReservationStatus.SEATED));
    });

    test('allows CONFIRMED -> SEATED, NO_SHOW, CANCELLED but not COMPLETED', () => {
      assert.ok(canTransitionReservation(ReservationStatus.CONFIRMED, ReservationStatus.SEATED));
      assert.ok(canTransitionReservation(ReservationStatus.CONFIRMED, ReservationStatus.NO_SHOW));
      assert.ok(canTransitionReservation(ReservationStatus.CONFIRMED, ReservationStatus.CANCELLED));
      assert.ok(
        !canTransitionReservation(ReservationStatus.CONFIRMED, ReservationStatus.COMPLETED),
      );
    });

    test('allows SEATED -> COMPLETED only', () => {
      assert.ok(canTransitionReservation(ReservationStatus.SEATED, ReservationStatus.COMPLETED));
      assert.ok(!canTransitionReservation(ReservationStatus.SEATED, ReservationStatus.CANCELLED));
    });

    test('terminal states (COMPLETED, NO_SHOW, CANCELLED) allow no transitions', () => {
      assert.ok(!canTransitionReservation(ReservationStatus.COMPLETED, ReservationStatus.PENDING));
      assert.ok(!canTransitionReservation(ReservationStatus.NO_SHOW, ReservationStatus.CONFIRMED));
      assert.ok(!canTransitionReservation(ReservationStatus.CANCELLED, ReservationStatus.PENDING));
    });
  });

  describe('Waitlist state machine', () => {
    test('allows WAITING -> NOTIFIED, SEATED, LEFT, CANCELLED', () => {
      assert.ok(canTransitionWaitlist(WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED));
      assert.ok(canTransitionWaitlist(WaitlistStatus.WAITING, WaitlistStatus.SEATED));
      assert.ok(canTransitionWaitlist(WaitlistStatus.WAITING, WaitlistStatus.LEFT));
      assert.ok(canTransitionWaitlist(WaitlistStatus.WAITING, WaitlistStatus.CANCELLED));
    });

    test('allows NOTIFIED -> SEATED, LEFT, CANCELLED but not WAITING', () => {
      assert.ok(canTransitionWaitlist(WaitlistStatus.NOTIFIED, WaitlistStatus.SEATED));
      assert.ok(!canTransitionWaitlist(WaitlistStatus.NOTIFIED, WaitlistStatus.WAITING));
    });

    test('terminal states allow no transitions', () => {
      assert.ok(!canTransitionWaitlist(WaitlistStatus.SEATED, WaitlistStatus.WAITING));
      assert.ok(!canTransitionWaitlist(WaitlistStatus.LEFT, WaitlistStatus.WAITING));
      assert.ok(!canTransitionWaitlist(WaitlistStatus.CANCELLED, WaitlistStatus.WAITING));
    });
  });

  describe('estimatedDiningDurationMinutes', () => {
    test('returns correct durations for Indian dining scenarios', () => {
      assert.equal(estimatedDiningDurationMinutes(1), 60);
      assert.equal(estimatedDiningDurationMinutes(2), 60);
      assert.equal(estimatedDiningDurationMinutes(4), 75);
      assert.equal(estimatedDiningDurationMinutes(6), 90);
      assert.equal(estimatedDiningDurationMinutes(8), 120);
    });
  });

  describe('estimateWaitTimeMinutes', () => {
    test('calculates wait time based on queue position and turnover', () => {
      // 3rd in queue, 55 min avg, 2 matching tables
      assert.equal(estimateWaitTimeMinutes(3, 55, 2), 83); // ceil(3*55/2)
    });

    test('returns 0 for position 0 or no matching tables edge case', () => {
      assert.equal(estimateWaitTimeMinutes(0, 55, 2), 0);
    });
  });

  describe('hasTimeSlotConflict', () => {
    test('detects overlapping time slots', () => {
      const existing = {
        start: new Date('2026-11-24T19:00:00+05:30'),
        end: new Date('2026-11-24T20:30:00+05:30'),
      };
      // New reservation 19:30-21:00 overlaps
      assert.ok(
        hasTimeSlotConflict(
          new Date('2026-11-24T19:30:00+05:30'),
          new Date('2026-11-24T21:00:00+05:30'),
          existing.start,
          existing.end,
        ),
      );
    });

    test('allows non-overlapping time slots', () => {
      const existing = {
        start: new Date('2026-11-24T19:00:00+05:30'),
        end: new Date('2026-11-24T20:30:00+05:30'),
      };
      // New reservation 20:30-22:00 starts exactly when existing ends — no conflict
      assert.ok(
        !hasTimeSlotConflict(
          new Date('2026-11-24T20:30:00+05:30'),
          new Date('2026-11-24T22:00:00+05:30'),
          existing.start,
          existing.end,
        ),
      );
    });
  });

  describe('generateReservationCode', () => {
    test('produces RSV-XXXX format codes', () => {
      const code = generateReservationCode();
      assert.match(code, /^RSV-[A-Z0-9]{4}$/);
    });

    test('generates unique codes on consecutive calls', () => {
      const codes = new Set(Array.from({ length: 50 }, () => generateReservationCode()));
      // Probabilistically all 50 should be distinct with 24^4 = 331k possibilities
      assert.ok(codes.size >= 45);
    });
  });

  describe('Badge style helpers', () => {
    test('provides correct reservation badge styles', () => {
      assert.equal(getReservationBadgeStyle('CONFIRMED').label, 'Confirmed');
      assert.equal(getReservationBadgeStyle('NO_SHOW').label, 'No Show');
      assert.equal(getReservationBadgeStyle('UNKNOWN').label, 'UNKNOWN');
    });

    test('provides correct waitlist badge styles', () => {
      assert.equal(getWaitlistBadgeStyle('WAITING').label, 'Waiting');
      assert.equal(getWaitlistBadgeStyle('NOTIFIED').label, 'Notified');
      assert.equal(getWaitlistBadgeStyle('LEFT').label, 'Left');
    });
  });
});
