import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ManagerApprovalService } from '../auth/manager-approval.service';
import { ManagerApprovalAction } from '@prisma/client';
import type { FoodWasteLogInput } from '@autonex/validation';

@Injectable()
export class FoodWasteService {
  private readonly logger = new Logger(FoodWasteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly managerApproval: ManagerApprovalService,
  ) {}

  /**
   * Logs kitchen food waste with reason, quantity, and waste cost in integer paise.
   * If manager PIN is provided, records ManagerApproval linkage.
   */
  async logWaste(params: { tenantId: string; staffMembershipId: string; dto: FoodWasteLogInput }) {
    const { tenantId, staffMembershipId, dto } = params;
    const { outletId, menuItemId, orderItemId, quantity, reason, wasteCostPaise, managerPin } = dto;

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

    const wasteLog = await this.prisma.foodWasteLog.create({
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

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId: staffMembershipId,
        actorRole: 'KITCHEN',
        action: 'FOOD_WASTE_LOGGED',
        entityType: 'FoodWasteLog',
        entityId: wasteLog.id,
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
    const logs = await this.prisma.foodWasteLog.findMany({
      where: { tenantId, outletId },
      include: {
        loggedBy: { include: { user: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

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
