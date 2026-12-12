import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiningSessionStatus, ErrorCode, StaffRole, TableStatus } from '@autonex/shared';
import type { Prisma, TableStatus as PrismaTableStatus } from '@prisma/client';
import { TenantContextService } from '../../common/context/tenant-context.service';
import {
  AuthenticatedPrincipal,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  decryptQrToken,
  encryptQrToken,
  generateQrToken,
  sha256Hex,
} from '../../common/security/crypto.util';
import { CreateTableDto, UpdateTableDto } from './dto/table.dto';
import { QrPdfService } from './qr-pdf.service';

export interface ResolvedQrTable {
  tenant_id: string;
  tenant_name: string;
  tenant_status: string;
  outlet_id: string;
  outlet_name: string;
  outlet_address: string | null;
  outlet_logo_url: string | null;
  table_id: string;
  table_number: string;
  table_label: string | null;
  qr_version: number;
  require_waiter_approval: boolean;
  table_pin_enabled: boolean;
}

export const DEFAULT_OUTLET_TABLE_COUNT = 12;

export function buildDefaultTableNumbers(count = DEFAULT_OUTLET_TABLE_COUNT): string[] {
  return Array.from({ length: count }, (_, idx) => `Table ${idx + 1}`);
}

const RAW_QR_TOKEN_REGEX = /^[A-Za-z0-9_-]{20,128}$/;

function sortTablesNaturally<T extends { tableNumber: string }>(tables: readonly T[]): T[] {
  return [...tables].sort((a, b) =>
    a.tableNumber.localeCompare(b.tableNumber, undefined, {
      numeric: true,
      sensitivity: 'base',
    }),
  );
}

@Injectable()
export class TablesService {
  private readonly logger = new Logger(TablesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly tenantContext: TenantContextService,
    private readonly qrPdfService: QrPdfService,
  ) {}

  private getQrSecret(): string {
    return this.configService.get<string>('QR_SIGNING_SECRET') ?? '';
  }

  private getAppUrl(): string {
    return (
      this.configService.get<string>('MENU_APP_URL') ??
      this.configService.get<string>('APP_URL') ??
      'http://localhost:3000'
    ).replace(/\/+$/, '');
  }

  private serializeTableWithQr<
    T extends {
      id: string;
      tableNumber: string;
      label: string | null;
      floorSection?: string | null;
      capacity: number;
      status: string;
      isActive: boolean;
      createdAt: Date;
      updatedAt: Date;
      qrTokens: Array<{
        id: string;
        qrVersion: number;
        tokenEnc: string;
        isActive: boolean;
        createdAt: Date;
      }>;
    },
  >(table: T) {
    const activeToken = table.qrTokens[0];
    let activeQr: {
      id: string;
      qrVersion: number;
      qrUrl: string;
      createdAt: Date;
    } | null = null;

    if (activeToken) {
      try {
        const rawToken = decryptQrToken(activeToken.tokenEnc, this.getQrSecret());
        activeQr = {
          id: activeToken.id,
          qrVersion: activeToken.qrVersion,
          qrUrl: this.qrPdfService.buildQrUrl(this.getAppUrl(), rawToken),
          createdAt: activeToken.createdAt,
        };
      } catch (err: unknown) {
        this.logger.warn(
          `Unable to decrypt active QR token for table ${table.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
        activeQr = null;
      }
    }

    let assignedWaiter: { id: string; name: string; phone?: string | null } | null = null;
    const rawWaiter = (
      table as {
        assignedWaiter?: {
          id: string;
          user?: { name?: string; phone?: string | null } | null;
        } | null;
      }
    ).assignedWaiter;
    if (rawWaiter) {
      assignedWaiter = {
        id: rawWaiter.id,
        name: rawWaiter.user?.name ?? 'Waiter',
        phone: rawWaiter.user?.phone ?? null,
      };
    }

    return {
      id: table.id,
      tableNumber: table.tableNumber,
      label: table.label,
      floorSection: table.floorSection ?? null,
      capacity: table.capacity,
      status: table.status,
      isActive: table.isActive,
      assignedWaiter,
      createdAt: table.createdAt,
      updatedAt: table.updatedAt,
      activeQr,
    };
  }

  private async issueQrTokenTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    outletId: string,
    tableId: string,
    qrVersion: number,
  ) {
    const rawToken = generateQrToken();
    const tokenHash = sha256Hex(rawToken);
    const tokenEnc = encryptQrToken(rawToken, this.getQrSecret());

    return tx.tableQrToken.create({
      data: {
        tenantId,
        outletId,
        tableId,
        tokenHash,
        tokenEnc,
        qrVersion,
        isActive: true,
      },
    });
  }

  async listTables(principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);

    return this.prisma.runInTenantTx(async (tx) => {
      const tables = await tx.restaurantTable.findMany({
        where: { outletId: ctx.outletId },
        orderBy: { tableNumber: 'asc' },
        include: {
          qrTokens: {
            where: { isActive: true, revokedAt: null },
            orderBy: { qrVersion: 'desc' },
            take: 1,
          },
          assignedWaiter: {
            select: {
              id: true,
              user: { select: { name: true, phone: true } },
            },
          },
        },
      });

      return sortTablesNaturally(tables).map((t) => this.serializeTableWithQr(t));
    }, ctx.tenantId);
  }

  private async enforceTableQuotaTx(tx: Prisma.TransactionClient, tenantId: string): Promise<void> {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('table_quota:' || ${tenantId}))`;
    }

    if (
      typeof tx.subscription?.findUnique !== 'function' ||
      typeof tx.restaurantTable?.count !== 'function'
    ) {
      return;
    }

    const subscription = await tx.subscription.findUnique({
      where: { tenantId },
      include: { plan: { select: { maxTables: true, name: true } } },
    });

    const maxTables = subscription?.plan?.maxTables;
    if (typeof maxTables !== 'number' || maxTables <= 0) {
      return;
    }

    const activeCount = await tx.restaurantTable.count({
      where: { tenantId, isActive: true },
    });

    if (activeCount >= maxTables) {
      const planLabel = subscription?.plan?.name
        ? `${subscription.plan.name} plan`
        : 'current plan';
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: `Table limit reached: your ${planLabel} allows up to ${maxTables} active tables (${activeCount}/${maxTables} in use). Upgrade your plan or deactivate an unused table to add more.`,
        details: {
          quota: 'maxTables',
          current: activeCount,
          limit: maxTables,
          planName: subscription?.plan?.name ?? null,
        },
      });
    }
  }

  async seedDefaultTablesInTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      outletId: string;
      actorUserId: string;
      actorRole: string;
      ipAddress?: string | null;
      enforceFullQuota?: boolean;
    },
  ): Promise<{
    createdCount: number;
    existingCount: number;
    totalCount: number;
    status: 'INITIALIZED' | 'ALREADY_COMPLETE' | 'EXCEEDS_DEFAULT' | 'QUOTA_LIMITED';
    tables: ReturnType<TablesService['serializeTableWithQr']>[];
  }> {
    if (
      typeof tx.restaurantTable?.findMany !== 'function' ||
      typeof tx.restaurantTable?.create !== 'function' ||
      typeof tx.tableQrToken?.create !== 'function'
    ) {
      return {
        createdCount: 0,
        existingCount: 0,
        totalCount: 0,
        status: 'ALREADY_COMPLETE',
        tables: [],
      };
    }

    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('table_setup:' || ${params.outletId}))`;
    }

    const existingTables = await tx.restaurantTable.findMany({
      where: { outletId: params.outletId },
      select: { id: true, tableNumber: true, isActive: true },
    });

    const existingCount = existingTables.length;
    if (existingCount >= DEFAULT_OUTLET_TABLE_COUNT) {
      return {
        createdCount: 0,
        existingCount,
        totalCount: existingCount,
        status: existingCount > DEFAULT_OUTLET_TABLE_COUNT ? 'EXCEEDS_DEFAULT' : 'ALREADY_COMPLETE',
        tables: [],
      };
    }

    const missingNeeded = DEFAULT_OUTLET_TABLE_COUNT - existingCount;
    let allowedToCreate = missingNeeded;

    if (
      typeof tx.subscription?.findUnique === 'function' &&
      typeof tx.restaurantTable?.count === 'function'
    ) {
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('table_quota:' || ${params.tenantId}))`;
      }

      const subscription = await tx.subscription.findUnique({
        where: { tenantId: params.tenantId },
        include: { plan: { select: { maxTables: true, name: true } } },
      });

      const maxTables = subscription?.plan?.maxTables;
      if (typeof maxTables === 'number' && maxTables > 0) {
        const currentTenantActive = await tx.restaurantTable.count({
          where: { tenantId: params.tenantId, isActive: true },
        });
        const remainingQuota = Math.max(0, maxTables - currentTenantActive);

        if (params.enforceFullQuota && remainingQuota < missingNeeded) {
          const planLabel = subscription?.plan?.name
            ? `${subscription.plan.name} plan`
            : 'current plan';
          throw new ForbiddenException({
            code: ErrorCode.FORBIDDEN,
            message: `Table limit reached: your ${planLabel} allows up to ${maxTables} active tables (${currentTenantActive}/${maxTables} in use, need ${missingNeeded} more to reach ${DEFAULT_OUTLET_TABLE_COUNT}).`,
            details: {
              quota: 'maxTables',
              current: currentTenantActive,
              limit: maxTables,
              missingNeeded,
              planName: subscription?.plan?.name ?? null,
            },
          });
        }

        allowedToCreate = Math.min(missingNeeded, remainingQuota);
      }
    }

    if (allowedToCreate <= 0) {
      return {
        createdCount: 0,
        existingCount,
        totalCount: existingCount,
        status: 'QUOTA_LIMITED',
        tables: [],
      };
    }

    const existingNormalized = new Set(
      existingTables.map((t) => t.tableNumber.trim().toLowerCase()),
    );

    const candidates: string[] = [];
    for (
      let i = 1;
      candidates.length < allowedToCreate && i <= DEFAULT_OUTLET_TABLE_COUNT + 50;
      i += 1
    ) {
      const candidate = `Table ${i}`;
      if (!existingNormalized.has(candidate.toLowerCase())) {
        candidates.push(candidate);
        existingNormalized.add(candidate.toLowerCase());
      }
    }

    const createdSerialized: ReturnType<TablesService['serializeTableWithQr']>[] = [];
    for (const tableNumber of candidates) {
      const created = await tx.restaurantTable.create({
        data: {
          tenantId: params.tenantId,
          outletId: params.outletId,
          tableNumber,
          label: null,
          floorSection: null,
          capacity: 4,
          status: 'AVAILABLE',
          isActive: true,
        },
      });
      const qrToken = await this.issueQrTokenTx(
        tx,
        params.tenantId,
        params.outletId,
        created.id,
        1,
      );
      createdSerialized.push(
        this.serializeTableWithQr({
          ...created,
          qrTokens: [qrToken],
        }),
      );
    }

    if (createdSerialized.length > 0 && tx.auditLog?.create) {
      await tx.auditLog.create({
        data: {
          tenantId: params.tenantId,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: 'DEFAULT_TABLES_INITIALIZED',
          entityType: 'Outlet',
          entityId: params.outletId,
          afterJson: {
            createdCount: createdSerialized.length,
            previousCount: existingCount,
            totalCount: existingCount + createdSerialized.length,
            tableNumbers: createdSerialized.map((t) => t.tableNumber),
          },
          ipAddress: params.ipAddress ?? null,
        },
      });
    }

    return {
      createdCount: createdSerialized.length,
      existingCount,
      totalCount: existingCount + createdSerialized.length,
      status: 'INITIALIZED',
      tables: createdSerialized,
    };
  }

  async initializeDefaultTables(principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(
      (tx) =>
        this.seedDefaultTablesInTx(tx, {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          ipAddress,
          enforceFullQuota: true,
        }),
      ctx.tenantId,
    );
  }

  async createTable(principal: AuthenticatedPrincipal, dto: CreateTableDto) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;
    const normalizedTableNumber = dto.tableNumber.trim();

    if (!normalizedTableNumber) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Table number is required.',
      });
    }

    if (dto.status === TableStatus.BILL_REQUESTED) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Table status must be Available, Occupied, or Reserved.',
      });
    }

    return this.prisma.runInTenantTx(async (tx) => {
      const duplicate = await tx.restaurantTable.findFirst({
        where: {
          outletId: ctx.outletId,
          tableNumber: { equals: normalizedTableNumber, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `Table "${normalizedTableNumber}" already exists in this outlet.`,
        });
      }

      if ((dto.isActive ?? true) === true) {
        await this.enforceTableQuotaTx(tx, ctx.tenantId);
      }

      let table;
      try {
        table = await tx.restaurantTable.create({
          data: {
            tenantId: ctx.tenantId,
            outletId: ctx.outletId,
            tableNumber: normalizedTableNumber,
            label: dto.label?.trim() || null,
            floorSection: dto.floorSection?.trim() || null,
            capacity: dto.capacity ?? 4,
            status: (dto.status as PrismaTableStatus | undefined) ?? 'AVAILABLE',
            isActive: dto.isActive ?? true,
          },
        });
      } catch (err) {
        if ((err as { code?: string })?.code === 'P2002') {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: `Table "${normalizedTableNumber}" already exists in this outlet.`,
          });
        }
        throw err;
      }

      const qrToken = await this.issueQrTokenTx(tx, ctx.tenantId, ctx.outletId, table.id, 1);

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'TABLE_CREATED',
          entityType: 'RestaurantTable',
          entityId: table.id,
          afterJson: {
            tableNumber: table.tableNumber,
            floorSection: table.floorSection,
            status: table.status,
            capacity: table.capacity,
            qrVersion: qrToken.qrVersion,
          },
          ipAddress,
        },
      });

      return this.serializeTableWithQr({
        ...table,
        qrTokens: [qrToken],
      });
    }, ctx.tenantId);
  }

  async updateTable(principal: AuthenticatedPrincipal, tableId: string, dto: UpdateTableDto) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.restaurantTable.findFirst({
        where: { id: tableId, outletId: ctx.outletId },
      });
      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Table not found.',
        });
      }

      const normalizedTableNumber =
        dto.tableNumber !== undefined ? dto.tableNumber.trim() : undefined;
      if (normalizedTableNumber !== undefined) {
        if (!normalizedTableNumber) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Table number cannot be blank.',
          });
        }

        const duplicate = await tx.restaurantTable.findFirst({
          where: {
            outletId: ctx.outletId,
            id: { not: existing.id },
            tableNumber: { equals: normalizedTableNumber, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: `Table "${normalizedTableNumber}" already exists in this outlet.`,
          });
        }
      }

      if (dto.status !== undefined && dto.status !== existing.status) {
        if (dto.status === TableStatus.BILL_REQUESTED) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Table status must be Available, Occupied, or Reserved.',
          });
        }
        if (dto.status !== TableStatus.OCCUPIED) {
          const activeSession = await tx.diningSession.findFirst({
            where: {
              tableId: existing.id,
              status: { not: DiningSessionStatus.CLOSED },
            },
            select: { id: true },
          });
          if (activeSession) {
            throw new ConflictException({
              code: ErrorCode.CONFLICT,
              message: `Table "${existing.tableNumber}" has a live dining session. Close or reset it before changing table status.`,
            });
          }
        }
      }

      if (!existing.isActive && dto.isActive === true) {
        await this.enforceTableQuotaTx(tx, ctx.tenantId);
      }

      if (dto.assignedWaiterId) {
        const waiterFound = await tx.membership.findFirst({
          where: {
            id: dto.assignedWaiterId,
            outletId: ctx.outletId,
            isActive: true,
          },
          select: { id: true },
        });
        if (!waiterFound) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Waiter membership not found in this outlet.',
          });
        }
      }

      let updated;
      try {
        updated = await tx.restaurantTable.update({
          where: { id: existing.id },
          data: {
            ...(normalizedTableNumber !== undefined ? { tableNumber: normalizedTableNumber } : {}),
            ...(dto.label !== undefined ? { label: dto.label?.trim() || null } : {}),
            ...(dto.floorSection !== undefined
              ? { floorSection: dto.floorSection?.trim() || null }
              : {}),
            ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
            ...(dto.status !== undefined ? { status: dto.status as PrismaTableStatus } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
            ...(dto.assignedWaiterId !== undefined
              ? { assignedWaiterId: dto.assignedWaiterId }
              : {}),
          },
          include: {
            qrTokens: {
              where: { isActive: true, revokedAt: null },
              orderBy: { qrVersion: 'desc' },
              take: 1,
            },
            assignedWaiter: {
              select: {
                id: true,
                user: { select: { name: true, phone: true } },
              },
            },
          },
        });
      } catch (err) {
        if ((err as { code?: string })?.code === 'P2002') {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: `Table "${normalizedTableNumber ?? existing.tableNumber}" already exists in this outlet.`,
          });
        }
        throw err;
      }

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'TABLE_UPDATED',
          entityType: 'RestaurantTable',
          entityId: updated.id,
          beforeJson: {
            tableNumber: existing.tableNumber,
            floorSection: existing.floorSection ?? null,
            status: existing.status,
            capacity: existing.capacity,
            isActive: existing.isActive,
          },
          afterJson: {
            tableNumber: updated.tableNumber,
            floorSection: updated.floorSection ?? null,
            status: updated.status,
            capacity: updated.capacity,
            isActive: updated.isActive,
          },
          ipAddress,
        },
      });

      return this.serializeTableWithQr(updated);
    }, ctx.tenantId);
  }

  async assignWaiter(
    principal: AuthenticatedPrincipal,
    tableId: string,
    waiterMembershipId?: string | null,
  ) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(async (tx) => {
      const table = await tx.restaurantTable.findFirst({
        where: { id: tableId, outletId: ctx.outletId },
        include: {
          assignedWaiter: {
            select: {
              id: true,
              user: { select: { id: true, name: true } },
            },
          },
        },
      });

      if (!table) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Table not found in this outlet.',
        });
      }

      // Authorization:
      // Waiter can only claim table for self (or unassign self if assigned to them)
      if (ctx.role === StaffRole.WAITER) {
        if (waiterMembershipId && waiterMembershipId !== ctx.membershipId) {
          throw new ForbiddenException({
            code: ErrorCode.FORBIDDEN,
            message: 'Waiters can only assign tables to themselves.',
          });
        }
        if (
          waiterMembershipId === null &&
          table.assignedWaiterId &&
          table.assignedWaiterId !== ctx.membershipId
        ) {
          throw new ForbiddenException({
            code: ErrorCode.FORBIDDEN,
            message: 'You cannot unassign a table assigned to another waiter.',
          });
        }
      }

      let waiterMembership: { id: string; user: { id: string; name: string } } | null = null;
      if (waiterMembershipId) {
        const found = await tx.membership.findFirst({
          where: {
            id: waiterMembershipId,
            outletId: ctx.outletId,
            isActive: true,
          },
          select: {
            id: true,
            user: { select: { id: true, name: true } },
          },
        });
        if (!found) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Waiter membership not found in this outlet.',
          });
        }
        waiterMembership = found;
      }

      const updated = await tx.restaurantTable.update({
        where: { id: tableId },
        data: { assignedWaiterId: waiterMembershipId ?? null },
        include: {
          qrTokens: {
            where: { isActive: true, revokedAt: null },
            orderBy: { qrVersion: 'desc' },
            take: 1,
          },
          assignedWaiter: {
            select: {
              id: true,
              user: { select: { id: true, name: true, phone: true } },
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'TABLE_WAITER_ASSIGNED',
          entityType: 'RestaurantTable',
          entityId: tableId,
          afterJson: {
            tableNumber: table.tableNumber,
            previousWaiterId: table.assignedWaiterId,
            assignedWaiterId: waiterMembershipId ?? null,
            assignedWaiterName: waiterMembership?.user?.name ?? null,
          },
          ipAddress,
        },
      });

      return this.serializeTableWithQr(updated);
    }, ctx.tenantId);
  }

  async rotateQrToken(principal: AuthenticatedPrincipal, tableId: string) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(async (tx) => {
      const table = await tx.restaurantTable.findFirst({
        where: { id: tableId, outletId: ctx.outletId },
      });
      if (!table) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Table not found.',
        });
      }

      const maxAgg = await tx.tableQrToken.aggregate({
        where: { tableId: table.id },
        _max: { qrVersion: true },
      });
      const nextVersion = (maxAgg._max.qrVersion ?? 0) + 1;

      await tx.tableQrToken.updateMany({
        where: { tableId: table.id, isActive: true, revokedAt: null },
        data: { isActive: false, revokedAt: new Date() },
      });

      const nextQr = await this.issueQrTokenTx(
        tx,
        ctx.tenantId,
        ctx.outletId,
        table.id,
        nextVersion,
      );

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'TABLE_QR_ROTATED',
          entityType: 'TableQrToken',
          entityId: nextQr.id,
          afterJson: {
            tableId: table.id,
            tableNumber: table.tableNumber,
            qrVersion: nextVersion,
          },
          ipAddress,
        },
      });

      return this.serializeTableWithQr({
        ...table,
        qrTokens: [nextQr],
      });
    }, ctx.tenantId);
  }

  async revokeQrToken(principal: AuthenticatedPrincipal, tableId: string) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(async (tx) => {
      const table = await tx.restaurantTable.findFirst({
        where: { id: tableId, outletId: ctx.outletId },
      });
      if (!table) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Table not found.',
        });
      }

      const result = await tx.tableQrToken.updateMany({
        where: { tableId: table.id, isActive: true, revokedAt: null },
        data: { isActive: false, revokedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'TABLE_QR_REVOKED',
          entityType: 'RestaurantTable',
          entityId: table.id,
          afterJson: { revokedCount: result.count },
          ipAddress,
        },
      });

      return { revoked: true, tableId: table.id, revokedCount: result.count };
    }, ctx.tenantId);
  }

  async deleteTable(principal: AuthenticatedPrincipal, tableId: string) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(async (tx) => {
      const table = await tx.restaurantTable.findFirst({
        where: { id: tableId, outletId: ctx.outletId },
      });
      if (!table) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Table not found.',
        });
      }

      const activeSession = await tx.diningSession.findFirst({
        where: {
          tableId: table.id,
          status: { not: DiningSessionStatus.CLOSED },
        },
        select: { id: true },
      });
      if (activeSession) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `Table "${table.tableNumber}" has an active dining session. Settle and close it before deleting.`,
        });
      }

      try {
        await tx.restaurantTable.delete({ where: { id: table.id } });
      } catch (err) {
        if ((err as { code?: string })?.code === 'P2003') {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: `Table "${table.tableNumber}" has past dining/billing history and cannot be removed permanently. Mark it Inactive instead.`,
          });
        }
        throw err;
      }

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'TABLE_DELETED',
          entityType: 'RestaurantTable',
          entityId: table.id,
          beforeJson: { tableNumber: table.tableNumber },
          ipAddress,
        },
      });

      return { deleted: true, id: table.id };
    }, ctx.tenantId);
  }

  async getSingleTableQrPdf(principal: AuthenticatedPrincipal, tableId: string) {
    const ctx = requireOutletContext(principal);

    const card = await this.prisma.runInTenantTx(async (tx) => {
      const outlet = await tx.outlet.findFirst({
        where: { id: ctx.outletId },
        select: { name: true },
      });
      const table = await tx.restaurantTable.findFirst({
        where: { id: tableId, outletId: ctx.outletId },
        include: {
          qrTokens: {
            where: { isActive: true, revokedAt: null },
            orderBy: { qrVersion: 'desc' },
            take: 1,
          },
          assignedWaiter: {
            select: {
              id: true,
              user: { select: { name: true, phone: true } },
            },
          },
        },
      });

      if (!outlet || !table) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Table not found.',
        });
      }

      const activeToken = table.qrTokens[0];
      if (!activeToken) {
        throw new BadRequestException({
          code: ErrorCode.INVALID_QR_TOKEN,
          message: 'This table has no active QR code. Generate/rotate one first.',
        });
      }

      let rawToken: string;
      try {
        rawToken = decryptQrToken(activeToken.tokenEnc, this.getQrSecret());
      } catch {
        throw new BadRequestException({
          code: ErrorCode.INVALID_QR_TOKEN,
          message:
            'Active QR token cannot be decrypted. Please rotate or regenerate the table QR code.',
        });
      }
      return {
        outletName: outlet.name,
        tableNumber: table.tableNumber,
        label: table.label,
        qrVersion: activeToken.qrVersion,
        qrUrl: this.qrPdfService.buildQrUrl(this.getAppUrl(), rawToken),
      };
    }, ctx.tenantId);

    const buffer = await this.qrPdfService.buildSingleTableQrPdf(card);
    const safeNum = card.tableNumber.replace(/[^a-zA-Z0-9_-]+/g, '-');
    return {
      filename: `ordino-table-${safeNum}-qr.pdf`,
      buffer,
    };
  }

  async getBulkTableQrPdf(principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);

    const cards = await this.prisma.runInTenantTx(async (tx) => {
      const outlet = await tx.outlet.findFirst({
        where: { id: ctx.outletId },
        select: { name: true },
      });
      if (!outlet) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Outlet not found.',
        });
      }

      const tables = await tx.restaurantTable.findMany({
        where: { outletId: ctx.outletId, isActive: true },
        orderBy: { tableNumber: 'asc' },
        include: {
          qrTokens: {
            where: { isActive: true, revokedAt: null },
            orderBy: { qrVersion: 'desc' },
            take: 1,
          },
          assignedWaiter: {
            select: {
              id: true,
              user: { select: { name: true, phone: true } },
            },
          },
        },
      });

      const secret = this.getQrSecret();
      const appUrl = this.getAppUrl();

      return sortTablesNaturally(tables.filter((t) => t.qrTokens.length > 0))
        .map((t) => {
          const activeToken = t.qrTokens[0]!;
          try {
            const rawToken = decryptQrToken(activeToken.tokenEnc, secret);
            return {
              outletName: outlet.name,
              tableNumber: t.tableNumber,
              label: t.label,
              qrVersion: activeToken.qrVersion,
              qrUrl: this.qrPdfService.buildQrUrl(appUrl, rawToken),
            };
          } catch {
            return null;
          }
        })
        .filter((c): c is NonNullable<typeof c> => c !== null);
    }, ctx.tenantId);

    if (cards.length === 0) {
      throw new BadRequestException({
        code: ErrorCode.INVALID_QR_TOKEN,
        message: 'No active tables with active QR tokens found.',
      });
    }

    const buffer = await this.qrPdfService.buildBulkTableQrPdf(cards);
    return {
      filename: 'ordino-all-table-qr-codes.pdf',
      buffer,
    };
  }

  /**
   * Validates opaque QR token format, hashes via SHA-256, and invokes
   * SECURITY DEFINER `resolve_qr_token_hash()` (enforces active, non-revoked, valid tenant).
   */
  async verifyQrTokenAndGetTable(rawToken: string): Promise<ResolvedQrTable> {
    if (!RAW_QR_TOKEN_REGEX.test(rawToken)) {
      throw new NotFoundException({
        code: ErrorCode.INVALID_QR_TOKEN,
        message: 'Invalid or expired table QR code.',
      });
    }

    const tokenHash = sha256Hex(rawToken);
    const rows = await this.prisma.appClient.$queryRaw<ResolvedQrTable[]>`
      SELECT * FROM resolve_qr_token_hash(${tokenHash})
    `;

    const resolved = rows[0];
    if (!resolved) {
      throw new NotFoundException({
        code: ErrorCode.INVALID_QR_TOKEN,
        message: 'This QR code is invalid, revoked, or unavailable.',
      });
    }
    return resolved;
  }

  /**
   * Public read-only QR resolution:
   * - Validates opaque token via verifyQrTokenAndGetTable()
   * - Reads active menu categories/items AND checks current active session metadata under strict RLS
   * - NEVER creates a dining session on QR scan alone
   */
  async resolvePublicQr(rawToken: string) {
    const resolved = await this.verifyQrTokenAndGetTable(rawToken);

    const { menuCategories, activeSession, outletSettings, outlet } =
      await this.prisma.runInTenantTx(async (tx) => {
        const [categories, session, settings, outletRecord] = await Promise.all([
          tx.category.findMany({
            where: { outletId: resolved.outlet_id, isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            select: {
              id: true,
              name: true,
              description: true,
              sortOrder: true,
              translationsJson: true,
              menuItems: {
                where: { isActive: true },
                orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                select: {
                  id: true,
                  name: true,
                  description: true,
                  dietaryType: true,
                  basePricePaise: true,
                  originalPricePaise: true,
                  prepTimeMinutes: true,
                  gstRateBps: true,
                  taxMode: true,
                  imageUrl: true,
                  inStock: true,
                  sortOrder: true,
                  isBestseller: true,
                  isChefSpecial: true,
                  isRecommended: true,
                  isTodaySpecial: true,
                  allergens: true,
                  translationsJson: true,
                  modifierGroups: {
                    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                    select: {
                      id: true,
                      name: true,
                      selectionType: true,
                      isRequired: true,
                      minSelect: true,
                      maxSelect: true,
                      sortOrder: true,
                      translationsJson: true,
                      options: {
                        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                        select: {
                          id: true,
                          name: true,
                          priceDeltaPaise: true,
                          inStock: true,
                          isDefault: true,
                          sortOrder: true,
                          translationsJson: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          }),
          tx.diningSession.findFirst({
            where: {
              tableId: resolved.table_id,
              status: { not: DiningSessionStatus.CLOSED },
            },
            select: {
              id: true,
              status: true,
              openedAt: true,
            },
          }),
          tx.outletSettings?.findUnique
            ? tx.outletSettings.findUnique({
                where: { outletId: resolved.outlet_id },
                select: {
                  qrOrderingEnabled: true,
                  serviceRequestsEnabled: true,
                  defaultLanguage: true,
                  coverImageUrl: true,
                  description: true,
                  openingHours: true,
                  isPureVeg: true,
                  themeColor: true,
                  socialLinksJson: true,
                },
              })
            : Promise.resolve(null),
          tx.outlet.findFirst({
            where: { id: resolved.outlet_id },
            select: { contactPhone: true },
          }),
        ]);

        return {
          menuCategories: categories,
          activeSession: session,
          outletSettings: settings,
          outlet: outletRecord,
        };
      }, resolved.tenant_id);

    const orderingBlocked =
      resolved.tenant_status === 'LOCKED' ||
      resolved.tenant_status === 'SUSPENDED' ||
      resolved.tenant_status === 'REJECTED';

    return {
      restaurant: {
        id: resolved.outlet_id,
        name: resolved.tenant_name,
        outletName: resolved.outlet_name,
        address: resolved.outlet_address,
        logoUrl: resolved.outlet_logo_url,
        contactPhone: outlet?.contactPhone ?? null,
        coverImageUrl: outletSettings?.coverImageUrl ?? null,
        description: outletSettings?.description ?? null,
        openingHours: outletSettings?.openingHours ?? null,
        isPureVeg: outletSettings?.isPureVeg ?? false,
        themeColor: outletSettings?.themeColor ?? '#f97316',
        socialLinks: (outletSettings?.socialLinksJson as Record<string, string>) ?? null,
      },
      table: {
        id: resolved.table_id,
        tableNumber: resolved.table_number,
        label: resolved.table_label,
        qrVersion: resolved.qr_version,
      },
      tenantStatus: resolved.tenant_status,
      orderingBlocked,
      sessionPolicy: {
        sessionCreatedOnScan: false,
        hasActiveSession: Boolean(activeSession),
        activeSessionStatus: activeSession?.status ?? null,
        requireWaiterApproval: resolved.require_waiter_approval,
        tablePinEnabled: resolved.table_pin_enabled,
        orderingBlocked,
        qrOrderingEnabled: outletSettings?.qrOrderingEnabled ?? true,
        serviceRequestsEnabled: outletSettings?.serviceRequestsEnabled ?? true,
        defaultLanguage: outletSettings?.defaultLanguage ?? 'en',
      },
      categories: menuCategories.filter((cat) => cat.menuItems.length > 0),
    };
  }
}
