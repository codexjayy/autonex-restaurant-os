import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  BillStatus,
  calculateFranchiseRoyaltyPaise,
  ErrorCode,
  FranchiseSettlementStatus,
} from '@autonex/shared';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  GenerateFranchiseSettlementDto,
  QueryFranchiseSettlementDto,
  RecordFranchisePaymentDto,
  UpdateOutletFranchiseConfigDto,
} from './dto/multistore.dto';

@Injectable()
export class FranchiseService {
  private readonly logger = new Logger(FranchiseService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Updates franchise business model & royalty rate agreement on an outlet
   */
  async updateOutletFranchiseConfig(
    principal: AuthenticatedPrincipal,
    outletId: string,
    dto: UpdateOutletFranchiseConfigDto,
  ) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.outlet.findFirst({
        where: { id: outletId, tenantId },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Outlet not found.',
        });
      }

      const updated = await tx.outlet.update({
        where: { id: outletId },
        data: {
          outletType: dto.outletType,
          franchiseModel: dto.franchiseModel,
          royaltyFeeBps: dto.royaltyFeeBps,
          marketingFeeBps: dto.marketingFeeBps,
          franchiseeName: dto.franchiseeName,
          franchiseePhone: dto.franchiseePhone,
          franchiseeEmail: dto.franchiseeEmail,
        },
      });

      this.logger.log(
        `Updated franchise configuration for outlet ${updated.name} (Model: ${updated.franchiseModel}, Royalty: ${updated.royaltyFeeBps} bps)`,
      );

      return updated;
    }, tenantId);
  }

  /**
   * Generates a monthly/weekly settlement statement by aggregating settled bills
   */
  async generateSettlement(principal: AuthenticatedPrincipal, dto: GenerateFranchiseSettlementDto) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      // 1. Fetch target outlet
      const outlet = await tx.outlet.findFirst({
        where: { id: dto.outletId, tenantId },
      });

      if (!outlet) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Outlet not found.',
        });
      }

      const start = new Date(dto.periodStart);
      const end = new Date(dto.periodEnd);
      // Ensure end of day coverage
      end.setHours(23, 59, 59, 999);

      // 2. Aggregate settled bills within period
      const bills = await tx.bill.findMany({
        where: {
          tenantId,
          outletId: dto.outletId,
          status: BillStatus.PAID,
          createdAt: { gte: start, lte: end },
        },
        select: {
          subtotalPaise: true,
          totalPaise: true,
          discountPaise: true,
        },
      });

      let grossSalesPaise = 0;
      let netSalesPaise = 0;

      for (const bill of bills) {
        grossSalesPaise += bill.totalPaise;
        netSalesPaise += Math.max(0, bill.subtotalPaise - (bill.discountPaise || 0));
      }

      // 3. Compute royalties and marketing fee
      const calc = calculateFranchiseRoyaltyPaise({
        grossSalesPaise,
        netSalesPaise,
        royaltyBps: outlet.royaltyFeeBps,
        marketingBps: outlet.marketingFeeBps,
        techFeePaise: dto.techFeePaise ?? 0,
      });

      // 4. Generate sequential settlement number: FRN-YYYYMM-XXXX
      const datePrefix = new Date().toISOString().slice(0, 7).replace('-', '');
      const count = await tx.franchiseSettlement.count({
        where: {
          tenantId,
          settlementNumber: { startsWith: `FRN-${datePrefix}` },
        },
      });
      const settlementNumber = `FRN-${datePrefix}-${String(count + 1).padStart(4, '0')}`;

      // 5. Create settlement record
      const settlement = await tx.franchiseSettlement.create({
        data: {
          tenantId,
          outletId: dto.outletId,
          settlementNumber,
          periodStart: new Date(dto.periodStart),
          periodEnd: new Date(dto.periodEnd),
          grossSalesPaise: BigInt(calc.grossSalesPaise),
          netSalesPaise: BigInt(calc.netSalesPaise),
          royaltyBps: calc.royaltyBps,
          royaltyFeePaise: calc.royaltyFeePaise,
          marketingBps: calc.marketingBps,
          marketingFeePaise: calc.marketingFeePaise,
          techFeePaise: calc.techFeePaise,
          totalPayablePaise: calc.totalPayablePaise,
          paidPaise: 0,
          balancePaise: calc.totalPayablePaise,
          status: FranchiseSettlementStatus.INVOICED,
          notes: dto.notes,
        },
        include: {
          outlet: { select: { id: true, name: true, franchiseeName: true } },
        },
      });

      this.logger.log(
        `Generated franchise settlement ${settlement.settlementNumber} for outlet ${outlet.name}: Net ₹${(
          calc.netSalesPaise / 100
        ).toFixed(2)}, Royalty ₹${(calc.royaltyFeePaise / 100).toFixed(2)}`,
      );

      return {
        ...settlement,
        grossSalesPaise: Number(settlement.grossSalesPaise),
        netSalesPaise: Number(settlement.netSalesPaise),
        billCount: bills.length,
      };
    }, tenantId);
  }

  async listSettlements(principal: AuthenticatedPrincipal, query: QueryFranchiseSettlementDto) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const where: any = { tenantId };
      if (query.outletId) where.outletId = query.outletId;
      if (query.status) where.status = query.status;

      const settlements = await tx.franchiseSettlement.findMany({
        where,
        include: {
          outlet: { select: { id: true, name: true, franchiseeName: true, franchiseModel: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      return settlements.map((s) => ({
        ...s,
        grossSalesPaise: Number(s.grossSalesPaise),
        netSalesPaise: Number(s.netSalesPaise),
      }));
    }, tenantId);
  }

  async recordPayment(
    principal: AuthenticatedPrincipal,
    id: string,
    dto: RecordFranchisePaymentDto,
  ) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.franchiseSettlement.findFirst({
        where: { id, tenantId },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Franchise settlement not found.',
        });
      }

      const currentPaid = existing.paidPaise;
      const newPaid = currentPaid + dto.amountPaidPaise;
      const totalPayable = existing.totalPayablePaise;
      const newBalance = Math.max(0, totalPayable - newPaid);

      const status =
        newBalance === 0 ? FranchiseSettlementStatus.PAID : FranchiseSettlementStatus.INVOICED;

      const updated = await tx.franchiseSettlement.update({
        where: { id },
        data: {
          paidPaise: newPaid,
          balancePaise: newBalance,
          status,
          paidAt: newBalance === 0 ? new Date() : existing.paidAt,
          notes: dto.notes ? `${existing.notes || ''} | Payment: ${dto.notes}` : existing.notes,
        },
        include: {
          outlet: { select: { id: true, name: true, franchiseeName: true } },
        },
      });

      this.logger.log(
        `Recorded payment of ₹${(dto.amountPaidPaise / 100).toFixed(2)} on settlement ${
          updated.settlementNumber
        }. Remaining balance: ₹${(newBalance / 100).toFixed(2)}`,
      );

      return {
        ...updated,
        grossSalesPaise: Number(updated.grossSalesPaise),
        netSalesPaise: Number(updated.netSalesPaise),
      };
    }, tenantId);
  }
}
