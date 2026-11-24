/**
 * Offline Sync Engine & Idempotency Specification for ORDINO / AutoNex Restaurant OS
 *
 * Provides:
 * - Deterministic mutation outbox schema & types
 * - Client-generated UUIDs and idempotency key validation
 * - Conflict resolution rules (Server wins for pricing/stock, append-only for KOTs, strict duplicate prevention for payments)
 * - Exponential backoff retry calculations with jitter
 * - Queue state machine & status tracking
 */

export enum OfflineMutationType {
  CREATE_ORDER = 'CREATE_ORDER',
  FIRE_KOT = 'FIRE_KOT',
  GENERATE_BILL = 'GENERATE_BILL',
  RECORD_PAYMENT = 'RECORD_PAYMENT',
  CANCEL_KOT_ITEM = 'CANCEL_KOT_ITEM',
  TRANSFER_TABLE = 'TRANSFER_TABLE',
  MERGE_TABLES = 'MERGE_TABLES',
  DRAWER_TRANSACTION = 'DRAWER_TRANSACTION',
}

export enum MutationSyncStatus {
  PENDING = 'PENDING',
  SYNCING = 'SYNCING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CONFLICT = 'CONFLICT',
}

export enum ConflictResolutionStrategy {
  SERVER_WINS = 'SERVER_WINS',
  APPEND_ONLY = 'APPEND_ONLY',
  LAST_WRITER_WINS = 'LAST_WRITER_WINS',
  IDEMPOTENT_STRICT = 'IDEMPOTENT_STRICT',
}

export type SyncConnectionState = 'ONLINE' | 'OFFLINE' | 'SYNCING' | 'CONFLICT_DETECTED';

export interface OfflineMutation<T = Record<string, unknown>> {
  id: string; // Client UUID
  tenantId?: string;
  outletId: string;
  type: OfflineMutationType;
  payload: T;
  idempotencyKey: string;
  clientTimestamp: string;
  status: MutationSyncStatus;
  retryCount: number;
  lastError?: string;
  serverAck?: Record<string, unknown>;
}

export interface SyncBatchRequest {
  outletId: string;
  mutations: OfflineMutation[];
}

export interface MutationExecutionResult {
  mutationId: string;
  idempotencyKey: string;
  status: 'SUCCESS' | 'CONFLICT' | 'FAILED';
  error?: string;
  data?: Record<string, unknown>;
}

export interface SyncBatchResponse {
  successCount: number;
  failureCount: number;
  conflictCount: number;
  results: MutationExecutionResult[];
}

/**
 * Validate that an idempotency key conforms to UUIDv4 or standard prefixed format
 */
export function validateIdempotencyKey(key: string | null | undefined): boolean {
  if (!key || typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (trimmed.length < 16 || trimmed.length > 128) return false;
  // Match UUID v4 or alphanumeric prefix with timestamp/uuid
  const regex = /^[a-zA-Z0-9_\-:.]{16,128}$/;
  return regex.test(trimmed);
}

/**
 * Generate a client idempotency key with high randomness and timestamp
 */
export function generateClientMutationId(prefix = 'mut'): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).substring(2, 10);
  const rand2 = Math.random().toString(36).substring(2, 10);
  return `${prefix}_${ts}_${rand}${rand2}`;
}

/**
 * Calculate exponential backoff duration in milliseconds with jitter
 */
export function calculateBackoffMs(
  retryCount: number,
  baseMs = 1000,
  maxMs = 30000,
  enableJitter = true,
): number {
  const safeCount = Math.max(0, Math.min(10, retryCount));
  const rawBackoff = Math.min(maxMs, baseMs * Math.pow(2, safeCount));
  if (!enableJitter) {
    return rawBackoff;
  }
  // Apply full jitter: random value between baseMs and rawBackoff
  const jitterRange = rawBackoff - baseMs;
  const jittered = baseMs + Math.floor(Math.random() * (jitterRange + 1));
  return Math.min(maxMs, jittered);
}

/**
 * Determine strategy based on mutation type
 */
export function getStrategyForMutationType(type: OfflineMutationType): ConflictResolutionStrategy {
  switch (type) {
    case OfflineMutationType.CREATE_ORDER:
    case OfflineMutationType.FIRE_KOT:
      // Orders and KOTs are additive; never delete existing rounds
      return ConflictResolutionStrategy.APPEND_ONLY;

    case OfflineMutationType.GENERATE_BILL:
    case OfflineMutationType.RECORD_PAYMENT:
      // Payments and bills must be strictly idempotent to avoid duplicate ledger entries
      return ConflictResolutionStrategy.IDEMPOTENT_STRICT;

    case OfflineMutationType.CANCEL_KOT_ITEM:
    case OfflineMutationType.TRANSFER_TABLE:
    case OfflineMutationType.MERGE_TABLES:
      // Inventory, station status and table availability rely on server authoritative state
      return ConflictResolutionStrategy.SERVER_WINS;

    case OfflineMutationType.DRAWER_TRANSACTION:
      return ConflictResolutionStrategy.IDEMPOTENT_STRICT;

    default:
      return ConflictResolutionStrategy.SERVER_WINS;
  }
}

export interface ConflictResolutionOutcome {
  action: 'APPLY' | 'SKIP_ALREADY_PROCESSED' | 'REJECT_CONFLICT' | 'MERGE_APPEND';
  reason: string;
  resolvedPayload?: Record<string, unknown>;
}

/**
 * Evaluate deterministic conflict resolution between client offline mutation and server state
 */
export function resolveConflictDecision(
  mutation: OfflineMutation,
  serverRecord: Record<string, unknown> | null,
): ConflictResolutionOutcome {
  const strategy = getStrategyForMutationType(mutation.type);

  // If server has never seen this or entity doesn't exist yet, apply cleanly
  if (!serverRecord) {
    return {
      action: 'APPLY',
      reason: 'No prior server record found for target entity.',
    };
  }

  // Check if idempotency key was already processed on server
  if (serverRecord.idempotencyKey === mutation.idempotencyKey) {
    return {
      action: 'SKIP_ALREADY_PROCESSED',
      reason: 'Mutation idempotency key already committed on server.',
      resolvedPayload: serverRecord,
    };
  }

  switch (strategy) {
    case ConflictResolutionStrategy.APPEND_ONLY: {
      // For orders / KOTs, new items are appended as a distinct round or line items
      return {
        action: 'MERGE_APPEND',
        reason: 'Appended as additive round or line item under existing entity.',
      };
    }

    case ConflictResolutionStrategy.IDEMPOTENT_STRICT: {
      // If a payment or bill was already settled under a different transaction, reject conflict
      if (serverRecord.status === 'PAID' || serverRecord.status === 'SETTLED') {
        return {
          action: 'REJECT_CONFLICT',
          reason: 'Entity has already been settled or closed by another terminal.',
        };
      }
      return {
        action: 'APPLY',
        reason: 'Payment or bill mutation accepted within active session.',
      };
    }

    case ConflictResolutionStrategy.SERVER_WINS: {
      // If table is already OCCUPIED by another active session or items are unavailable
      if (
        serverRecord.status === 'OCCUPIED' &&
        mutation.type === OfflineMutationType.TRANSFER_TABLE
      ) {
        return {
          action: 'REJECT_CONFLICT',
          reason: 'Destination table is already occupied on server.',
        };
      }
      return {
        action: 'APPLY',
        reason: 'Server state compatible with mutation.',
      };
    }

    default:
      return {
        action: 'REJECT_CONFLICT',
        reason: 'Unknown conflict strategy.',
      };
  }
}
