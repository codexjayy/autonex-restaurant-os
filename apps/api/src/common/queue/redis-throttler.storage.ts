import { OnModuleDestroy } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { RedisHealthService } from './redis-health.service';

/**
 * ThrottlerStorage implementation backed by Redis for multi-instance API coordination.
 * Delegates fail-closed checks to RedisHealthService.incrementRateCounter:
 * - In multi-instance production, throws 503 ServiceUnavailableException if Redis is unavailable
 *   (no silent fallback to per-process memory counters).
 * - In single-instance / dev / test when Redis is not connected, falls back to local memory storage.
 */
export class RedisThrottlerStorage implements ThrottlerStorage, OnModuleDestroy {
  private readonly fallbackMemory = new ThrottlerStorageService();

  constructor(private readonly redisHealth: RedisHealthService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const namespacedKey = `ordino:throttle:${throttlerName}:${key}`;
    const redisResult = await this.redisHealth.incrementRateCounter(namespacedKey, ttl);

    if (redisResult) {
      const timeToExpire = Math.max(0, Math.ceil(redisResult.timeToExpireMs / 1000));
      const isBlocked = redisResult.totalHits > limit;
      const timeToBlockExpire = isBlocked
        ? Math.max(timeToExpire, Math.ceil(blockDuration / 1000))
        : 0;
      return {
        totalHits: redisResult.totalHits,
        timeToExpire,
        isBlocked,
        timeToBlockExpire,
      };
    }

    return this.fallbackMemory.increment(key, ttl, limit, blockDuration, throttlerName);
  }

  onModuleDestroy(): void {
    const maybeDestroy = this.fallbackMemory as unknown as { onModuleDestroy?: () => void };
    maybeDestroy.onModuleDestroy?.();
  }
}
