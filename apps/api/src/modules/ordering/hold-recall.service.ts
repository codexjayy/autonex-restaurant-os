import { Injectable, Logger, NotFoundException } from '@nestjs/common';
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
  async holdTicket(params: { tenantId: string; staffMembershipId: string; dto: HoldTicketInput }) {
    const { tenantId, staffMembershipId, dto } = params;
    const {
      outletId,
      orderType,
      tableId,
      customerName,
      customerPhone,
      holdReason,
      ticketSnapshot,
    } = dto;

    // Record hold action in AuditLog with full ticket state snapshot
    const audit = await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId: staffMembershipId,
        actorRole: 'STAFF',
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
    const logs = await this.prisma.auditLog.findMany({
      where: {
        tenantId,
        action: 'ORDER_HELD',
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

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
   * Recalls a held ticket and marks it as recalled.
   */
  async recallTicket(tenantId: string, outletId: string, heldTicketId: string) {
    const log = await this.prisma.auditLog.findFirst({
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

    const currentData = (log.afterJson ?? {}) as Record<string, unknown>;
    await this.prisma.auditLog.update({
      where: { id: log.id },
      data: {
        afterJson: {
          ...currentData,
          isRecalled: true,
          recalledAt: new Date().toISOString(),
        },
      },
    });

    this.logger.log(`Recalled ticket ${heldTicketId}`);

    return {
      id: log.id,
      ticketSnapshot: currentData.ticketSnapshot,
      holdReason: currentData.holdReason,
      customerName: currentData.customerName,
      customerPhone: currentData.customerPhone,
      recalledAt: new Date().toISOString(),
    };
  }
}
