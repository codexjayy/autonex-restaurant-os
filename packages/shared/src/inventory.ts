import { InventoryUnit } from './enums';

export interface UnitConversionResult {
  success: boolean;
  convertedQuantity: number;
  error?: string;
}

/**
 * Checks whether two inventory units belong to the same dimension family.
 */
export function areUnitsCompatible(unitA: InventoryUnit, unitB: InventoryUnit): boolean {
  if (unitA === unitB) return true;

  const isWeightA = unitA === InventoryUnit.KG || unitA === InventoryUnit.GRAM;
  const isWeightB = unitB === InventoryUnit.KG || unitB === InventoryUnit.GRAM;
  if (isWeightA && isWeightB) return true;

  const isVolumeA = unitA === InventoryUnit.LITRE || unitA === InventoryUnit.ML;
  const isVolumeB = unitB === InventoryUnit.LITRE || unitB === InventoryUnit.ML;
  if (isVolumeA && isVolumeB) return true;

  const isCountA = unitA === InventoryUnit.PIECES || unitA === InventoryUnit.PACKETS;
  const isCountB = unitB === InventoryUnit.PIECES || unitB === InventoryUnit.PACKETS;
  if (isCountA && isCountB) return true;

  return false;
}

/**
 * Returns all units compatible with a given base unit.
 */
export function getCompatibleUnits(baseUnit: InventoryUnit): InventoryUnit[] {
  switch (baseUnit) {
    case InventoryUnit.KG:
    case InventoryUnit.GRAM:
      return [InventoryUnit.KG, InventoryUnit.GRAM];
    case InventoryUnit.LITRE:
    case InventoryUnit.ML:
      return [InventoryUnit.LITRE, InventoryUnit.ML];
    case InventoryUnit.PIECES:
    case InventoryUnit.PACKETS:
      return [InventoryUnit.PIECES, InventoryUnit.PACKETS];
    default:
      return [baseUnit];
  }
}

/**
 * Converts a quantity from one unit to another, using item-specific conversion factor for custom units.
 */
export function convertInventoryUnit(
  quantity: number,
  fromUnit: InventoryUnit,
  toUnit: InventoryUnit,
  itemConversionFactor: number = 1.0,
): UnitConversionResult {
  if (quantity < 0) {
    return { success: false, convertedQuantity: 0, error: 'Quantity cannot be negative' };
  }

  if (fromUnit === toUnit) {
    return { success: true, convertedQuantity: quantity };
  }

  // Weight conversions
  if (fromUnit === InventoryUnit.KG && toUnit === InventoryUnit.GRAM) {
    return { success: true, convertedQuantity: quantity * 1000 };
  }
  if (fromUnit === InventoryUnit.GRAM && toUnit === InventoryUnit.KG) {
    return { success: true, convertedQuantity: quantity / 1000 };
  }

  // Volume conversions
  if (fromUnit === InventoryUnit.LITRE && toUnit === InventoryUnit.ML) {
    return { success: true, convertedQuantity: quantity * 1000 };
  }
  if (fromUnit === InventoryUnit.ML && toUnit === InventoryUnit.LITRE) {
    return { success: true, convertedQuantity: quantity / 1000 };
  }

  // Packaging / Count conversions
  const factor = itemConversionFactor > 0 ? itemConversionFactor : 1.0;
  if (fromUnit === InventoryUnit.PACKETS && toUnit === InventoryUnit.PIECES) {
    return { success: true, convertedQuantity: quantity * factor };
  }
  if (fromUnit === InventoryUnit.PIECES && toUnit === InventoryUnit.PACKETS) {
    return { success: true, convertedQuantity: quantity / factor };
  }

  return {
    success: false,
    convertedQuantity: 0,
    error: `Incompatible unit conversion from ${fromUnit} to ${toUnit}`,
  };
}

/**
 * Calculates weighted average purchase cost in paise per base unit.
 */
export function calculateWeightedAverageCostPaise(
  currentQuantity: number,
  currentAvgCostPaise: number,
  incomingQuantity: number,
  incomingCostPaise: number,
): number {
  if (incomingQuantity <= 0) return currentAvgCostPaise;
  if (currentQuantity <= 0) return Math.max(0, Math.round(incomingCostPaise));

  const currentTotalValue = currentQuantity * currentAvgCostPaise;
  const incomingTotalValue = incomingQuantity * incomingCostPaise;
  const newTotalQuantity = currentQuantity + incomingQuantity;

  return Math.max(0, Math.round((currentTotalValue + incomingTotalValue) / newTotalQuantity));
}

/**
 * Calculates stock valuation in integer paise.
 */
export function calculateStockValuationPaise(quantity: number, avgCostPaise: number): number {
  if (quantity <= 0 || avgCostPaise <= 0) return 0;
  return Math.round(quantity * avgCostPaise);
}

