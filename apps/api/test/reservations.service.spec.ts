import { BadRequestException, ConflictException } from '@nestjs/common';
import { ReservationSource, ReservationStatus, TableStatus, WaitlistStatus } from '@autonex/shared';
import { ReservationsService } from '../src/modules/reservations/reservations.service';

describe('Table Reservations, Guest CRM & Waitlist Management (Phase 4C)', () => {
  let service: ReservationsService;
  let mockPrisma: any;

  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const tableId = '33333333-3333-4333-8333-333333333333';
  const customerId = '44444444-4444-4444-8444-444444444444';

  beforeEach(() => {
    mockPrisma = {
      customer: {
        findUnique: jest.fn().mockResolvedValue({
          id: customerId,
          tenantId,
          name: 'Arjun Mehta',
          phone: '+919876543210',
          totalVisits: 3,
        }),
        create: jest.fn().mockResolvedValue({
          id: customerId,
          tenantId,
          name: 'Arjun Mehta',
          phone: '+919876543210',
          totalVisits: 1,
        }),
        update: jest.fn().mockResolvedValue({
          id: customerId,
          totalVisits: 4,
        }),
      },
      restaurantTable: {
        findFirst: jest.fn().mockResolvedValue({
          id: tableId,
          tenantId,
          outletId,
          tableNumber: 'T-04',
          capacity: 4,
          status: TableStatus.AVAILABLE,
        }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(5),
      },
      reservation: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'res-01',
            ...data,
            table: { id: tableId, tableNumber: 'T-04' },
            customer: { id: customerId, name: 'Arjun Mehta' },
          }),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'res-01',
            ...data,
          }),
        ),
      },
      waitlistEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(2),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'wl-01',
            ...data,
            customer: { id: customerId, name: 'Arjun Mehta' },
          }),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'wl-01',
            ...data,
          }),
        ),
      },
    };

    service = new ReservationsService(mockPrisma);
  });

  describe('createReservation', () => {
    test('rejects invalid Indian mobile numbers', async () => {
      await expect(
        service.createReservation(tenantId, outletId, {
          guestName: 'Arjun Mehta',
          guestPhone: '12345',
          partySize: 2,
          reservationDate: '2026-11-25',
          startTime: '2026-11-25T19:30:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    test('rejects if table capacity is less than party size', async () => {
      mockPrisma.restaurantTable.findFirst.mockResolvedValueOnce({
        id: tableId,
        tenantId,
        outletId,
        tableNumber: 'T-02',
        capacity: 2,
        status: TableStatus.AVAILABLE,
      });

      await expect(
        service.createReservation(tenantId, outletId, {
          guestName: 'Arjun Mehta',
          guestPhone: '9876543210',
          partySize: 6,
          tableId,
          reservationDate: '2026-11-25',
          startTime: '2026-11-25T19:30:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    test('detects overlapping time slot conflict on target table', async () => {
      mockPrisma.reservation.findMany.mockResolvedValueOnce([
        {
          id: 'res-existing',
          startTime: new Date('2026-11-25T19:00:00.000Z'),
          endTime: new Date('2026-11-25T20:30:00.000Z'),
        },
      ]);

      await expect(
        service.createReservation(tenantId, outletId, {
          guestName: 'Neha Sharma',
          guestPhone: '9876543210',
          partySize: 4,
          tableId,
          reservationDate: '2026-11-25',
          startTime: '2026-11-25T19:30:00.000Z',
        }),
      ).rejects.toThrow(ConflictException);
    });

    test('creates reservation cleanly and marks table RESERVED', async () => {
      const res = await service.createReservation(tenantId, outletId, {
        guestName: 'Arjun Mehta',
        guestPhone: '9876543210',
        partySize: 4,
        tableId,
        reservationDate: '2026-11-25',
        startTime: '2026-11-25T20:00:00.000Z',
        source: ReservationSource.POS,
      });

      expect(res.guestPhone).toBe('+919876543210');
      expect(res.guestPhoneMasked).toBe('+91XXXXXX3210');
      expect(res.status).toBe(ReservationStatus.CONFIRMED);
      expect(mockPrisma.restaurantTable.updateMany).toHaveBeenCalledWith({
        where: { id: tableId, status: TableStatus.AVAILABLE },
        data: { status: TableStatus.RESERVED },
      });
    });
  });

  describe('transitionReservationStatus', () => {
    test('enforces state machine and rejects illegal transition (CONFIRMED -> COMPLETED)', async () => {
      mockPrisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-01',
        tenantId,
        status: ReservationStatus.CONFIRMED,
        tableId,
      });

      await expect(
        service.transitionReservationStatus(tenantId, 'res-01', {
          status: ReservationStatus.COMPLETED,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    test('seating reservation updates table to OCCUPIED and increments customer visits', async () => {
      mockPrisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-01',
        tenantId,
        status: ReservationStatus.CONFIRMED,
        tableId,
        customerId,
      });

      const res = await service.transitionReservationStatus(tenantId, 'res-01', {
        status: ReservationStatus.SEATED,
      });

      expect(mockPrisma.restaurantTable.update).toHaveBeenCalledWith({
        where: { id: tableId },
        data: { status: TableStatus.OCCUPIED },
      });
      expect(mockPrisma.customer.update).toHaveBeenCalledWith({
        where: { id: customerId },
        data: {
          totalVisits: { increment: 1 },
          lastVisitAt: expect.any(Date),
        },
      });
      expect(res.status).toBe(ReservationStatus.SEATED);
    });

    test('cancelling reservation releases reserved table back to AVAILABLE', async () => {
      mockPrisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-01',
        tenantId,
        status: ReservationStatus.CONFIRMED,
        tableId,
        confirmationCode: 'RSV-XYZ1',
      });

      await service.transitionReservationStatus(tenantId, 'res-01', {
        status: ReservationStatus.CANCELLED,
        reason: 'Guest called to cancel',
      });

      expect(mockPrisma.restaurantTable.updateMany).toHaveBeenCalledWith({
        where: { id: tableId, status: TableStatus.RESERVED },
        data: { status: TableStatus.AVAILABLE },
      });
    });
  });

  describe('waitlist workflows', () => {
    test('prevents duplicate active waitlist entry for same phone', async () => {
      mockPrisma.waitlistEntry.findFirst.mockResolvedValueOnce({
        id: 'wl-existing',
        queuePosition: 2,
        status: WaitlistStatus.WAITING,
      });

      await expect(
        service.addToWaitlist(tenantId, outletId, {
          guestName: 'Kunal Sen',
          guestPhone: '9876543210',
          partySize: 2,
        }),
      ).rejects.toThrow(ConflictException);
    });

    test('adds guest to waitlist with correct position and estimated wait time', async () => {
      mockPrisma.waitlistEntry.count.mockResolvedValueOnce(3); // 3 active waiting

      const entry = await service.addToWaitlist(tenantId, outletId, {
        guestName: 'Kunal Sen',
        guestPhone: '9876543210',
        partySize: 4,
        preferredSection: 'AC Hall',
      });

      expect(entry.queuePosition).toBe(4);
      expect(entry.status).toBe(WaitlistStatus.WAITING);
      expect(entry.estimatedWaitMinutes).toBeGreaterThan(0);
    });

    test('seating waitlist guest marks table OCCUPIED and updates customer visits', async () => {
      mockPrisma.waitlistEntry.findFirst.mockResolvedValueOnce({
        id: 'wl-01',
        tenantId,
        outletId,
        queuePosition: 1,
        status: WaitlistStatus.NOTIFIED,
        customerId,
      });

      const seated = await service.transitionWaitlistStatus(tenantId, 'wl-01', {
        status: WaitlistStatus.SEATED,
        tableId,
      });

      expect(mockPrisma.restaurantTable.update).toHaveBeenCalledWith({
        where: { id: tableId },
        data: { status: TableStatus.OCCUPIED },
      });
      expect(mockPrisma.customer.update).toHaveBeenCalledWith({
        where: { id: customerId },
        data: {
          totalVisits: { increment: 1 },
          lastVisitAt: expect.any(Date),
        },
      });
      expect(seated.status).toBe(WaitlistStatus.SEATED);
    });
  });
});
