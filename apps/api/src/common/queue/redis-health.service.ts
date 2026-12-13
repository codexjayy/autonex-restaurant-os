import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface RedisStatusReport {
  enabled: boolean;
  status: 'connected' | 'disabled' | 'disconnected';
}

@Injectable()
export class RedisHealthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisHealthService.name);
  private client: Redis | null = null;
  private loggedConnectionError = false;

  constructor(private readonly configService: ConfigService) {}

  isMultiInstanceProduction(): boolean {
    const nodeEnv = String(this.configService.get<string>('NODE_ENV') ?? 'development')
      .trim()
      .toLowerCase();
    const topology = String(
      this.configService.get<string>('DEPLOYMENT_TOPOLOGY') ?? 'single-instance',
    )
      .trim()
      .toLowerCase();
    const instances = Number(this.configService.get<number>('API_INSTANCE_COUNT') ?? 1);
    return nodeEnv === 'production' && (topology === 'multi-instance' || instances > 1);
  }

  async onModuleInit(): Promise<void> {
    if (!this.isMultiInstanceProduction()) return;
    const status = await this.checkStatus();
    if (status.status !== 'connected') {
      throw new Error(
        `Multi-instance production startup aborted: shared Redis is ${status.status}.`,
      );
    }
  }

  private get isEnabled(): boolean {
    const enabled = this.configService.get<boolean>('REDIS_ENABLED');
    const skip = this.configService.get<boolean>('SKIP_REDIS_CONNECT');
    return Boolean(enabled) && !skip;
  }

  private getOrCreateClient(): Redis | null {
    if (!this.isEnabled) return null;
    if (this.client) return this.client;

    const redisUrl = this.configService.get<string>('REDIS_URL') ?? 'redis://127.0.0.1:6379';
    const isTls =
      redisUrl.toLowerCase().startsWith('rediss://') ||
      String(this.configService.get<string>('REDIS_TLS') ?? '').toLowerCase() === 'true';
    const rejectUnauthorized =
      String(
        this.configService.get<string>('REDIS_TLS_REJECT_UNAUTHORIZED') ?? 'true',
      ).toLowerCase() !== 'false';

    const client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1000,
      ...(isTls ? { tls: { rejectUnauthorized } } : {}),
      retryStrategy: (times: number) =>
        this.isMultiInstanceProduction() && times <= 10 ? Math.min(times * 250, 3_000) : null,
    });
    client.on('ready', () => {
      this.loggedConnectionError = false;
    });
    client.on('error', (err) => {
      if (!this.loggedConnectionError) {
        this.loggedConnectionError = true;
        this.logger.warn(
          `Redis health client unavailable: ${err instanceof Error ? err.message : 'unknown'}`,
        );
      }
    });
    this.client = client;
    return this.client;
  }

  private async ensureConnectedClient(): Promise<Redis | null> {
    const client = this.getOrCreateClient();
    if (!client) {
      if (this.isMultiInstanceProduction()) {
        throw new ServiceUnavailableException(
          'Shared Redis coordination is disabled in a multi-instance production deployment.',
        );
      }
      return null;
    }
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      if (client.status !== 'ready') {
        await client.ping();
      }
      return client;
    } catch {
      if (this.isMultiInstanceProduction()) {
        throw new ServiceUnavailableException(
          'Shared Redis coordination is unreachable in multi-instance production.',
        );
      }
      return null;
    }
  }

  async checkStatus(): Promise<RedisStatusReport> {
    if (!this.isEnabled) {
      return { enabled: false, status: 'disabled' };
    }
    const client = this.getOrCreateClient();
    if (!client) {
      return { enabled: false, status: 'disabled' };
    }

    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      const pong = await client.ping();
      return {
        enabled: true,
        status: pong === 'PONG' ? 'connected' : 'disconnected',
      };
    } catch {
      return { enabled: true, status: 'disconnected' };
    }
  }

  async getLockoutState(key: string): Promise<{
    handledByRedis: boolean;
    state: { count: number; lockedUntil: number } | null;
  }> {
    const client = await this.ensureConnectedClient();
    if (!client) {
      return { handledByRedis: false, state: null };
    }
    try {
      const raw = await client.get(key);
      if (!raw) return { handledByRedis: true, state: null };
      const parsed = JSON.parse(raw) as { count?: number; lockedUntil?: number };
      return {
        handledByRedis: true,
        state: {
          count: Number(parsed.count ?? 0),
          lockedUntil: Number(parsed.lockedUntil ?? 0),
        },
      };
    } catch (err) {
      if (this.isMultiInstanceProduction()) {
        throw err instanceof ServiceUnavailableException
          ? err
          : new ServiceUnavailableException('Failed to read distributed lockout state from Redis.');
      }
      return { handledByRedis: false, state: null };
    }
  }

  async setLockoutState(
    key: string,
    count: number,
    lockedUntil: number,
    ttlMs: number,
  ): Promise<boolean> {
    const client = await this.ensureConnectedClient();
    if (!client) return false;
    try {
      await client.set(
        key,
        JSON.stringify({ count, lockedUntil }),
        'PX',
        Math.max(1000, Math.ceil(ttlMs)),
      );
      return true;
    } catch (err) {
      if (this.isMultiInstanceProduction()) {
        throw err instanceof ServiceUnavailableException
          ? err
          : new ServiceUnavailableException(
              'Failed to persist distributed lockout state in Redis.',
            );
      }
      return false;
    }
  }

  async clearLockoutState(key: string): Promise<void> {
    const client = await this.ensureConnectedClient();
    if (!client) return;
    try {
      await client.del(key);
    } catch (err) {
      if (this.isMultiInstanceProduction()) {
        throw err instanceof ServiceUnavailableException
          ? err
          : new ServiceUnavailableException('Failed to clear distributed lockout state in Redis.');
      }
    }
  }

  async incrementRateCounter(
    key: string,
    ttlMs: number,
  ): Promise<{ totalHits: number; timeToExpireMs: number } | null> {
    const client = await this.ensureConnectedClient();
    if (!client) return null;
    try {
      const totalHits = await client.incr(key);
      let pttl = await client.pttl(key);
      if (pttl < 0 || totalHits === 1) {
        await client.pexpire(key, Math.max(1000, ttlMs));
        pttl = ttlMs;
      }
      return { totalHits, timeToExpireMs: Math.max(0, pttl) };
    } catch (err) {
      if (this.isMultiInstanceProduction()) {
        throw err instanceof ServiceUnavailableException
          ? err
          : new ServiceUnavailableException('Failed to increment distributed rate limit counter.');
      }
      return null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
      this.client = null;
    }
  }
}
