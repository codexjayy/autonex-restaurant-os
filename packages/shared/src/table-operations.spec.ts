import assert from 'node:assert/strict';
import test from 'node:test';
import { TableStatus } from './enums';
import {
  formatDailyToken,
  validateTableMergeEligibility,
  validateTableTransferEligibility,
} from './table-operations';

test('formatDailyToken formats sequential tokens with zero-padding', () => {
  assert.equal(formatDailyToken(1), '#001');
  assert.equal(formatDailyToken(42), '#042');
  assert.equal(formatDailyToken(105), '#105');
  assert.equal(formatDailyToken(0), '#000');
  assert.equal(formatDailyToken(-5), '#000');
});

test('validateTableTransferEligibility enforces table status and active checks', () => {
  const table1 = { id: 't1', tableNumber: 'T1', status: TableStatus.OCCUPIED, isActive: true };
  const table2 = { id: 't2', tableNumber: 'T2', status: TableStatus.AVAILABLE, isActive: true };
  const tableOccupied = {
    id: 't3',
    tableNumber: 'T3',
    status: TableStatus.OCCUPIED,
    isActive: true,
  };
  const tableInactive = {
    id: 't4',
    tableNumber: 'T4',
    status: TableStatus.AVAILABLE,
    isActive: false,
  };

  // Valid transfer
  const res1 = validateTableTransferEligibility({ fromTable: table1, toTable: table2 });
  assert.equal(res1.eligible, true);

  // Same table rejected
  const resSame = validateTableTransferEligibility({ fromTable: table1, toTable: table1 });
  assert.equal(resSame.eligible, false);

  // Inactive target rejected
  const resInactive = validateTableTransferEligibility({
    fromTable: table1,
    toTable: tableInactive,
  });
  assert.equal(resInactive.eligible, false);

  // Occupied target rejected
  const resOccupied = validateTableTransferEligibility({
    fromTable: table1,
    toTable: tableOccupied,
  });
  assert.equal(resOccupied.eligible, false);
});

test('validateTableMergeEligibility verifies source tables and distinct target', () => {
  const t1 = { id: 't1', tableNumber: 'T1', status: TableStatus.OCCUPIED, isActive: true };
  const t2 = { id: 't2', tableNumber: 'T2', status: TableStatus.OCCUPIED, isActive: true };
  const target = { id: 't3', tableNumber: 'T3', status: TableStatus.AVAILABLE, isActive: true };

  // Valid merge
  const resValid = validateTableMergeEligibility({ sourceTables: [t1, t2], targetTable: target });
  assert.equal(resValid.eligible, true);

  // Empty source rejected
  const resEmpty = validateTableMergeEligibility({ sourceTables: [], targetTable: target });
  assert.equal(resEmpty.eligible, false);

  // Target inside source rejected
  const resSelf = validateTableMergeEligibility({
    sourceTables: [t1, target],
    targetTable: target,
  });
  assert.equal(resSelf.eligible, false);
});
