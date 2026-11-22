import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  calculateRecipeFoodCost,
  convertInventoryUnit,
  ErrorCode,
  getFoodCostHealthTier,
  InventoryUnit,
  StockDeductionStatus,
  StockMovementType,
} from '@autonex/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateRecipeDto, RecipeQueryDto, UpdateRecipeDto } from './dto/recipe.dto';

@Injectable()
export class RecipesService {
  private readonly logger = new Logger(RecipesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Scopes all database queries to the given tenant using Layer 2 PostgreSQL RLS
   * and Layer 1 Prisma tenant extension.
   */
  private async executeTx<T>(tenantId: string, fn: (tx: any) => Promise<T>): Promise<T> {
    if (this.prisma && typeof (this.prisma as any).runInTenantTx === 'function') {
      return (this.prisma as any).runInTenantTx(fn, tenantId);
    }
    return fn((this.prisma as any).appClient || (this.prisma as any));
  }

  // ==========================================================================
  // RECIPE CRUD & FOOD COSTING
  // ==========================================================================

  async createRecipe(
    tenantId: string,
    outletId: string,
    dto: CreateRecipeDto,
    actorMembershipId?: string,
  ) {
    return this.executeTx(tenantId, async (tx: any) => {
      let menuItem: any = null;
      let recipeName = dto.name?.trim();

      if (dto.menuItemId) {
        menuItem = await tx.menuItem.findFirst({
          where: { id: dto.menuItemId, tenantId },
          include: { category: true },
        });

        if (!menuItem) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Menu item not found in this restaurant.',
          });
        }

        const existing = await tx.recipe.findFirst({
          where: { menuItemId: dto.menuItemId, tenantId },
        });
        if (existing) {
          throw new ConflictException({
            code: ErrorCode.RECIPE_ALREADY_EXISTS,
            message: `A recipe already exists for menu item '${menuItem.name}'. Update the existing recipe instead.`,
          });
        }

        if (!recipeName) {
          recipeName = menuItem.name;
        }
      } else {
        if (!dto.isSubRecipe) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'A recipe must be linked to a menu item unless flagged as a sub-recipe.',
          });
        }
        if (!recipeName) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Sub-recipe name is required.',
          });
        }
      }

      if (!dto.items || dto.items.length === 0) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Recipe must contain at least one ingredient line.',
        });
      }

      // Validate ingredients and sub-recipes
      for (const itemInput of dto.items) {
        if (!itemInput.inventoryItemId && !itemInput.subRecipeId) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Each recipe line must specify either an inventory item or a sub-recipe.',
          });
        }

        if (itemInput.inventoryItemId) {
          const invItem = await tx.inventoryItem.findFirst({
            where: { id: itemInput.inventoryItemId, tenantId },
          });
          if (!invItem) {
            throw new NotFoundException({
              code: ErrorCode.INVENTORY_ITEM_NOT_FOUND,
              message: `Inventory item ${itemInput.inventoryItemId} not found.`,
            });
          }
        }

        if (itemInput.subRecipeId) {
          const sub = await tx.recipe.findFirst({
            where: { id: itemInput.subRecipeId, tenantId, isSubRecipe: true },
          });
          if (!sub) {
            throw new NotFoundException({
              code: ErrorCode.RECIPE_NOT_FOUND,
              message: `Sub-recipe ${itemInput.subRecipeId} not found.`,
            });
          }
        }
      }

      const yieldServings = dto.yieldServings ?? 1.0;

      const recipe = await tx.recipe.create({
        data: {
          tenantId,
          outletId: menuItem?.outletId || outletId,
          menuItemId: dto.menuItemId || null,
          name: recipeName,
          description: dto.description?.trim() || null,
          servingSize: dto.servingSize?.trim() || '1 serving',
          yieldServings,
          prepInstructions: dto.prepInstructions?.trim() || null,
          version: 1,
          isActive: true,
          isSubRecipe: dto.isSubRecipe ?? false,
          items: {
            create: dto.items.map((it, idx) => ({
              tenantId,
              inventoryItemId: it.inventoryItemId || null,
              subRecipeId: it.subRecipeId || null,
              quantity: it.quantity,
              unit: it.unit,
              wastePercentage: it.wastePercentage ?? 0,
              sortOrder: it.sortOrder ?? idx,
            })),
          },
        },
        include: {
          items: {
            include: {
              inventoryItem: true,
              subRecipe: { include: { items: { include: { inventoryItem: true } } } },
            },
          },
          menuItem: { include: { category: true } },
        },
      });

      // Calculate initial costing snapshot
      const costing = await this.computeRecipeCostingTx(tx, recipe, outletId);

      // Save version 1 to history
      await tx.recipeHistory.create({
        data: {
          tenantId,
          recipeId: recipe.id,
          version: 1,
          snapshotJson: costing as unknown as Prisma.InputJsonValue,
          totalCostPaise: costing.totalRecipeCostPaise,
          costPerServingPaise: costing.costPerServingPaise,
          changedByMembershipId: actorMembershipId || null,
          reason: 'Initial recipe creation',
        },
      });

      return this.formatRecipeDto(recipe, costing);
    });
  }

  async getRecipeById(tenantId: string, outletId: string, id: string) {
    return this.executeTx(tenantId, async (tx: any) => {
      const recipe = await tx.recipe.findFirst({
        where: { id, tenantId },
        include: {
          items: {
            orderBy: { sortOrder: 'asc' },
            include: {
              inventoryItem: true,
              subRecipe: { include: { items: { include: { inventoryItem: true } } } },
            },
          },
          menuItem: { include: { category: true } },
        },
      });

      if (!recipe) {
        throw new NotFoundException({
          code: ErrorCode.RECIPE_NOT_FOUND,
          message: 'Recipe not found.',
        });
      }

      const costing = await this.computeRecipeCostingTx(tx, recipe, outletId);
      return this.formatRecipeDto(recipe, costing);
    });
  }

  async getRecipeByMenuItem(tenantId: string, outletId: string, menuItemId: string) {
    return this.executeTx(tenantId, async (tx: any) => {
      const recipe = await tx.recipe.findFirst({
        where: { menuItemId, tenantId },
        include: {
          items: {
            orderBy: { sortOrder: 'asc' },
            include: {
              inventoryItem: true,
              subRecipe: { include: { items: { include: { inventoryItem: true } } } },
            },
          },
          menuItem: { include: { category: true } },
        },
      });

      if (!recipe) {
        return null;
      }

      const costing = await this.computeRecipeCostingTx(tx, recipe, outletId);
      return this.formatRecipeDto(recipe, costing);
    });
  }

  async updateRecipe(
    tenantId: string,
    outletId: string,
    id: string,
    dto: UpdateRecipeDto,
    actorMembershipId?: string,
  ) {
    return this.executeTx(tenantId, async (tx: any) => {
      const existing = await tx.recipe.findFirst({
        where: { id, tenantId },
        include: { items: true },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.RECIPE_NOT_FOUND,
          message: 'Recipe not found.',
        });
      }

      // Check circular dependency if items are updated
      if (dto.items) {
        for (const itemInput of dto.items) {
          if (itemInput.subRecipeId && itemInput.subRecipeId === id) {
            throw new BadRequestException({
              code: ErrorCode.RECIPE_CIRCULAR_DEPENDENCY,
              message: 'A recipe cannot contain itself as a sub-recipe.',
            });
          }
        }
      }

      const newVersion = dto.items ? existing.version + 1 : existing.version;

      // Update recipe scalar fields
      await tx.recipe.update({
        where: { id },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.servingSize !== undefined
            ? { servingSize: dto.servingSize?.trim() || null }
            : {}),
          ...(dto.yieldServings !== undefined ? { yieldServings: dto.yieldServings } : {}),
          ...(dto.prepInstructions !== undefined
            ? { prepInstructions: dto.prepInstructions?.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          version: newVersion,
        },
      });

      // Update items if provided
      if (dto.items) {
        await tx.recipeItem.deleteMany({ where: { recipeId: id } });
        await tx.recipeItem.createMany({
          data: dto.items.map((it, idx) => ({
            tenantId,
            recipeId: id,
            inventoryItemId: it.inventoryItemId || null,
            subRecipeId: it.subRecipeId || null,
            quantity: it.quantity,
            unit: it.unit,
            wastePercentage: it.wastePercentage ?? 0,
            sortOrder: it.sortOrder ?? idx,
          })),
        });
      }

      // Refetch full recipe
      const updated = await tx.recipe.findFirst({
        where: { id },
        include: {
          items: {
            orderBy: { sortOrder: 'asc' },
            include: {
              inventoryItem: true,
              subRecipe: { include: { items: { include: { inventoryItem: true } } } },
            },
          },
          menuItem: { include: { category: true } },
        },
      });

      const costing = await this.computeRecipeCostingTx(tx, updated, outletId);

      // Record in history if items or yield changed
      if (dto.items || dto.yieldServings !== undefined) {
        await tx.recipeHistory.create({
          data: {
            tenantId,
            recipeId: updated.id,
            version: newVersion,
            snapshotJson: costing as unknown as Prisma.InputJsonValue,
            totalCostPaise: costing.totalRecipeCostPaise,
            costPerServingPaise: costing.costPerServingPaise,
            changedByMembershipId: actorMembershipId || null,
            reason: dto.changeReason?.trim() || 'Recipe ingredients or yield updated',
          },
        });
      }

      return this.formatRecipeDto(updated, costing);
    });
  }

  async listRecipes(tenantId: string, outletId: string, query?: RecipeQueryDto) {
    return this.executeTx(tenantId, async (tx: any) => {
      const where: Prisma.RecipeWhereInput = {
        tenantId,
        ...(query?.isSubRecipe !== undefined ? { isSubRecipe: query.isSubRecipe } : {}),
        ...(query?.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query?.categoryId ? { menuItem: { categoryId: query.categoryId } } : {}),
        ...(query?.search
          ? {
              OR: [
                { name: { contains: query.search.trim(), mode: 'insensitive' } },
                { menuItem: { name: { contains: query.search.trim(), mode: 'insensitive' } } },
              ],
            }
          : {}),
      };

      const recipes = await tx.recipe.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        take: query?.limit ?? 100,
        skip: query?.offset ?? 0,
        include: {
          items: {
            include: {
              inventoryItem: true,
              subRecipe: { include: { items: { include: { inventoryItem: true } } } },
            },
          },
          menuItem: { include: { category: true } },
        },
      });

      const summaries = await Promise.all(
        recipes.map(async (r: any) => {
          const costing = await this.computeRecipeCostingTx(tx, r, outletId);
          return {
            id: r.id,
            tenantId: r.tenantId,
            outletId: r.outletId,
            menuItemId: r.menuItemId,
            menuItemName: r.menuItem?.name || null,
            categoryName: r.menuItem?.category?.name || null,
            name: r.name,
            yieldServings: Number(r.yieldServings),
            servingSize: r.servingSize,
            version: r.version,
            isActive: r.isActive,
            isSubRecipe: r.isSubRecipe,
            ingredientCount: r.items.length,
            costPerServingPaise: costing.costPerServingPaise,
            sellingPricePaise: costing.sellingPricePaise,
            grossProfitPaise: costing.grossProfitPaise,
            foodCostPercentage: costing.foodCostPercentage,
            grossMarginPercentage: costing.grossMarginPercentage,
            costHealthTier: getFoodCostHealthTier(costing.foodCostPercentage),
            updatedAt: r.updatedAt.toISOString(),
          };
        }),
      );

      if (query?.filter === 'low_margin') {
        return summaries.filter(
          (s: any) => s.grossMarginPercentage < 65 || s.foodCostPercentage > 35,
        );
      }
      if (query?.filter === 'high_cost') {
        return summaries.filter((s: any) => s.foodCostPercentage > 35);
      }

      return summaries;
    });
  }

  async getRecipeHistory(tenantId: string, recipeId: string) {
    return this.executeTx(tenantId, async (tx: any) => {
      const histories = await tx.recipeHistory.findMany({
        where: { tenantId, recipeId },
        orderBy: { version: 'desc' },
        include: {
          changedByMembership: {
            include: { user: { select: { name: true } } },
          },
        },
      });

      return histories.map((h: any) => ({
        id: h.id,
        tenantId: h.tenantId,
        recipeId: h.recipeId,
        version: h.version,
        snapshotJson: h.snapshotJson,
        totalCostPaise: h.totalCostPaise,
        costPerServingPaise: h.costPerServingPaise,
        changedByName: h.changedByMembership?.user?.name || null,
        reason: h.reason,
        createdAt: h.createdAt.toISOString(),
      }));
    });
  }

  async deleteRecipe(tenantId: string, id: string) {
    return this.executeTx(tenantId, async (tx: any) => {
      const recipe = await tx.recipe.findFirst({
        where: { id, tenantId },
        include: { parentRecipeItems: true },
      });

      if (!recipe) {
        throw new NotFoundException({
          code: ErrorCode.RECIPE_NOT_FOUND,
          message: 'Recipe not found.',
        });
      }

      if (recipe.parentRecipeItems.length > 0) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message:
            'Cannot delete recipe because it is currently used as a sub-recipe in other active recipes.',
        });
      }

      await tx.recipe.delete({ where: { id } });
      return { ok: true, deletedId: id };
    });
  }

  // ==========================================================================
  // INVENTORY INTEGRATION: ORDER CONSUMPTION & REVERSAL WORKFLOW
  // ==========================================================================

  async previewOrderConsumption(tenantId: string, outletId: string, orderId: string) {
    return this.executeTx(tenantId, async (tx: any) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId, outletId },
        include: {
          items: {
            include: {
              menuItem: {
                include: {
                  recipe: {
                    include: {
                      items: {
                        include: {
                          inventoryItem: true,
                          subRecipe: { include: { items: { include: { inventoryItem: true } } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          stockDeduction: true,
        },
      });

      if (!order) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Order not found in this outlet.',
        });
      }

      const isAlreadyDeducted = order.stockDeduction?.status === StockDeductionStatus.DEDUCTED;

      // Aggregate required ingredients across all active order items
      const ingredientMap = new Map<
        string,
        {
          name: string;
          sku: string | null;
          unit: InventoryUnit;
          requiredQuantity: number;
          unitCostPaise: number;
        }
      >();

      for (const item of order.items) {
        if (item.status === 'CANCELLED') continue;
        const recipe = item.menuItem?.recipe;
        if (!recipe || !recipe.isActive) continue;

        const portionRatio = Number(item.quantity) / (Number(recipe.yieldServings) || 1.0);

        for (const line of recipe.items) {
          if (line.inventoryItemId && line.inventoryItem) {
            const rawQty = Number(line.quantity) * (1 + Number(line.wastePercentage) / 100);
            const conversion = convertInventoryUnit(
              rawQty * portionRatio,
              line.unit as InventoryUnit,
              line.inventoryItem.unit as InventoryUnit,
              Number(line.inventoryItem.conversionFactor),
            );
            const baseQty = conversion.success
              ? conversion.convertedQuantity
              : rawQty * portionRatio;

            const existing = ingredientMap.get(line.inventoryItemId);
            if (existing) {
              existing.requiredQuantity += baseQty;
            } else {
              ingredientMap.set(line.inventoryItemId, {
                name: line.inventoryItem.name,
                sku: line.inventoryItem.sku,
                unit: line.inventoryItem.unit as InventoryUnit,
                requiredQuantity: baseQty,
                unitCostPaise: line.inventoryItem.defaultCostPaise,
              });
            }
          }
        }
      }

      // Check current outlet stock for each ingredient
      let totalCostPaise = 0;
      let canDeduct = true;
      const previewItems = [];

      for (const [inventoryItemId, entry] of ingredientMap.entries()) {
        const outletStock = await tx.outletStock.findUnique({
          where: { outletId_inventoryItemId: { outletId, inventoryItemId } },
        });

        const currentStock = outletStock ? Number(outletStock.currentQuantity) : 0;
        const unitCost = outletStock ? outletStock.avgCostPaise : entry.unitCostPaise;
        const lineTotalCost = Math.round(entry.requiredQuantity * unitCost);
        totalCostPaise += lineTotalCost;

        const isSufficient = currentStock >= entry.requiredQuantity;
        if (!isSufficient) {
          canDeduct = false;
        }

        previewItems.push({
          inventoryItemId,
          itemName: entry.name,
          sku: entry.sku,
          unit: entry.unit,
          requiredQuantity: Math.round(entry.requiredQuantity * 1000) / 1000,
          currentStock,
          stockAfterDeduction: Math.round((currentStock - entry.requiredQuantity) * 1000) / 1000,
          unitCostPaise: unitCost,
          totalCostPaise: lineTotalCost,
          isSufficientStock: isSufficient,
        });
      }

      return {
        orderId: order.id,
        kotNumber: order.kotNumber,
        roundNumber: order.roundNumber,
        orderSource: order.source,
        status: order.kitchenStatus,
        isAlreadyDeducted,
        canDeduct,
        totalCostPaise,
        items: previewItems,
      };
    });
  }

  async deductOrderStock(
    tenantId: string,
    outletId: string,
    orderId: string,
    actorMembershipId?: string,
  ) {
    return this.executeTx(tenantId, async (tx: any) => {
      // 1. Idempotency Check: prevent duplicate stock deduction
      const existingDeduction = await tx.orderStockDeduction.findUnique({
        where: { orderId },
      });

      if (existingDeduction && existingDeduction.status === StockDeductionStatus.DEDUCTED) {
        throw new ConflictException({
          code: ErrorCode.ORDER_ALREADY_DEDUCTED,
          message: 'Stock has already been deducted for this order.',
        });
      }

      const preview = await this.previewOrderConsumption(tenantId, outletId, orderId);

      if (preview.items.length === 0) {
        return {
          orderId,
          itemCount: 0,
          totalCostPaise: 0,
          message: 'No recipe items linked to this order. No inventory deducted.',
        };
      }

      const deductedItemsSummary: any[] = [];
      const now = new Date();

      // 2. Atomic stock deductions & immutable stock movements
      for (const item of preview.items) {
        const outletStock = await tx.outletStock.findUnique({
          where: { outletId_inventoryItemId: { outletId, inventoryItemId: item.inventoryItemId } },
        });

        const beforeQty = outletStock ? Number(outletStock.currentQuantity) : 0;
        const afterQty = beforeQty - item.requiredQuantity;

        await tx.outletStock.update({
          where: { id: outletStock!.id },
          data: { currentQuantity: afterQty },
        });

        const movement = await tx.stockMovement.create({
          data: {
            tenantId,
            outletId,
            inventoryItemId: item.inventoryItemId,
            movementType: StockMovementType.CONSUMPTION,
            quantityDelta: -item.requiredQuantity,
            quantityBefore: beforeQty,
            quantityAfter: afterQty,
            unitCostPaise: item.unitCostPaise,
            totalCostPaise: -item.totalCostPaise,
            reason: `Order KOT #${preview.kotNumber} recipe consumption`,
            referenceNumber: orderId,
            recordedByMembershipId: actorMembershipId || null,
          },
        });

        deductedItemsSummary.push({
          inventoryItemId: item.inventoryItemId,
          itemName: item.itemName,
          quantity: item.requiredQuantity,
          unit: item.unit,
          unitCostPaise: item.unitCostPaise,
          totalCostPaise: item.totalCostPaise,
          stockMovementId: movement.id,
        });
      }

      // 3. Upsert OrderStockDeduction record
      const deductionRecord = await tx.orderStockDeduction.upsert({
        where: { orderId },
        create: {
          tenantId,
          outletId,
          orderId,
          status: StockDeductionStatus.DEDUCTED,
          totalCostPaise: preview.totalCostPaise,
          itemsJson: deductedItemsSummary as unknown as Prisma.InputJsonValue,
          deductedByMembershipId: actorMembershipId || null,
          deductedAt: now,
        },
        update: {
          status: StockDeductionStatus.DEDUCTED,
          totalCostPaise: preview.totalCostPaise,
          itemsJson: deductedItemsSummary as unknown as Prisma.InputJsonValue,
          deductedByMembershipId: actorMembershipId || null,
          deductedAt: now,
          reversedAt: null,
          reversedByMembershipId: null,
          reversalReason: null,
        },
      });

      return {
        id: deductionRecord.id,
        orderId,
        kotNumber: preview.kotNumber,
        status: deductionRecord.status,
        itemCount: deductedItemsSummary.length,
        totalCostPaise: preview.totalCostPaise,
        deductedAt: deductionRecord.deductedAt.toISOString(),
      };
    });
  }

  async reverseOrderStockDeduction(
    tenantId: string,
    outletId: string,
    orderId: string,
    reason: string,
    actorMembershipId?: string,
  ) {
    return this.executeTx(tenantId, async (tx: any) => {
      const deduction = await tx.orderStockDeduction.findUnique({
        where: { orderId },
        include: { order: true },
      });

      if (!deduction || deduction.status !== StockDeductionStatus.DEDUCTED) {
        throw new BadRequestException({
          code: ErrorCode.NO_DEDUCTION_TO_REVERSE,
          message: 'No active stock deduction found to reverse for this order.',
        });
      }

      const items = (deduction.itemsJson as any[]) || [];
      const now = new Date();

      // Reverse each deducted line back into inventory
      for (const line of items) {
        const outletStock = await tx.outletStock.findUnique({
          where: { outletId_inventoryItemId: { outletId, inventoryItemId: line.inventoryItemId } },
        });

        if (outletStock) {
          const beforeQty = Number(outletStock.currentQuantity);
          const afterQty = beforeQty + Number(line.quantity);

          await tx.outletStock.update({
            where: { id: outletStock.id },
            data: { currentQuantity: afterQty },
          });

          await tx.stockMovement.create({
            data: {
              tenantId,
              outletId,
              inventoryItemId: line.inventoryItemId,
              movementType: StockMovementType.ADDITION,
              quantityDelta: Number(line.quantity),
              quantityBefore: beforeQty,
              quantityAfter: afterQty,
              unitCostPaise: line.unitCostPaise,
              totalCostPaise: line.totalCostPaise,
              reason: `Order #${deduction.order?.orderNumber || orderId} cancellation reversal: ${reason}`,
              referenceNumber: orderId,
              recordedByMembershipId: actorMembershipId || null,
            },
          });
        }
      }

      const updatedDeduction = await tx.orderStockDeduction.update({
        where: { id: deduction.id },
        data: {
          status: StockDeductionStatus.REVERSED,
          reversedAt: now,
          reversedByMembershipId: actorMembershipId || null,
          reversalReason: reason.trim(),
        },
      });

      return {
        id: updatedDeduction.id,
        orderId,
        status: updatedDeduction.status,
        reversedAt: updatedDeduction.reversedAt?.toISOString(),
        reversalReason: updatedDeduction.reversalReason,
        restoredItemCount: items.length,
      };
    });
  }

  // ==========================================================================
  // DASHBOARD & ANALYTICS OVERVIEW
  // ==========================================================================

  async getDashboardOverview(tenantId: string, outletId: string) {
    return this.executeTx(tenantId, async (tx: any) => {
      const [allRecipes, totalMenuItems] = await Promise.all([
        tx.recipe.findMany({
          where: { tenantId, outletId },
          include: {
            items: {
              include: {
                inventoryItem: true,
                subRecipe: { include: { items: { include: { inventoryItem: true } } } },
              },
            },
            menuItem: { include: { category: true } },
          },
        }),
        tx.menuItem.count({ where: { tenantId, outletId, isActive: true } }),
      ]);

      const summaries = await Promise.all(
        allRecipes.map(async (r: any) => {
          const costing = await this.computeRecipeCostingTx(tx, r, outletId);
          return {
            id: r.id,
            tenantId: r.tenantId,
            outletId: r.outletId,
            menuItemId: r.menuItemId,
            menuItemName: r.menuItem?.name || null,
            categoryName: r.menuItem?.category?.name || null,
            name: r.name,
            yieldServings: Number(r.yieldServings),
            servingSize: r.servingSize,
            version: r.version,
            isActive: r.isActive,
            isSubRecipe: r.isSubRecipe,
            ingredientCount: r.items.length,
            costPerServingPaise: costing.costPerServingPaise,
            sellingPricePaise: costing.sellingPricePaise,
            grossProfitPaise: costing.grossProfitPaise,
            foodCostPercentage: costing.foodCostPercentage,
            grossMarginPercentage: costing.grossMarginPercentage,
            costHealthTier: getFoodCostHealthTier(costing.foodCostPercentage),
            updatedAt: r.updatedAt.toISOString(),
          };
        }),
      );

      const activeMainRecipes = summaries.filter((s: any) => !s.isSubRecipe && s.isActive);
      const totalRecipes = activeMainRecipes.length;
      const totalSubRecipes = summaries.filter((s: any) => s.isSubRecipe).length;

      const avgFoodCostPct =
        totalRecipes > 0
          ? Math.round(
              (activeMainRecipes.reduce((sum: number, r: any) => sum + r.foodCostPercentage, 0) /
                totalRecipes) *
                100,
            ) / 100
          : 0;

      const menuRecipeCoveragePercentage =
        totalMenuItems > 0 ? Math.round((totalRecipes / totalMenuItems) * 10000) / 100 : 0;

      // Highest cost dishes (by food cost %)
      const highestCostRecipes = [...activeMainRecipes]
        .sort((a, b) => b.foodCostPercentage - a.foodCostPercentage)
        .slice(0, 5);

      // Low margin dishes (< 65% gross margin)
      const lowMarginRecipes = [...activeMainRecipes]
        .filter((r) => r.grossMarginPercentage < 65)
        .sort((a, b) => a.grossMarginPercentage - b.grossMarginPercentage)
        .slice(0, 5);

      return {
        totalRecipes,
        totalMenuItems,
        menuRecipeCoveragePercentage,
        averageFoodCostPercentage: avgFoodCostPct,
        totalSubRecipes,
        highestCostRecipes,
        lowMarginRecipes,
        recentCostChanges: [],
      };
    });
  }

  // ==========================================================================
  // HELPER CALCULATIONS
  // ==========================================================================

  private async computeRecipeCostingTx(tx: any, recipe: any, outletId: string) {
    const ingredientInputs: any[] = [];
    const items = recipe.items || [];

    for (const item of items) {
      if (item.inventoryItemId && item.inventoryItem) {
        const outletStock = await tx.outletStock.findUnique({
          where: { outletId_inventoryItemId: { outletId, inventoryItemId: item.inventoryItemId } },
        });

        const unitCostPaise = outletStock
          ? outletStock.avgCostPaise
          : item.inventoryItem.defaultCostPaise;

        ingredientInputs.push({
          id: item.id,
          inventoryItemId: item.inventoryItemId,
          subRecipeId: null,
          name: item.inventoryItem.name,
          sku: item.inventoryItem.sku,
          quantity: Number(item.quantity),
          unit: item.unit as InventoryUnit,
          itemBaseUnit: item.inventoryItem.unit as InventoryUnit,
          itemConversionFactor: Number(item.inventoryItem.conversionFactor),
          unitCostPaise,
          wastePercentage: Number(item.wastePercentage),
          sortOrder: item.sortOrder,
        });
      } else if (item.subRecipeId && item.subRecipe) {
        // Compute sub-recipe unit cost recursively
        const subCosting = await this.computeRecipeCostingTx(tx, item.subRecipe, outletId);
        const subYield = Number(item.subRecipe.yieldServings) || 1.0;
        const subUnitCostPaise = Math.round(subCosting.totalRecipeCostPaise / subYield);

        ingredientInputs.push({
          id: item.id,
          inventoryItemId: null,
          subRecipeId: item.subRecipeId,
          name: item.subRecipe.name || 'Sub Recipe',
          sku: 'SUB-RECIPE',
          quantity: Number(item.quantity),
          unit: item.unit as InventoryUnit,
          itemBaseUnit: item.unit as InventoryUnit,
          itemConversionFactor: 1.0,
          unitCostPaise: subUnitCostPaise,
          wastePercentage: Number(item.wastePercentage),
          sortOrder: item.sortOrder,
        });
      }
    }

    const sellingPricePaise = recipe.menuItem?.basePricePaise ?? 0;
    return calculateRecipeFoodCost({
      yieldServings: Number(recipe.yieldServings),
      sellingPricePaise,
      ingredients: ingredientInputs,
    });
  }

  private formatRecipeDto(recipe: any, costing: any) {
    return {
      id: recipe.id,
      tenantId: recipe.tenantId,
      outletId: recipe.outletId,
      menuItemId: recipe.menuItemId,
      menuItemName: recipe.menuItem?.name || null,
      categoryName: recipe.menuItem?.category?.name || null,
      name: recipe.name,
      description: recipe.description,
      servingSize: recipe.servingSize,
      yieldServings: Number(recipe.yieldServings),
      prepInstructions: recipe.prepInstructions,
      version: recipe.version,
      isActive: recipe.isActive,
      isSubRecipe: recipe.isSubRecipe,
      totalRecipeCostPaise: costing.totalRecipeCostPaise,
      costPerServingPaise: costing.costPerServingPaise,
      sellingPricePaise: costing.sellingPricePaise,
      grossProfitPaise: costing.grossProfitPaise,
      foodCostPercentage: costing.foodCostPercentage,
      grossMarginPercentage: costing.grossMarginPercentage,
      costHealthTier: getFoodCostHealthTier(costing.foodCostPercentage),
      items: costing.ingredients.map((ing: any, idx: number) => ({
        id: ing.id || `line-${idx}`,
        recipeId: recipe.id,
        inventoryItemId: ing.inventoryItemId,
        inventoryItemName: ing.name,
        inventoryItemSku: ing.sku,
        subRecipeId: ing.subRecipeId,
        subRecipeName: ing.subRecipeId ? ing.name : null,
        quantity: ing.quantity,
        unit: ing.unit,
        baseQuantity: ing.baseQuantity,
        baseUnit: ing.baseUnit,
        wastePercentage: ing.wastePercentage,
        effectiveBaseQuantity: ing.effectiveBaseQuantity,
        unitCostPaise: ing.unitCostPaise,
        lineCostPaise: ing.lineCostPaise,
        costContributionPercentage: ing.costContributionPercentage,
        sortOrder: idx,
      })),
      createdAt: recipe.createdAt.toISOString(),
      updatedAt: recipe.updatedAt.toISOString(),
    };
  }
}
