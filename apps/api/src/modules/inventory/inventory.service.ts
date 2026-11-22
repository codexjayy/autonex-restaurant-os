import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  calculateStockValuationPaise,
  calculateWeightedAverageCostPaise,
  convertInventoryUnit,
  ErrorCode,
  InventoryUnit,
  StockMovementType,
  StockTransferStatus,
} from '@autonex/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  AdjustStockDto,
  CompleteStockTransferDto,
  CreateInventoryCategoryDto,
  CreateInventoryItemDto,
  CreateStockTransferDto,
  InventoryQueryDto,
  ReceiveStockDto,
  RecordWastageDto,
  UpdateInventoryCategoryDto,
  UpdateInventoryItemDto,
} from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ==========================================================================
  // CATEGORIES
  // ==========================================================================

  async listCategories(tenantId: string) {
    const categories = await this.prisma.inventoryCategory.findMany({
      where: { tenantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { items: true } },
      },
    });

    return categories.map((c) => ({
      id: c.id,
      tenantId: c.tenantId,
      name: c.name,
      description: c.description,
      sortOrder: c.sortOrder,
      itemCount: c._count.items,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async createCategory(tenantId: string, dto: CreateInventoryCategoryDto) {
    const existing = await this.prisma.inventoryCategory.findFirst({
      where: { tenantId, name: { equals: dto.name.trim(), mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException({
        code: ErrorCode.CONFLICT,
        message: `Inventory category '${dto.name}' already exists.`,
      });
    }

    const cat = await this.prisma.inventoryCategory.create({
      data: {
        tenantId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    return {
      id: cat.id,
      tenantId: cat.tenantId,
      name: cat.name,
      description: cat.description,
      sortOrder: cat.sortOrder,
      createdAt: cat.createdAt.toISOString(),
      updatedAt: cat.updatedAt.toISOString(),
    };
  }

  async updateCategory(tenantId: string, id: string, dto: UpdateInventoryCategoryDto) {
    const existing = await this.prisma.inventoryCategory.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Inventory category not found.',
      });
    }

    if (dto.name && dto.name.trim().toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await this.prisma.inventoryCategory.findFirst({
        where: { tenantId, name: { equals: dto.name.trim(), mode: 'insensitive' } },
      });
      if (duplicate) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `Inventory category '${dto.name}' already exists.`,
        });
      }
    }

    const updated = await this.prisma.inventoryCategory.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    return {
      id: updated.id,
      tenantId: updated.tenantId,
      name: updated.name,
      description: updated.description,
      sortOrder: updated.sortOrder,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async deleteCategory(tenantId: string, id: string) {
    const existing = await this.prisma.inventoryCategory.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { items: true } } },
    });
    if (!existing) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Inventory category not found.',
      });
    }

    if (existing._count.items > 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message:
          'Cannot delete category that contains inventory items. Reassign or delete items first.',
      });
    }

    await this.prisma.inventoryCategory.delete({ where: { id } });
    return { ok: true, deletedId: id };
  }

  // ==========================================================================
  // INVENTORY ITEMS & OUTLET STOCKS
  // ==========================================================================

  async listItems(tenantId: string, outletId: string, query?: InventoryQueryDto) {
    const where: Prisma.InventoryItemWhereInput = {
      tenantId,
      ...(query?.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query?.search
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: 'insensitive' } },
              { sku: { contains: query.search.trim(), mode: 'insensitive' } },
              { barcode: { contains: query.search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const items = await this.prisma.inventoryItem.findMany({
      where,
      orderBy: [{ name: 'asc' }],
      take: query?.limit ?? 100,
      skip: query?.offset ?? 0,
      include: {
        category: { select: { id: true, name: true } },
        outletStocks: { where: { outletId } },
      },
    });

    return items
      .map((item) => {
        const stock = item.outletStocks[0];
        const currentQty = stock ? Number(stock.currentQuantity) : 0;
        const minStock = stock ? Number(stock.minStockLevel) : Number(item.minStockLevel);
        const reorderQty = stock ? Number(stock.reorderQuantity) : Number(item.reorderQuantity);
        const avgCost = stock ? stock.avgCostPaise : item.defaultCostPaise;
        const totalValue = calculateStockValuationPaise(currentQty, avgCost);

        let stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' = 'IN_STOCK';
        if (currentQty <= 0) {
          stockStatus = 'OUT_OF_STOCK';
        } else if (currentQty <= minStock) {
          stockStatus = 'LOW_STOCK';
        }

        return {
          id: item.id,
          tenantId: item.tenantId,
          categoryId: item.categoryId,
          categoryName: item.category?.name || null,
          name: item.name,
          sku: item.sku,
          barcode: item.barcode,
          description: item.description,
          unit: item.unit as InventoryUnit,
          storageUnit: (item.storageUnit as InventoryUnit) || null,
          conversionFactor: Number(item.conversionFactor),
          defaultCostPaise: item.defaultCostPaise,
          minStockLevel: minStock,
          reorderQuantity: reorderQty,
          isActive: item.isActive,
          currentStock: currentQty,
          stockStatus,
          avgCostPaise: avgCost,
          totalValuePaise: totalValue,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        };
      })
      .filter((item) => {
        if (!query?.filter || query.filter === 'all') return true;
        if (query.filter === 'low_stock') return item.stockStatus === 'LOW_STOCK';
        if (query.filter === 'out_of_stock') return item.stockStatus === 'OUT_OF_STOCK';
        return true;
      });
  }

  async getItemById(tenantId: string, outletId: string, id: string) {
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id, tenantId },
      include: {
        category: { select: { id: true, name: true } },
        outletStocks: { where: { outletId } },
      },
    });

    if (!item) {
      throw new NotFoundException({
        code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
        message: 'Inventory item not found.',
      });
    }

    const stock = item.outletStocks[0];
    const currentQty = stock ? Number(stock.currentQuantity) : 0;
    const minStock = stock ? Number(stock.minStockLevel) : Number(item.minStockLevel);
    const avgCost = stock ? stock.avgCostPaise : item.defaultCostPaise;

    let stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' = 'IN_STOCK';
    if (currentQty <= 0) {
      stockStatus = 'OUT_OF_STOCK';
    } else if (currentQty <= minStock) {
      stockStatus = 'LOW_STOCK';
    }

    return {
      id: item.id,
      tenantId: item.tenantId,
      categoryId: item.categoryId,
      categoryName: item.category?.name || null,
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      description: item.description,
      unit: item.unit as InventoryUnit,
      storageUnit: (item.storageUnit as InventoryUnit) || null,
      conversionFactor: Number(item.conversionFactor),
      defaultCostPaise: item.defaultCostPaise,
      minStockLevel: minStock,
      reorderQuantity: stock ? Number(stock.reorderQuantity) : Number(item.reorderQuantity),
      isActive: item.isActive,
      currentStock: currentQty,
      stockStatus,
      avgCostPaise: avgCost,
      totalValuePaise: calculateStockValuationPaise(currentQty, avgCost),
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  async createItem(
    tenantId: string,
    outletId: string,
    dto: CreateInventoryItemDto,
    actorMembershipId?: string,
  ) {
    if (dto.categoryId) {
      const cat = await this.prisma.inventoryCategory.findFirst({
        where: { id: dto.categoryId, tenantId },
      });
      if (!cat) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Selected inventory category does not exist in this restaurant.',
        });
      }
    }

    if (dto.sku) {
      const duplicateSku = await this.prisma.inventoryItem.findFirst({
        where: { tenantId, sku: dto.sku.trim() },
      });
      if (duplicateSku) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `SKU '${dto.sku}' is already in use by another item.`,
        });
      }
    }

    const conversionFactor = dto.conversionFactor ?? 1.0;
    const defaultCost = dto.defaultCostPaise ?? 0;
    const minStock = dto.minStockLevel ?? 0;
    const reorderQty = dto.reorderQuantity ?? 0;
    const initialQty = dto.initialStock ?? 0;

    return this.prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.create({
        data: {
          tenantId,
          categoryId: dto.categoryId || null,
          name: dto.name.trim(),
          sku: dto.sku?.trim() || null,
          barcode: dto.barcode?.trim() || null,
          description: dto.description?.trim() || null,
          unit: dto.unit,
          storageUnit: dto.storageUnit || null,
          conversionFactor,
          defaultCostPaise: defaultCost,
          minStockLevel: minStock,
          reorderQuantity: reorderQty,
          isActive: dto.isActive ?? true,
        },
      });

      await tx.outletStock.create({
        data: {
          tenantId,
          outletId,
          inventoryItemId: item.id,
          currentQuantity: initialQty,
          minStockLevel: minStock,
          reorderQuantity: reorderQty,
          avgCostPaise: defaultCost,
          lastRestockedAt: initialQty > 0 ? new Date() : null,
          lastAuditedAt: initialQty > 0 ? new Date() : null,
        },
      });

      if (initialQty > 0) {
        const totalCostPaise = calculateStockValuationPaise(initialQty, defaultCost);
        await tx.stockMovement.create({
          data: {
            tenantId,
            outletId,
            inventoryItemId: item.id,
            movementType: StockMovementType.OPENING,
            quantityDelta: initialQty,
            quantityBefore: 0,
            quantityAfter: initialQty,
            unitCostPaise: defaultCost,
            totalCostPaise,
            reason: 'Opening inventory balance',
            referenceNumber: 'OPENING',
            recordedByMembershipId: actorMembershipId || null,
          },
        });
      }

      return {
        id: item.id,
        tenantId: item.tenantId,
        name: item.name,
        sku: item.sku,
        unit: item.unit as InventoryUnit,
        currentStock: initialQty,
        minStockLevel: minStock,
        avgCostPaise: defaultCost,
        totalValuePaise: calculateStockValuationPaise(initialQty, defaultCost),
        createdAt: item.createdAt.toISOString(),
      };
    });
  }

  async updateItem(tenantId: string, id: string, dto: UpdateInventoryItemDto) {
    const existing = await this.prisma.inventoryItem.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
        message: 'Inventory item not found.',
      });
    }

    if (dto.categoryId) {
      const cat = await this.prisma.inventoryCategory.findFirst({
        where: { id: dto.categoryId, tenantId },
      });
      if (!cat) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Selected inventory category does not exist.',
        });
      }
    }

    if (dto.sku && dto.sku.trim() !== existing.sku) {
      const duplicateSku = await this.prisma.inventoryItem.findFirst({
        where: { tenantId, sku: dto.sku.trim() },
      });
      if (duplicateSku) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `SKU '${dto.sku}' is already in use by another item.`,
        });
      }
    }

    const updated = await this.prisma.inventoryItem.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.sku !== undefined ? { sku: dto.sku?.trim() || null } : {}),
        ...(dto.barcode !== undefined ? { barcode: dto.barcode?.trim() || null } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.unit ? { unit: dto.unit } : {}),
        ...(dto.storageUnit !== undefined ? { storageUnit: dto.storageUnit } : {}),
        ...(dto.conversionFactor ? { conversionFactor: dto.conversionFactor } : {}),
        ...(dto.defaultCostPaise !== undefined ? { defaultCostPaise: dto.defaultCostPaise } : {}),
        ...(dto.minStockLevel !== undefined ? { minStockLevel: dto.minStockLevel } : {}),
        ...(dto.reorderQuantity !== undefined ? { reorderQuantity: dto.reorderQuantity } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    return {
      id: updated.id,
      tenantId: updated.tenantId,
      name: updated.name,
      sku: updated.sku,
      unit: updated.unit,
      minStockLevel: Number(updated.minStockLevel),
      isActive: updated.isActive,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async deleteItem(tenantId: string, id: string) {
    const existing = await this.prisma.inventoryItem.findFirst({
      where: { id, tenantId },
      include: {
        outletStocks: true,
        movements: { take: 1 },
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
        message: 'Inventory item not found.',
      });
    }

    const totalStock = existing.outletStocks.reduce((sum, s) => sum + Number(s.currentQuantity), 0);
    if (totalStock > 0 || existing.movements.length > 0) {
      // Soft-deactivate if stock history exists to preserve audit integrity
      await this.prisma.inventoryItem.update({
        where: { id },
        data: { isActive: false },
      });
      return {
        ok: true,
        deactivated: true,
        message: 'Item deactivated to preserve stock ledger history.',
      };
    }

    await this.prisma.inventoryItem.delete({ where: { id } });
    return { ok: true, deleted: true };
  }

  // ==========================================================================
  // STOCK OPERATIONS (RECEIVE, ADJUST, WASTAGE)
  // ==========================================================================

  async receiveStock(
    tenantId: string,
    outletId: string,
    dto: ReceiveStockDto,
    actorMembershipId?: string,
  ) {
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: dto.inventoryItemId, tenantId },
    });
    if (!item) {
      throw new NotFoundException({
        code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
        message: 'Inventory item not found.',
      });
    }

    const conversion = convertInventoryUnit(
      dto.quantity,
      dto.unit,
      item.unit as InventoryUnit,
      Number(item.conversionFactor),
    );
    if (!conversion.success) {
      throw new BadRequestException({
        code: ErrorCode.INVALID_UNIT_CONVERSION,
        message: conversion.error || 'Invalid unit conversion.',
      });
    }

    const incomingBaseQty = conversion.convertedQuantity;
    const unitCostPaise =
      incomingBaseQty > 0 ? Math.round(dto.totalCostPaise / incomingBaseQty) : 0;

    return this.prisma.$transaction(async (tx) => {
      let outletStock = await tx.outletStock.findUnique({
        where: {
          outletId_inventoryItemId: { outletId, inventoryItemId: item.id },
        },
      });

      if (!outletStock) {
        outletStock = await tx.outletStock.create({
          data: {
            tenantId,
            outletId,
            inventoryItemId: item.id,
            currentQuantity: 0,
            minStockLevel: item.minStockLevel,
            reorderQuantity: item.reorderQuantity,
            avgCostPaise: unitCostPaise,
          },
        });
      }

      const beforeQty = Number(outletStock.currentQuantity);
      const afterQty = beforeQty + incomingBaseQty;
      const newAvgCostPaise = calculateWeightedAverageCostPaise(
        beforeQty,
        outletStock.avgCostPaise,
        incomingBaseQty,
        unitCostPaise,
      );

      await tx.outletStock.update({
        where: { id: outletStock.id },
        data: {
          currentQuantity: afterQty,
          avgCostPaise: newAvgCostPaise,
          lastRestockedAt: new Date(),
        },
      });

      const movement = await tx.stockMovement.create({
        data: {
          tenantId,
          outletId,
          inventoryItemId: item.id,
          movementType: StockMovementType.ADDITION,
          quantityDelta: incomingBaseQty,
          quantityBefore: beforeQty,
          quantityAfter: afterQty,
          unitCostPaise,
          totalCostPaise: dto.totalCostPaise,
          reason: dto.reason?.trim() || 'Stock received',
          referenceNumber: dto.referenceNumber?.trim() || null,
          batchNumber: dto.batchNumber?.trim() || null,
          recordedByMembershipId: actorMembershipId || null,
        },
      });

      return {
        movementId: movement.id,
        inventoryItemId: item.id,
        itemName: item.name,
        quantityReceived: dto.quantity,
        unitReceived: dto.unit,
        baseQuantityAdded: incomingBaseQty,
        baseUnit: item.unit,
        previousStock: beforeQty,
        newStock: afterQty,
        newAvgCostPaise,
        totalValuationPaise: calculateStockValuationPaise(afterQty, newAvgCostPaise),
        createdAt: movement.createdAt.toISOString(),
      };
    });
  }

  async adjustStock(
    tenantId: string,
    outletId: string,
    dto: AdjustStockDto,
    actorMembershipId?: string,
  ) {
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: dto.inventoryItemId, tenantId },
    });
    if (!item) {
      throw new NotFoundException({
        code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
        message: 'Inventory item not found.',
      });
    }

    const conversion = convertInventoryUnit(
      dto.newPhysicalQuantity,
      dto.unit,
      item.unit as InventoryUnit,
      Number(item.conversionFactor),
    );
    if (!conversion.success) {
      throw new BadRequestException({
        code: ErrorCode.INVALID_UNIT_CONVERSION,
        message: conversion.error || 'Invalid unit conversion.',
      });
    }

    const targetBaseQty = conversion.convertedQuantity;

    return this.prisma.$transaction(async (tx) => {
      let outletStock = await tx.outletStock.findUnique({
        where: {
          outletId_inventoryItemId: { outletId, inventoryItemId: item.id },
        },
      });

      if (!outletStock) {
        outletStock = await tx.outletStock.create({
          data: {
            tenantId,
            outletId,
            inventoryItemId: item.id,
            currentQuantity: 0,
            minStockLevel: item.minStockLevel,
            reorderQuantity: item.reorderQuantity,
            avgCostPaise: item.defaultCostPaise,
          },
        });
      }

      const beforeQty = Number(outletStock.currentQuantity);
      const delta = targetBaseQty - beforeQty;

      if (delta === 0) {
        return {
          unchanged: true,
          inventoryItemId: item.id,
          currentStock: beforeQty,
          message: 'Physical count matches current recorded quantity. No adjustment required.',
        };
      }

      const totalCostPaise = calculateStockValuationPaise(
        Math.abs(delta),
        outletStock.avgCostPaise,
      );

      await tx.outletStock.update({
        where: { id: outletStock.id },
        data: {
          currentQuantity: targetBaseQty,
          lastAuditedAt: new Date(),
        },
      });

      const movement = await tx.stockMovement.create({
        data: {
          tenantId,
          outletId,
          inventoryItemId: item.id,
          movementType: StockMovementType.ADJUSTMENT,
          quantityDelta: delta,
          quantityBefore: beforeQty,
          quantityAfter: targetBaseQty,
          unitCostPaise: outletStock.avgCostPaise,
          totalCostPaise: delta < 0 ? -totalCostPaise : totalCostPaise,
          reason: dto.reason.trim(),
          referenceNumber: dto.referenceNumber?.trim() || 'AUDIT_ADJUSTMENT',
          recordedByMembershipId: actorMembershipId || null,
        },
      });

      return {
        movementId: movement.id,
        inventoryItemId: item.id,
        itemName: item.name,
        previousStock: beforeQty,
        newStock: targetBaseQty,
        quantityDelta: delta,
        baseUnit: item.unit,
        avgCostPaise: outletStock.avgCostPaise,
        totalValuationPaise: calculateStockValuationPaise(targetBaseQty, outletStock.avgCostPaise),
        createdAt: movement.createdAt.toISOString(),
      };
    });
  }

  async recordWastage(
    tenantId: string,
    outletId: string,
    dto: RecordWastageDto,
    actorMembershipId?: string,
  ) {
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: dto.inventoryItemId, tenantId },
    });
    if (!item) {
      throw new NotFoundException({
        code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
        message: 'Inventory item not found.',
      });
    }

    const conversion = convertInventoryUnit(
      dto.wasteQuantity,
      dto.unit,
      item.unit as InventoryUnit,
      Number(item.conversionFactor),
    );
    if (!conversion.success) {
      throw new BadRequestException({
        code: ErrorCode.INVALID_UNIT_CONVERSION,
        message: conversion.error || 'Invalid unit conversion.',
      });
    }

    const wasteBaseQty = conversion.convertedQuantity;

    return this.prisma.$transaction(async (tx) => {
      const outletStock = await tx.outletStock.findUnique({
        where: {
          outletId_inventoryItemId: { outletId, inventoryItemId: item.id },
        },
      });

      const beforeQty = outletStock ? Number(outletStock.currentQuantity) : 0;
      if (beforeQty < wasteBaseQty) {
        throw new BadRequestException({
          code: ErrorCode.INSUFFICIENT_STOCK,
          message: `Cannot record wastage of ${wasteBaseQty} ${item.unit}. Available stock is only ${beforeQty} ${item.unit}.`,
        });
      }

      const afterQty = beforeQty - wasteBaseQty;
      const avgCost = outletStock?.avgCostPaise ?? item.defaultCostPaise;
      const totalCostPaise = calculateStockValuationPaise(wasteBaseQty, avgCost);

      await tx.outletStock.update({
        where: { id: outletStock!.id },
        data: {
          currentQuantity: afterQty,
        },
      });

      const movement = await tx.stockMovement.create({
        data: {
          tenantId,
          outletId,
          inventoryItemId: item.id,
          movementType: StockMovementType.WASTAGE,
          quantityDelta: -wasteBaseQty,
          quantityBefore: beforeQty,
          quantityAfter: afterQty,
          unitCostPaise: avgCost,
          totalCostPaise: -totalCostPaise,
          reason: dto.reason.trim(),
          referenceNumber: dto.referenceNumber?.trim() || 'WASTAGE',
          recordedByMembershipId: actorMembershipId || null,
        },
      });

      return {
        movementId: movement.id,
        inventoryItemId: item.id,
        itemName: item.name,
        quantityWasted: dto.wasteQuantity,
        unitWasted: dto.unit,
        baseQuantityDeducted: wasteBaseQty,
        baseUnit: item.unit,
        previousStock: beforeQty,
        remainingStock: afterQty,
        wasteValuePaise: totalCostPaise,
        createdAt: movement.createdAt.toISOString(),
      };
    });
  }

  // ==========================================================================
  // INTER-OUTLET STOCK TRANSFERS
  // ==========================================================================

  async listStockTransfers(tenantId: string, outletId: string) {
    const transfers = await this.prisma.stockTransfer.findMany({
      where: {
        tenantId,
        OR: [{ sourceOutletId: outletId }, { targetOutletId: outletId }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        sourceOutlet: { select: { id: true, name: true } },
        targetOutlet: { select: { id: true, name: true } },
        initiatedBy: { include: { user: { select: { name: true } } } },
        receivedBy: { include: { user: { select: { name: true } } } },
        items: {
          include: { inventoryItem: { select: { name: true, unit: true } } },
        },
      },
    });

    return transfers.map((t) => {
      const itemCount = t.items.length;
      const totalValuePaise = t.items.reduce(
        (sum, item) =>
          sum + calculateStockValuationPaise(Number(item.quantity), item.unitCostPaise),
        0,
      );

      return {
        id: t.id,
        tenantId: t.tenantId,
        transferNumber: t.transferNumber,
        sourceOutletId: t.sourceOutletId,
        sourceOutletName: t.sourceOutlet.name,
        targetOutletId: t.targetOutletId,
        targetOutletName: t.targetOutlet.name,
        status: t.status as StockTransferStatus,
        notes: t.notes,
        initiatedByName: t.initiatedBy.user?.name || 'Staff',
        receivedByName: t.receivedBy?.user?.name || null,
        itemCount,
        totalValuePaise,
        initiatedAt: t.initiatedAt.toISOString(),
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        cancelledAt: t.cancelledAt ? t.cancelledAt.toISOString() : null,
        items: t.items.map((i) => ({
          id: i.id,
          transferId: i.transferId,
          inventoryItemId: i.inventoryItemId,
          itemName: i.inventoryItem.name,
          unit: i.inventoryItem.unit as InventoryUnit,
          quantity: Number(i.quantity),
          receivedQuantity: i.receivedQuantity !== null ? Number(i.receivedQuantity) : null,
          unitCostPaise: i.unitCostPaise,
        })),
      };
    });
  }

  async createStockTransfer(
    tenantId: string,
    sourceOutletId: string,
    dto: CreateStockTransferDto,
    actorMembershipId: string,
  ) {
    if (sourceOutletId === dto.targetOutletId) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Source outlet and target outlet cannot be identical for stock transfer.',
      });
    }

    const targetOutlet = await this.prisma.outlet.findFirst({
      where: { id: dto.targetOutletId, tenantId, deletedAt: null },
    });
    if (!targetOutlet) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Destination outlet not found.',
      });
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Transfer must contain at least one inventory item.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const monthStr = now.toISOString().slice(0, 7).replace('-', '');
      const count = await tx.stockTransfer.count({ where: { tenantId } });
      const transferNumber = `TRF-${monthStr}-${String(count + 1).padStart(5, '0')}`;

      const transfer = await tx.stockTransfer.create({
        data: {
          tenantId,
          transferNumber,
          sourceOutletId,
          targetOutletId: dto.targetOutletId,
          status: StockTransferStatus.PENDING,
          notes: dto.notes?.trim() || null,
          initiatedByMembershipId: actorMembershipId,
        },
      });

      for (const itemInput of dto.items) {
        const item = await tx.inventoryItem.findFirst({
          where: { id: itemInput.inventoryItemId, tenantId },
        });
        if (!item) {
          throw new NotFoundException({
            code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
            message: `Inventory item ${itemInput.inventoryItemId} not found.`,
          });
        }

        const conversion = convertInventoryUnit(
          itemInput.quantity,
          itemInput.unit,
          item.unit as InventoryUnit,
          Number(item.conversionFactor),
        );
        if (!conversion.success) {
          throw new BadRequestException({
            code: ErrorCode.INVALID_UNIT_CONVERSION,
            message: conversion.error || 'Invalid unit conversion in transfer item.',
          });
        }

        const baseQty = conversion.convertedQuantity;
        const sourceStock = await tx.outletStock.findUnique({
          where: {
            outletId_inventoryItemId: { outletId: sourceOutletId, inventoryItemId: item.id },
          },
        });

        const currentSourceQty = sourceStock ? Number(sourceStock.currentQuantity) : 0;
        if (currentSourceQty < baseQty) {
          throw new BadRequestException({
            code: ErrorCode.INSUFFICIENT_STOCK,
            message: `Insufficient stock for '${item.name}' at source outlet. Available: ${currentSourceQty} ${item.unit}, Requested: ${baseQty} ${item.unit}.`,
          });
        }

        const unitCostPaise = sourceStock ? sourceStock.avgCostPaise : item.defaultCostPaise;

        // Deduct from source outlet immediately
        const newSourceQty = currentSourceQty - baseQty;
        await tx.outletStock.update({
          where: { id: sourceStock!.id },
          data: { currentQuantity: newSourceQty },
        });

        // Record TRANSFER_OUT movement on source outlet
        await tx.stockMovement.create({
          data: {
            tenantId,
            outletId: sourceOutletId,
            inventoryItemId: item.id,
            movementType: StockMovementType.TRANSFER_OUT,
            quantityDelta: -baseQty,
            quantityBefore: currentSourceQty,
            quantityAfter: newSourceQty,
            unitCostPaise,
            totalCostPaise: -calculateStockValuationPaise(baseQty, unitCostPaise),
            reason: `Transfer to ${targetOutlet.name} (${transferNumber})`,
            referenceNumber: transferNumber,
            recordedByMembershipId: actorMembershipId,
          },
        });

        await tx.stockTransferItem.create({
          data: {
            tenantId,
            transferId: transfer.id,
            inventoryItemId: item.id,
            quantity: baseQty,
            unitCostPaise,
          },
        });
      }

      return {
        id: transfer.id,
        transferNumber: transfer.transferNumber,
        status: transfer.status,
        itemCount: dto.items.length,
        createdAt: transfer.createdAt.toISOString(),
      };
    });
  }

  async completeStockTransfer(
    tenantId: string,
    targetOutletId: string,
    transferId: string,
    dto?: CompleteStockTransferDto,
    actorMembershipId?: string,
  ) {
    const transfer = await this.prisma.stockTransfer.findFirst({
      where: { id: transferId, tenantId },
      include: {
        items: { include: { inventoryItem: true } },
        sourceOutlet: true,
        targetOutlet: true,
      },
    });

    if (!transfer) {
      throw new NotFoundException({
        code: ErrorCode.TRANSFER_NOT_FOUND,
        message: 'Stock transfer not found.',
      });
    }

    if (transfer.targetOutletId !== targetOutletId) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only staff at destination outlet can confirm receipt of this stock transfer.',
      });
    }

    if (
      transfer.status !== StockTransferStatus.PENDING &&
      transfer.status !== StockTransferStatus.IN_TRANSIT
    ) {
      throw new BadRequestException({
        code: ErrorCode.INVALID_TRANSFER_STATE,
        message: `Transfer cannot be received because it is already ${transfer.status}.`,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const completedAt = new Date();

      for (const itemLine of transfer.items) {
        const item = itemLine.inventoryItem;
        const transferQty = Number(itemLine.quantity);

        let targetStock = await tx.outletStock.findUnique({
          where: {
            outletId_inventoryItemId: { outletId: targetOutletId, inventoryItemId: item.id },
          },
        });

        if (!targetStock) {
          targetStock = await tx.outletStock.create({
            data: {
              tenantId,
              outletId: targetOutletId,
              inventoryItemId: item.id,
              currentQuantity: 0,
              minStockLevel: item.minStockLevel,
              reorderQuantity: item.reorderQuantity,
              avgCostPaise: itemLine.unitCostPaise,
            },
          });
        }

        const beforeQty = Number(targetStock.currentQuantity);
        const afterQty = beforeQty + transferQty;
        const newAvgCostPaise = calculateWeightedAverageCostPaise(
          beforeQty,
          targetStock.avgCostPaise,
          transferQty,
          itemLine.unitCostPaise,
        );

        await tx.outletStock.update({
          where: { id: targetStock.id },
          data: {
            currentQuantity: afterQty,
            avgCostPaise: newAvgCostPaise,
            lastRestockedAt: completedAt,
          },
        });

        await tx.stockTransferItem.update({
          where: { id: itemLine.id },
          data: { receivedQuantity: transferQty },
        });

        // Record TRANSFER_IN movement on target outlet
        await tx.stockMovement.create({
          data: {
            tenantId,
            outletId: targetOutletId,
            inventoryItemId: item.id,
            movementType: StockMovementType.TRANSFER_IN,
            quantityDelta: transferQty,
            quantityBefore: beforeQty,
            quantityAfter: afterQty,
            unitCostPaise: itemLine.unitCostPaise,
            totalCostPaise: calculateStockValuationPaise(transferQty, itemLine.unitCostPaise),
            reason: `Transfer from ${transfer.sourceOutlet.name} (${transfer.transferNumber})`,
            referenceNumber: transfer.transferNumber,
            recordedByMembershipId: actorMembershipId || null,
          },
        });
      }

      const updatedTransfer = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: {
          status: StockTransferStatus.COMPLETED,
          completedAt,
          receivedByMembershipId: actorMembershipId || null,
          notes: dto?.notes?.trim()
            ? `${transfer.notes || ''} | Received: ${dto.notes.trim()}`
            : transfer.notes,
        },
      });

      return {
        id: updatedTransfer.id,
        transferNumber: updatedTransfer.transferNumber,
        status: updatedTransfer.status,
        completedAt: completedAt.toISOString(),
      };
    });
  }

  // ==========================================================================
  // LEDGER & AUDIT HISTORY
  // ==========================================================================

  async listStockMovements(
    tenantId: string,
    outletId: string,
    params?: {
      inventoryItemId?: string;
      movementType?: StockMovementType;
      limit?: number;
      offset?: number;
    },
  ) {
    const where: Prisma.StockMovementWhereInput = {
      tenantId,
      outletId,
      ...(params?.inventoryItemId ? { inventoryItemId: params.inventoryItemId } : {}),
      ...(params?.movementType ? { movementType: params.movementType } : {}),
    };

    const [movements, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: params?.limit ?? 50,
        skip: params?.offset ?? 0,
        include: {
          inventoryItem: { select: { name: true, unit: true } },
          recordedBy: {
            include: {
              user: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    const items = movements.map((m) => ({
      id: m.id,
      tenantId: m.tenantId,
      outletId: m.outletId,
      inventoryItemId: m.inventoryItemId,
      itemName: m.inventoryItem.name,
      movementType: m.movementType as StockMovementType,
      quantityDelta: Number(m.quantityDelta),
      quantityBefore: Number(m.quantityBefore),
      quantityAfter: Number(m.quantityAfter),
      unit: m.inventoryItem.unit as InventoryUnit,
      unitCostPaise: m.unitCostPaise,
      totalCostPaise: m.totalCostPaise,
      reason: m.reason,
      batchNumber: m.batchNumber,
      referenceNumber: m.referenceNumber,
      recordedByName: m.recordedBy?.user?.name || null,
      recordedByRole: m.recordedBy?.role || null,
      createdAt: m.createdAt.toISOString(),
    }));

    return { items, total };
  }

  // ==========================================================================
  // DASHBOARD OVERVIEW & VALUATION
  // ==========================================================================

  async getInventoryDashboard(tenantId: string, outletId: string) {
    const [stocks, recentMovements] = await Promise.all([
      this.prisma.outletStock.findMany({
        where: { tenantId, outletId },
        include: { inventoryItem: true },
      }),
      this.prisma.stockMovement.findMany({
        where: { tenantId, outletId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          inventoryItem: { select: { name: true, unit: true } },
          recordedBy: { include: { user: { select: { name: true } } } },
        },
      }),
    ]);

    let totalValuationPaise = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const stock of stocks) {
      const qty = Number(stock.currentQuantity);
      const min = Number(stock.minStockLevel);
      const cost = stock.avgCostPaise;

      totalValuationPaise += calculateStockValuationPaise(qty, cost);
      if (qty <= 0) {
        outOfStockCount++;
      } else if (qty <= min) {
        lowStockCount++;
      }
    }

    // Wastage this calendar month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const monthlyWastage = await this.prisma.stockMovement.aggregate({
      where: {
        tenantId,
        outletId,
        movementType: StockMovementType.WASTAGE,
        createdAt: { gte: startOfMonth },
      },
      _sum: { totalCostPaise: true },
    });

    const wastageThisMonthPaise = Math.abs(monthlyWastage._sum.totalCostPaise ?? 0);

    return {
      totalItems: stocks.length,
      lowStockItemsCount: lowStockCount,
      outOfStockItemsCount: outOfStockCount,
      totalValuationPaise,
      wastageThisMonthPaise,
      recentMovements: recentMovements.map((m) => ({
        id: m.id,
        tenantId: m.tenantId,
        outletId: m.outletId,
        inventoryItemId: m.inventoryItemId,
        itemName: m.inventoryItem.name,
        movementType: m.movementType as StockMovementType,
        quantityDelta: Number(m.quantityDelta),
        quantityBefore: Number(m.quantityBefore),
        quantityAfter: Number(m.quantityAfter),
        unit: m.inventoryItem.unit as InventoryUnit,
        unitCostPaise: m.unitCostPaise,
        totalCostPaise: m.totalCostPaise,
        reason: m.reason,
        batchNumber: m.batchNumber,
        referenceNumber: m.referenceNumber,
        recordedByName: m.recordedBy?.user?.name || null,
        recordedByRole: m.recordedBy?.role || null,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }
}
