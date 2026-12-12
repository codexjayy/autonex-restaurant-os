import { Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  FloorEventEnvelope,
  KdsEventEnvelope,
  StaffRole,
  TenantStatus,
  kdsKitchenRoom,
  kdsStaffRoom,
} from '@autonex/shared';
import type { Server, Socket } from 'socket.io';
import type { AccessJwtPayload } from '../../common/guards/jwt-auth.guard';
import { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { PrismaService } from '../../common/prisma/prisma.service';

const ALLOWED_KDS_WS_ROLES = new Set<string>([
  StaffRole.OWNER,
  StaffRole.MANAGER,
  StaffRole.CASHIER,
  StaffRole.KITCHEN,
  StaffRole.WAITER,
]);

interface AuthenticatedSocketData {
  userId?: string;
  tenantId?: string;
  outletId?: string;
  role?: string;
}

@WebSocketGateway({
  namespace: '/kds',
  cors: {
    origin: (origin, callback) => {
      const configured = (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!origin || configured.includes('*') || configured.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by WebSocket CORS policy'), false);
    },
    credentials: true,
  },
})
export class KitchenGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new StructuredLoggerService(KitchenGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const headerAuth = client.handshake.headers?.authorization;
    if (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')) {
      return headerAuth.slice('Bearer '.length).trim();
    }
    return null;
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = this.extractToken(client);
    if (!token) {
      client.emit('kds:error', { code: 'UNAUTHORIZED', message: 'Missing access token' });
      client.disconnect(true);
      return;
    }

    let payload: AccessJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessJwtPayload>(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      client.emit('kds:error', {
        code: 'UNAUTHORIZED',
        message: 'Invalid or expired access token',
      });
      client.disconnect(true);
      return;
    }

    if (!payload.tenantId || !payload.outletId || !ALLOWED_KDS_WS_ROLES.has(payload.role)) {
      client.emit('kds:error', {
        code: 'FORBIDDEN',
        message: 'Your role or outlet selection does not allow live kitchen display access.',
      });
      client.disconnect(true);
      return;
    }

    let effectiveRole: string = payload.role;
    let effectiveOutletId: string = payload.outletId;
    let effectiveTenantStatus: string | undefined = payload.tenantStatus;

    // Live DB validation for user status, password/session revocation, membership, outlet, and tenant
    if (this.prisma?.runAsSystemAdmin) {
      const liveCheck = await this.prisma.runAsSystemAdmin(async (db) => {
        const user = await db.user.findUnique({
          where: { id: payload.sub },
          select: { id: true, isActive: true, deletedAt: true, passwordChangedAt: true },
        });
        if (!user || user.deletedAt || !user.isActive) {
          return { ok: false as const, code: 'UNAUTHORIZED', message: 'User account is inactive.' };
        }
        if (
          user.passwordChangedAt &&
          typeof payload.iat === 'number' &&
          Math.floor(user.passwordChangedAt.getTime() / 1000) > payload.iat
        ) {
          return {
            ok: false as const,
            code: 'UNAUTHORIZED',
            message: 'Session has been revoked. Please sign in again.',
          };
        }

        const [membership, tenant] = await Promise.all([
          db.membership.findFirst({
            where: { userId: payload.sub, tenantId: payload.tenantId!, isActive: true },
            select: { role: true, outletId: true },
          }),
          db.tenant.findUnique({
            where: { id: payload.tenantId! },
            select: { status: true },
          }),
        ]);

        if (!membership || !ALLOWED_KDS_WS_ROLES.has(membership.role)) {
          return {
            ok: false as const,
            code: 'FORBIDDEN',
            message: 'Active staff membership required for live workspace access.',
          };
        }

        // Non-OWNER staff bound to a single outlet cannot join another outlet's room
        if (
          membership.role !== StaffRole.OWNER &&
          membership.outletId &&
          membership.outletId !== payload.outletId
        ) {
          return {
            ok: false as const,
            code: 'FORBIDDEN',
            message: 'Outlet membership does not permit access to this outlet.',
          };
        }

        const targetOutletId =
          membership.role !== StaffRole.OWNER && membership.outletId
            ? membership.outletId
            : payload.outletId!;

        const outlet = await db.outlet.findFirst({
          where: { id: targetOutletId, tenantId: payload.tenantId!, isActive: true },
          select: { id: true },
        });
        if (!outlet) {
          return {
            ok: false as const,
            code: 'FORBIDDEN',
            message: 'Selected outlet is inactive or unavailable.',
          };
        }

        return {
          ok: true as const,
          role: membership.role,
          outletId: targetOutletId,
          tenantStatus: tenant?.status,
        };
      });

      if (!liveCheck.ok) {
        client.emit('kds:error', { code: liveCheck.code, message: liveCheck.message });
        client.disconnect(true);
        return;
      }

      effectiveRole = liveCheck.role;
      effectiveOutletId = liveCheck.outletId;
      effectiveTenantStatus = liveCheck.tenantStatus ?? effectiveTenantStatus;
    }

    if (effectiveTenantStatus === TenantStatus.PENDING_APPROVAL) {
      client.emit('kds:error', {
        code: 'TENANT_NOT_APPROVED',
        message:
          'Restaurant verification is pending approval. Live KDS unlocks automatically once approved.',
      });
      client.disconnect(true);
      return;
    }

    if (effectiveTenantStatus === TenantStatus.REJECTED) {
      client.emit('kds:error', {
        code: 'TENANT_REJECTED',
        message: 'Restaurant registration was rejected. Kitchen display access is disabled.',
      });
      client.disconnect(true);
      return;
    }

    if (effectiveTenantStatus === TenantStatus.SUSPENDED) {
      client.emit('kds:error', {
        code: 'TENANT_SUSPENDED',
        message: 'Restaurant access is currently suspended. Contact AutoNex support.',
      });
      client.disconnect(true);
      return;
    }

    const socketData = client.data as AuthenticatedSocketData;
    socketData.userId = payload.sub;
    socketData.tenantId = payload.tenantId;
    socketData.outletId = effectiveOutletId;
    socketData.role = effectiveRole;

    // Room membership is derived strictly from verified JWT + live DB membership — never client input.
    await client.join(kdsStaffRoom(payload.tenantId, effectiveOutletId));
    await client.join(kdsKitchenRoom(payload.tenantId, effectiveOutletId));

    client.emit('kds:connected', {
      tenantId: payload.tenantId,
      outletId: effectiveOutletId,
      role: effectiveRole,
      connectedAt: new Date().toISOString(),
    });
  }

  handleDisconnect(client: Socket): void {
    const socketData = client.data as AuthenticatedSocketData;
    if (socketData?.tenantId) {
      this.logger.log(
        `KDS client disconnected user=${socketData.userId} tenant=${socketData.tenantId}`,
        KitchenGateway.name,
      );
    }
  }

  /**
   * Force-disconnects all active WebSocket connections for a deactivated or revoked staff user.
   */
  async disconnectUser(userId: string): Promise<number> {
    if (!this.server) return 0;
    const sockets = await this.server.fetchSockets();
    let count = 0;
    for (const s of sockets) {
      const data = s.data as AuthenticatedSocketData;
      if (data?.userId === userId) {
        s.emit('kds:error', { code: 'UNAUTHORIZED', message: 'Session revoked.' });
        s.disconnect(true);
        count += 1;
      }
    }
    return count;
  }

  @SubscribeMessage('kds:ping')
  handlePing(@ConnectedSocket() client: Socket) {
    const socketData = client.data as AuthenticatedSocketData;
    return {
      ok: Boolean(socketData?.tenantId),
      serverTime: new Date().toISOString(),
    };
  }

  /**
   * Emits a committed outbox event strictly to authenticated rooms belonging to the owning tenant & outlet.
   */
  emitKdsEvent(envelope: KdsEventEnvelope): void {
    if (!this.server) return;
    const room = kdsKitchenRoom(envelope.tenantId, envelope.outletId);
    this.server.to(room).emit('kds.event', envelope);
  }

  /**
   * Emits a committed session/floor lifecycle event to authenticated front-of-house staff.
   */
  emitFloorEvent(envelope: FloorEventEnvelope): void {
    if (!this.server) return;
    const room = kdsStaffRoom(envelope.tenantId, envelope.outletId);
    this.server.to(room).emit('floor.event', envelope);
  }

  /**
   * Emits a service request (Call Waiter / Water / Bill / etc.) event to authenticated front-of-house staff.
   */
  emitServiceRequestEvent(
    envelope: Record<string, unknown> & { tenantId: string; outletId: string },
  ): void {
    if (!this.server) return;
    const room = kdsStaffRoom(envelope.tenantId, envelope.outletId);
    this.server.to(room).emit('floor.event', envelope);
    this.server.to(room).emit('service_request.event', envelope);
  }

  /**
   * Emits a committed billing/payment outbox event to authenticated front-of-house/cashier staff.
   */
  emitBillingEvent(
    envelope: Record<string, unknown> & { tenantId: string; outletId: string },
  ): void {
    if (!this.server) return;
    const room = kdsStaffRoom(envelope.tenantId, envelope.outletId);
    this.server.to(room).emit('billing.event', envelope);
  }

  /**
   * Emits a committed menu/stock availability update to authenticated outlet staff.
   */
  emitMenuEvent(envelope: Record<string, unknown> & { tenantId: string; outletId: string }): void {
    if (!this.server) return;
    const room = kdsStaffRoom(envelope.tenantId, envelope.outletId);
    this.server.to(room).emit('menu.event', envelope);
  }
}
