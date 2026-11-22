import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { verifySecret } from '../../common/security/crypto.util';
import { ManagerApprovalAction, StaffRole as PrismaStaffRole } from '@prisma/client';
import {
  DiscountAuthResult,
  DiscountLimitConfig,
  ErrorCode,
  validateDiscountAuthorization,
} from '@autonex/shared';

export interface AuthorizeActionParams {
  tenantId: string;
  outletId: string;
  actionType: ManagerApprovalAction;
  managerPin: string;
  reason: string;
  requestedByMembershipId?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class ManagerApprovalService {
  private readonly logger = new Logger(ManagerApprovalService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Verifies that the provided PIN belongs to an active MANAGER or OWNER in the outlet.
   * If valid, records an immutable ManagerApproval row and returns authorization details.
   */
  async authorizeAction(params: AuthorizeActionParams): Promise<{
    approvalId: string;
    actionType: ManagerApprovalAction;
    authorizedByMembershipId: string;
    authorizedByStaffName: string;
    authorizedByRole: string;
    authorizedAt: string;
  }> {
    const {
      tenantId,
      outletId,
      actionType,
      managerPin,
      reason,
      requestedByMembershipId,
      metadata,
    } = params;

    if (!managerPin || managerPin.trim().length < 4) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'A 4 to 6 digit manager PIN is required.',
      });
    }

    // Find all active managers and owners for this outlet
    const eligibleManagers = await this.prisma.runAsSystemAdmin((db) =>
      db.membership.findMany({
        where: {
          tenantId,
          outletId,
          isActive: true,
          role: { in: [PrismaStaffRole.MANAGER, PrismaStaffRole.OWNER] },
        },
        include: { user: true },
      }),
    );

    if (eligibleManagers.length === 0) {
      throw new ForbiddenException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'No active manager or owner found for this outlet.',
      });
    }

    let matchingManager = null;
    for (const manager of eligibleManagers) {
      if (manager.lockedUntil && manager.lockedUntil > new Date()) {
        continue;
      }
      if (verifySecret(managerPin.trim(), manager.staffPinHash)) {
        matchingManager = manager;
        break;
      }
    }

    if (!matchingManager) {
      this.logger.warn(
        `Failed manager authorization attempt for action=${actionType} outlet=${outletId}`,
      );
      throw new UnauthorizedException({
        code: ErrorCode.INVALID_CREDENTIALS,
        message: 'Invalid manager PIN. Action denied.',
      });
    }

    // Record immutable approval log
    const approval = await this.prisma.runAsSystemAdmin((db) =>
      db.managerApproval.create({
        data: {
          tenantId,
          outletId,
          actionType,
          authorizedByMembershipId: matchingManager.id,
          requestedByMembershipId,
          reason,
          metadataJson: (metadata ?? {}) as any,
        },
      }),
    );

    this.logger.log(
      `ManagerApproval granted id=${approval.id} action=${actionType} by=${matchingManager.user.name} (${matchingManager.role})`,
    );

    return {
      approvalId: approval.id,
      actionType: approval.actionType,
      authorizedByMembershipId: matchingManager.id,
      authorizedByStaffName: matchingManager.user.name,
      authorizedByRole: matchingManager.role,
      authorizedAt: approval.createdAt.toISOString(),
    };
  }

  /**
   * Enforces role-based discount ceilings against outlet settings.
   * If the requested discount exceeds the role limit, verifies the manager PIN.
   */
  async enforceDiscountLimit(params: {
    tenantId: string;
    outletId: string;
    actorRole: string;
    discountPercent: number;
    managerPin?: string;
    requestedByMembershipId?: string;
  }): Promise<DiscountAuthResult & { managerApprovalId?: string }> {
    const { tenantId, outletId, actorRole, discountPercent, managerPin, requestedByMembershipId } =
      params;

    // Fetch outlet discount limits
    const settings = await this.prisma.outletSettings.findUnique({
      where: { outletId },
      select: { maxCashierDiscountPercent: true, maxManagerDiscountPercent: true },
    });

    const config: DiscountLimitConfig = {
      cashierMaxPercent: settings?.maxCashierDiscountPercent ?? 5,
      managerMaxPercent: settings?.maxManagerDiscountPercent ?? 20,
    };

    const auth = validateDiscountAuthorization(actorRole, discountPercent, config);
    if (auth.allowed) {
      return auth;
    }

    // Requires manager authorization
    if (!managerPin) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message:
          auth.reason ??
          `Discount of ${discountPercent}% exceeds role limit. Manager PIN required.`,
      });
    }

    const approval = await this.authorizeAction({
      tenantId,
      outletId,
      actionType: ManagerApprovalAction.DISCOUNT_OVERRIDE,
      managerPin,
      reason: `Authorized ${discountPercent}% discount (exceeded ${actorRole} limit)`,
      requestedByMembershipId,
      metadata: { requestedPercent: discountPercent, actorRole },
    });

    return {
      allowed: true,
      requiresManagerApproval: true,
      maxAllowedPercent: 100,
      managerApprovalId: approval.approvalId,
    };
  }
}
