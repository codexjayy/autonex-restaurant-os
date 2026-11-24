import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  calculateIndentFulfillmentSummary,
  ErrorCode,
  IndentStatus,
  ProductionBatchStatus,
  StockMovementType,
} from '@autonex/shared';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CreateIndentDto,
  CreateProductionBatchDto,
  QueryIndentsDto,
  UpdateIndentStatusDto,
  UpdateProductionBatchDto,
} from './dto/multistore.dto';

@Injectable()
export class CentralKitchenService {
  private readonly logger = new Logger(CentralKitchenService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ==========================================================================
  // CENTRAL KITCHEN INDENTS (STORE REPLENISHMENT ORDERS)
  // ==========================================================================

  async createIndent(principal: AuthenticatedPrincipal, dto: CreateIndentDto) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      // 1. Verify Central Kitchen outlet is indeed marked as CENTRAL_KITCHEN
      const ckOutlet = await tx.outlet.findFirst({
        where: { id: dto.centralKitchenOutletId, tenantId },
      });
      if (!ckOutlet) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Central Kitchen outlet not found.',
        });
      }

      // 2. Verify requesting outlet
      const requestingOutlet = await tx.outlet.findFirst({
        where: { id: dto.requestingOutletId, tenantId },
      });
      if (!requestingOutlet) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Requesting outlet not found.',
        });
      }

      // 3. Generate sequential indent number: IND-YYYYMM-XXXX
      const datePrefix = new Date().toISOString().slice(0, 7).replace('-', '');
      const count = await tx.centralKitchenIndent.count({
        where: {
          tenantId,
          indentNumber: { startsWith: `IND-${datePrefix}` },
        },
      });
      const indentNumber = `IND-${datePrefix}-${String(count + 1).padStart(4, '0')}`;

      // 4. Calculate estimated total cost
      let totalEstimatedCostPaise = 0;
      for (const item of dto.items) {
        const invItem = await tx.inventoryItem.findFirst({
          where: { id: item.inventoryItemId, tenantId },
        });
        const unitCost = item.unitCostPaise ?? invItem?.defaultCostPaise ?? 0;
        totalEstimatedCostPaise += Math.round(item.requestedQuantity * unitCost);
      }

      // 5. Create indent record
      const indent = await tx.centralKitchenIndent.create({
        data: {
          tenantId,
          indentNumber,
          requestingOutletId: dto.requestingOutletId,
          centralKitchenOutletId: dto.centralKitchenOutletId,
          status: IndentStatus.SUBMITTED,
          requestedDeliveryDate: new Date(dto.requestedDeliveryDate),
          notes: dto.notes,
          totalEstimatedCostPaise: BigInt(totalEstimatedCostPaise),
          createdById: principal.membershipId,
          items: {
            create: dto.items.map((it) => ({
              tenantId,
              inventoryItemId: it.inventoryItemId,
              requestedQuantity: it.requestedQuantity,
              approvedQuantity: it.requestedQuantity,
              unitCostPaise: it.unitCostPaise ?? 0,
            })),
          },
        },
        include: {
          items: {
            include: { inventoryItem: true },
          },
          requestingOutlet: { select: { id: true, name: true } },
          centralKitchenOutlet: { select: { id: true, name: true } },
        },
      });

      this.logger.log(
        `Created replenishment indent ${indent.indentNumber} for outlet ${requestingOutlet.name}`,
      );

      return {
        ...indent,
        totalEstimatedCostPaise: Number(indent.totalEstimatedCostPaise),
      };
    }, tenantId);
  }

  async listIndents(principal: AuthenticatedPrincipal, query: QueryIndentsDto) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const where: any = { tenantId };
      if (query.requestingOutletId) where.requestingOutletId = query.requestingOutletId;
      if (query.centralKitchenOutletId) where.centralKitchenOutletId = query.centralKitchenOutletId;
      if (query.status) where.status = query.status;

      const indents = await tx.centralKitchenIndent.findMany({
        where,
        include: {
          requestingOutlet: { select: { id: true, name: true } },
          centralKitchenOutlet: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      return indents.map((ind) => ({
        ...ind,
        totalEstimatedCostPaise: Number(ind.totalEstimatedCostPaise),
        itemCount: ind._count.items,
      }));
    }, tenantId);
  }

  async getIndentById(principal: AuthenticatedPrincipal, id: string) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const indent = await tx.centralKitchenIndent.findFirst({
        where: { id, tenantId },
        include: {
          requestingOutlet: { select: { id: true, name: true } },
          centralKitchenOutlet: { select: { id: true, name: true } },
          items: {
            include: { inventoryItem: true },
          },
        },
      });

      if (!indent) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Replenishment indent not found.',
        });
      }

      const summary = calculateIndentFulfillmentSummary(
        indent.items.map((it) => ({
          inventoryItemId: it.inventoryItemId,
          requestedQuantity: Number(it.requestedQuantity),
          approvedQuantity: it.approvedQuantity !== null ? Number(it.approvedQuantity) : null,
          dispatchedQuantity: it.dispatchedQuantity !== null ? Number(it.dispatchedQuantity) : null,
          receivedQuantity: it.receivedQuantity !== null ? Number(it.receivedQuantity) : null,
          unitCostPaise: it.unitCostPaise,
        })),
      );

      return {
        ...indent,
        totalEstimatedCostPaise: Number(indent.totalEstimatedCostPaise),
        fulfillmentSummary: summary,
      };
    }, tenantId);
  }

  async updateIndentStatus(
    principal: AuthenticatedPrincipal,
    id: string,
    dto: UpdateIndentStatusDto,
  ) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.centralKitchenIndent.findFirst({
        where: { id, tenantId },
        include: { items: true },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Indent not found.',
        });
      }

      // Update item quantities if supplied
      if (dto.itemUpdates && dto.itemUpdates.length > 0) {
        for (const update of dto.itemUpdates) {
          await tx.centralKitchenIndentItem.update({
            where: { id: update.itemId },
            data: {
              ...(update.approvedQuantity !== undefined
                ? { approvedQuantity: update.approvedQuantity }
                : {}),
              ...(update.dispatchedQuantity !== undefined
                ? { dispatchedQuantity: update.dispatchedQuantity }
                : {}),
              ...(update.receivedQuantity !== undefined
                ? { receivedQuantity: update.receivedQuantity }
                : {}),
              ...(update.discrepancyReason !== undefined
                ? { discrepancyReason: update.discrepancyReason }
                : {}),
            },
          });
        }
      }

      // Handle lifecycle transition actions
      const updateData: any = {
        status: dto.status,
      };

      if (dto.dispatchNotes) {
        updateData.dispatchNotes = dto.dispatchNotes;
      }

      if (dto.status === IndentStatus.DISPATCHED) {
        updateData.dispatchedAt = new Date();
      }

      // If status is RECEIVED, add stock to receiving outlet inventory and log movement
      if (dto.status === IndentStatus.RECEIVED) {
        updateData.receivedAt = new Date();

        const latestItems = await tx.centralKitchenIndentItem.findMany({
          where: { indentId: id },
        });

        for (const item of latestItems) {
          const receivedQty =
            item.receivedQuantity ?? item.dispatchedQuantity ?? item.requestedQuantity;
          const qtyDelta = Number(receivedQty);

          // Upsert outlet stock at receiving outlet
          const existingStock = await tx.outletStock.findFirst({
            where: {
              tenantId,
              outletId: existing.requestingOutletId,
              inventoryItemId: item.inventoryItemId,
            },
          });

          const beforeQty = existingStock ? Number(existingStock.currentQuantity) : 0;
          const afterQty = beforeQty + qtyDelta;

          if (existingStock) {
            await tx.outletStock.update({
              where: { id: existingStock.id },
              data: { currentQuantity: afterQty },
            });
          } else {
            await tx.outletStock.create({
              data: {
                tenantId,
                outletId: existing.requestingOutletId,
                inventoryItemId: item.inventoryItemId,
                currentQuantity: qtyDelta,
                minStockLevel: 0,
                reorderQuantity: 0,
              },
            });
          }

          // Record stock movement audit
          await tx.stockMovement.create({
            data: {
              tenantId,
              outletId: existing.requestingOutletId,
              inventoryItemId: item.inventoryItemId,
              movementType: StockMovementType.TRANSFER_IN,
              quantityDelta: qtyDelta,
              quantityBefore: beforeQty,
              quantityAfter: afterQty,
              unitCostPaise: item.unitCostPaise,
              totalCostPaise: Math.round(qtyDelta * item.unitCostPaise),
              reason: `Replenishment from Central Kitchen (Indent #${existing.indentNumber})`,
              referenceNumber: existing.indentNumber,
              recordedByMembershipId: principal.membershipId,
            },
          });
        }
      }

      const updated = await tx.centralKitchenIndent.update({
        where: { id },
        data: updateData,
        include: {
          items: { include: { inventoryItem: true } },
          requestingOutlet: { select: { id: true, name: true } },
          centralKitchenOutlet: { select: { id: true, name: true } },
        },
      });

      this.logger.log(`Indent ${updated.indentNumber} transitioned to ${dto.status}`);

      return {
        ...updated,
        totalEstimatedCostPaise: Number(updated.totalEstimatedCostPaise),
      };
    }, tenantId);
  }

  // ==========================================================================
  // COMMISSARY PRODUCTION BATCHES
  // ==========================================================================

  async createProductionBatch(principal: AuthenticatedPrincipal, dto: CreateProductionBatchDto) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      // 1. Generate sequential batch number: BATCH-YYYYMM-XXXX
      const datePrefix = new Date().toISOString().slice(0, 7).replace('-', '');
      const count = await tx.productionBatch.count({
        where: {
          tenantId,
          batchNumber: { startsWith: `BATCH-${datePrefix}` },
        },
      });
      const batchNumber = `BATCH-${datePrefix}-${String(count + 1).padStart(4, '0')}`;

      // 2. Create production batch
      const batch = await tx.productionBatch.create({
        data: {
          tenantId,
          outletId: dto.outletId,
          batchNumber,
          recipeId: dto.recipeId,
          producedInventoryItemId: dto.producedInventoryItemId,
          targetQuantity: dto.targetQuantity,
          totalCostPaise: dto.totalCostPaise ?? 0,
          status: ProductionBatchStatus.PLANNED,
        },
        include: {
          producedInventoryItem: true,
          recipe: true,
          outlet: { select: { id: true, name: true } },
        },
      });

      this.logger.log(
        `Created commissary production batch ${batch.batchNumber} at outlet ${batch.outlet.name}`,
      );
      return batch;
    }, tenantId);
  }

  async listProductionBatches(principal: AuthenticatedPrincipal, outletId?: string) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const where: any = { tenantId };
      if (outletId) where.outletId = outletId;

      return tx.productionBatch.findMany({
        where,
        include: {
          producedInventoryItem: true,
          recipe: true,
          outlet: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    }, tenantId);
  }

  async updateProductionBatch(
    principal: AuthenticatedPrincipal,
    id: string,
    dto: UpdateProductionBatchDto,
  ) {
    const tenantId = principal.tenantId!;
    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.productionBatch.findFirst({
        where: { id, tenantId },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Production batch not found.',
        });
      }

      const updateData: any = {};
      if (dto.status) updateData.status = dto.status;
      if (dto.actualYield !== undefined) updateData.actualYield = dto.actualYield;
      if (dto.totalCostPaise !== undefined) updateData.totalCostPaise = dto.totalCostPaise;
      if (dto.qcNotes) updateData.qcNotes = dto.qcNotes;

      if (dto.status === ProductionBatchStatus.IN_PROGRESS && !existing.startedAt) {
        updateData.startedAt = new Date();
      }

      if (dto.status === ProductionBatchStatus.COMPLETED && !existing.completedAt) {
        updateData.completedAt = new Date();

        // Add yield stock to Central Kitchen inventory
        const finalYield = dto.actualYield ?? Number(existing.targetQuantity);
        const existingStock = await tx.outletStock.findFirst({
          where: {
            tenantId,
            outletId: existing.outletId,
            inventoryItemId: existing.producedInventoryItemId,
          },
        });

        const beforeQty = existingStock ? Number(existingStock.currentQuantity) : 0;
        const afterQty = beforeQty + finalYield;

        if (existingStock) {
          await tx.outletStock.update({
            where: { id: existingStock.id },
            data: { currentQuantity: afterQty },
          });
        } else {
          await tx.outletStock.create({
            data: {
              tenantId,
              outletId: existing.outletId,
              inventoryItemId: existing.producedInventoryItemId,
              currentQuantity: finalYield,
              minStockLevel: 0,
              reorderQuantity: 0,
            },
          });
        }

        const unitCost =
          finalYield > 0
            ? Math.round((dto.totalCostPaise ?? existing.totalCostPaise) / finalYield)
            : 0;

        // Record stock movement audit
        await tx.stockMovement.create({
          data: {
            tenantId,
            outletId: existing.outletId,
            inventoryItemId: existing.producedInventoryItemId,
            movementType: StockMovementType.ADDITION,
            quantityDelta: finalYield,
            quantityBefore: beforeQty,
            quantityAfter: afterQty,
            unitCostPaise: unitCost,
            totalCostPaise: Math.round(finalYield * unitCost),
            reason: `Completed commissary production batch #${existing.batchNumber}`,
            referenceNumber: existing.batchNumber,
            recordedByMembershipId: principal.membershipId,
          },
        });
      }

      return tx.productionBatch.update({
        where: { id },
        data: updateData,
        include: {
          producedInventoryItem: true,
          recipe: true,
          outlet: { select: { id: true, name: true } },
        },
      });
    }, tenantId);
  }
}
