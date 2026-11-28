import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ErrorCode } from '@autonex/shared';
import type { HoldTicketInput } from '@autonex/validation';
import { OrderType, Prisma } from '@prisma/client';

@Injectable()
export class HoldRecallService {
  private readonly logger = new Logger(HoldRecallService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Holds an incomplete ticket/order with a descriptive tag/reason for later recall.
   */
  async holdTicket(params: {
    tenantId: string;
    staffMembershipId: string;
    actorUserId?: string;
    actorRole?: string;
    dto: HoldTicketInput;
  }) {
    const { tenantId, staffMembershipId, actorUserId, actorRole, dto } = params;
    const {
      outletId,
      orderType,
      tableId,
      customerName,
      customerPhone,
      holdReason,
      ticketSnapshot,
    } = dto;

    const audit = await this.prisma.runInTenantTx(async (tx) => {
      if (tableId) {
        const table = await tx.restaurantTable.findFirst({
          where: { id: tableId, outletId, tenantId },
          select: { id: true },
        });
        if (!table) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Table not found in the active outlet.',
          });
        }
      }

      // Record hold action in AuditLog with full ticket state snapshot
      return tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: actorUserId ?? staffMembershipId,
          actorRole: actorRole ?? 'STAFF',
          action: 'ORDER_HELD',
          entityType: 'HoldTicket',
          afterJson: {
            outletId,
            orderType,
            tableId,
            customerName,
            customerPhone,
            holdReason,
            ticketSnapshot,
            heldAt: new Date().toISOString(),
            isRecalled: false,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }, tenantId);

    this.logger.log(`Ticket held: id=${audit.id} reason="${holdReason}" outlet=${outletId}`);

    return {
      heldTicketId: audit.id,
      outletId,
      orderType,
      tableId,
      customerName,
      customerPhone,
      holdReason,
      heldAt: audit.createdAt.toISOString(),
      ticketSnapshot,
    };
  }

  /**
   * Lists all held tickets for the outlet.
   */
  async listHeldTickets(tenantId: string, outletId: string) {
    const logs = await this.prisma.runInTenantTx(
      (tx) =>
        tx.auditLog.findMany({
          where: {
            tenantId,
            action: 'ORDER_HELD',
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
      tenantId,
    );

    return logs
      .map((log) => {
        const data = (log.afterJson ?? {}) as Record<string, unknown>;
        if (data.outletId !== outletId || data.isRecalled === true) {
          return null;
        }
        return {
          id: log.id,
          outletId: data.outletId as string,
          orderType: (data.orderType as OrderType) ?? OrderType.DINE_IN,
          tableId: data.tableId as string | undefined,
          customerName: data.customerName as string | undefined,
          customerPhone: data.customerPhone as string | undefined,
          holdReason: (data.holdReason as string) ?? 'Held order',
          heldAt: log.createdAt.toISOString(),
          ticketSnapshot: data.ticketSnapshot as Record<string, unknown>,
        };
      })
      .filter(Boolean);
  }

  /**
   * Recalls a held ticket scoped to tenant + outlet and marks it as recalled.
   */
  async recallTicket(tenantId: string, outletId: string, heldTicketId: string) {
    const { currentData, recalledAt } = await this.prisma.runInTenantTx(async (tx) => {
      const log = await tx.auditLog.findFirst({
        where: {
          id: heldTicketId,
          tenantId,
          action: 'ORDER_HELD',
        },
      });

      if (!log) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Held ticket not found.',
        });
      }

      const data = (log.afterJson ?? {}) as Record<string, unknown>;
      if (data.outletId !== outletId) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Held ticket not found in this outlet.',
        });
      }

      if (data.isRecalled === true) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: 'Held ticket has already been recalled.',
        });
      }

      const nowIso = new Date().toISOString();
      await tx.auditLog.update({
        where: { id: log.id },
        data: {
          afterJson: {
            ...data,
            isRecalled: true,
            recalledAt: nowIso,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return { currentData: data, recalledAt: nowIso };
    }, tenantId);

    this.logger.log(`Recalled ticket ${heldTicketId}`);

    return {
      id: heldTicketId,
      ticketSnapshot: currentData.ticketSnapshot,
      holdReason: currentData.holdReason,
      customerName: currentData.customerName,
      customerPhone: currentData.customerPhone,
      recalledAt,
    };
  }
}
