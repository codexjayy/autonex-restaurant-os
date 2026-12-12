import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '@autonex/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ManagerApprovalService } from '../auth/manager-approval.service';
import { ManagerApprovalAction } from '@prisma/client';
import { LogFoodWasteDto } from './dto/kds.dto';

export interface LogWasteParams {
  tenantId: string;
  outletId: string;
  userId: string;
  role: string;
  staffMembershipId: string;
  dto: LogFoodWasteDto;
}

@Injectable()
export class FoodWasteService {
  private readonly logger = new Logger(FoodWasteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly managerApproval: ManagerApprovalService,
  ) {}

  /**
   * Logs kitchen food waste with reason, quantity, and waste cost in integer paise.
   * If manager PIN is provided, records ManagerApproval linkage before entering the tenant transaction.
   */
  async logWaste(params: LogWasteParams) {
    const { tenantId, outletId, userId, role, staffMembershipId, dto } = params;
    const { menuItemId, orderItemId, quantity, wasteCostPaise, managerPin } = dto;
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Waste reason must not be blank.',
      });
    }

    let managerApprovalId: string | undefined;
    if (managerPin) {
      const approval = await this.managerApproval.authorizeAction({
        tenantId,
        outletId,
        actionType: ManagerApprovalAction.WASTE_LOG,
        managerPin,
        reason: `Waste logged: ${reason} (cost: ${wasteCostPaise}p)`,
        requestedByMembershipId: staffMembershipId,
        metadata: { menuItemId, orderItemId, quantity, wasteCostPaise },
      });
      managerApprovalId = approval.approvalId;
    }

    const wasteLog = await this.prisma.runInTenantTx(async (tx) => {
      if (menuItemId) {
        const menuItem = await tx.menuItem.findFirst({
          where: { id: menuItemId, tenantId, outletId },
          select: { id: true },
        });
        if (!menuItem) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Menu item not found in this outlet.',
          });
        }
      }

      if (orderItemId) {
        const orderItem = await tx.orderItem.findFirst({
          where: { id: orderItemId, order: { tenantId, outletId } },
          select: { id: true },
        });
        if (!orderItem) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Order item not found in this outlet.',
          });
        }
      }

      const created = await tx.foodWasteLog.create({
        data: {
          tenantId,
          outletId,
          menuItemId,
          orderItemId,
          quantity,
          reason,
          wasteCostPaise,
          loggedByMembershipId: staffMembershipId,
          managerApprovalId,
        },
        include: {
          loggedBy: { include: { user: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: userId,
          actorRole: role,
          action: 'FOOD_WASTE_LOGGED',
          entityType: 'FoodWasteLog',
          entityId: created.id,
          afterJson: {
            outletId,
            menuItemId,
            orderItemId,
            quantity,
            reason,
            wasteCostPaise,
            managerApprovalId,
          },
        },
      });

      return created;
    }, tenantId);

    this.logger.log(
      `Food waste recorded: id=${wasteLog.id} cost=${wasteCostPaise}p reason="${reason}"`,
    );

    return {
      id: wasteLog.id,
      outletId,
      menuItemId: wasteLog.menuItemId,
      orderItemId: wasteLog.orderItemId,
      quantity: wasteLog.quantity,
      reason: wasteLog.reason,
      wasteCostPaise: wasteLog.wasteCostPaise,
      loggedByStaffName: wasteLog.loggedBy.user.name,
      createdAt: wasteLog.createdAt.toISOString(),
      managerApprovalId: wasteLog.managerApprovalId,
    };
  }

  /**
   * Lists recent food waste entries for an outlet.
   */
  async listWasteLogs(tenantId: string, outletId: string) {
    const logs = await this.prisma.runInTenantTx(
      (tx) =>
        tx.foodWasteLog.findMany({
          where: { tenantId, outletId },
          include: {
            loggedBy: { include: { user: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      tenantId,
    );

    return logs.map((l) => ({
      id: l.id,
      outletId: l.outletId,
      menuItemId: l.menuItemId,
      orderItemId: l.orderItemId,
      quantity: l.quantity,
      reason: l.reason,
      wasteCostPaise: l.wasteCostPaise,
      loggedByStaffName: l.loggedBy.user.name,
      createdAt: l.createdAt.toISOString(),
      managerApprovalId: l.managerApprovalId,
    }));
  }
}
