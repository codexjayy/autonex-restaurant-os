import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OfflineMutationType,
  MutationSyncStatus,
  ConflictResolutionStrategy,
  validateIdempotencyKey,
  generateClientMutationId,
  calculateBackoffMs,
  getStrategyForMutationType,
  resolveConflictDecision,
  OfflineMutation,
} from './offline-sync';

test('validateIdempotencyKey validates standard UUIDs and prefixed keys', () => {
  assert.equal(validateIdempotencyKey('b8e97a31-64d8-4f81-a7b2-65239e083c21'), true);
  assert.equal(validateIdempotencyKey('ordino_mut_1732356000_abc123xyz987'), true);
  assert.equal(validateIdempotencyKey(''), false);
  assert.equal(validateIdempotencyKey('short'), false);
  assert.equal(validateIdempotencyKey(null as any), false);
  assert.equal(validateIdempotencyKey(undefined as any), false);
  assert.equal(validateIdempotencyKey('invalid space in key!'), false);
});

test('generateClientMutationId creates distinct high-entropy keys', () => {
  const k1 = generateClientMutationId('pos');
  const k2 = generateClientMutationId('pos');
  assert.ok(k1.startsWith('pos_'));
  assert.notEqual(k1, k2);
  assert.ok(validateIdempotencyKey(k1));
});

test('calculateBackoffMs implements bounded exponential backoff with and without jitter', () => {
  // Without jitter: exact exponential progression
  assert.equal(calculateBackoffMs(0, 1000, 30000, false), 1000);
  assert.equal(calculateBackoffMs(1, 1000, 30000, false), 2000);
  assert.equal(calculateBackoffMs(2, 1000, 30000, false), 4000);
  assert.equal(calculateBackoffMs(3, 1000, 30000, false), 8000);
  assert.equal(calculateBackoffMs(10, 1000, 30000, false), 30000); // capped at maxMs

  // With jitter: bounded within [baseMs, rawBackoff]
  for (let i = 0; i < 20; i++) {
    const jittered = calculateBackoffMs(2, 1000, 30000, true);
    assert.ok(jittered >= 1000);
    assert.ok(jittered <= 4000);
  }
});

test('getStrategyForMutationType maps business domain correctly', () => {
  assert.equal(
    getStrategyForMutationType(OfflineMutationType.CREATE_ORDER),
    ConflictResolutionStrategy.APPEND_ONLY,
  );
  assert.equal(
    getStrategyForMutationType(OfflineMutationType.FIRE_KOT),
    ConflictResolutionStrategy.APPEND_ONLY,
  );
  assert.equal(
    getStrategyForMutationType(OfflineMutationType.RECORD_PAYMENT),
    ConflictResolutionStrategy.IDEMPOTENT_STRICT,
  );
  assert.equal(
    getStrategyForMutationType(OfflineMutationType.GENERATE_BILL),
    ConflictResolutionStrategy.IDEMPOTENT_STRICT,
  );
  assert.equal(
    getStrategyForMutationType(OfflineMutationType.TRANSFER_TABLE),
    ConflictResolutionStrategy.SERVER_WINS,
  );
});

test('resolveConflictDecision handles idempotency and collision states cleanly', () => {
  const mutation: OfflineMutation = {
    id: 'client-uuid-1',
    outletId: 'outlet-1',
    type: OfflineMutationType.CREATE_ORDER,
    payload: { items: [{ menuItemId: 'item-1', quantity: 2 }] },
    idempotencyKey: 'idemp-order-1234567890',
    clientTimestamp: new Date().toISOString(),
    status: MutationSyncStatus.PENDING,
    retryCount: 0,
  };

  // 1. Fresh state on server
  const r1 = resolveConflictDecision(mutation, null);
  assert.equal(r1.action, 'APPLY');

  // 2. Already processed with identical idempotency key
  const r2 = resolveConflictDecision(mutation, {
    id: 'order-1',
    idempotencyKey: 'idemp-order-1234567890',
  });
  assert.equal(r2.action, 'SKIP_ALREADY_PROCESSED');

  // 3. Append-only merge for additional KOT items
  const r3 = resolveConflictDecision(mutation, {
    id: 'order-1',
    idempotencyKey: 'different-prior-key',
  });
  assert.equal(r3.action, 'MERGE_APPEND');

  // 4. Strict idempotency rejects duplicate settlement on closed session
  const paymentMutation: OfflineMutation = {
    ...mutation,
    type: OfflineMutationType.RECORD_PAYMENT,
  };
  const r4 = resolveConflictDecision(paymentMutation, { status: 'PAID' });
  assert.equal(r4.action, 'REJECT_CONFLICT');

  // 5. Server wins table transfer when destination is already occupied
  const transferMutation: OfflineMutation = {
    ...mutation,
    type: OfflineMutationType.TRANSFER_TABLE,
  };
  const r5 = resolveConflictDecision(transferMutation, { status: 'OCCUPIED' });
  assert.equal(r5.action, 'REJECT_CONFLICT');
});
