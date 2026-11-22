import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  calculateDrawerExpectedCash,
  calculateDrawerVariance,
  CashDrawerStatus,
  CashMovementType,
  ErrorCode,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
  type CashDrawerSessionSummaryDto,
  type CashMovementSummaryDto,
  type ZReportSummaryDto,
} from '@autonex/shared';
import { Prisma } from '@prisma/client';
import { TenantContextService } from '../../common/context/tenant-context.service';
import {
  AuthenticatedPrincipal,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CloseDrawerDto,
  ListDrawerSessionsQueryDto,
  ListZReportsQueryDto,
  OpenDrawerDto,
  RecordCashMovementDto,
} from './dto/drawer.dto';
import { ZReportPdfService } from './z-report-pdf.service';

function getBusinessDate(date: Date = new Date(), timezone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(date);
  } catch {
    return date.toISOString().split('T')[0] ?? '2026-11-18';
  }
}

@Injectable()
export class DrawerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly zReportPdf: ZReportPdfService,
  ) {}

  private async resolveMembershipId(
    tx: Prisma.TransactionClient,
    principal: AuthenticatedPrincipal,
    tenantId: string,
    outletId: string,
  ): Promise<string> {
    if (principal.membershipId) {
      return principal.membershipId;
    }
    const membership = await tx.membership.findFirst({
      where: {
        tenantId,
        outletId,
        userId: principal.userId,
      },
      select: { id: true },
    });
    if (!membership) {
      const anyMembership = await tx.membership.findFirst({
        where: {
          tenantId,
          userId: principal.userId,
        },
        select: { id: true },
      });
      if (anyMembership) return anyMembership.id;
      throw new ForbiddenException({
        code: ErrorCode.DRAWER_UNAUTHORIZED,
        message: 'No staff membership found for this user in this outlet.',
      });
    }
    return membership.id;
  }

  async getCurrentSession(principal: AuthenticatedPrincipal): Promise<{
    active: boolean;
    session: CashDrawerSessionSummaryDto | null;
  }> {
    const ctx = requireOutletContext(principal);

    return this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.cashDrawerSession.findFirst({
        where: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          status: CashDrawerStatus.OPEN,
        },
        include: {
          openedByMembership: {
            include: { user: { select: { name: true } } },
          },
          closedByMembership: {
            include: { user: { select: { name: true } } },
          },
          movements: {
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: {
              membership: {
                include: { user: { select: { name: true } } },
              },
            },
          },
        },
      });

      if (!session) {
        return { active: false, session: null };
      }

      const allMovements = await tx.cashMovement.findMany({
        where: {
          drawerSessionId: session.id,
        },
        select: {
          movementType: true,
          amountPaise: true,
        },
      });

      let cashSalesPaise = 0;
      let cashAdditionsPaise = 0;
      let cashExpensesPaise = 0;
      let vendorPayoutsPaise = 0;
      let cashWithdrawalsPaise = 0;

      for (const m of allMovements) {
        switch (m.movementType) {
          case CashMovementType.SALE:
            cashSalesPaise += m.amountPaise;
            break;
          case CashMovementType.ADDITION:
            cashAdditionsPaise += m.amountPaise;
            break;
          case CashMovementType.EXPENSE:
            cashExpensesPaise += m.amountPaise;
            break;
          case CashMovementType.VENDOR_PAYOUT:
            vendorPayoutsPaise += m.amountPaise;
            break;
          case CashMovementType.WITHDRAWAL:
            cashWithdrawalsPaise += m.amountPaise;
            break;
        }
      }

      const expectedCashPaise = calculateDrawerExpectedCash({
        openingFloatPaise: session.openingFloatPaise,
        cashSalesPaise,
        cashAdditionsPaise,
        cashExpensesPaise,
        vendorPayoutsPaise,
        cashWithdrawalsPaise,
      });

      const recentMovements: CashMovementSummaryDto[] = session.movements.map(
        (m: (typeof session.movements)[number]) => ({
          id: m.id,
          drawerSessionId: m.drawerSessionId,
          membershipId: m.membershipId,
          staffName: m.membership?.user?.name,
          staffRole: m.membership?.role,
          movementType: m.movementType as CashMovementType,
          amountPaise: m.amountPaise,
          paymentAttemptId: m.paymentAttemptId,
          reason: m.reason,
          createdAt: m.createdAt.toISOString(),
        }),
      );

      return {
        active: true,
        session: {
          id: session.id,
          tenantId: session.tenantId,
          outletId: session.outletId,
          openedByMembershipId: session.openedByMembershipId,
          openedByStaffName: session.openedByMembership?.user?.name,
          closedByMembershipId: session.closedByMembershipId,
          closedByStaffName: session.closedByMembership?.user?.name ?? null,
          openingFloatPaise: session.openingFloatPaise,
          closingActualPaise: session.closingActualPaise,
          closingExpectedPaise: session.closingExpectedPaise,
          variancePaise: session.variancePaise,
          status: session.status as CashDrawerStatus,
          notes: session.notes,
          openedAt: session.openedAt.toISOString(),
          closedAt: session.closedAt?.toISOString() ?? null,
          cashSalesPaise,
          cashAdditionsPaise,
          cashExpensesPaise,
          vendorPayoutsPaise,
          cashWithdrawalsPaise,
          expectedCashPaise,
          movementsCount: allMovements.length,
          recentMovements,
        },
      };
    }, ctx.tenantId);
  }

  async openSession(
    principal: AuthenticatedPrincipal,
    dto: OpenDrawerDto,
  ): Promise<CashDrawerSessionSummaryDto> {
    const ctx = requireOutletContext(principal);

    if (dto.openingFloatPaise < 0 || !Number.isInteger(dto.openingFloatPaise)) {
      throw new BadRequestException({
        code: ErrorCode.DRAWER_INVALID_AMOUNT,
        message: 'Opening float must be a non-negative integer amount in paise.',
      });
    }

    return await this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.cashDrawerSession.findFirst({
        where: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          status: CashDrawerStatus.OPEN,
        },
      });

      if (existing) {
        throw new ConflictException({
          code: ErrorCode.DRAWER_SESSION_EXISTS,
          message: 'An active cash drawer session is already open for this outlet.',
        });
      }

      const membershipId = await this.resolveMembershipId(
        tx,
        principal,
        ctx.tenantId,
        ctx.outletId,
      );

      const created = await tx.cashDrawerSession.create({
        data: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          openedByMembershipId: membershipId,
          openingFloatPaise: Math.round(dto.openingFloatPaise),
          status: CashDrawerStatus.OPEN,
          notes: dto.notes?.trim() || null,
        },
        include: {
          openedByMembership: {
            include: { user: { select: { name: true } } },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'DRAWER_OPENED',
          entityType: 'CashDrawerSession',
          entityId: created.id,
          afterJson: {
            openingFloatPaise: created.openingFloatPaise,
            openedByMembershipId: membershipId,
          },
          ipAddress: this.tenantContext.get()?.ipAddress ?? null,
        },
      });

      return {
        id: created.id,
        tenantId: created.tenantId,
        outletId: created.outletId,
        openedByMembershipId: created.openedByMembershipId,
        openedByStaffName: created.openedByMembership?.user?.name,
        closedByMembershipId: null,
        closedByStaffName: null,
        openingFloatPaise: created.openingFloatPaise,
        closingActualPaise: null,
        closingExpectedPaise: null,
        variancePaise: null,
        status: CashDrawerStatus.OPEN,
        notes: created.notes,
        openedAt: created.openedAt.toISOString(),
        closedAt: null,
        cashSalesPaise: 0,
        cashAdditionsPaise: 0,
        cashExpensesPaise: 0,
        vendorPayoutsPaise: 0,
        cashWithdrawalsPaise: 0,
        expectedCashPaise: created.openingFloatPaise,
        movementsCount: 0,
        recentMovements: [],
      };
    });
  }

  async recordMovement(
    principal: AuthenticatedPrincipal,
    dto: RecordCashMovementDto,
  ): Promise<{
    movement: CashMovementSummaryDto;
    expectedCashPaise: number;
  }> {
    const ctx = requireOutletContext(principal);

    if (dto.amountPaise <= 0 || !Number.isInteger(dto.amountPaise)) {
      throw new BadRequestException({
        code: ErrorCode.DRAWER_INVALID_AMOUNT,
        message: 'Movement amount must be a positive integer in paise.',
      });
    }

    return await this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.cashDrawerSession.findFirst({
        where: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          status: CashDrawerStatus.OPEN,
        },
      });

      if (!session) {
        throw new NotFoundException({
          code: ErrorCode.NO_ACTIVE_DRAWER_SESSION,
          message: 'No active cash drawer session is open for this outlet.',
        });
      }

      const membershipId = await this.resolveMembershipId(
        tx,
        principal,
        ctx.tenantId,
        ctx.outletId,
      );

      const movement = await tx.cashMovement.create({
        data: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          drawerSessionId: session.id,
          membershipId,
          movementType: dto.movementType as unknown as CashMovementType,
          amountPaise: Math.round(dto.amountPaise),
          reason: dto.reason.trim(),
        },
        include: {
          membership: {
            include: { user: { select: { name: true } } },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'CASH_MOVEMENT_RECORDED',
          entityType: 'CashMovement',
          entityId: movement.id,
          afterJson: {
            drawerSessionId: session.id,
            movementType: movement.movementType,
            amountPaise: movement.amountPaise,
            reason: movement.reason,
          },
          ipAddress: this.tenantContext.get()?.ipAddress ?? null,
        },
      });

      const allMovements = await tx.cashMovement.findMany({
        where: { drawerSessionId: session.id },
        select: { movementType: true, amountPaise: true },
      });

      let inPaise = session.openingFloatPaise;
      let outPaise = 0;
      for (const m of allMovements) {
        if (
          m.movementType === CashMovementType.SALE ||
          m.movementType === CashMovementType.ADDITION
        ) {
          inPaise += m.amountPaise;
        } else {
          outPaise += m.amountPaise;
        }
      }

      return {
        movement: {
          id: movement.id,
          drawerSessionId: movement.drawerSessionId,
          membershipId: movement.membershipId,
          staffName: movement.membership?.user?.name,
          staffRole: movement.membership?.role,
          movementType: movement.movementType as CashMovementType,
          amountPaise: movement.amountPaise,
          paymentAttemptId: movement.paymentAttemptId,
          reason: movement.reason,
          createdAt: movement.createdAt.toISOString(),
        },
        expectedCashPaise: inPaise - outPaise,
      };
    });
  }

  async closeSession(
    principal: AuthenticatedPrincipal,
    dto: CloseDrawerDto,
  ): Promise<{
    session: CashDrawerSessionSummaryDto;
    zReport: ZReportSummaryDto;
  }> {
    const ctx = requireOutletContext(principal);

    if (dto.closingActualPaise < 0 || !Number.isInteger(dto.closingActualPaise)) {
      throw new BadRequestException({
        code: ErrorCode.DRAWER_INVALID_AMOUNT,
        message: 'Closing cash count must be a non-negative integer amount in paise.',
      });
    }

    return await this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.cashDrawerSession.findFirst({
        where: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          status: CashDrawerStatus.OPEN,
        },
        include: {
          openedByMembership: {
            include: { user: { select: { id: true, name: true } } },
          },
        },
      });

      if (!session) {
        throw new NotFoundException({
          code: ErrorCode.NO_ACTIVE_DRAWER_SESSION,
          message: 'No active cash drawer session is open for this outlet.',
        });
      }

      const membershipId = await this.resolveMembershipId(
        tx,
        principal,
        ctx.tenantId,
        ctx.outletId,
      );

      const isOpener = session.openedByMembershipId === membershipId;
      const isManagerOrOwner =
        ctx.role === StaffRole.OWNER || ctx.role === StaffRole.MANAGER || ctx.isSuperAdmin;

      if (!isOpener && !isManagerOrOwner) {
        throw new ForbiddenException({
          code: ErrorCode.DRAWER_UNAUTHORIZED,
          message:
            'You are not authorized to close another staff member’s cash drawer session. Only the opening staff or an authorized manager/owner can close this shift.',
        });
      }

      const movements = await tx.cashMovement.findMany({
        where: { drawerSessionId: session.id },
      });

      let cashSalesPaise = 0;
      let cashAdditionsPaise = 0;
      let cashExpensesPaise = 0;
      let vendorPayoutsPaise = 0;
      let cashWithdrawalsPaise = 0;

      for (const m of movements) {
        switch (m.movementType) {
          case CashMovementType.SALE:
            cashSalesPaise += m.amountPaise;
            break;
          case CashMovementType.ADDITION:
            cashAdditionsPaise += m.amountPaise;
            break;
          case CashMovementType.EXPENSE:
            cashExpensesPaise += m.amountPaise;
            break;
          case CashMovementType.VENDOR_PAYOUT:
            vendorPayoutsPaise += m.amountPaise;
            break;
          case CashMovementType.WITHDRAWAL:
            cashWithdrawalsPaise += m.amountPaise;
            break;
        }
      }

      const totalCashExpensesPaise = cashExpensesPaise + vendorPayoutsPaise + cashWithdrawalsPaise;
      const expectedCashPaise = calculateDrawerExpectedCash({
        openingFloatPaise: session.openingFloatPaise,
        cashSalesPaise,
        cashAdditionsPaise,
        cashExpensesPaise,
        vendorPayoutsPaise,
        cashWithdrawalsPaise,
      });
      const actualCashPaise = Math.round(dto.closingActualPaise);
      const variancePaise = calculateDrawerVariance(actualCashPaise, expectedCashPaise);
      const now = new Date();

      const paymentAttempts = await tx.paymentAttempt.findMany({
        where: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          status: PaymentStatus.SUCCEEDED,
          completedAt: {
            gte: session.openedAt,
            lte: now,
          },
        },
        include: {
          bill: {
            include: {
              lines: true,
            },
          },
          allocations: true,
        },
      });

      let upiSalesPaise = 0;
      let cardSalesPaise = 0;
      let otherSalesPaise = 0;

      for (const pa of paymentAttempts) {
        if (pa.method === PaymentMethod.UPI_GATEWAY || pa.method === PaymentMethod.UPI_MANUAL) {
          upiSalesPaise += pa.amountPaise;
        } else if (pa.method === PaymentMethod.CARD) {
          cardSalesPaise += pa.amountPaise;
        } else if (pa.method !== PaymentMethod.CASH) {
          otherSalesPaise += pa.amountPaise;
        }
      }

      const paidBills = await tx.bill.findMany({
        where: {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          paidAt: {
            gte: session.openedAt,
            lte: now,
          },
        },
        include: {
          lines: true,
        },
      });

      let grossSalesPaise = 0;
      let discountPaise = 0;
      let refundPaise = 0;
      let netSalesPaise = 0;
      let taxablePaise = 0;
      let cgstPaise = 0;
      let sgstPaise = 0;

      for (const bill of paidBills) {
        grossSalesPaise += bill.subtotalPaise;
        discountPaise += bill.discountPaise;
        refundPaise += bill.refundedPaise;
        netSalesPaise += bill.totalPaise;
        cgstPaise += bill.cgstPaise;
        sgstPaise += bill.sgstPaise;
        const billTaxable =
          bill.taxMode === 'INCLUSIVE'
            ? Math.max(0, bill.totalPaise - bill.cgstPaise - bill.sgstPaise)
            : Math.max(0, bill.subtotalPaise - bill.discountPaise);
        taxablePaise += billTaxable;
      }

      if (
        paidBills.length === 0 &&
        (cashSalesPaise > 0 || upiSalesPaise > 0 || cardSalesPaise > 0)
      ) {
        netSalesPaise = cashSalesPaise + upiSalesPaise + cardSalesPaise + otherSalesPaise;
        grossSalesPaise = netSalesPaise;
      }

      const outlet = await tx.outlet.findUnique({
        where: { id: ctx.outletId },
        select: { timezone: true, name: true },
      });
      const businessDate = getBusinessDate(now, outlet?.timezone || 'Asia/Kolkata');
      const reportNumber = `ZR-${businessDate.replace(/-/g, '')}-${session.id.slice(0, 8).toUpperCase()}`;

      const updatedSession = await tx.cashDrawerSession.update({
        where: { id: session.id },
        data: {
          status: CashDrawerStatus.CLOSED,
          closedByMembershipId: membershipId,
          closedAt: now,
          closingActualPaise: actualCashPaise,
          closingExpectedPaise: expectedCashPaise,
          variancePaise,
          notes: dto.notes?.trim()
            ? session.notes
              ? `${session.notes} | Close: ${dto.notes.trim()}`
              : dto.notes.trim()
            : session.notes,
        },
        include: {
          openedByMembership: {
            include: { user: { select: { name: true } } },
          },
          closedByMembership: {
            include: { user: { select: { name: true } } },
          },
        },
      });

      const zReport = await tx.zReport.create({
        data: {
          reportNumber,
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          drawerSessionId: session.id,
          generatedByUserId: ctx.userId,
          businessDate,
          openingFloatPaise: session.openingFloatPaise,
          grossSalesPaise,
          discountPaise,
          refundPaise,
          netSalesPaise,
          cashSalesPaise,
          upiSalesPaise,
          cardSalesPaise,
          otherSalesPaise,
          taxablePaise,
          cgstPaise,
          sgstPaise,
          cashAdditionsPaise,
          cashExpensesPaise: totalCashExpensesPaise,
          expectedCashPaise,
          actualCashPaise,
          variancePaise,
          summaryJson: {
            outletName: outlet?.name,
            businessDate,
            openedAt: session.openedAt.toISOString(),
            closedAt: now.toISOString(),
            openedByStaffName: session.openedByMembership?.user?.name,
            closedByStaffName: updatedSession.closedByMembership?.user?.name,
            cashBreakdown: {
              float: session.openingFloatPaise,
              sales: cashSalesPaise,
              additions: cashAdditionsPaise,
              expenses: cashExpensesPaise,
              vendorPayouts: vendorPayoutsPaise,
              withdrawals: cashWithdrawalsPaise,
              expected: expectedCashPaise,
              actual: actualCashPaise,
              variance: variancePaise,
            },
            paymentsCount: paymentAttempts.length,
            paidBillsCount: paidBills.length,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'DRAWER_CLOSED',
          entityType: 'CashDrawerSession',
          entityId: session.id,
          afterJson: {
            zReportId: zReport.id,
            reportNumber: zReport.reportNumber,
            expectedCashPaise,
            actualCashPaise,
            variancePaise,
          },
          ipAddress: this.tenantContext.get()?.ipAddress ?? null,
        },
      });

      const zReportDto: ZReportSummaryDto = {
        id: zReport.id,
        reportNumber: zReport.reportNumber,
        tenantId: zReport.tenantId,
        outletId: zReport.outletId,
        outletName: outlet?.name,
        drawerSessionId: zReport.drawerSessionId,
        generatedByUserId: zReport.generatedByUserId,
        generatedByName: updatedSession.closedByMembership?.user?.name,
        businessDate: zReport.businessDate,
        openingFloatPaise: zReport.openingFloatPaise,
        grossSalesPaise: zReport.grossSalesPaise,
        discountPaise: zReport.discountPaise,
        refundPaise: zReport.refundPaise,
        netSalesPaise: zReport.netSalesPaise,
        cashSalesPaise: zReport.cashSalesPaise,
        upiSalesPaise: zReport.upiSalesPaise,
        cardSalesPaise: zReport.cardSalesPaise,
        otherSalesPaise: zReport.otherSalesPaise,
        taxablePaise: zReport.taxablePaise,
        cgstPaise: zReport.cgstPaise,
        sgstPaise: zReport.sgstPaise,
        cashAdditionsPaise: zReport.cashAdditionsPaise,
        cashExpensesPaise: zReport.cashExpensesPaise,
        expectedCashPaise: zReport.expectedCashPaise,
        actualCashPaise: zReport.actualCashPaise,
        variancePaise: zReport.variancePaise,
        summaryJson: zReport.summaryJson as Record<string, unknown>,
        createdAt: zReport.createdAt.toISOString(),
      };

      const sessionDto: CashDrawerSessionSummaryDto = {
        id: updatedSession.id,
        tenantId: updatedSession.tenantId,
        outletId: updatedSession.outletId,
        openedByMembershipId: updatedSession.openedByMembershipId,
        openedByStaffName: updatedSession.openedByMembership?.user?.name,
        closedByMembershipId: updatedSession.closedByMembershipId,
        closedByStaffName: updatedSession.closedByMembership?.user?.name ?? null,
        openingFloatPaise: updatedSession.openingFloatPaise,
        closingActualPaise: updatedSession.closingActualPaise,
        closingExpectedPaise: updatedSession.closingExpectedPaise,
        variancePaise: updatedSession.variancePaise,
        status: CashDrawerStatus.CLOSED,
        notes: updatedSession.notes,
        openedAt: updatedSession.openedAt.toISOString(),
        closedAt: updatedSession.closedAt?.toISOString() ?? null,
        cashSalesPaise,
        cashAdditionsPaise,
        cashExpensesPaise,
        vendorPayoutsPaise,
        cashWithdrawalsPaise,
        expectedCashPaise,
        movementsCount: movements.length,
      };

      return { session: sessionDto, zReport: zReportDto };
    });
  }

  async listZReports(
    principal: AuthenticatedPrincipal,
    query: ListZReportsQueryDto,
  ): Promise<{ items: ZReportSummaryDto[]; total: number }> {
    const ctx = requireOutletContext(principal);

    return this.prisma.runInTenantTx(async (tx) => {
      const where: Prisma.ZReportWhereInput = {
        tenantId: ctx.tenantId,
        outletId: ctx.outletId,
        ...(query.businessDate ? { businessDate: query.businessDate } : {}),
      };

      const [items, total] = await Promise.all([
        tx.zReport.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: query.offset ?? 0,
          take: query.limit ?? 20,
          include: {
            generatedBy: { select: { name: true } },
            outlet: { select: { name: true } },
          },
        }),
        tx.zReport.count({ where }),
      ]);

      return {
        items: items.map((r: (typeof items)[number]) => ({
          id: r.id,
          reportNumber: r.reportNumber,
          tenantId: r.tenantId,
          outletId: r.outletId,
          outletName: r.outlet?.name,
          drawerSessionId: r.drawerSessionId,
          generatedByUserId: r.generatedByUserId,
          generatedByName: r.generatedBy?.name,
          businessDate: r.businessDate,
          openingFloatPaise: r.openingFloatPaise,
          grossSalesPaise: r.grossSalesPaise,
          discountPaise: r.discountPaise,
          refundPaise: r.refundPaise,
          netSalesPaise: r.netSalesPaise,
          cashSalesPaise: r.cashSalesPaise,
          upiSalesPaise: r.upiSalesPaise,
          cardSalesPaise: r.cardSalesPaise,
          otherSalesPaise: r.otherSalesPaise,
          taxablePaise: r.taxablePaise,
          cgstPaise: r.cgstPaise,
          sgstPaise: r.sgstPaise,
          cashAdditionsPaise: r.cashAdditionsPaise,
          cashExpensesPaise: r.cashExpensesPaise,
          expectedCashPaise: r.expectedCashPaise,
          actualCashPaise: r.actualCashPaise,
          variancePaise: r.variancePaise,
          summaryJson: r.summaryJson as Record<string, unknown>,
          createdAt: r.createdAt.toISOString(),
        })),
        total,
      };
    }, ctx.tenantId);
  }

  async getZReport(
    principal: AuthenticatedPrincipal,
    reportId: string,
  ): Promise<ZReportSummaryDto> {
    const ctx = requireOutletContext(principal);

    return this.prisma.runInTenantTx(async (tx) => {
      const report = await tx.zReport.findFirst({
        where: {
          id: reportId,
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
        },
        include: {
          generatedBy: { select: { name: true } },
          outlet: { select: { name: true } },
        },
      });

      if (!report) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Z-Report not found.',
        });
      }

      return {
        id: report.id,
        reportNumber: report.reportNumber,
        tenantId: report.tenantId,
        outletId: report.outletId,
        outletName: report.outlet?.name,
        drawerSessionId: report.drawerSessionId,
        generatedByUserId: report.generatedByUserId,
        generatedByName: report.generatedBy?.name,
        businessDate: report.businessDate,
        openingFloatPaise: report.openingFloatPaise,
        grossSalesPaise: report.grossSalesPaise,
        discountPaise: report.discountPaise,
        refundPaise: report.refundPaise,
        netSalesPaise: report.netSalesPaise,
        cashSalesPaise: report.cashSalesPaise,
        upiSalesPaise: report.upiSalesPaise,
        cardSalesPaise: report.cardSalesPaise,
        otherSalesPaise: report.otherSalesPaise,
        taxablePaise: report.taxablePaise,
        cgstPaise: report.cgstPaise,
        sgstPaise: report.sgstPaise,
        cashAdditionsPaise: report.cashAdditionsPaise,
        cashExpensesPaise: report.cashExpensesPaise,
        expectedCashPaise: report.expectedCashPaise,
        actualCashPaise: report.actualCashPaise,
        variancePaise: report.variancePaise,
        summaryJson: report.summaryJson as Record<string, unknown>,
        createdAt: report.createdAt.toISOString(),
      };
    }, ctx.tenantId);
  }

  async getZReportPdfBuffer(principal: AuthenticatedPrincipal, reportId: string): Promise<Buffer> {
    const ctx = requireOutletContext(principal);
    const report = await this.getZReport(principal, reportId);

    const { session, outlet } = await this.prisma.runInTenantTx(async (tx) => {
      const s = await tx.cashDrawerSession.findUnique({
        where: { id: report.drawerSessionId },
        include: {
          openedByMembership: { include: { user: { select: { name: true } } } },
          closedByMembership: { include: { user: { select: { name: true } } } },
        },
      });

      const o = await tx.outlet.findUnique({
        where: { id: report.outletId },
        include: { tenant: { select: { name: true } } },
      });

      return { session: s, outlet: o };
    }, ctx.tenantId);

    return this.zReportPdf.buildZReportPdf(report, {
      restaurantName: outlet?.tenant?.name,
      outletName: outlet?.name,
      outletAddress: outlet?.address,
      gstin: outlet?.gstin,
      openedByStaffName: session?.openedByMembership?.user?.name,
      closedByStaffName: session?.closedByMembership?.user?.name,
      openedAt: session?.openedAt.toISOString(),
      closedAt: session?.closedAt?.toISOString(),
    });
  }

  async listSessions(
    principal: AuthenticatedPrincipal,
    query: ListDrawerSessionsQueryDto,
  ): Promise<{ items: CashDrawerSessionSummaryDto[]; total: number }> {
    const ctx = requireOutletContext(principal);

    return this.prisma.runInTenantTx(async (tx) => {
      const where: Prisma.CashDrawerSessionWhereInput = {
        tenantId: ctx.tenantId,
        outletId: ctx.outletId,
      };

      const [items, total] = await Promise.all([
        tx.cashDrawerSession.findMany({
          where,
          orderBy: { openedAt: 'desc' },
          skip: query.offset ?? 0,
          take: query.limit ?? 20,
          include: {
            openedByMembership: {
              include: { user: { select: { name: true } } },
            },
            closedByMembership: {
              include: { user: { select: { name: true } } },
            },
            _count: {
              select: { movements: true },
            },
          },
        }),
        tx.cashDrawerSession.count({ where }),
      ]);

      return {
        items: items.map((s: (typeof items)[number]) => ({
          id: s.id,
          tenantId: s.tenantId,
          outletId: s.outletId,
          openedByMembershipId: s.openedByMembershipId,
          openedByStaffName: s.openedByMembership?.user?.name,
          closedByMembershipId: s.closedByMembershipId,
          closedByStaffName: s.closedByMembership?.user?.name ?? null,
          openingFloatPaise: s.openingFloatPaise,
          closingActualPaise: s.closingActualPaise,
          closingExpectedPaise: s.closingExpectedPaise,
          variancePaise: s.variancePaise,
          status: s.status as CashDrawerStatus,
          notes: s.notes,
          openedAt: s.openedAt.toISOString(),
          closedAt: s.closedAt?.toISOString() ?? null,
          cashSalesPaise: 0,
          cashAdditionsPaise: 0,
          cashExpensesPaise: 0,
          vendorPayoutsPaise: 0,
          cashWithdrawalsPaise: 0,
          expectedCashPaise: s.closingExpectedPaise ?? s.openingFloatPaise,
          movementsCount: s._count.movements,
        })),
        total,
      };
    }, ctx.tenantId);
  }
}
