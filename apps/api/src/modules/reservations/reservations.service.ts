import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ReservationSource,
  ReservationStatus,
  TableStatus,
  WaitlistStatus,
  canTransitionReservation,
  canTransitionWaitlist,
  estimateWaitTimeMinutes,
  estimatedDiningDurationMinutes,
  generateReservationCode,
  hasTimeSlotConflict,
  maskPhoneNumber,
  normalizeIndianPhoneNumber,
} from '@autonex/shared';
import { Prisma } from '@autonex/database';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CreateReservationDto,
  CreateWaitlistDto,
  QueryReservationsDto,
  QueryWaitlistDto,
  TransitionReservationStatusDto,
  TransitionWaitlistStatusDto,
  UpdateReservationDto,
} from './dto/reservation.dto';

@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ────────────────────────────────────────────────────────────
  // Guest CRM Linking Helper
  // ────────────────────────────────────────────────────────────

  private async findOrCreateGuestCustomer(
    tenantId: string,
    name: string,
    phone: string,
    email?: string,
  ) {
    const existing = await this.prisma.customer.findUnique({
      where: {
        tenantId_phone: {
          tenantId,
          phone,
        },
      },
    });

    if (existing) {
      if (email && !existing.email) {
        await this.prisma.customer.update({
          where: { id: existing.id },
          data: { email },
        });
      }
      return existing;
    }

    return this.prisma.customer.create({
      data: {
        tenantId,
        name: name.trim(),
        phone,
        email: email?.trim() || null,
      },
    });
  }

  // ────────────────────────────────────────────────────────────
  // Reservations
  // ────────────────────────────────────────────────────────────

  async createReservation(
    tenantId: string,
    outletId: string,
    dto: CreateReservationDto,
    membershipId?: string,
  ) {
    const normalizedPhone = normalizeIndianPhoneNumber(dto.guestPhone);
    if (!normalizedPhone) {
      throw new BadRequestException('Invalid Indian mobile phone number (10 digits required)');
    }
    const maskedPhone = maskPhoneNumber(normalizedPhone);

    // Parse start and end times
    const start = new Date(dto.startTime);
    if (isNaN(start.getTime())) {
      throw new BadRequestException('Invalid startTime format');
    }

    let end: Date;
    if (dto.endTime) {
      end = new Date(dto.endTime);
      if (isNaN(end.getTime()) || end <= start) {
        throw new BadRequestException('endTime must be after startTime');
      }
    } else {
      const durationMins = estimatedDiningDurationMinutes(dto.partySize);
      end = new Date(start.getTime() + durationMins * 60 * 1000);
    }

    const reservationDate = new Date(`${dto.reservationDate}T00:00:00.000Z`);

    // Verify table if specified
    if (dto.tableId) {
      const table = await this.prisma.restaurantTable.findFirst({
        where: { id: dto.tableId, tenantId, outletId },
      });
      if (!table) {
        throw new NotFoundException('Specified table not found for this outlet');
      }

      // Check capacity
      if (table.capacity < dto.partySize) {
        throw new BadRequestException(
          `Table ${table.tableNumber} capacity (${table.capacity}) is smaller than party size (${dto.partySize})`,
        );
      }

      // Check slot conflict
      const conflicts = await this.prisma.reservation.findMany({
        where: {
          tenantId,
          outletId,
          tableId: dto.tableId,
          status: {
            in: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.SEATED],
          },
          reservationDate,
        },
      });

      for (const existing of conflicts) {
        if (hasTimeSlotConflict(start, end, existing.startTime, existing.endTime)) {
          throw new ConflictException(
            `Table ${table.tableNumber} is already booked from ${existing.startTime.toLocaleTimeString()} to ${existing.endTime.toLocaleTimeString()}`,
          );
        }
      }
    }

    // Link or create CRM Customer
    const customer = await this.findOrCreateGuestCustomer(
      tenantId,
      dto.guestName,
      normalizedPhone,
      dto.guestEmail,
    );

    // Generate unique confirmation code
    let confirmationCode = generateReservationCode();
    let exists = await this.prisma.reservation.findUnique({
      where: { tenantId_confirmationCode: { tenantId, confirmationCode } },
    });
    while (exists) {
      confirmationCode = generateReservationCode();
      exists = await this.prisma.reservation.findUnique({
        where: { tenantId_confirmationCode: { tenantId, confirmationCode } },
      });
    }

    const initialStatus = dto.tableId
      ? ReservationStatus.CONFIRMED
      : dto.source === ReservationSource.WALK_IN
        ? ReservationStatus.CONFIRMED
        : ReservationStatus.PENDING;

    const reservation = await this.prisma.reservation.create({
      data: {
        tenantId,
        outletId,
        customerId: customer.id,
        tableId: dto.tableId || null,
        confirmationCode,
        guestName: dto.guestName.trim(),
        guestPhone: normalizedPhone,
        guestPhoneMasked: maskedPhone,
        guestEmail: dto.guestEmail || null,
        partySize: dto.partySize,
        reservationDate,
        startTime: start,
        endTime: end,
        status: initialStatus,
        source: dto.source || ReservationSource.POS,
        specialRequests: dto.specialRequests || null,
        internalNotes: dto.internalNotes || null,
        createdByMembershipId: membershipId || null,
      },
      include: {
        table: true,
        customer: true,
      },
    });

    // If table was assigned and status is confirmed, update table status to RESERVED if currently AVAILABLE
    if (reservation.tableId && initialStatus === ReservationStatus.CONFIRMED) {
      await this.prisma.restaurantTable.updateMany({
        where: { id: reservation.tableId, status: TableStatus.AVAILABLE },
        data: { status: TableStatus.RESERVED },
      });
    }

    this.logger.log(
      `Created reservation: code=${confirmationCode} guest=${dto.guestName} phone=${maskedPhone} party=${dto.partySize}`,
    );

    return reservation;
  }

  async getReservations(tenantId: string, outletId: string, query: QueryReservationsDto) {
    const where: Prisma.ReservationWhereInput = {
      tenantId,
      outletId: query.outletId || outletId,
    };

    if (query.date) {
      where.reservationDate = new Date(`${query.date}T00:00:00.000Z`);
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.search) {
      const search = query.search.trim();
      where.OR = [
        { guestName: { contains: search, mode: 'insensitive' } },
        { guestPhone: { contains: search } },
        { confirmationCode: { contains: search, mode: 'insensitive' } },
      ];
    }

    return this.prisma.reservation.findMany({
      where,
      include: {
        table: {
          select: {
            id: true,
            tableNumber: true,
            label: true,
            capacity: true,
            floorSection: true,
            status: true,
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            totalVisits: true,
            loyaltyPointsBalance: true,
          },
        },
      },
      orderBy: { startTime: 'asc' },
    });
  }

  async getReservationById(tenantId: string, id: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id, tenantId },
      include: {
        table: true,
        customer: true,
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }

    return reservation;
  }

  async updateReservation(tenantId: string, id: string, dto: UpdateReservationDto) {
    const reservation = await this.getReservationById(tenantId, id);

    let start = reservation.startTime;
    let end = reservation.endTime;

    if (dto.startTime) {
      start = new Date(dto.startTime);
    }
    if (dto.endTime) {
      end = new Date(dto.endTime);
    }

    const tableId = dto.tableId !== undefined ? dto.tableId : reservation.tableId;

    if (tableId && (dto.tableId !== undefined || dto.startTime || dto.endTime)) {
      const conflicts = await this.prisma.reservation.findMany({
        where: {
          tenantId,
          outletId: reservation.outletId,
          tableId,
          id: { not: id },
          status: {
            in: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.SEATED],
          },
          reservationDate: reservation.reservationDate,
        },
      });

      for (const existing of conflicts) {
        if (hasTimeSlotConflict(start, end, existing.startTime, existing.endTime)) {
          throw new ConflictException('Time slot conflict on target table');
        }
      }
    }

    let normalizedPhone: string | undefined;
    let maskedPhone: string | undefined;
    if (dto.guestPhone) {
      const cleaned = normalizeIndianPhoneNumber(dto.guestPhone);
      if (cleaned) {
        normalizedPhone = cleaned;
        maskedPhone = maskPhoneNumber(cleaned);
      }
    }

    return this.prisma.reservation.update({
      where: { id },
      data: {
        guestName: dto.guestName?.trim(),
        guestPhone: normalizedPhone,
        guestPhoneMasked: maskedPhone,
        guestEmail: dto.guestEmail,
        partySize: dto.partySize,
        tableId: dto.tableId === '' ? null : dto.tableId,
        startTime: dto.startTime ? start : undefined,
        endTime: dto.endTime ? end : undefined,
        specialRequests: dto.specialRequests,
        internalNotes: dto.internalNotes,
      },
      include: {
        table: true,
        customer: true,
      },
    });
  }

  async transitionReservationStatus(
    tenantId: string,
    id: string,
    dto: TransitionReservationStatusDto,
  ) {
    const reservation = await this.getReservationById(tenantId, id);

    if (!canTransitionReservation(reservation.status as unknown as ReservationStatus, dto.status)) {
      throw new BadRequestException(
        `Cannot transition reservation from ${reservation.status} to ${dto.status}`,
      );
    }

    const targetTableId = dto.tableId || reservation.tableId;
    const now = new Date();

    const data: Prisma.ReservationUpdateInput = {
      status: dto.status,
    };

    if (dto.status === ReservationStatus.SEATED) {
      if (!targetTableId) {
        throw new BadRequestException('A table must be assigned to seat the reservation');
      }
      data.seatedAt = now;
      data.table = { connect: { id: targetTableId } };

      // Update table to OCCUPIED
      await this.prisma.restaurantTable.update({
        where: { id: targetTableId },
        data: { status: TableStatus.OCCUPIED },
      });

      // Increment customer visit count
      if (reservation.customerId) {
        await this.prisma.customer.update({
          where: { id: reservation.customerId },
          data: {
            totalVisits: { increment: 1 },
            lastVisitAt: now,
          },
        });
      }
    } else if (dto.status === ReservationStatus.COMPLETED) {
      data.completedAt = now;
      if (reservation.tableId) {
        await this.prisma.restaurantTable.updateMany({
          where: { id: reservation.tableId, status: TableStatus.RESERVED },
          data: { status: TableStatus.AVAILABLE },
        });
      }
    } else if (dto.status === ReservationStatus.CANCELLED) {
      data.cancelledAt = now;
      data.cancelledReason = dto.reason || 'Cancelled by staff/guest';
      if (reservation.tableId) {
        await this.prisma.restaurantTable.updateMany({
          where: { id: reservation.tableId, status: TableStatus.RESERVED },
          data: { status: TableStatus.AVAILABLE },
        });
      }
    } else if (dto.status === ReservationStatus.NO_SHOW) {
      data.noShowMarkedAt = now;
      if (reservation.tableId) {
        await this.prisma.restaurantTable.updateMany({
          where: { id: reservation.tableId, status: TableStatus.RESERVED },
          data: { status: TableStatus.AVAILABLE },
        });
      }
    } else if (dto.status === ReservationStatus.CONFIRMED) {
      if (targetTableId) {
        data.table = { connect: { id: targetTableId } };
        await this.prisma.restaurantTable.updateMany({
          where: { id: targetTableId, status: TableStatus.AVAILABLE },
          data: { status: TableStatus.RESERVED },
        });
      }
    }

    const updated = await this.prisma.reservation.update({
      where: { id },
      data,
      include: {
        table: true,
        customer: true,
      },
    });

    this.logger.log(
      `Reservation ${reservation.confirmationCode} transitioned: ${reservation.status} -> ${dto.status}`,
    );

    return updated;
  }

  // ────────────────────────────────────────────────────────────
  // Waitlist
  // ────────────────────────────────────────────────────────────

  async addToWaitlist(
    tenantId: string,
    outletId: string,
    dto: CreateWaitlistDto,
    membershipId?: string,
  ) {
    const normalizedPhone = normalizeIndianPhoneNumber(dto.guestPhone);
    if (!normalizedPhone) {
      throw new BadRequestException('Invalid Indian mobile phone number (10 digits required)');
    }
    const maskedPhone = maskPhoneNumber(normalizedPhone);

    // Check if customer is already waiting
    const alreadyWaiting = await this.prisma.waitlistEntry.findFirst({
      where: {
        tenantId,
        outletId,
        guestPhone: normalizedPhone,
        status: { in: [WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED] },
      },
    });

    if (alreadyWaiting) {
      throw new ConflictException(
        `Guest is already on the waitlist at position #${alreadyWaiting.queuePosition}`,
      );
    }

    // Determine next queue position
    const activeCount = await this.prisma.waitlistEntry.count({
      where: {
        tenantId,
        outletId,
        status: { in: [WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED] },
      },
    });
    const queuePosition = activeCount + 1;

    // Estimate wait time based on active tables matching capacity
    const matchingTablesCount = await this.prisma.restaurantTable.count({
      where: {
        tenantId,
        outletId,
        isActive: true,
        capacity: { gte: dto.partySize },
      },
    });

    const estimatedWaitMinutes = estimateWaitTimeMinutes(
      queuePosition,
      50,
      Math.max(matchingTablesCount, 1),
    );

    // Link / Create CRM Customer
    const customer = await this.findOrCreateGuestCustomer(tenantId, dto.guestName, normalizedPhone);

    const entry = await this.prisma.waitlistEntry.create({
      data: {
        tenantId,
        outletId,
        customerId: customer.id,
        guestName: dto.guestName.trim(),
        guestPhone: normalizedPhone,
        guestPhoneMasked: maskedPhone,
        partySize: dto.partySize,
        status: WaitlistStatus.WAITING,
        queuePosition,
        estimatedWaitMinutes,
        preferredSection: dto.preferredSection || null,
        specialRequests: dto.specialRequests || null,
        addedByMembershipId: membershipId || null,
      },
      include: {
        customer: true,
      },
    });

    this.logger.log(
      `Added to waitlist: pos=#${queuePosition} guest=${dto.guestName} phone=${maskedPhone} est=${estimatedWaitMinutes}m`,
    );

    return entry;
  }

  async getWaitlist(tenantId: string, outletId: string, query: QueryWaitlistDto) {
    const where: Prisma.WaitlistEntryWhereInput = {
      tenantId,
      outletId: query.outletId || outletId,
    };

    if (query.status) {
      where.status = query.status;
    } else {
      where.status = { in: [WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED] };
    }

    return this.prisma.waitlistEntry.findMany({
      where,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            totalVisits: true,
            loyaltyPointsBalance: true,
          },
        },
        seatedTable: {
          select: { id: true, tableNumber: true, label: true },
        },
      },
      orderBy: { queuePosition: 'asc' },
    });
  }

  async transitionWaitlistStatus(tenantId: string, id: string, dto: TransitionWaitlistStatusDto) {
    const entry = await this.prisma.waitlistEntry.findFirst({
      where: { id, tenantId },
    });

    if (!entry) {
      throw new NotFoundException('Waitlist entry not found');
    }

    if (!canTransitionWaitlist(entry.status as unknown as WaitlistStatus, dto.status)) {
      throw new BadRequestException(
        `Cannot transition waitlist entry from ${entry.status} to ${dto.status}`,
      );
    }

    const now = new Date();
    const data: Prisma.WaitlistEntryUpdateInput = {
      status: dto.status,
    };

    if (dto.status === WaitlistStatus.NOTIFIED) {
      data.notifiedAt = now;
    } else if (dto.status === WaitlistStatus.SEATED) {
      if (!dto.tableId) {
        throw new BadRequestException('A tableId is required to seat a waitlist guest');
      }
      data.seatedAt = now;
      data.seatedTable = { connect: { id: dto.tableId } };

      // Update table to OCCUPIED
      await this.prisma.restaurantTable.update({
        where: { id: dto.tableId },
        data: { status: TableStatus.OCCUPIED },
      });

      // Update customer visits
      if (entry.customerId) {
        await this.prisma.customer.update({
          where: { id: entry.customerId },
          data: {
            totalVisits: { increment: 1 },
            lastVisitAt: now,
          },
        });
      }
    } else if (dto.status === WaitlistStatus.LEFT) {
      data.leftAt = now;
    } else if (dto.status === WaitlistStatus.CANCELLED) {
      data.cancelledAt = now;
    }

    const updated = await this.prisma.waitlistEntry.update({
      where: { id },
      data,
      include: {
        customer: true,
        seatedTable: true,
      },
    });

    // If entry left the active queue, re-order remaining active entries
    if (
      dto.status === WaitlistStatus.SEATED ||
      dto.status === WaitlistStatus.LEFT ||
      dto.status === WaitlistStatus.CANCELLED
    ) {
      await this.recalculateQueuePositions(tenantId, entry.outletId);
    }

    this.logger.log(`Waitlist entry #${entry.queuePosition} transitioned to ${dto.status}`);

    return updated;
  }

  private async recalculateQueuePositions(tenantId: string, outletId: string) {
    const active = await this.prisma.waitlistEntry.findMany({
      where: {
        tenantId,
        outletId,
        status: { in: [WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED] },
      },
      orderBy: { createdAt: 'asc' },
    });

    for (let i = 0; i < active.length; i++) {
      const entry = active[i];
      if (!entry) continue;
      const newPos = i + 1;
      if (entry.queuePosition !== newPos) {
        await this.prisma.waitlistEntry.update({
          where: { id: entry.id },
          data: { queuePosition: newPos },
        });
      }
    }
  }
}
