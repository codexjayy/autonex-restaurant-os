import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  ActorRole,
  ErrorCode,
  StaffRole,
  SYSTEM_ROLE_SUPER_ADMIN,
  TenantStatus,
} from '@autonex/shared';
import type { Request } from 'express';
import type { JwtStrategy } from '../../modules/auth/strategies/jwt.strategy';
import { TenantContextService } from '../context/tenant-context.service';
import { AuthenticatedPrincipal } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';

export interface AccessJwtPayload {
  sub: string;
  tenantId?: string;
  outletId?: string;
  membershipId?: string;
  role: ActorRole;
  isSuperAdmin: boolean;
  tenantStatus?: TenantStatus;
  familyId?: string;
  iat?: number;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly tenantContext: TenantContextService,
    @Optional() private readonly jwtStrategy?: JwtStrategy,
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthenticatedPrincipal }>();
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'Missing bearer access token',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let payload: AccessJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessJwtPayload>(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid or expired access token',
      });
    }

    // Never trust client-supplied x-tenant-id header for tenant users
    const headerTenantId = req.header('x-tenant-id');
    if (
      headerTenantId &&
      payload.role !== SYSTEM_ROLE_SUPER_ADMIN &&
      headerTenantId !== payload.tenantId
    ) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Cross-tenant header override rejected',
      });
    }

    const principal: AuthenticatedPrincipal = this.jwtStrategy
      ? (this.jwtStrategy.validate(payload) as AuthenticatedPrincipal)
      : {
          userId: payload.sub,
          tenantId: payload.tenantId,
          outletId: payload.outletId,
          membershipId: payload.membershipId,
          role: payload.role,
          isSuperAdmin: Boolean(payload.isSuperAdmin),
          tenantStatus: payload.tenantStatus,
          familyId: payload.familyId,
        };

    let verifiedOutletForPrincipal: {
      id: string;
      tenantId: string;
      isActive?: boolean;
      deletedAt?: Date | null;
    } | null = null;

    // Keep tenantStatus, user/session validity, membership role, and Super Admin state synchronized with live DB state
    if (this.prisma?.runAsSystemAdmin) {
      if (principal.isSuperAdmin || principal.role === SYSTEM_ROLE_SUPER_ADMIN) {
        const liveAdmin = await this.prisma.runAsSystemAdmin((db) =>
          db.user?.findUnique?.({
            where: { id: principal.userId },
            select: {
              isSuperAdmin: true,
              isActive: true,
              deletedAt: true,
              passwordChangedAt: true,
            },
          }),
        );
        if (liveAdmin !== undefined) {
          if (!liveAdmin || liveAdmin.deletedAt || !liveAdmin.isActive || !liveAdmin.isSuperAdmin) {
            throw new UnauthorizedException({
              code: ErrorCode.UNAUTHORIZED,
              message: 'Super Admin session is no longer active.',
            });
          }
          if (
            liveAdmin.passwordChangedAt &&
            typeof payload.iat === 'number' &&
            Math.floor(liveAdmin.passwordChangedAt.getTime() / 1000) > payload.iat
          ) {
            throw new UnauthorizedException({
              code: ErrorCode.UNAUTHORIZED,
              message: 'Session invalidated after password change. Please sign in again.',
            });
          }
        }
      } else if (principal.tenantId) {
        const [liveTenant, liveUser, liveSession, liveMembership] =
          await this.prisma.runAsSystemAdmin(async (db) => {
            const membershipQuery = principal.membershipId
              ? db.membership?.findUnique?.({
                  where: { id: principal.membershipId },
                  select: {
                    id: true,
                    tenantId: true,
                    outletId: true,
                    userId: true,
                    role: true,
                    isActive: true,
                    deletedAt: true,
                    outlet: {
                      select: { id: true, tenantId: true, isActive: true, deletedAt: true },
                    },
                  },
                })
              : db.membership?.findFirst?.({
                  where: {
                    tenantId: principal.tenantId,
                    userId: principal.userId,
                    ...(principal.outletId ? { outletId: principal.outletId } : {}),
                    deletedAt: null,
                  },
                  select: {
                    id: true,
                    tenantId: true,
                    outletId: true,
                    userId: true,
                    role: true,
                    isActive: true,
                    deletedAt: true,
                    outlet: {
                      select: { id: true, tenantId: true, isActive: true, deletedAt: true },
                    },
                  },
                });

            return Promise.all([
              db.tenant?.findUnique?.({
                where: { id: principal.tenantId },
                select: { status: true, deletedAt: true, offboardedAt: true },
              }),
              db.user?.findUnique?.({
                where: { id: principal.userId },
                select: { isActive: true, deletedAt: true, passwordChangedAt: true },
              }),
              payload.familyId
                ? db.session?.findFirst?.({
                    where: { familyId: payload.familyId },
                    select: { revokedAt: true, expiresAt: true },
                  })
                : Promise.resolve(undefined),
              membershipQuery,
            ]);
          });

        if (liveTenant?.deletedAt || liveTenant?.offboardedAt) {
          throw new ForbiddenException({
            code: ErrorCode.TENANT_SUSPENDED,
            message: 'This restaurant account has been archived.',
          });
        }
        if (liveTenant?.status) {
          principal.tenantStatus = liveTenant.status as TenantStatus;
        }
        if (liveUser !== undefined) {
          if (!liveUser || liveUser.deletedAt || !liveUser.isActive) {
            throw new UnauthorizedException({
              code: ErrorCode.UNAUTHORIZED,
              message: 'User account is no longer active.',
            });
          }
          if (
            liveUser.passwordChangedAt &&
            typeof payload.iat === 'number' &&
            Math.floor(liveUser.passwordChangedAt.getTime() / 1000) > payload.iat
          ) {
            throw new UnauthorizedException({
              code: ErrorCode.UNAUTHORIZED,
              message: 'Session invalidated after password change. Please sign in again.',
            });
          }
        }
        if (
          liveSession !== undefined &&
          liveSession !== null &&
          (liveSession.revokedAt !== null ||
            (liveSession.expiresAt && liveSession.expiresAt <= new Date()))
        ) {
          throw new UnauthorizedException({
            code: ErrorCode.UNAUTHORIZED,
            message: 'Session has been revoked or expired. Please sign in again.',
          });
        }
        if (liveMembership !== undefined) {
          if (
            !liveMembership ||
            liveMembership.deletedAt ||
            !liveMembership.isActive ||
            liveMembership.tenantId !== principal.tenantId ||
            liveMembership.userId !== principal.userId
          ) {
            throw new UnauthorizedException({
              code: ErrorCode.UNAUTHORIZED,
              message: 'Staff membership is inactive or revoked.',
            });
          }
          if (String(liveMembership.role) !== String(principal.role)) {
            throw new UnauthorizedException({
              code: ErrorCode.UNAUTHORIZED,
              message: 'Staff role has changed. Please sign in again.',
            });
          }
          const liveOutlet = (
            liveMembership as {
              outlet?: {
                id?: string;
                tenantId?: string;
                isActive?: boolean;
                deletedAt?: Date | null;
              } | null;
            }
          ).outlet;
          if (liveOutlet) {
            if (liveOutlet.id && liveOutlet.tenantId) {
              verifiedOutletForPrincipal = {
                id: liveOutlet.id,
                tenantId: liveOutlet.tenantId,
                isActive: liveOutlet.isActive,
                deletedAt: liveOutlet.deletedAt,
              };
            }
            if (liveOutlet.deletedAt) {
              throw new ForbiddenException({
                code: ErrorCode.FORBIDDEN,
                message: 'Assigned outlet has been deleted.',
              });
            }
            if (liveOutlet.isActive === false && String(liveMembership.role) !== StaffRole.OWNER) {
              throw new ForbiddenException({
                code: ErrorCode.FORBIDDEN,
                message: 'Assigned outlet is currently inactive.',
              });
            }
          }
        }
      }
    }

    // Strictly validate and scope client-supplied x-outlet-id header
    const headerOutletId = req.header('x-outlet-id');
    if (headerOutletId && principal.tenantId) {
      const UUID_REGEX =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!UUID_REGEX.test(headerOutletId)) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Valid outlet ID required: must be a valid UUID',
        });
      }

      // Fast-path: when headerOutletId matches the already-verified membership outlet, skip redundant DB round-trip
      const alreadyVerifiedSameOutlet =
        headerOutletId === principal.outletId &&
        Boolean(
          verifiedOutletForPrincipal &&
          verifiedOutletForPrincipal.id === headerOutletId &&
          !verifiedOutletForPrincipal.deletedAt,
        );

      if (this.prisma?.runAsSystemAdmin && !alreadyVerifiedSameOutlet) {
        const { targetOutlet, targetOutletMembership } = await this.prisma.runAsSystemAdmin(
          async (db) => {
            const [outlet, membership] = await Promise.all([
              db.outlet?.findFirst?.({
                where: {
                  id: headerOutletId,
                  tenantId: principal.tenantId,
                  deletedAt: null,
                },
                select: { id: true, tenantId: true, isActive: true },
              }),
              db.membership?.findFirst?.({
                where: {
                  tenantId: principal.tenantId,
                  userId: principal.userId,
                  outletId: headerOutletId,
                  deletedAt: null,
                },
                select: { id: true, role: true, isActive: true },
              }),
            ]);
            return {
              targetOutlet: outlet,
              targetOutletMembership: outlet ? membership : undefined,
            };
          },
        );
        if (!targetOutlet) {
          throw new ForbiddenException({
            code: ErrorCode.FORBIDDEN,
            message: 'Selected outlet does not belong to the authenticated tenant.',
          });
        }
        if (targetOutlet.id !== principal.outletId && targetOutletMembership !== undefined) {
          if (targetOutletMembership) {
            if (!targetOutletMembership.isActive) {
              throw new ForbiddenException({
                code: ErrorCode.FORBIDDEN,
                message: 'User membership is disabled for the selected outlet.',
              });
            }
            principal.membershipId = targetOutletMembership.id;
            principal.role = targetOutletMembership.role as ActorRole;
          } else if (principal.role !== StaffRole.OWNER) {
            throw new ForbiddenException({
              code: ErrorCode.FORBIDDEN,
              message: 'User does not have access to the selected outlet.',
            });
          }
        }
        if (targetOutlet.isActive === false && principal.role !== StaffRole.OWNER) {
          throw new ForbiddenException({
            code: ErrorCode.FORBIDDEN,
            message: 'Selected outlet is currently inactive.',
          });
        }
        principal.outletId = targetOutlet.id;
      } else {
        principal.outletId = headerOutletId;
      }
    }

    // Auto-resolve primary active outlet for tenant if principal lacks outletId
    if (!principal.outletId && principal.tenantId && this.prisma?.runAsSystemAdmin) {
      const defaultOutlet = await this.prisma.runAsSystemAdmin((db) =>
        db.outlet?.findFirst?.({
          where: {
            tenantId: principal.tenantId,
            deletedAt: null,
            isActive: true,
          },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        }),
      );
      if (defaultOutlet) {
        principal.outletId = defaultOutlet.id;
      }
    }

    req.user = principal;
    this.tenantContext.update({
      userId: principal.userId,
      tenantId: principal.tenantId,
      outletId: principal.outletId,
      membershipId: principal.membershipId,
      role: principal.role,
      isSuperAdmin: principal.isSuperAdmin,
      tenantStatus: principal.tenantStatus,
    });

    return true;
  }
}
