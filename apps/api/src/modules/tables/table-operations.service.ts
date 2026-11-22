import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import { ManagerApprovalService } from '../auth/manager-approval.service';
import {
  DiningSessionStatus,
  ManagerApprovalAction,
  TableStatus as PrismaTableStatus,
} from '@prisma/client';
import {
  ErrorCode,
  TableStatus,
  validateTableMergeEligibility,
  validateTableTransferEligibility,
} from '@autonex/shared';

export interface TransferTableParams {
  tenantId: string;
  outletId: string;
  fromTableId: string;
  toTableId: string;
  staffMembershipId: string;
  reason?: string;
  managerPin?: string;
}

export interface MergeTablesParams {
  tenantId: string;
  outletId: string;
  sourceTableIds: string[];
  targetTableId: string;
  staffMembershipId: string;
  reason?: string;
  managerPin?: string;
}

@Injectable()
export class TableOperationsService {
  private readonly logger = new Logger(TableOperationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeEventsService,
    private readonly managerApproval: ManagerApprovalService,
  ) {}

  /**
   * Transfers an active dining session from one table to another.
   * Atomically updates session table association, table statuses, audit logs, and notifies KDS.
   */
  async transferTable(params: TransferTableParams) {
    const { tenantId, outletId, fromTableId, toTableId, staffMembershipId, reason, managerPin } =
      params;

    // Optional manager PIN verification if provided
    let approvalId: string | undefined;
    if (managerPin) {
      const approval = await this.managerApproval.authorizeAction({
        tenantId,
        outletId,
        actionType: ManagerApprovalAction.TABLE_TRANSFER,
        managerPin,
        reason: reason ?? 'Table transfer authorized by manager',
        requestedByMembershipId: staffMembershipId,
        metadata: { fromTableId, toTableId },
      });
      approvalId = approval.approvalId;
    }

    const [fromTable, toTable] = await Promise.all([
      this.prisma.restaurantTable.findFirst({
        where: { id: fromTableId, tenantId, outletId },
      }),
      this.prisma.restaurantTable.findFirst({
        where: { id: toTableId, tenantId, outletId },
      }),
    ]);

    if (!fromTable) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Source table not found.',
      });
    }
    if (!toTable) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Destination table not found.',
      });
    }

    const eligibility = validateTableTransferEligibility({
      fromTable: {
        id: fromTable.id,
        tableNumber: fromTable.tableNumber,
        status: fromTable.status as unknown as TableStatus,
        isActive: fromTable.isActive,
      },
      toTable: {
        id: toTable.id,
        tableNumber: toTable.tableNumber,
        status: toTable.status as unknown as TableStatus,
        isActive: toTable.isActive,
      },
    });

    if (!eligibility.eligible) {
      throw new BadRequestException({
        code: ErrorCode.CONFLICT,
        message: eligibility.error ?? 'Table transfer is not eligible.',
      });
    }

    // Find active session on source table
    const activeSession = await this.prisma.diningSession.findFirst({
      where: {
        tenantId,
        outletId,
        tableId: fromTableId,
        status: { in: [DiningSessionStatus.ACTIVE, DiningSessionStatus.BILL_REQUESTED] },
      },
      include: { orders: { where: { kitchenStatus: { not: 'CANCELLED' } } } },
    });

    if (!activeSession) {
      throw new BadRequestException({
        code: ErrorCode.SESSION_NOT_ACTIVE,
        message: `No active dining session found on Table ${fromTable.tableNumber}.`,
      });
    }

    // Execute atomic transfer in a transaction
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Move session
      const updatedSession = await tx.diningSession.update({
        where: { id: activeSession.id },
        data: {
          tableId: toTableId,
          transferredToTableId: toTableId,
        },
      });

      // 2. Free source table
      await tx.restaurantTable.update({
        where: { id: fromTableId },
        data: { status: PrismaTableStatus.AVAILABLE },
      });

      // 3. Occupy destination table
      await tx.restaurantTable.update({
        where: { id: toTableId },
        data: { status: fromTable.status },
      });

      // 4. Emit outbox event for KDS & Floor
      await tx.outboxEvent.create({
        data: {
          tenantId,
          topic: 'table.transferred',
          aggregateType: 'DiningSession',
          aggregateId: activeSession.id,
          payloadJson: {
            sessionId: activeSession.id,
            fromTableId,
            fromTableNumber: fromTable.tableNumber,
            toTableId,
            toTableNumber: toTable.tableNumber,
            ordersCount: activeSession.orders.length,
            transferredAt: new Date().toISOString(),
          },
        },
      });

      // 5. Create audit log
      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: staffMembershipId,
          actorRole: 'STAFF',
          action: 'TABLE_TRANSFER',
          entityType: 'DiningSession',
          entityId: activeSession.id,
          afterJson: {
            fromTableId,
            fromTableNumber: fromTable.tableNumber,
            toTableId,
            toTableNumber: toTable.tableNumber,
            reason: reason ?? 'Staff table transfer',
            managerApprovalId: approvalId,
          },
        },
      });

      return updatedSession;
    });

    // Notify real-time WebSocket clients
    this.realtime.emitToOutlet(outletId, 'table.transferred', {
      sessionId: activeSession.id,
      fromTableId,
      fromTableNumber: fromTable.tableNumber,
      toTableId,
      toTableNumber: toTable.tableNumber,
    });

    this.logger.log(
      `Table transferred: ${fromTable.tableNumber} -> ${toTable.tableNumber} (session=${activeSession.id})`,
    );

    return {
      sessionId: result.id,
      fromTableId,
      fromTableNumber: fromTable.tableNumber,
      toTableId,
      toTableNumber: toTable.tableNumber,
      transferredAt: new Date().toISOString(),
    };
  }

  /**
   * Merges multiple tables into a single primary table session.
   * Active orders are consolidated under the target table's session.
   */
  async mergeTables(params: MergeTablesParams) {
    const { tenantId, outletId, sourceTableIds, targetTableId, staffMembershipId, reason } = params;

    const allTableIds = [...new Set([...sourceTableIds, targetTableId])];
    const tables = await this.prisma.restaurantTable.findMany({
      where: { id: { in: allTableIds }, tenantId, outletId },
    });

    const targetTable = tables.find((t) => t.id === targetTableId);
    if (!targetTable) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Target table not found.',
      });
    }

    const sourceTables = tables.filter((t) => sourceTableIds.includes(t.id));
    if (sourceTables.length !== sourceTableIds.length) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'One or more source tables could not be found.',
      });
    }

    const eligibility = validateTableMergeEligibility({
      sourceTables: sourceTables.map((t) => ({
        id: t.id,
        tableNumber: t.tableNumber,
        status: t.status as unknown as TableStatus,
        isActive: t.isActive,
      })),
      targetTable: {
        id: targetTable.id,
        tableNumber: targetTable.tableNumber,
        status: targetTable.status as unknown as TableStatus,
        isActive: targetTable.isActive,
      },
    });

    if (!eligibility.eligible) {
      throw new BadRequestException({
        code: ErrorCode.CONFLICT,
        message: eligibility.error ?? 'Table merge is not eligible.',
      });
    }

    // Ensure or create active session on target table
    let primarySession = await this.prisma.diningSession.findFirst({
      where: {
        tenantId,
        outletId,
        tableId: targetTableId,
        status: { in: [DiningSessionStatus.ACTIVE, DiningSessionStatus.BILL_REQUESTED] },
      },
    });

    if (!primarySession) {
      primarySession = await this.prisma.diningSession.create({
        data: {
          tenantId,
          outletId,
          tableId: targetTableId,
          openedByMembershipId: staffMembershipId,
        },
      });
    }

    // Consolidate sessions in a transaction
    await this.prisma.$transaction(async (tx) => {
      // Find active sessions on source tables
      const sourceSessions = await tx.diningSession.findMany({
        where: {
          tenantId,
          outletId,
          tableId: { in: sourceTableIds },
          status: { in: [DiningSessionStatus.ACTIVE, DiningSessionStatus.BILL_REQUESTED] },
        },
      });

      for (const srcSession of sourceSessions) {
        // Move orders from source session to primary session
        await tx.order.updateMany({
          where: { sessionId: srcSession.id },
          data: { sessionId: primarySession.id },
        });

        // Close source session with merged marker
        await tx.diningSession.update({
          where: { id: srcSession.id },
          data: {
            status: DiningSessionStatus.CLOSED,
            mergedIntoSessionId: primarySession.id,
            closedAt: new Date(),
          },
        });
      }

      // Mark all involved tables as OCCUPIED
      await tx.restaurantTable.updateMany({
        where: { id: { in: allTableIds } },
        data: { status: PrismaTableStatus.OCCUPIED },
      });

      // Audit log
      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: staffMembershipId,
          actorRole: 'STAFF',
          action: 'TABLE_MERGE',
          entityType: 'DiningSession',
          entityId: primarySession.id,
          afterJson: {
            targetTableId,
            targetTableNumber: targetTable.tableNumber,
            mergedSourceTableIds: sourceTableIds,
            mergedSourceTableNumbers: sourceTables.map((t: any) => t.tableNumber),
            reason: reason ?? 'Staff table merge',
          },
        },
      });

      // Outbox event
      await tx.outboxEvent.create({
        data: {
          tenantId,
          topic: 'table.merged',
          aggregateType: 'DiningSession',
          aggregateId: primarySession.id,
          payloadJson: {
            primarySessionId: primarySession.id,
            targetTableNumber: targetTable.tableNumber,
            mergedTableNumbers: sourceTables.map((t: any) => t.tableNumber),
          },
        },
      });
    });

    this.realtime.emitToOutlet(outletId, 'table.merged', {
      primarySessionId: primarySession.id,
      targetTableId,
      targetTableNumber: targetTable.tableNumber,
      mergedTableIds: sourceTableIds,
      mergedTableNumbers: sourceTables.map((t) => t.tableNumber),
    });

    const totalOrdersCount = await this.prisma.order.count({
      where: { sessionId: primarySession.id },
    });

    return {
      primarySessionId: primarySession.id,
      primaryTableId: targetTableId,
      primaryTableNumber: targetTable.tableNumber,
      mergedTableIds: sourceTableIds,
      mergedTableNumbers: sourceTables.map((t) => t.tableNumber),
      totalOrdersCount,
      mergedAt: new Date().toISOString(),
    };
  }
}
