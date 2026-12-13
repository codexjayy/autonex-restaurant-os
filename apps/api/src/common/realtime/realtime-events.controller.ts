import { createHash } from 'node:crypto';
import {
  Controller,
  MessageEvent,
  NotFoundException,
  Param,
  Query,
  Req,
  Sse,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { SkipThrottle } from '@nestjs/throttler';
import { ErrorCode, StaffRole, SYSTEM_ROLE_SUPER_ADMIN, TenantStatus } from '@autonex/shared';
import type { Request } from 'express';
import { filter, from, interval, map, merge, Observable, of } from 'rxjs';
import { Public } from '../decorators/public.decorator';
import type { AccessJwtPayload } from '../guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformRealtimeEvent, RealtimeEventsService } from './realtime-events.service';

const GUEST_VISIBLE_EVENT_TYPES = new Set([
  'menu.updated',
  'order.created',
  'order.updated',
  'session.updated',
  'session.closed',
  'payment.updated',
]);

@Controller('events')
export class RealtimeEventsController {
  constructor(
    private readonly realtimeEvents: RealtimeEventsService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @SkipThrottle()
  @Sse('stream')
  async stream(
    @Query('token') queryToken: string | undefined,
    @Query('lastEventId') queryLastEventId: string | undefined,
    @Req() req: Request,
  ): Promise<Observable<MessageEvent>> {
    const authHeader = req.header('authorization');
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : undefined;
    const rawToken = (bearerToken || queryToken || '').trim();

    if (!rawToken) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'Access token required for realtime event stream.',
      });
    }

    let payload: AccessJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessJwtPayload>(rawToken, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid or expired access token.',
      });
    }

    const isSuperAdmin = Boolean(payload.isSuperAdmin && payload.role === SYSTEM_ROLE_SUPER_ADMIN);
    let resolvedOutletId: string | null = payload.outletId ?? null;

    if (isSuperAdmin) {
      const liveAdmin = await this.prisma.runAsSystemAdmin((db) =>
        db.user.findUnique({
          where: { id: payload.sub },
          select: {
            isSuperAdmin: true,
            isActive: true,
            deletedAt: true,
            passwordChangedAt: true,
          },
        }),
      );
      if (
        !liveAdmin ||
        liveAdmin.deletedAt ||
        !liveAdmin.isActive ||
        !liveAdmin.isSuperAdmin ||
        (liveAdmin.passwordChangedAt &&
          typeof payload.iat === 'number' &&
          Math.floor(liveAdmin.passwordChangedAt.getTime() / 1000) > payload.iat)
      ) {
        throw new UnauthorizedException({
          code: ErrorCode.UNAUTHORIZED,
          message: 'Super Admin session is no longer active.',
        });
      }
    } else {
      if (!payload.tenantId) {
        throw new UnauthorizedException({
          code: ErrorCode.TENANT_CONTEXT_MISSING,
          message: 'Tenant context required for restaurant event stream.',
        });
      }

      // Live DB verification for staff user, session revocation, membership, and outlet access
      const liveStaff = await this.prisma.runAsSystemAdmin(async (db) => {
        const [user, membership] = await Promise.all([
          db.user.findUnique({
            where: { id: payload.sub },
            select: {
              id: true,
              isActive: true,
              deletedAt: true,
              passwordChangedAt: true,
            },
          }),
          db.membership.findFirst({
            where: {
              userId: payload.sub,
              tenantId: payload.tenantId!,
              isActive: true,
            },
            select: {
              id: true,
              role: true,
              outletId: true,
              outlet: { select: { id: true, isActive: true, deletedAt: true } },
            },
          }),
        ]);
        if (!user || user.deletedAt || !user.isActive) return null;
        if (
          user.passwordChangedAt &&
          typeof payload.iat === 'number' &&
          Math.floor(user.passwordChangedAt.getTime() / 1000) > payload.iat
        ) {
          return null;
        }
        if (!membership) return null;

        // Enforce outlet membership for non-OWNER staff
        let targetOutletId = payload.outletId ?? membership.outletId ?? null;
        if (membership.role !== StaffRole.OWNER && membership.outletId) {
          if (targetOutletId && targetOutletId !== membership.outletId) {
            return null;
          }
          targetOutletId = membership.outletId;
        }

        if (targetOutletId) {
          if (
            membership.outlet &&
            membership.outlet.id === targetOutletId &&
            !membership.outlet.deletedAt &&
            membership.outlet.isActive
          ) {
            // Already verified via membership.outlet join
          } else {
            const outlet = await db.outlet.findFirst({
              where: { id: targetOutletId, tenantId: payload.tenantId!, isActive: true },
              select: { id: true },
            });
            if (!outlet) return null;
          }
        }

        return { membership, targetOutletId };
      });

      if (!liveStaff) {
        throw new UnauthorizedException({
          code: ErrorCode.UNAUTHORIZED,
          message: 'Staff session or outlet membership is no longer active.',
        });
      }

      resolvedOutletId = liveStaff.targetOutletId;
    }

    const lastEventId = (req.header('last-event-id') || queryLastEventId || '').trim();
    const missedEvents =
      !isSuperAdmin && payload.tenantId && lastEventId
        ? this.realtimeEvents.getMissedEvents(payload.tenantId, lastEventId, resolvedOutletId)
        : null;

    const connected$ = of<MessageEvent>({
      type: 'connected',
      data: {
        scope: isSuperAdmin ? 'super-admin' : 'tenant',
        tenantId: payload.tenantId ?? null,
        outletId: resolvedOutletId,
        resyncRequired: Boolean(lastEventId && missedEvents === null),
        replayedCount: missedEvents?.length ?? 0,
        connectedAt: new Date().toISOString(),
      },
    });

    const replay$ =
      missedEvents && missedEvents.length > 0
        ? from(
            missedEvents.map((event): MessageEvent => ({
              id: event.id,
              type: event.type,
              data: event,
            })),
          )
        : of<MessageEvent>().pipe(filter(() => false));

    const heartbeat$ = interval(25_000).pipe(
      map((): MessageEvent => ({
        type: 'ping',
        data: { ts: new Date().toISOString() },
      })),
    );

    const events$ = this.realtimeEvents.events$.pipe(
      filter((event: PlatformRealtimeEvent) => {
        if (isSuperAdmin) return true;
        if (event.tenantId !== payload.tenantId) return false;
        if (
          !event.tenantWide &&
          event.outletId &&
          resolvedOutletId &&
          event.outletId !== resolvedOutletId
        ) {
          return false;
        }
        return true;
      }),
      map((event: PlatformRealtimeEvent): MessageEvent => ({
        id: event.id,
        type: event.type,
        data: event,
      })),
    );

    return merge(connected$, replay$, heartbeat$, events$);
  }

  /**
   * Public Guest QR real-time event stream.
   * Strictly scoped server-side to the table & outlet resolved from the active QR token.
   * Guests can NEVER subscribe to another table, outlet, or tenant.
   */
  @Public()
  @SkipThrottle()
  @Sse('guest/:token')
  async guestStream(@Param('token') rawToken: string): Promise<Observable<MessageEvent>> {
    const token = (rawToken || '').trim();
    if (!token || token.length > 128) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Invalid QR code token.',
      });
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const qrRecord = await this.prisma.runAsSystemAdmin((db) =>
      db.tableQrToken.findFirst({
        where: {
          tokenHash,
          isActive: true,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        select: {
          tenantId: true,
          outletId: true,
          tableId: true,
          table: { select: { isActive: true } },
          outlet: { select: { isActive: true } },
          tenant: { select: { status: true } },
        },
      }),
    );

    if (
      !qrRecord ||
      !qrRecord.table.isActive ||
      !qrRecord.outlet.isActive ||
      qrRecord.tenant.status === TenantStatus.REJECTED ||
      qrRecord.tenant.status === TenantStatus.SUSPENDED
    ) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Table QR code is invalid or inactive.',
      });
    }

    const { tenantId, outletId, tableId } = qrRecord;

    const connected$ = of<MessageEvent>({
      type: 'connected',
      data: {
        scope: 'guest',
        connectedAt: new Date().toISOString(),
      },
    });

    const heartbeat$ = interval(25_000).pipe(
      map((): MessageEvent => ({
        type: 'ping',
        data: { ts: new Date().toISOString() },
      })),
    );

    const events$ = this.realtimeEvents.events$.pipe(
      filter((event: PlatformRealtimeEvent) => {
        if (event.tenantId !== tenantId) return false;
        if (event.outletId && event.outletId !== outletId) return false;
        if (!GUEST_VISIBLE_EVENT_TYPES.has(event.type)) return false;

        // Menu stock/price updates apply to the whole outlet
        if (event.type === 'menu.updated') return true;

        // Order, session, and payment updates are strictly isolated to THIS guest's table
        const eventTableId =
          typeof event.payload?.tableId === 'string' ? event.payload.tableId : null;
        return eventTableId === tableId;
      }),
      map((event: PlatformRealtimeEvent): MessageEvent => ({
        id: event.id,
        type: event.type,
        // Emit strictly minimal sanitized guest payload — never expose staff details or internal metadata
        data: {
          id: event.id,
          type: event.type,
          timestamp: event.timestamp,
          payload:
            event.type === 'menu.updated'
              ? {
                  action: event.payload.action ?? 'updated',
                  itemId: event.payload.itemId ?? null,
                  inStock: event.payload.inStock ?? null,
                }
              : {
                  topic: event.payload.topic ?? event.type,
                  kitchenStatus: event.payload.kitchenStatus ?? null,
                  status: event.payload.status ?? null,
                },
        },
      })),
    );

    return merge(connected$, heartbeat$, events$);
  }
}
