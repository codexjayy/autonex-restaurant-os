import { Controller, Get, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisHealthService } from '../../common/queue/redis-health.service';

@Controller('health')
export class HealthController {
  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly redisHealth?: RedisHealthService,
  ) {}

  private async collectDependencies() {
    let database: 'connected' | 'disconnected' | 'unknown' = 'unknown';
    if (this.prisma) {
      try {
        await this.prisma.adminClient.$queryRaw`SELECT 1`;
        database = 'connected';
      } catch {
        database = 'disconnected';
      }
    }

    const redis = this.redisHealth
      ? await this.redisHealth.checkStatus()
      : { enabled: false, status: 'disabled' as const };

    return { database, redis };
  }

  /**
   * Liveness probe: reports process liveness and dependency statuses without failing when offline.
   */
  @Public()
  @Get()
  async check() {
    const { database, redis } = await this.collectDependencies();

    return {
      status: 'ok',
      service: 'autonex-api',
      timestamp: new Date().toISOString(),
      dependencies: {
        database,
        redis: redis.status,
      },
    };
  }

  /**
   * Readiness probe: fails closed (HTTP 503) when PostgreSQL is disconnected, or when
   * multi-instance production requires Redis and Redis is unavailable.
   */
  @Public()
  @Get('ready')
  async readiness() {
    const { database, redis } = await this.collectDependencies();
    const multiInstanceProd = this.redisHealth?.isMultiInstanceProduction() ?? false;
    const dbReady = database === 'connected';
    const redisReady = !multiInstanceProd || redis.status === 'connected';

    const payload = {
      status: dbReady && redisReady ? 'ready' : 'not_ready',
      service: 'autonex-api',
      timestamp: new Date().toISOString(),
      dependencies: {
        database,
        redis: redis.status,
      },
    };

    if (!dbReady || !redisReady) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}
