import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { InventoryUnit } from './enums';
import {
  calculateIngredientLineCost,
  calculateRecipeFoodCost,
  getFoodCostHealthTier,
  RecipeIngredientInput,
} from './recipe-costing';

describe('Recipe Food Costing Mathematical Foundation', () => {
  it('1. Accurately calculates ingredient line cost with unit conversion (KG to GRAM)', () => {
    const ingredient: RecipeIngredientInput = {
      name: 'Paneer (Cottage Cheese)',
      quantity: 0.25, // 0.25 kg
      unit: InventoryUnit.KG,
      itemBaseUnit: InventoryUnit.GRAM,
      unitCostPaise: 40, // 40 paise per gram = ₹400/kg
      wastePercentage: 0,
    };

    const { baseQuantity, effectiveBaseQuantity, lineCostPaise } =
      calculateIngredientLineCost(ingredient);
    assert.equal(baseQuantity, 250);
    assert.equal(effectiveBaseQuantity, 250);
    assert.equal(lineCostPaise, 10000); // 250 * 40 = 10,000 paise (₹100.00)
  });

  it('2. Accounts for preparation waste percentage (e.g. 10% peeling/trim waste on onions)', () => {
    const ingredient: RecipeIngredientInput = {
      name: 'Red Onions',
      quantity: 200, // 200 grams
      unit: InventoryUnit.GRAM,
      itemBaseUnit: InventoryUnit.GRAM,
      unitCostPaise: 5, // 5 paise per gram = ₹50/kg
      wastePercentage: 10, // 10% waste -> needs 220 grams gross raw material
    };

    const { baseQuantity, effectiveBaseQuantity, lineCostPaise } =
      calculateIngredientLineCost(ingredient);
    assert.equal(baseQuantity, 200);
    assert.equal(effectiveBaseQuantity, 220); // 200 * 1.10
    assert.equal(lineCostPaise, 1100); // 220 * 5 = 1,100 paise (₹11.00)
  });

  it('3. Accurately calculates full recipe cost, serving cost, gross profit and margins', () => {
    const ingredients: RecipeIngredientInput[] = [
      {
        name: 'Paneer',
        quantity: 200,
        unit: InventoryUnit.GRAM,
        itemBaseUnit: InventoryUnit.GRAM,
        unitCostPaise: 40, // 8,000 paise (₹80)
        wastePercentage: 0,
      },
      {
        name: 'Butter & Cream',
        quantity: 50,
        unit: InventoryUnit.GRAM,
        itemBaseUnit: InventoryUnit.GRAM,
        unitCostPaise: 60, // 3,000 paise (₹30)
        wastePercentage: 0,
      },
      {
        name: 'Tomato Gravy Base',
        quantity: 150,
        unit: InventoryUnit.GRAM,
        itemBaseUnit: InventoryUnit.GRAM,
        unitCostPaise: 10, // 1,500 paise (₹15)
        wastePercentage: 0,
      },
    ];

    const result = calculateRecipeFoodCost({
      yieldServings: 1.0,
      sellingPricePaise: 38000, // ₹380.00 menu price
      ingredients,
    });

    assert.equal(result.totalRecipeCostPaise, 12500); // 8000 + 3000 + 1500 = ₹125.00
    assert.equal(result.costPerServingPaise, 12500);
    assert.equal(result.sellingPricePaise, 38000);
    assert.equal(result.grossProfitPaise, 25500); // ₹380 - ₹125 = ₹255.00
    // Food cost % = 12500 / 38000 = 32.89%
    assert.equal(result.foodCostPercentage, 32.89);
    // Gross margin % = 25500 / 38000 = 67.11%
    assert.equal(result.grossMarginPercentage, 67.11);
    assert.equal(result.ingredients.length, 3);
    assert.equal(result.ingredients[0]?.costContributionPercentage, 64); // 8000 / 12500 = 64%
  });

  it('4. Handles multi-serving yield (e.g. 4-portion batch recipe)', () => {
    const ingredients: RecipeIngredientInput[] = [
      {
        name: 'Chicken Raw',
        quantity: 1,
        unit: InventoryUnit.KG,
        itemBaseUnit: InventoryUnit.GRAM,
        unitCostPaise: 25, // ₹250/kg -> 25,000 paise
        wastePercentage: 0,
      },
      {
        name: 'Biryani Spices & Rice',
        quantity: 1,
        unit: InventoryUnit.KG,
        itemBaseUnit: InventoryUnit.GRAM,
        unitCostPaise: 15, // ₹150/kg -> 15,000 paise
        wastePercentage: 0,
      },
    ];

    const result = calculateRecipeFoodCost({
      yieldServings: 4.0, // 4 servings per batch
      sellingPricePaise: 35000, // ₹350 per serving
      ingredients,
    });

    assert.equal(result.totalRecipeCostPaise, 40000); // ₹400 batch cost
    assert.equal(result.costPerServingPaise, 10000); // ₹100 per serving
    assert.equal(result.grossProfitPaise, 25000); // ₹350 - ₹100 = ₹250 per serving
    assert.equal(result.foodCostPercentage, 28.57); // 10000 / 35000 = 28.57%
    assert.equal(result.grossMarginPercentage, 71.43);
  });

  it('5. Correctly handles edge case of zero selling price', () => {
    const result = calculateRecipeFoodCost({
      yieldServings: 1.0,
      sellingPricePaise: 0,
      ingredients: [
        {
          name: 'Complimentary Dip',
          quantity: 50,
          unit: InventoryUnit.GRAM,
          itemBaseUnit: InventoryUnit.GRAM,
          unitCostPaise: 10,
        },
      ],
    });

    assert.equal(result.totalRecipeCostPaise, 500);
    assert.equal(result.costPerServingPaise, 500);
    assert.equal(result.grossProfitPaise, -500); // Loss of cost
    assert.equal(result.foodCostPercentage, 0);
    assert.equal(result.grossMarginPercentage, 0);
  });

  it('6. Correctly maps food cost percentages to operational health tiers', () => {
    assert.equal(getFoodCostHealthTier(25), 'OPTIMAL');
    assert.equal(getFoodCostHealthTier(32), 'MODERATE');
    assert.equal(getFoodCostHealthTier(39), 'HIGH');
    assert.equal(getFoodCostHealthTier(48), 'CRITICAL');
  });
});
