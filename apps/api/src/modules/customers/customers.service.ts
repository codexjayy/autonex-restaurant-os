import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CouponApplicableType,
  ErrorCode,
  LoyaltyTransactionType,
  StaffRole,
  calculateCouponDiscount,
  calculateLoyaltyPointsEarned,
  maskIndianPhone,
  normalizeIndianPhone,
} from '@autonex/shared';
import { Prisma } from '@prisma/client';
import { TenantContextService } from '../../common/context/tenant-context.service';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  AdjustLoyaltyPointsDto,
  CreateCustomerDto,
  CustomerQueryDto,
  UpdateConsentDto,
  UpdateCustomerDto,
} from './dto/customer.dto';
import {
  CreateCouponDto,
  UpdateCouponDto,
  ValidateCouponDto,
} from './dto/coupon.dto';
import { CreateFeedbackDto, FeedbackQueryDto } from './dto/feedback.dto';
import { UpdateLoyaltyConfigDto } from './dto/loyalty-config.dto';

@Injectable()
export class CustomersService {
  private readonly logger = new Logger(CustomersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  // ==========================================================================
  // CUSTOMER PROFILES & CRM
  // ==========================================================================

  async findOrCreateCustomer(
    principal: AuthenticatedPrincipal,
    dto: CreateCustomerDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    let normalizedPhone: string;
    try {
      normalizedPhone = normalizeIndianPhone(dto.phone);
    } catch {
      throw new BadRequestException({
        code: ErrorCode.INVALID_PHONE_NUMBER,
        message: 'Invalid Indian mobile phone number',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      let customer = await tx.customer.findUnique({
        where: {
          tenantId_phone: {
            tenantId,
            phone: normalizedPhone,
          },
        },
      });

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            tenantId,
            name: dto.name.trim(),
            phone: normalizedPhone,
            email: dto.email?.trim().toLowerCase() || null,
            birthdate: dto.birthdate ? new Date(dto.birthdate) : null,
            anniversaryDate: dto.anniversaryDate
              ? new Date(dto.anniversaryDate)
              : null,
            notes: dto.notes?.trim() || null,
            marketingConsent: dto.marketingConsent ?? true,
          },
        });

        // Audit log for customer creation
        await tx.auditLog.create({
          data: {
            tenantId,
            actorUserId: principal.userId,
            actorRole: principal.role,
            action: 'CUSTOMER_CREATED',
            entityType: 'Customer',
            entityId: customer.id,
            afterJson: {
              name: customer.name,
              phoneMasked: maskIndianPhone(customer.phone),
            },
          },
        });
      } else {
        // Optional progressive profiling: update name/email if currently empty
        const updates: Prisma.CustomerUpdateInput = {};
        if (dto.name && customer.name !== dto.name) updates.name = dto.name.trim();
        if (dto.email && !customer.email) updates.email = dto.email.trim().toLowerCase();
        if (dto.birthdate && !customer.birthdate) updates.birthdate = new Date(dto.birthdate);
        if (dto.anniversaryDate && !customer.anniversaryDate)
          updates.anniversaryDate = new Date(dto.anniversaryDate);
        if (dto.notes && !customer.notes) updates.notes = dto.notes.trim();

        if (Object.keys(updates).length > 0) {
          customer = await tx.customer.update({
            where: { id: customer.id },
            data: updates,
          });
        }
      }

      const isManagerOrOwner =
        principal.role === StaffRole.OWNER ||
        principal.role === StaffRole.MANAGER ||
        principal.isSuperAdmin;

      return {
        ...customer,
        totalSpentPaise: Number(customer.totalSpentPaise),
        maskedPhone: maskIndianPhone(customer.phone),
        phone: isManagerOrOwner ? customer.phone : maskIndianPhone(customer.phone),
      };
    }, tenantId);
  }

  async listCustomers(
    principal: AuthenticatedPrincipal,
    query: CustomerQueryDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    const limit = Math.min(query.limit ?? 50, 100);
    const offset = query.offset ?? 0;

    return this.prisma.runInTenantTx(async (tx) => {
      const where: Prisma.CustomerWhereInput = {
        tenantId,
      };

      if (query.search) {
        const s = query.search.trim();
        where.OR = [
          { name: { contains: s, mode: 'insensitive' } },
          { phone: { contains: s } },
        ];
      }

      if (query.minSpendPaise) {
        where.totalSpentPaise = { gte: query.minSpendPaise };
      }

      if (query.minVisits) {
        where.totalVisits = { gte: query.minVisits };
      }

      const [total, customers] = await Promise.all([
        tx.customer.count({ where }),
        tx.customer.findMany({
          where,
          orderBy: [{ totalSpentPaise: 'desc' }, { totalVisits: 'desc' }],
          take: limit,
          skip: offset,
        }),
      ]);

      const isManagerOrOwner =
        principal.role === StaffRole.OWNER ||
        principal.role === StaffRole.MANAGER ||
        principal.isSuperAdmin;

      const items = customers.map((c) => ({
        ...c,
        totalSpentPaise: Number(c.totalSpentPaise),
        maskedPhone: maskIndianPhone(c.phone),
        phone: isManagerOrOwner ? c.phone : maskIndianPhone(c.phone),
      }));

      return { total, items };
    }, tenantId);
  }

  async getCustomerProfile(
    principal: AuthenticatedPrincipal,
    customerId: string,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
      });

      if (!customer) {
        throw new NotFoundException({
          code: ErrorCode.CUSTOMER_NOT_FOUND,
          message: 'Customer not found',
        });
      }

      const isManagerOrOwner =
        principal.role === StaffRole.OWNER ||
        principal.role === StaffRole.MANAGER ||
        principal.isSuperAdmin;

      return {
        ...customer,
        totalSpentPaise: Number(customer.totalSpentPaise),
        maskedPhone: maskIndianPhone(customer.phone),
        phone: isManagerOrOwner ? customer.phone : maskIndianPhone(customer.phone),
      };
    }, tenantId);
  }

  async updateCustomerProfile(
    principal: AuthenticatedPrincipal,
    customerId: string,
    dto: UpdateCustomerDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.CUSTOMER_NOT_FOUND,
          message: 'Customer not found',
        });
      }

      const updated = await tx.customer.update({
        where: { id: customerId },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          ...(dto.email !== undefined
            ? { email: dto.email ? dto.email.trim().toLowerCase() : null }
            : {}),
          ...(dto.birthdate !== undefined
            ? { birthdate: dto.birthdate ? new Date(dto.birthdate) : null }
            : {}),
          ...(dto.anniversaryDate !== undefined
            ? {
                anniversaryDate: dto.anniversaryDate
                  ? new Date(dto.anniversaryDate)
                  : null,
              }
            : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes ? dto.notes.trim() : null } : {}),
          ...(dto.marketingConsent !== undefined
            ? { marketingConsent: dto.marketingConsent }
            : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: principal.userId,
          actorRole: principal.role,
          action: 'CUSTOMER_UPDATED',
          entityType: 'Customer',
          entityId: customerId,
          afterJson: { updatedFields: Object.keys(dto) },
        },
      });

      return {
        ...updated,
        totalSpentPaise: Number(updated.totalSpentPaise),
        maskedPhone: maskIndianPhone(updated.phone),
      };
    }, tenantId);
  }

  async updateCustomerConsent(
    principal: AuthenticatedPrincipal,
    customerId: string,
    dto: UpdateConsentDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
      });

      if (!customer) {
        throw new NotFoundException({
          code: ErrorCode.CUSTOMER_NOT_FOUND,
          message: 'Customer not found',
        });
      }

      const updated = await tx.customer.update({
        where: { id: customerId },
        data: { marketingConsent: dto.marketingConsent },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: principal.userId,
          actorRole: principal.role,
          action: 'CUSTOMER_CONSENT_CHANGED',
          entityType: 'Customer',
          entityId: customerId,
          afterJson: {
            marketingConsent: dto.marketingConsent,
          },
        },
      });

      return {
        ...updated,
        totalSpentPaise: Number(updated.totalSpentPaise),
        maskedPhone: maskIndianPhone(updated.phone),
      };
    }, tenantId);
  }

  // ==========================================================================
  // CUSTOMER ORDER HISTORY & REPEAT ORDERING
  // ==========================================================================

  async getCustomerOrderHistory(
    principal: AuthenticatedPrincipal,
    customerId: string,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
      });

      if (!customer) {
        throw new NotFoundException({
          code: ErrorCode.CUSTOMER_NOT_FOUND,
          message: 'Customer not found',
        });
      }

      const bills = await tx.bill.findMany({
        where: {
          tenantId,
          customerId,
        },
        orderBy: { createdAt: 'desc' },
        include: {
          outlet: { select: { id: true, name: true } },
          lines: {
            where: { lineType: 'ITEM' },
            select: {
              id: true,
              description: true,
              quantity: true,
              unitAmountPaise: true,
              lineAmountPaise: true,
            },
          },
        },
      });

      return bills.map((b) => ({
        id: b.id,
        billNumber: b.billNumber,
        status: b.status,
        subtotalPaise: b.subtotalPaise,
        discountPaise: b.discountPaise,
        totalPaise: b.totalPaise,
        paidPaise: b.paidPaise,
        outletName: b.outlet.name,
        outletId: b.outlet.id,
        itemsCount: b.lines.length,
        items: b.lines,
        loyaltyPointsEarned: b.loyaltyPointsEarned,
        loyaltyPointsRedeemed: b.loyaltyPointsRedeemed,
        paidAt: b.paidAt ? b.paidAt.toISOString() : null,
        createdAt: b.createdAt.toISOString(),
      }));
    }, tenantId);
  }

  async getCustomerRepeatOrderItems(
    principal: AuthenticatedPrincipal,
    customerId: string,
    billId: string,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const bill = await tx.bill.findFirst({
        where: { id: billId, tenantId, customerId },
        include: {
          lines: {
            where: { lineType: 'ITEM' },
          },
        },
      });

      if (!bill) {
        throw new NotFoundException({
          code: ErrorCode.BILL_NOT_FOUND,
          message: 'Bill not found for customer',
        });
      }

      // Check current availability of items in the outlet's menu
      const menuItems = await tx.menuItem.findMany({
        where: {
          tenantId,
        },
        select: {
          id: true,
          name: true,
          basePricePaise: true,
          isActive: true,
        },
      });

      const menuMap = new Map(menuItems.map((m) => [m.name.toLowerCase().trim(), m]));

      const items = bill.lines.map((line) => {
        const currentItem = menuMap.get(line.description.toLowerCase().trim());
        const isAvailable = Boolean(currentItem && currentItem.isActive);
        return {
          itemName: line.description,
          previousQuantity: line.quantity,
          previousPricePaise: line.unitAmountPaise,
          currentPricePaise: currentItem ? currentItem.basePricePaise : line.unitAmountPaise,
          isAvailable,
          menuItemId: currentItem?.id ?? null,
        };
      });

      return {
        billId,
        billNumber: bill.billNumber,
        outletId: bill.outletId,
        items,
        allAvailable: items.every((i) => i.isAvailable),
      };
    }, tenantId);
  }

  // ==========================================================================
  // LOYALTY POINTS & CONFIGURATION
  // ==========================================================================

  async getLoyaltyConfig(principal: AuthenticatedPrincipal) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      let config = await tx.loyaltyProgramConfig.findUnique({
        where: { tenantId },
      });

      if (!config) {
        config = await tx.loyaltyProgramConfig.create({
          data: {
            tenantId,
            isEnabled: true,
            pointsPerHundredRupees: 5,
            minOrderValuePaise: 10000,
            redemptionValuePaisePerPoint: 100,
            maxRedemptionPercent: 50,
            minPointsToRedeem: 20,
          },
        });
      }

      return config;
    }, tenantId);
  }

  async updateLoyaltyConfig(
    principal: AuthenticatedPrincipal,
    dto: UpdateLoyaltyConfigDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const config = await tx.loyaltyProgramConfig.upsert({
        where: { tenantId },
        create: {
          tenantId,
          isEnabled: dto.isEnabled ?? true,
          pointsPerHundredRupees: dto.pointsPerHundredRupees ?? 5,
          minOrderValuePaise: dto.minOrderValuePaise ?? 10000,
          redemptionValuePaisePerPoint: dto.redemptionValuePaisePerPoint ?? 100,
          maxRedemptionPercent: dto.maxRedemptionPercent ?? 50,
          minPointsToRedeem: dto.minPointsToRedeem ?? 20,
        },
        update: {
          ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
          ...(dto.pointsPerHundredRupees !== undefined
            ? { pointsPerHundredRupees: dto.pointsPerHundredRupees }
            : {}),
          ...(dto.minOrderValuePaise !== undefined
            ? { minOrderValuePaise: dto.minOrderValuePaise }
            : {}),
          ...(dto.redemptionValuePaisePerPoint !== undefined
            ? { redemptionValuePaisePerPoint: dto.redemptionValuePaisePerPoint }
            : {}),
          ...(dto.maxRedemptionPercent !== undefined
            ? { maxRedemptionPercent: dto.maxRedemptionPercent }
            : {}),
          ...(dto.minPointsToRedeem !== undefined
            ? { minPointsToRedeem: dto.minPointsToRedeem }
            : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: principal.userId,
          actorRole: principal.role,
          action: 'LOYALTY_CONFIG_UPDATED',
          entityType: 'LoyaltyProgramConfig',
          entityId: config.id,
          afterJson: { ...dto },
        },
      });

      return config;
    }, tenantId);
  }

  async getLoyaltyLedger(
    principal: AuthenticatedPrincipal,
    customerId: string,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      return tx.customerLoyaltyLedger.findMany({
        where: { tenantId, customerId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          bill: { select: { billNumber: true, totalPaise: true } },
          outlet: { select: { name: true } },
        },
      });
    }, tenantId);
  }

  async adjustLoyaltyPoints(
    principal: AuthenticatedPrincipal,
    customerId: string,
    dto: AdjustLoyaltyPointsDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
      });

      if (!customer) {
        throw new NotFoundException({
          code: ErrorCode.CUSTOMER_NOT_FOUND,
          message: 'Customer not found',
        });
      }

      const newBalance = customer.loyaltyPointsBalance + dto.points;
      if (newBalance < 0) {
        throw new BadRequestException({
          code: ErrorCode.INSUFFICIENT_LOYALTY_POINTS,
          message: `Adjustment would result in negative points balance (${newBalance})`,
        });
      }

      const ledger = await tx.customerLoyaltyLedger.create({
        data: {
          tenantId,
          customerId,
          outletId: principal.outletId ?? null,
          transactionType: LoyaltyTransactionType.ADJUSTMENT,
          points: dto.points,
          balanceAfter: newBalance,
          reason: dto.reason.trim(),
          metadataJson: { adjustedByUserId: principal.userId },
        },
      });

      const updatedCustomer = await tx.customer.update({
        where: { id: customerId },
        data: { loyaltyPointsBalance: newBalance },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: principal.userId,
          actorRole: principal.role,
          action: 'LOYALTY_POINTS_ADJUSTED',
          entityType: 'CustomerLoyaltyLedger',
          entityId: ledger.id,
          afterJson: {
            customerId,
            pointsAdjusted: dto.points,
            balanceAfter: newBalance,
            reason: dto.reason,
          },
        },
      });

      return {
        customer: {
          ...updatedCustomer,
          totalSpentPaise: Number(updatedCustomer.totalSpentPaise),
          maskedPhone: maskIndianPhone(updatedCustomer.phone),
        },
        ledger,
      };
    }, tenantId);
  }

  /**
   * Called within transactional settlement when a Bill reaches status PAID.
   * Awards loyalty points, records ledger, updates coupon redemption and customer stats.
   */
  async processBillLoyaltyAndCouponOnSettlement(
    tx: Prisma.TransactionClient,
    tenantId: string,
    billId: string,
  ) {
    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: {
        customer: true,
      },
    });

    if (!bill || !bill.customerId || !bill.customer) {
      // Guest checkout — no customer profile attached
      return;
    }

    // Check if points already earned for this bill to guarantee idempotency
    const existingEarn = await tx.customerLoyaltyLedger.findFirst({
      where: {
        tenantId,
        customerId: bill.customerId,
        billId: bill.id,
        transactionType: LoyaltyTransactionType.EARN,
      },
    });

    if (existingEarn) {
      // Already processed idempotently
      return;
    }

    const config = await tx.loyaltyProgramConfig.findUnique({
      where: { tenantId },
    });

    let currentBalance = bill.customer.loyaltyPointsBalance;

    // 1. Process Points Redemption (if applied during bill composition)
    if (bill.loyaltyPointsRedeemed > 0) {
      currentBalance -= bill.loyaltyPointsRedeemed;
      await tx.customerLoyaltyLedger.create({
        data: {
          tenantId,
          customerId: bill.customerId,
          outletId: bill.outletId,
          billId: bill.id,
          transactionType: LoyaltyTransactionType.REDEEM,
          points: -bill.loyaltyPointsRedeemed,
          balanceAfter: Math.max(0, currentBalance),
          reason: `Redeemed on Bill #${bill.billNumber}`,
        },
      });
    }

    // 2. Process Points Earning on eligible subtotal
    const pointsToEarn = calculateLoyaltyPointsEarned(bill.subtotalPaise, config);
    if (pointsToEarn > 0) {
      currentBalance += pointsToEarn;
      await tx.customerLoyaltyLedger.create({
        data: {
          tenantId,
          customerId: bill.customerId,
          outletId: bill.outletId,
          billId: bill.id,
          transactionType: LoyaltyTransactionType.EARN,
          points: pointsToEarn,
          balanceAfter: currentBalance,
          reason: `Earned from Bill #${bill.billNumber}`,
        },
      });
    }

    // 3. Process Coupon Redemption
    if (bill.couponId) {
      await tx.couponRedemption.create({
        data: {
          tenantId,
          couponId: bill.couponId,
          customerId: bill.customerId,
          billId: bill.id,
          discountPaise: bill.couponDiscountPaise,
        },
      });

      await tx.coupon.update({
        where: { id: bill.couponId },
        data: { timesUsed: { increment: 1 } },
      });
    }

    // 4. Update Customer Aggregate Metrics
    await tx.customer.update({
      where: { id: bill.customerId },
      data: {
        totalVisits: { increment: 1 },
        totalSpentPaise: { increment: BigInt(bill.totalPaise) },
        loyaltyPointsBalance: Math.max(0, currentBalance),
        lastVisitAt: new Date(),
      },
    });

    // Update bill record
    await tx.bill.update({
      where: { id: bill.id },
      data: {
        loyaltyPointsEarned: pointsToEarn,
      },
    });

    this.logger.log(
      `Processed loyalty settlement for Bill #${bill.billNumber}: Earned=${pointsToEarn}, Redeemed=${bill.loyaltyPointsRedeemed}, Balance=${currentBalance}`,
    );
  }

  /**
   * Called within transactional settlement when a Bill is VOIDED or REFUNDED.
   * Reverses earned loyalty points and restores redeemed points.
   */
  async processBillLoyaltyReversal(
    tx: Prisma.TransactionClient,
    tenantId: string,
    billId: string,
  ) {
    const bill = await tx.bill.findUnique({
      where: { id: billId },
      include: { customer: true },
    });

    if (!bill || !bill.customerId || !bill.customer) return;

    // Check if reversal already applied
    const existingReversal = await tx.customerLoyaltyLedger.findFirst({
      where: {
        tenantId,
        customerId: bill.customerId,
        billId: bill.id,
        transactionType: LoyaltyTransactionType.REVERSAL,
      },
    });

    if (existingReversal) return;

    let balance = bill.customer.loyaltyPointsBalance;
    const netPointsAdjustment = -bill.loyaltyPointsEarned + bill.loyaltyPointsRedeemed;
    balance += netPointsAdjustment;

    await tx.customerLoyaltyLedger.create({
      data: {
        tenantId,
        customerId: bill.customerId,
        outletId: bill.outletId,
        billId: bill.id,
        transactionType: LoyaltyTransactionType.REVERSAL,
        points: netPointsAdjustment,
        balanceAfter: Math.max(0, balance),
        reason: `Reversal for Bill #${bill.billNumber} refund/void`,
      },
    });

    await tx.customer.update({
      where: { id: bill.customerId },
      data: {
        loyaltyPointsBalance: Math.max(0, balance),
        totalVisits: { decrement: bill.customer.totalVisits > 0 ? 1 : 0 },
        totalSpentPaise: {
          decrement:
            bill.customer.totalSpentPaise >= BigInt(bill.totalPaise)
              ? BigInt(bill.totalPaise)
              : bill.customer.totalSpentPaise,
        },
      },
    });
  }

  // ==========================================================================
  // COUPONS & OFFERS
  // ==========================================================================

  async createCoupon(
    principal: AuthenticatedPrincipal,
    dto: CreateCouponDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    const normalizedCode = dto.code.trim().toUpperCase();

    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.coupon.findUnique({
        where: {
          tenantId_code: {
            tenantId,
            code: normalizedCode,
          },
        },
      });

      if (existing) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `Coupon code '${normalizedCode}' already exists for this restaurant`,
        });
      }

      const validFrom = dto.validFrom ? new Date(dto.validFrom) : new Date();
      const validUntil = new Date(dto.validUntil);

      if (validUntil <= validFrom) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'validUntil must be after validFrom',
        });
      }

      const coupon = await tx.coupon.create({
        data: {
          tenantId,
          outletId: dto.outletId ?? null,
          code: normalizedCode,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          discountType: dto.discountType,
          discountValue: dto.discountValue,
          minBillAmountPaise: dto.minBillAmountPaise ?? 0,
          maxDiscountPaise: dto.maxDiscountPaise ?? null,
          validFrom,
          validUntil,
          usageLimitTotal: dto.usageLimitTotal ?? null,
          usageLimitPerCustomer: dto.usageLimitPerCustomer ?? 1,
          targetCustomerId: dto.targetCustomerId ?? null,
          applicableType: dto.applicableType ?? CouponApplicableType.ALL,
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: principal.userId,
          actorRole: principal.role,
          action: 'COUPON_CREATED',
          entityType: 'Coupon',
          entityId: coupon.id,
          afterJson: { code: coupon.code, discountType: coupon.discountType },
        },
      });

      return coupon;
    }, tenantId);
  }

  async listCoupons(
    principal: AuthenticatedPrincipal,
    outletId?: string,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const where: Prisma.CouponWhereInput = {
        tenantId,
        ...(outletId ? { OR: [{ outletId: null }, { outletId }] } : {}),
      };

      return tx.coupon.findMany({
        where,
        orderBy: [{ isActive: 'desc' }, { validUntil: 'asc' }],
        include: {
          targetCustomer: { select: { id: true, name: true, phone: true } },
        },
      });
    }, tenantId);
  }

  async updateCoupon(
    principal: AuthenticatedPrincipal,
    couponId: string,
    dto: UpdateCouponDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const coupon = await tx.coupon.findFirst({
        where: { id: couponId, tenantId },
      });

      if (!coupon) {
        throw new NotFoundException({
          code: ErrorCode.COUPON_NOT_FOUND,
          message: 'Coupon not found',
        });
      }

      return tx.coupon.update({
        where: { id: couponId },
        data: {
          ...(dto.title ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description ? dto.description.trim() : null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.validUntil ? { validUntil: new Date(dto.validUntil) } : {}),
          ...(dto.usageLimitTotal !== undefined
            ? { usageLimitTotal: dto.usageLimitTotal }
            : {}),
          ...(dto.usageLimitPerCustomer !== undefined
            ? { usageLimitPerCustomer: dto.usageLimitPerCustomer }
            : {}),
        },
      });
    }, tenantId);
  }

  async validateCoupon(
    principal: AuthenticatedPrincipal,
    dto: ValidateCouponDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    const normalizedCode = dto.code.trim().toUpperCase();

    return this.prisma.runInTenantTx(async (tx) => {
      const coupon = await tx.coupon.findUnique({
        where: {
          tenantId_code: {
            tenantId,
            code: normalizedCode,
          },
        },
      });

      if (!coupon) {
        throw new NotFoundException({
          code: ErrorCode.COUPON_NOT_FOUND,
          message: `Coupon '${normalizedCode}' not found`,
        });
      }

      // Check outlet applicability if coupon is outlet-specific
      if (coupon.outletId && dto.outletId && coupon.outletId !== dto.outletId) {
        throw new BadRequestException({
          code: ErrorCode.COUPON_INACTIVE,
          message: 'Coupon is not valid for this outlet',
        });
      }

      let customerVisits = 0;
      if (dto.customerId) {
        const customer = await tx.customer.findUnique({
          where: { id: dto.customerId },
        });
        if (customer) customerVisits = customer.totalVisits;

        // Check per-customer usage limit
        const customerRedemptions = await tx.couponRedemption.count({
          where: {
            tenantId,
            couponId: coupon.id,
            customerId: dto.customerId,
          },
        });

        if (customerRedemptions >= coupon.usageLimitPerCustomer) {
          throw new BadRequestException({
            code: ErrorCode.COUPON_USAGE_LIMIT_EXCEEDED,
            message: `You have reached the maximum redemption limit for this coupon (${coupon.usageLimitPerCustomer}x)`,
          });
        }
      }

      let discountPaise = 0;
      try {
        const res = calculateCouponDiscount({
          coupon,
          subtotalPaise: dto.subtotalPaise,
          customerId: dto.customerId,
          customerTotalVisits: customerVisits,
        });
        discountPaise = res.discountPaise;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        throw new BadRequestException({
          code: errMsg || ErrorCode.COUPON_INACTIVE,
          message: `Coupon validation failed: ${errMsg}`,
        });
      }

      return {
        valid: true,
        couponId: coupon.id,
        code: coupon.code,
        title: coupon.title,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        discountPaise,
      };
    }, tenantId);
  }

  // ==========================================================================
  // CUSTOMER DINING FEEDBACK
  // ==========================================================================

  async submitFeedback(
    tenantId: string,
    outletId: string,
    dto: CreateFeedbackDto,
  ) {
    return this.prisma.runInTenantTx(async (tx) => {
      // Validate billId or sessionId if provided
      let customerId: string | null = null;

      if (dto.billId) {
        const bill = await tx.bill.findFirst({
          where: { id: dto.billId, tenantId, outletId },
        });
        if (!bill) {
          throw new NotFoundException({
            code: ErrorCode.BILL_NOT_FOUND,
            message: 'Referenced bill not found',
          });
        }
        customerId = bill.customerId;

        // Anti-spam: prevent duplicate feedback on the same bill
        const existingFeedback = await tx.customerFeedback.findFirst({
          where: { tenantId, billId: dto.billId },
        });
        if (existingFeedback) {
          throw new ConflictException({
            code: ErrorCode.FEEDBACK_ALREADY_SUBMITTED,
            message: 'Feedback has already been submitted for this bill',
          });
        }
      }

      if (dto.sessionId && !dto.billId) {
        const existingSessionFeedback = await tx.customerFeedback.findFirst({
          where: { tenantId, sessionId: dto.sessionId },
        });
        if (existingSessionFeedback) {
          throw new ConflictException({
            code: ErrorCode.FEEDBACK_ALREADY_SUBMITTED,
            message: 'Feedback has already been submitted for this session',
          });
        }
      }

      return tx.customerFeedback.create({
        data: {
          tenantId,
          outletId,
          billId: dto.billId ?? null,
          sessionId: dto.sessionId ?? null,
          customerId,
          customerName: dto.customerName?.trim() || null,
          customerPhone: dto.customerPhone ? maskIndianPhone(dto.customerPhone) : null,
          overallRating: dto.overallRating,
          foodRating: dto.foodRating,
          serviceRating: dto.serviceRating,
          ambienceRating: dto.ambienceRating ?? null,
          comments: dto.comments?.trim() || null,
          isPublic: true,
        },
      });
    }, tenantId);
  }

  async listFeedback(
    principal: AuthenticatedPrincipal,
    query: FeedbackQueryDto,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    const limit = Math.min(query.limit ?? 50, 100);
    const offset = query.offset ?? 0;

    return this.prisma.runInTenantTx(async (tx) => {
      const where: Prisma.CustomerFeedbackWhereInput = {
        tenantId,
        ...(query.outletId ? { outletId: query.outletId } : {}),
        ...(query.rating ? { overallRating: query.rating } : {}),
      };

      const [total, feedbacks] = await Promise.all([
        tx.customerFeedback.count({ where }),
        tx.customerFeedback.findMany({
          where,
          orderBy: { submittedAt: 'desc' },
          take: limit,
          skip: offset,
          include: {
            outlet: { select: { id: true, name: true } },
            bill: { select: { billNumber: true, totalPaise: true } },
          },
        }),
      ]);

      return { total, items: feedbacks };
    }, tenantId);
  }

  async getFeedbackSummary(
    principal: AuthenticatedPrincipal,
    outletId?: string,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const where: Prisma.CustomerFeedbackWhereInput = {
        tenantId,
        ...(outletId ? { outletId } : {}),
      };

      const feedbacks = await tx.customerFeedback.findMany({
        where,
        select: {
          overallRating: true,
          foodRating: true,
          serviceRating: true,
          ambienceRating: true,
        },
      });

      const total = feedbacks.length;
      if (total === 0) {
        return {
          totalReviews: 0,
          averageOverall: 0,
          averageFood: 0,
          averageService: 0,
          averageAmbience: 0,
          distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
        };
      }

      let sumOverall = 0;
      let sumFood = 0;
      let sumService = 0;
      let sumAmbience = 0;
      let countAmbience = 0;
      const distribution: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

      for (const f of feedbacks) {
        sumOverall += f.overallRating;
        sumFood += f.foodRating;
        sumService += f.serviceRating;
        if (f.ambienceRating) {
          sumAmbience += f.ambienceRating;
          countAmbience++;
        }
        distribution[f.overallRating] = (distribution[f.overallRating] || 0) + 1;
      }

      return {
        totalReviews: total,
        averageOverall: Number((sumOverall / total).toFixed(1)),
        averageFood: Number((sumFood / total).toFixed(1)),
        averageService: Number((sumService / total).toFixed(1)),
        averageAmbience: countAmbience > 0 ? Number((sumAmbience / countAmbience).toFixed(1)) : 0,
        distribution,
      };
    }, tenantId);
  }

  // ==========================================================================
  // DASHBOARD METRICS FOR RESTAURANT OWNER
  // ==========================================================================

  async getDashboardMetrics(
    principal: AuthenticatedPrincipal,
    outletId?: string,
  ) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context required',
      });
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    return this.prisma.runInTenantTx(async (tx) => {
      const [
        totalRegisteredCustomers,
        newCustomersLast30Days,
        repeatCustomersCount,
        loyaltyAggregate,
        activeCouponsCount,
        couponRedemptionsAggregate,
        feedbackSummary,
        topSpenders,
        frequentVisitors,
      ] = await Promise.all([
        tx.customer.count({ where: { tenantId } }),
        tx.customer.count({
          where: { tenantId, firstVisitAt: { gte: thirtyDaysAgo } },
        }),
        tx.customer.count({
          where: { tenantId, totalVisits: { gt: 1 } },
        }),
        tx.customer.aggregate({
          where: { tenantId },
          _sum: { loyaltyPointsBalance: true },
        }),
        tx.coupon.count({
          where: { tenantId, isActive: true, validUntil: { gte: new Date() } },
        }),
        tx.couponRedemption.aggregate({
          where: { tenantId },
          _count: { id: true },
          _sum: { discountPaise: true },
        }),
        this.getFeedbackSummary(principal, outletId),
        tx.customer.findMany({
          where: { tenantId },
          orderBy: { totalSpentPaise: 'desc' },
          take: 5,
          select: {
            id: true,
            name: true,
            phone: true,
            totalVisits: true,
            totalSpentPaise: true,
            loyaltyPointsBalance: true,
          },
        }),
        tx.customer.findMany({
          where: { tenantId },
          orderBy: { totalVisits: 'desc' },
          take: 5,
          select: {
            id: true,
            name: true,
            phone: true,
            totalVisits: true,
            totalSpentPaise: true,
            loyaltyPointsBalance: true,
          },
        }),
      ]);

      const repeatCustomerPercentage =
        totalRegisteredCustomers > 0
          ? Math.round((repeatCustomersCount / totalRegisteredCustomers) * 100)
          : 0;

      const isManagerOrOwner =
        principal.role === StaffRole.OWNER ||
        principal.role === StaffRole.MANAGER ||
        principal.isSuperAdmin;

      const formatCustomerList = (list: typeof topSpenders) =>
        list.map((c) => ({
          ...c,
          totalSpentPaise: Number(c.totalSpentPaise),
          phone: isManagerOrOwner ? c.phone : maskIndianPhone(c.phone),
        }));

      return {
        totalRegisteredCustomers,
        newCustomersLast30Days,
        repeatCustomersCount,
        repeatCustomerPercentage,
        activeLoyaltyPointsBalance: loyaltyAggregate._sum.loyaltyPointsBalance ?? 0,
        activeCouponsCount,
        totalCouponRedemptions: couponRedemptionsAggregate._count.id ?? 0,
        totalCouponDiscountsPaise: couponRedemptionsAggregate._sum.discountPaise ?? 0,
        feedbackAverageRating: feedbackSummary.averageOverall,
        totalFeedbackCount: feedbackSummary.totalReviews,
        topSpenders: formatCustomerList(topSpenders),
        frequentVisitors: formatCustomerList(frequentVisitors),
      };
    }, tenantId);
  }
}
