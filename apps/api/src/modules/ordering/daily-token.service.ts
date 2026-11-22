import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { formatDailyToken } from '@autonex/shared';

@Injectable()
export class DailyTokenService {
  private readonly logger = new Logger(DailyTokenService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves the current date string (YYYY-MM-DD) in the specified or outlet's timezone.
   */
  resolveOutletDateString(timezone = 'Asia/Kolkata', now = new Date()): string {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return formatter.format(now);
    } catch {
      return now.toISOString().slice(0, 10);
    }
  }

  /**
   * Generates the next sequential daily token for the given outlet.
   * Atomically increments the daily sequence and resets at midnight.
   */
  async getNextDailyToken(
    tenantId: string,
    outletId: string,
    prismaTx?: any,
  ): Promise<{
    tokenNumber: number;
    sequenceDate: string;
    formattedToken: string;
  }> {
    const db = prismaTx ?? this.prisma;

    // Fetch outlet timezone
    const outlet = await db.outlet.findFirst({
      where: { id: outletId, tenantId },
      select: { timezone: true },
    });
    const timezone = outlet?.timezone ?? 'Asia/Kolkata';
    const sequenceDate = this.resolveOutletDateString(timezone);

    const sequence = await db.dailyTokenSequence.upsert({
      where: {
        tenantId_outletId_sequenceDate: {
          tenantId,
          outletId,
          sequenceDate,
        },
      },
      create: {
        tenantId,
        outletId,
        sequenceDate,
        lastTokenNumber: 1,
      },
      update: {
        lastTokenNumber: { increment: 1 },
      },
    });

    const tokenNumber = sequence.lastTokenNumber;
    const formattedToken = formatDailyToken(tokenNumber);

    this.logger.log(
      `Assigned daily token ${formattedToken} for outlet ${outletId} on ${sequenceDate}`,
    );

    return { tokenNumber, sequenceDate, formattedToken };
  }
}
