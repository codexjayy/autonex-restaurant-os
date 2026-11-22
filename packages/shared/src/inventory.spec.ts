import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areUnitsCompatible,
  calculateStockValuationPaise,
  calculateWeightedAverageCostPaise,
  convertInventoryUnit,
  getCompatibleUnits,
} from './inventory';
import { InventoryUnit } from './enums';

test('areUnitsCompatible identifies compatible unit dimensions', () => {
  assert.equal(areUnitsCompatible(InventoryUnit.KG, InventoryUnit.GRAM), true);
  assert.equal(areUnitsCompatible(InventoryUnit.GRAM, InventoryUnit.KG), true);
  assert.equal(areUnitsCompatible(InventoryUnit.LITRE, InventoryUnit.ML), true);
  assert.equal(areUnitsCompatible(InventoryUnit.ML, InventoryUnit.LITRE), true);
  assert.equal(areUnitsCompatible(InventoryUnit.PIECES, InventoryUnit.PACKETS), true);
  assert.equal(areUnitsCompatible(InventoryUnit.KG, InventoryUnit.LITRE), false);
  assert.equal(areUnitsCompatible(InventoryUnit.GRAM, InventoryUnit.PIECES), false);
});

test('getCompatibleUnits returns compatible units for given base unit', () => {
  assert.deepEqual(getCompatibleUnits(InventoryUnit.KG), [InventoryUnit.KG, InventoryUnit.GRAM]);
  assert.deepEqual(getCompatibleUnits(InventoryUnit.LITRE), [
    InventoryUnit.LITRE,
    InventoryUnit.ML,
  ]);
  assert.deepEqual(getCompatibleUnits(InventoryUnit.PIECES), [
    InventoryUnit.PIECES,
    InventoryUnit.PACKETS,
  ]);
});

test('convertInventoryUnit converts weight units accurately (KG <-> GRAM)', () => {
  const toGram = convertInventoryUnit(2.5, InventoryUnit.KG, InventoryUnit.GRAM);
  assert.equal(toGram.success, true);
  assert.equal(toGram.convertedQuantity, 2500);

  const toKg = convertInventoryUnit(1500, InventoryUnit.GRAM, InventoryUnit.KG);
  assert.equal(toKg.success, true);
  assert.equal(toKg.convertedQuantity, 1.5);
});

test('convertInventoryUnit converts volume units accurately (LITRE <-> ML)', () => {
  const toMl = convertInventoryUnit(0.75, InventoryUnit.LITRE, InventoryUnit.ML);
  assert.equal(toMl.success, true);
  assert.equal(toMl.convertedQuantity, 750);

  const toLitre = convertInventoryUnit(3200, InventoryUnit.ML, InventoryUnit.LITRE);
  assert.equal(toLitre.success, true);
  assert.equal(toLitre.convertedQuantity, 3.2);
});

test('convertInventoryUnit converts packaging units using custom conversion factor', () => {
  // 1 Box / Packet = 24 Pieces
  const toPieces = convertInventoryUnit(5, InventoryUnit.PACKETS, InventoryUnit.PIECES, 24);
  assert.equal(toPieces.success, true);
  assert.equal(toPieces.convertedQuantity, 120);

  const toPackets = convertInventoryUnit(48, InventoryUnit.PIECES, InventoryUnit.PACKETS, 24);
  assert.equal(toPackets.success, true);
  assert.equal(toPackets.convertedQuantity, 2);
});

test('convertInventoryUnit rejects incompatible and negative units', () => {
  const invalid = convertInventoryUnit(10, InventoryUnit.KG, InventoryUnit.LITRE);
  assert.equal(invalid.success, false);
  assert.match(invalid.error ?? '', /Incompatible/);

  const negative = convertInventoryUnit(-5, InventoryUnit.KG, InventoryUnit.GRAM);
  assert.equal(negative.success, false);
  assert.match(negative.error ?? '', /negative/);
});

test('calculateWeightedAverageCostPaise calculates weighted cost in integer paise', () => {
  // Existing: 10 units at ₹50 (5000 paise)
  // Incoming: 10 units at ₹70 (7000 paise)
  // New avg: ₹60 (6000 paise)
  const avg = calculateWeightedAverageCostPaise(10, 5000, 10, 7000);
  assert.equal(avg, 6000);

  // Existing: 0 units, incoming: 5 units at ₹100 (10000 paise)
  const newStockAvg = calculateWeightedAverageCostPaise(0, 0, 5, 10000);
  assert.equal(newStockAvg, 10000);
});

test('calculateStockValuationPaise calculates total stock valuation in integer paise', () => {
  // 5.5 kg at ₹200 (20000 paise) per kg = 110,000 paise (₹1,100)
  const val = calculateStockValuationPaise(5.5, 20000);
  assert.equal(val, 110000);

  assert.equal(calculateStockValuationPaise(0, 5000), 0);
  assert.equal(calculateStockValuationPaise(-2, 5000), 0);
});
