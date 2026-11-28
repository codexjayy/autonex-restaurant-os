import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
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
  staffUserId?: string;
  reason?: string;
  managerPin?: string;
}

export interface MergeTablesParams {
  tenantId: string;
  outletId: string;
  sourceTableIds: string[];
  targetTableId: string;
  staffMembershipId: string;
  staffUserId?: string;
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

  private async resolveActorUserId(
    tx: any,
    staffUserId: string | undefined,
    staffMembershipId: string,
    outletId: string,
  ): Promise<string> {
    if (staffUserId) return staffUserId;
    const member = await tx.membership?.findFirst?.({
      where: { id: staffMembershipId, outletId },
      select: { userId: true },
    });
    return member?.userId ?? staffMembershipId;
  }

  /**
   * Transfers an active dining session from one table to another.
   * Atomically updates session table association, table statuses, audit logs, and notifies KDS.
   */
  async transferTable(params: TransferTableParams) {
    const {
      tenantId,
      outletId,
      fromTableId,
      toTableId,
      staffMembershipId,
      staffUserId,
      reason,
      managerPin,
    } = params;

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

    const { fromTable, toTable, activeSession, updatedSession } = await this.prisma.runInTenantTx(
      async (tx) => {
        const [fromTbl, toTbl] = await Promise.all([
          tx.restaurantTable.findFirst({
            where: { id: fromTableId, tenantId, outletId },
          }),
          tx.restaurantTable.findFirst({
            where: { id: toTableId, tenantId, outletId },
          }),
        ]);

        if (!fromTbl) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Source table not found.',
          });
        }
        if (!toTbl) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Destination table not found.',
          });
        }

        const eligibility = validateTableTransferEligibility({
          fromTable: {
            id: fromTbl.id,
            tableNumber: fromTbl.tableNumber,
            status: fromTbl.status as unknown as TableStatus,
            isActive: fromTbl.isActive,
          },
          toTable: {
            id: toTbl.id,
            tableNumber: toTbl.tableNumber,
            status: toTbl.status as unknown as TableStatus,
            isActive: toTbl.isActive,
          },
        });

        if (!eligibility.eligible) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: eligibility.error ?? 'Table transfer is not eligible.',
          });
        }

        // Find active session on source table
        const session = await tx.diningSession.findFirst({
          where: {
            tenantId,
            outletId,
            tableId: fromTableId,
            status: { in: [DiningSessionStatus.ACTIVE, DiningSessionStatus.BILL_REQUESTED] },
          },
          include: { orders: { where: { kitchenStatus: { not: 'CANCELLED' } } } },
        });

        if (!session) {
          throw new BadRequestException({
            code: ErrorCode.SESSION_NOT_ACTIVE,
            message: `No active dining session found on Table ${fromTbl.tableNumber}.`,
          });
        }

        // 1. Move session
        const nextSession = await tx.diningSession.update({
          where: { id: session.id },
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
          data: { status: fromTbl.status },
        });

        // 4. Emit outbox event for KDS & Floor
        await tx.outboxEvent.create({
          data: {
            tenantId,
            topic: 'table.transferred',
            aggregateType: 'DiningSession',
            aggregateId: session.id,
            payloadJson: {
              sessionId: session.id,
              fromTableId,
              fromTableNumber: fromTbl.tableNumber,
              toTableId,
              toTableNumber: toTbl.tableNumber,
              ordersCount: session.orders.length,
              transferredAt: new Date().toISOString(),
            },
          },
        });

        // 5. Create audit log with real user ID
        const actorUserId = await this.resolveActorUserId(
          tx,
          staffUserId,
          staffMembershipId,
          outletId,
        );
        await tx.auditLog.create({
          data: {
            tenantId,
            actorUserId,
            actorRole: 'STAFF',
            action: 'TABLE_TRANSFER',
            entityType: 'DiningSession',
            entityId: session.id,
            afterJson: {
              fromTableId,
              fromTableNumber: fromTbl.tableNumber,
              toTableId,
              toTableNumber: toTbl.tableNumber,
              reason: reason ?? 'Staff table transfer',
              managerApprovalId: approvalId,
            },
          },
        });

        return {
          fromTable: fromTbl,
          toTable: toTbl,
          activeSession: session,
          updatedSession: nextSession,
        };
      },
      tenantId,
    );

    // Notify real-time WebSocket clients after DB commit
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
      sessionId: updatedSession.id,
      fromTableId,
      fromTableNumber: fromTable.tableNumber,
      toTableId,
      toTableNumber: toTable.tableNumber,
      transferredAt: new Date().toISOString(),
    };
  }

  /**
   * Merges multiple tables into a single primary table session.
   * Active orders are consolidated under the target table's session atomically inside tenant RLS.
   */
  async mergeTables(params: MergeTablesParams) {
    const {
      tenantId,
      outletId,
      sourceTableIds,
      targetTableId,
      staffMembershipId,
      staffUserId,
      reason,
      managerPin,
    } = params;

    let approvalId: string | undefined;
    if (managerPin) {
      const approval = await this.managerApproval.authorizeAction({
        tenantId,
        outletId,
        actionType: ManagerApprovalAction.TABLE_TRANSFER,
        managerPin,
        reason: reason ?? 'Table merge authorized by manager',
        requestedByMembershipId: staffMembershipId,
        metadata: { operation: 'TABLE_MERGE', sourceTableIds, targetTableId },
      });
      approvalId = approval.approvalId;
    }

    const allTableIds = [...new Set([...sourceTableIds, targetTableId])];

    const { primarySession, targetTable, sourceTables, totalOrdersCount } =
      await this.prisma.runInTenantTx(async (tx) => {
        const tables = await tx.restaurantTable.findMany({
          where: { id: { in: allTableIds }, tenantId, outletId },
        });

        const tgtTable = tables.find((t) => t.id === targetTableId);
        if (!tgtTable) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Target table not found.',
          });
        }

        const uniqueSourceIds = [...new Set(sourceTableIds)].filter((id) => id !== targetTableId);
        const srcTables = tables.filter((t) => sourceTableIds.includes(t.id));
        if (srcTables.length !== [...new Set(sourceTableIds)].length) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'One or more source tables could not be found.',
          });
        }

        const eligibility = validateTableMergeEligibility({
          sourceTables: srcTables.map((t) => ({
            id: t.id,
            tableNumber: t.tableNumber,
            status: t.status as unknown as TableStatus,
            isActive: t.isActive,
          })),
          targetTable: {
            id: tgtTable.id,
            tableNumber: tgtTable.tableNumber,
            status: tgtTable.status as unknown as TableStatus,
            isActive: tgtTable.isActive,
          },
        });

        if (!eligibility.eligible) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: eligibility.error ?? 'Table merge is not eligible.',
          });
        }

        // Ensure or create active session on target table atomically inside transaction
        let session = await tx.diningSession.findFirst({
          where: {
            tenantId,
            outletId,
            tableId: targetTableId,
            status: { in: [DiningSessionStatus.ACTIVE, DiningSessionStatus.BILL_REQUESTED] },
          },
        });

        if (!session) {
          session = await tx.diningSession.create({
            data: {
              tenantId,
              outletId,
              tableId: targetTableId,
              openedByMembershipId: staffMembershipId,
            },
          });
        }

        if (uniqueSourceIds.length > 0) {
          const sourceSessions = await tx.diningSession.findMany({
            where: {
              tenantId,
              outletId,
              tableId: { in: uniqueSourceIds },
              status: { in: [DiningSessionStatus.ACTIVE, DiningSessionStatus.BILL_REQUESTED] },
            },
          });

          for (const srcSession of sourceSessions) {
            if (srcSession.id === session.id) continue;
            await tx.order.updateMany({
              where: { sessionId: srcSession.id },
              data: { sessionId: session.id },
            });

            await tx.diningSession.update({
              where: { id: srcSession.id },
              data: {
                status: DiningSessionStatus.CLOSED,
                mergedIntoSessionId: session.id,
                closedAt: new Date(),
              },
            });
          }
        }

        await tx.restaurantTable.updateMany({
          where: { id: { in: allTableIds } },
          data: { status: PrismaTableStatus.OCCUPIED },
        });

        const actorUserId = await this.resolveActorUserId(
          tx,
          staffUserId,
          staffMembershipId,
          outletId,
        );
        await tx.auditLog.create({
          data: {
            tenantId,
            actorUserId,
            actorRole: 'STAFF',
            action: 'TABLE_MERGE',
            entityType: 'DiningSession',
            entityId: session.id,
            afterJson: {
              targetTableId,
              targetTableNumber: tgtTable.tableNumber,
              mergedSourceTableIds: sourceTableIds,
              mergedSourceTableNumbers: srcTables.map((t) => t.tableNumber),
              reason: reason ?? 'Staff table merge',
              ...(approvalId ? { managerApprovalId: approvalId } : {}),
            },
          },
        });

        await tx.outboxEvent.create({
          data: {
            tenantId,
            topic: 'table.merged',
            aggregateType: 'DiningSession',
            aggregateId: session.id,
            payloadJson: {
              primarySessionId: session.id,
              targetTableNumber: tgtTable.tableNumber,
              mergedTableNumbers: srcTables.map((t) => t.tableNumber),
            },
          },
        });

        const ordersCount = await tx.order.count({
          where: { sessionId: session.id },
        });

        return {
          primarySession: session,
          targetTable: tgtTable,
          sourceTables: srcTables,
          totalOrdersCount: ordersCount,
        };
      }, tenantId);

    this.realtime.emitToOutlet(outletId, 'table.merged', {
      primarySessionId: primarySession.id,
      targetTableId,
      targetTableNumber: targetTable.tableNumber,
      mergedTableIds: sourceTableIds,
      mergedTableNumbers: sourceTables.map((t) => t.tableNumber),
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
