import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  aggregateMultiStorePerformance,
  BillStatus,
  ErrorCode,
  resolveOutletItemPrice,
} from '@autonex/shared';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BatchPublishMenuDto, UpsertMenuOverrideDto } from './dto/multistore.dto';

@Injectable()
export class MultistoreCatalogService {
  private readonly logger = new Logger(MultistoreCatalogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Upserts an outlet-specific menu override (price markup or 86 status)
   */
  async upsertMenuOverride(principal: AuthenticatedPrincipal, dto: UpsertMenuOverrideDto) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      // 1. Verify outlet and menuItem belong to tenant
      const outlet = await tx.outlet.findFirst({
        where: { id: dto.outletId, tenantId },
      });
      if (!outlet) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Target outlet not found.',
        });
      }

      const menuItem = await tx.menuItem.findFirst({
        where: { id: dto.menuItemId, tenantId },
      });
      if (!menuItem) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Menu item not found.',
        });
      }

      // 2. Upsert override
      const override = await tx.outletMenuOverride.upsert({
        where: {
          tenantId_outletId_menuItemId: {
            tenantId,
            outletId: dto.outletId,
            menuItemId: dto.menuItemId,
          },
        },
        create: {
          tenantId,
          outletId: dto.outletId,
          menuItemId: dto.menuItemId,
          pricePaise: dto.pricePaise,
          isAvailable: dto.isAvailable ?? true,
        },
        update: {
          pricePaise: dto.pricePaise,
          ...(dto.isAvailable !== undefined ? { isAvailable: dto.isAvailable } : {}),
        },
        include: {
          menuItem: { select: { id: true, name: true, basePricePaise: true } },
          outlet: { select: { id: true, name: true } },
        },
      });

      this.logger.log(
        `Updated override for item '${menuItem.name}' at outlet '${outlet.name}': price ₹${(
          (dto.pricePaise ?? menuItem.basePricePaise) / 100
        ).toFixed(2)}, available=${override.isAvailable}`,
      );

      return {
        ...override,
        effectivePricePaise: resolveOutletItemPrice(menuItem.basePricePaise, override.pricePaise),
      };
    }, tenantId);
  }

  /**
   * Lists all menu overrides for a specific outlet
   */
  async listMenuOverrides(principal: AuthenticatedPrincipal, outletId: string) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const overrides = await tx.outletMenuOverride.findMany({
        where: { tenantId, outletId },
        include: {
          menuItem: { select: { id: true, name: true, basePricePaise: true, categoryId: true } },
        },
      });

      return overrides.map((ov) => ({
        ...ov,
        effectivePricePaise: resolveOutletItemPrice(ov.menuItem.basePricePaise, ov.pricePaise),
      }));
    }, tenantId);
  }

  /**
   * Batch publishes or replicates menu catalog to target outlets
   */
  async batchPublishMenu(principal: AuthenticatedPrincipal, dto: BatchPublishMenuDto) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const sourceItems = await tx.menuItem.findMany({
        where: { tenantId, outletId: dto.sourceOutletId, isActive: true },
      });

      let updatedCount = 0;

      for (const targetOutletId of dto.targetOutletIds) {
        if (targetOutletId === dto.sourceOutletId) continue;

        for (const item of sourceItems) {
          if (dto.overwriteExistingPrices) {
            await tx.outletMenuOverride.upsert({
              where: {
                tenantId_outletId_menuItemId: {
                  tenantId,
                  outletId: targetOutletId,
                  menuItemId: item.id,
                },
              },
              create: {
                tenantId,
                outletId: targetOutletId,
                menuItemId: item.id,
                pricePaise: item.basePricePaise,
                isAvailable: item.inStock,
              },
              update: {
                pricePaise: item.basePricePaise,
                isAvailable: item.inStock,
              },
            });
            updatedCount++;
          }
        }
      }

      this.logger.log(
        `Batch published ${sourceItems.length} menu items from outlet ${dto.sourceOutletId} across ${dto.targetOutletIds.length} target outlets`,
      );

      return {
        sourceOutletId: dto.sourceOutletId,
        targetOutletsCount: dto.targetOutletIds.length,
        itemsPublishedCount: sourceItems.length,
        overridesUpdatedCount: updatedCount,
      };
    }, tenantId);
  }

  /**
   * Aggregates multi-store overview metrics and cross-outlet benchmarking
   */
  async getMultiStoreOverview(principal: AuthenticatedPrincipal) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      // 1. Fetch all outlets
      const outlets = await tx.outlet.findMany({
        where: { tenantId, isActive: true },
        select: {
          id: true,
          name: true,
          outletType: true,
          franchiseModel: true,
          royaltyFeeBps: true,
          marketingFeeBps: true,
          franchiseeName: true,
          contactPhone: true,
        },
      });

      // 2. Fetch bill aggregates per outlet
      const outletMetrics = await Promise.all(
        outlets.map(async (out) => {
          const bills = await tx.bill.findMany({
            where: {
              tenantId,
              outletId: out.id,
              status: BillStatus.PAID,
            },
            select: {
              totalPaise: true,
              subtotalPaise: true,
              discountPaise: true,
            },
          });

          let grossSalesPaise = 0;
          let netSalesPaise = 0;

          for (const b of bills) {
            grossSalesPaise += b.totalPaise;
            netSalesPaise += Math.max(0, b.subtotalPaise - (b.discountPaise || 0));
          }

          return {
            outletId: out.id,
            outletName: out.name,
            outletType: out.outletType as any,
            franchiseModel: out.franchiseModel as any,
            royaltyFeeBps: out.royaltyFeeBps,
            marketingFeeBps: out.marketingFeeBps,
            franchiseeName: out.franchiseeName,
            contactPhone: out.contactPhone,
            grossSalesPaise,
            netSalesPaise,
            orderCount: bills.length,
          };
        }),
      );

      // 3. Compute benchmark summary using shared utility
      const benchmark = aggregateMultiStorePerformance(outletMetrics);

      return {
        benchmark,
        outlets: outletMetrics,
      };
    }, tenantId);
  }
}
