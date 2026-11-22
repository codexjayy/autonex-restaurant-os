import { InventoryUnit } from './enums';
import { convertInventoryUnit } from './inventory';

export interface RecipeIngredientInput {
  id?: string;
  inventoryItemId?: string | null;
  subRecipeId?: string | null;
  name: string;
  sku?: string | null;
  quantity: number;
  unit: InventoryUnit;
  itemBaseUnit?: InventoryUnit;
  itemConversionFactor?: number;
  unitCostPaise: number; // cost per itemBaseUnit in integer paise
  wastePercentage?: number; // e.g. 10.0 for 10% trim/peel/prep waste
  sortOrder?: number;
}

export interface CalculatedRecipeIngredientLine {
  id?: string;
  inventoryItemId?: string | null;
  subRecipeId?: string | null;
  name: string;
  sku?: string | null;
  quantity: number;
  unit: InventoryUnit;
  baseQuantity: number;
  baseUnit: InventoryUnit;
  wastePercentage: number;
  effectiveBaseQuantity: number;
  unitCostPaise: number;
  lineCostPaise: number;
  costContributionPercentage: number; // contribution to total recipe cost (0-100%)
}

export interface RecipeFoodCostCalculation {
  totalRecipeCostPaise: number;
  yieldServings: number;
  costPerServingPaise: number;
  sellingPricePaise: number;
  grossProfitPaise: number;
  foodCostPercentage: number; // (costPerServingPaise / sellingPricePaise) * 100
  grossMarginPercentage: number; // ((sellingPrice - costPerServing) / sellingPrice) * 100
  ingredients: CalculatedRecipeIngredientLine[];
}

/**
 * Calculates line-item cost in integer paise for a single recipe ingredient,
 * accounting for unit conversion into base units and preparation waste percentage.
 */
export function calculateIngredientLineCost(ingredient: RecipeIngredientInput): {
  baseQuantity: number;
  effectiveBaseQuantity: number;
  lineCostPaise: number;
} {
  const baseUnit = ingredient.itemBaseUnit || ingredient.unit;
  const factor = ingredient.itemConversionFactor || 1.0;
  const wastePct = Math.max(0, ingredient.wastePercentage ?? 0);

  const conversion = convertInventoryUnit(ingredient.quantity, ingredient.unit, baseUnit, factor);
  const baseQuantity = conversion.success ? conversion.convertedQuantity : ingredient.quantity;

  // Effective quantity required = baseQuantity * (1 + wastePercentage / 100), rounded to 4 decimals
  const effectiveBaseQuantity = Math.round(baseQuantity * (1 + wastePct / 100) * 10000) / 10000;
  const lineCostPaise = Math.max(0, Math.round(effectiveBaseQuantity * ingredient.unitCostPaise));

  return {
    baseQuantity,
    effectiveBaseQuantity,
    lineCostPaise,
  };
}

/**
 * Computes complete recipe food cost, gross profit, food cost %, and gross margin %
 * based on current ingredient costs and menu item selling price.
 */
export function calculateRecipeFoodCost(params: {
  yieldServings: number;
  sellingPricePaise: number;
  ingredients: RecipeIngredientInput[];
}): RecipeFoodCostCalculation {
  const yieldServings = params.yieldServings > 0 ? params.yieldServings : 1.0;
  const sellingPricePaise = Math.max(0, Math.round(params.sellingPricePaise));

  // 1. Calculate each line cost
  const rawLines = params.ingredients.map((ing) => {
    const { baseQuantity, effectiveBaseQuantity, lineCostPaise } = calculateIngredientLineCost(ing);
    return {
      id: ing.id,
      inventoryItemId: ing.inventoryItemId || null,
      subRecipeId: ing.subRecipeId || null,
      name: ing.name,
      sku: ing.sku || null,
      quantity: ing.quantity,
      unit: ing.unit,
      baseQuantity,
      baseUnit: ing.itemBaseUnit || ing.unit,
      wastePercentage: Math.max(0, ing.wastePercentage ?? 0),
      effectiveBaseQuantity,
      unitCostPaise: ing.unitCostPaise,
      lineCostPaise,
      costContributionPercentage: 0,
    };
  });

  // 2. Total recipe cost
  const totalRecipeCostPaise = rawLines.reduce((sum, line) => sum + line.lineCostPaise, 0);

  // 3. Compute cost contribution % for each ingredient
  const ingredients: CalculatedRecipeIngredientLine[] = rawLines.map((line) => ({
    ...line,
    costContributionPercentage:
      totalRecipeCostPaise > 0
        ? Math.round((line.lineCostPaise / totalRecipeCostPaise) * 10000) / 100
        : 0,
  }));

  // 4. Cost per serving
  const costPerServingPaise = Math.round(totalRecipeCostPaise / yieldServings);

  // 5. Gross profit = Selling Price - Cost per Serving (COGS)
  const grossProfitPaise = sellingPricePaise - costPerServingPaise;

  // 6. Food cost percentage & Gross margin percentage
  let foodCostPercentage = 0;
  let grossMarginPercentage = 0;

  if (sellingPricePaise > 0) {
    foodCostPercentage = Math.round((costPerServingPaise / sellingPricePaise) * 10000) / 100;
    grossMarginPercentage = Math.round((grossProfitPaise / sellingPricePaise) * 10000) / 100;
  }

  return {
    totalRecipeCostPaise,
    yieldServings,
    costPerServingPaise,
    sellingPricePaise,
    grossProfitPaise,
    foodCostPercentage,
    grossMarginPercentage,
    ingredients,
  };
}

/**
 * Categorizes a food cost percentage into standard restaurant operational health tiers.
 * Industry standard: Target 28-35% for casual / fine-dining restaurants.
 */
export function getFoodCostHealthTier(
  foodCostPercentage: number,
): 'OPTIMAL' | 'MODERATE' | 'HIGH' | 'CRITICAL' {
  if (foodCostPercentage <= 28) return 'OPTIMAL';
  if (foodCostPercentage <= 35) return 'MODERATE';
  if (foodCostPercentage <= 42) return 'HIGH';
  return 'CRITICAL';
}
