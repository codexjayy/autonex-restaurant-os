import { randomInt, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  computeSessionBalanceSummary,
  DietaryType as SharedDietaryType,
  DiningSessionStatus as SharedDiningSessionStatus,
  ErrorCode,
  GuestJoinStatus,
  JOIN_CODE_TTL_MS,
  KdsTicketModifierSnapshot,
  KdsTicketPayload,
  KitchenStation,
  KitchenStatus,
  mapSessionStatusToStage,
  OrderSource,
  SelectionType,
} from '@autonex/shared';
import {
  BillStatus as PrismaBillStatus,
  DiningSessionStatus as PrismaDiningSessionStatus,
  GuestJoinStatus as PrismaGuestJoinStatus,
  KitchenStation as PrismaKitchenStation,
  KitchenStatus as PrismaKitchenStatus,
  OrderSource as PrismaOrderSource,
  OrderType as PrismaOrderType,
  OutboxStatus as PrismaOutboxStatus,
  Prisma,
  TableStatus as PrismaTableStatus,
  TenantStatus as PrismaTenantStatus,
} from '@prisma/client';
import { TenantContextService } from '../../common/context/tenant-context.service';
import {
  AuthenticatedPrincipal,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisHealthService } from '../../common/queue/redis-health.service';
import { generateOpaqueToken, sha256Hex } from '../../common/security/crypto.util';
import { TablesService } from '../tables/tables.service';
import { JoinSessionDto } from './dto/join-session.dto';
import { PlaceCustomerOrderDto, PlaceStaffOrderDto } from './dto/place-order.dto';

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{8,120}$/;

interface OrderActorContext {
  source: OrderSource;
  guestId?: string;
  placedByMembershipId?: string;
  actorType: 'CUSTOMER' | 'STAFF';
  actorId?: string;
}

const MAX_FAILED_JOIN_CODE_ATTEMPTS = 5;

@Injectable()
export class OrderingService {
  private readonly failedJoinAttempts = new Map<string, { count: number; lockedUntil: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly tablesService: TablesService,
    @Optional() private readonly redisHealth?: RedisHealthService,
  ) {}

  private generateJoinCode(): string {
    return String(randomInt(1000, 10000));
  }

  private nextJoinCodeExpiry(): Date {
    return new Date(Date.now() + JOIN_CODE_TTL_MS);
  }

  private async emitSessionOutboxEvent(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      outletId: string;
      sessionId: string;
      tableId: string | null;
      status: PrismaDiningSessionStatus;
      topic?: 'session.updated' | 'session.closed';
      action?: string;
    },
  ) {
    const sharedStatus = params.status as unknown as SharedDiningSessionStatus;
    await tx.outboxEvent.create({
      data: {
        tenantId: params.tenantId,
        topic: params.topic ?? 'session.updated',
        aggregateType: 'DiningSession',
        aggregateId: params.sessionId,
        payloadJson: {
          tenantId: params.tenantId,
          outletId: params.outletId,
          sessionId: params.sessionId,
          tableId: params.tableId,
          status: params.status,
          lifecycleStage: mapSessionStatusToStage(sharedStatus),
          action: params.action ?? 'updated',
        } as Prisma.InputJsonValue,
        status: PrismaOutboxStatus.PENDING,
      },
    });
  }

  private assertIdempotencyKey(rawKey?: string): string {
    const key = rawKey?.trim();
    if (!key || !IDEMPOTENCY_KEY_REGEX.test(key)) {
      throw new BadRequestException({
        code: ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        message: 'Valid Idempotency-Key header (8-120 safe characters) is required.',
      });
    }
    return key;
  }

  private verifyJoinCodeMatches(submitted: string, expected: string | null): boolean {
    if (!expected) return false;
    const a = Buffer.from(submitted.trim(), 'utf8');
    const b = Buffer.from(expected.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  private async loadOrderSnapshot(tx: Prisma.TransactionClient, orderId: string) {
    return tx.order.findFirst({
      where: { id: orderId },
      include: {
        items: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  /**
   * Core transactional order placement shared by both Customer QR & Staff-Assisted POS flows:
   * 1. Checks Idempotency-Key deduplication
   * 2. Re-validates live menu item activity, inStock flags, modifier constraints, & integer paise prices
   * 3. Detects stale cart totals when expectedSubtotalPaise is supplied
   * 4. Atomically increments outlet.kotSeq and commits Order + OrderItems + OrderEvent + OutboxEvent
   */
  private async executePlaceOrderTx(params: {
    tx: Prisma.TransactionClient;
    tenantId: string;
    outletId: string;
    sessionId: string;
    tableId: string;
    tableNumber: string;
    tableLabel?: string | null;
    orderType?: PrismaOrderType;
    idempotencyKey: string;
    dto: PlaceCustomerOrderDto;
    actor: OrderActorContext;
  }) {
    const {
      tx,
      tenantId,
      outletId,
      sessionId,
      tableId,
      tableNumber,
      tableLabel = null,
      orderType = PrismaOrderType.DINE_IN,
      idempotencyKey,
      dto,
      actor,
    } = params;

    const existing = await tx.order.findFirst({
      where: { idempotencyKey },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    if (existing) {
      if (existing.outletId !== outletId || existing.sessionId !== sessionId) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: 'Idempotency-Key was already used for a different order.',
        });
      }
      return { order: existing, idempotentReplay: true };
    }

    const requestedIds = Array.from(new Set(dto.items.map((item) => item.menuItemId)));
    const dbItems = await tx.menuItem.findMany({
      where: {
        id: { in: requestedIds },
        outletId,
      },
      include: {
        category: { select: { id: true, name: true, isActive: true } },
        modifierGroups: {
          orderBy: { sortOrder: 'asc' },
          include: {
            options: { orderBy: { sortOrder: 'asc' } },
          },
        },
      },
    });
    const dbItemMap = new Map(dbItems.map((item) => [item.id, item]));

    let subtotalPaise = 0;
    const preparedLines: Array<{
      menuItemId: string;
      itemNameSnapshot: string;
      dietaryTypeSnapshot: (typeof dbItems)[number]['dietaryType'];
      kitchenStationSnapshot: PrismaKitchenStation;
      prepTimeMinutes: number | null;
      basePricePaiseSnapshot: number;
      modifiersSnapshotJson: Prisma.InputJsonValue;
      unitPricePaise: number;
      quantity: number;
      lineTotalPaise: number;
      prepNotes: string | null;
    }> = [];

    for (const line of dto.items) {
      const dbItem = dbItemMap.get(line.menuItemId);
      if (!dbItem || !dbItem.isActive || !dbItem.category.isActive) {
        throw new ConflictException({
          code: ErrorCode.OUT_OF_STOCK,
          message: 'One or more ordered items are no longer available on the menu.',
          details: { menuItemId: line.menuItemId },
        });
      }

      if (!dbItem.inStock) {
        throw new ConflictException({
          code: ErrorCode.OUT_OF_STOCK,
          message: `"${dbItem.name}" is currently out of stock.`,
          details: { menuItemId: dbItem.id, itemName: dbItem.name },
        });
      }

      const selectedIds = Array.from(new Set(line.selectedOptionIds ?? []));
      const optionById = new Map<
        string,
        {
          id: string;
          name: string;
          priceDeltaPaise: number;
          inStock: boolean;
          groupId: string;
          groupName: string;
        }
      >();

      for (const group of dbItem.modifierGroups) {
        for (const opt of group.options) {
          optionById.set(opt.id, {
            id: opt.id,
            name: opt.name,
            priceDeltaPaise: opt.priceDeltaPaise,
            inStock: opt.inStock,
            groupId: group.id,
            groupName: group.name,
          });
        }
      }

      const selectedOptions = selectedIds.map((optId) => {
        const found = optionById.get(optId);
        if (!found) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: `Invalid modifier option selected for "${dbItem.name}".`,
          });
        }
        if (!found.inStock) {
          throw new ConflictException({
            code: ErrorCode.OUT_OF_STOCK,
            message: `Add-on "${found.name}" for "${dbItem.name}" is currently out of stock.`,
            details: { menuItemId: dbItem.id, modifierOptionId: found.id },
          });
        }
        return found;
      });

      for (const group of dbItem.modifierGroups) {
        const chosenCount = selectedOptions.filter((opt) => opt.groupId === group.id).length;
        const minRequired = group.isRequired ? Math.max(1, group.minSelect) : group.minSelect;

        if (group.selectionType === SelectionType.SINGLE && chosenCount > 1) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: `Modifier group "${group.name}" allows only 1 option.`,
          });
        }

        if (chosenCount < minRequired || chosenCount > group.maxSelect) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: `Modifier group "${group.name}" on "${dbItem.name}" requires ${minRequired}–${group.maxSelect} selection(s).`,
          });
        }
      }

      const modifierDeltaPaise = selectedOptions.reduce((sum, opt) => sum + opt.priceDeltaPaise, 0);
      const unitPricePaise = dbItem.basePricePaise + modifierDeltaPaise;
      if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
        throw new BadRequestException({
          code: ErrorCode.INVALID_PRICE,
          message: `Computed unit price for "${dbItem.name}" is invalid.`,
        });
      }

      const lineTotalPaise = unitPricePaise * line.quantity;
      subtotalPaise += lineTotalPaise;

      preparedLines.push({
        menuItemId: dbItem.id,
        itemNameSnapshot: dbItem.name,
        dietaryTypeSnapshot: dbItem.dietaryType,
        kitchenStationSnapshot: dbItem.kitchenStation,
        prepTimeMinutes: dbItem.prepTimeMinutes ?? null,
        basePricePaiseSnapshot: dbItem.basePricePaise,
        modifiersSnapshotJson: selectedOptions.map((opt) => ({
          groupId: opt.groupId,
          groupName: opt.groupName,
          optionId: opt.id,
          optionName: opt.name,
          priceDeltaPaise: opt.priceDeltaPaise,
        })) as Prisma.InputJsonValue,
        unitPricePaise,
        quantity: line.quantity,
        lineTotalPaise,
        prepNotes: line.prepNotes?.trim() || null,
      });
    }

    if (dto.expectedSubtotalPaise !== undefined && dto.expectedSubtotalPaise !== subtotalPaise) {
      throw new ConflictException({
        code: ErrorCode.STALE_MENU_PRICE,
        message:
          'Menu prices updated while you were browsing. Review the refreshed total and place your order again.',
        details: {
          expectedSubtotalPaise: dto.expectedSubtotalPaise,
          currentSubtotalPaise: subtotalPaise,
        },
      });
    }

    const activeOrdersCount = await tx.order.count({
      where: {
        sessionId,
        kitchenStatus: { not: PrismaKitchenStatus.CANCELLED },
      },
    });
    const roundNumber = activeOrdersCount + 1;
    const isAddOn = roundNumber > 1;

    const updatedOutlet = await tx.outlet.update({
      where: { id: outletId },
      data: { kotSeq: { increment: 1 } },
      select: { kotSeq: true },
    });

    const created = await tx.order.create({
      data: {
        tenantId,
        outletId,
        sessionId,
        guestId: actor.guestId ?? null,
        placedByMembershipId: actor.placedByMembershipId ?? null,
        roundNumber,
        kotNumber: updatedOutlet.kotSeq,
        isAddOn,
        orderType,
        source: actor.source as PrismaOrderSource,
        kitchenStatus: PrismaKitchenStatus.NEW,
        idempotencyKey,
        subtotalPaise,
        notes: dto.notes?.trim() || null,
        items: {
          create: preparedLines.map((line) => ({
            tenantId,
            menuItemId: line.menuItemId,
            itemNameSnapshot: line.itemNameSnapshot,
            dietaryTypeSnapshot: line.dietaryTypeSnapshot,
            kitchenStationSnapshot: line.kitchenStationSnapshot,
            basePricePaiseSnapshot: line.basePricePaiseSnapshot,
            modifiersSnapshotJson: line.modifiersSnapshotJson,
            unitPricePaise: line.unitPricePaise,
            quantity: line.quantity,
            lineTotalPaise: line.lineTotalPaise,
            prepNotes: line.prepNotes,
          })),
        },
        events: {
          create: {
            tenantId,
            eventType: 'ORDER_PLACED',
            toStatus: KitchenStatus.NEW,
            actorType: actor.actorType,
            actorId: actor.actorId ?? null,
            metadataJson: {
              roundNumber,
              kotNumber: updatedOutlet.kotSeq,
              source: actor.source,
            },
          },
        },
      },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        guest: { select: { displayLabel: true } },
        placedByMembership: { select: { user: { select: { name: true } } } },
      },
    });

    const itemPrepTimeByMenuId = new Map(
      preparedLines.map((line) => [line.menuItemId, line.prepTimeMinutes]),
    );
    const ticketStations = Array.from(
      new Set(
        created.items.map(
          (line) =>
            (line.kitchenStationSnapshot as unknown as KitchenStation) ??
            KitchenStation.MAIN_KITCHEN,
        ),
      ),
    );
    if (ticketStations.length === 0) {
      ticketStations.push(KitchenStation.MAIN_KITCHEN);
    }

    const kdsTicket: KdsTicketPayload = {
      id: created.id,
      tenantId,
      outletId,
      sessionId,
      tableId,
      tableNumber,
      tableLabel,
      customerName: created.guest?.displayLabel ?? null,
      placedByName: created.placedByMembership?.user?.name ?? null,
      roundNumber,
      kotNumber: created.kotNumber,
      isAddOn,
      source: actor.source,
      kitchenStatus: KitchenStatus.NEW,
      stations: ticketStations,
      subtotalPaise,
      notes: created.notes ?? null,
      acknowledgedAt: null,
      acknowledgedByMembershipId: null,
      acknowledgedByName: null,
      acceptedAt: null,
      readyAt: null,
      servedAt: null,
      createdAt: created.createdAt.toISOString(),
      updatedAt: (created.updatedAt ?? created.createdAt).toISOString(),
      items: created.items.map((line) => ({
        id: line.id,
        menuItemId: line.menuItemId,
        itemNameSnapshot: line.itemNameSnapshot,
        dietaryTypeSnapshot: line.dietaryTypeSnapshot as SharedDietaryType,
        kitchenStation:
          (line.kitchenStationSnapshot as unknown as KitchenStation) ?? KitchenStation.MAIN_KITCHEN,
        quantity: line.quantity,
        modifiersSnapshotJson:
          (line.modifiersSnapshotJson as unknown as KdsTicketModifierSnapshot[]) ?? [],
        prepTimeMinutes: itemPrepTimeByMenuId.get(line.menuItemId) ?? null,
        prepNotes: line.prepNotes ?? null,
        status: String(line.status ?? 'ACTIVE'),
      })),
    };

    await tx.outboxEvent.create({
      data: {
        tenantId,
        topic: 'order.created',
        aggregateType: 'Order',
        aggregateId: created.id,
        status: PrismaOutboxStatus.PENDING,
        payloadJson: {
          orderId: created.id,
          outletId,
          sessionId,
          tableId,
          tableNumber,
          tableLabel,
          roundNumber,
          kotNumber: created.kotNumber,
          isAddOn,
          subtotalPaise,
          itemCount: created.items.length,
          createdAt: created.createdAt.toISOString(),
          ticket: kdsTicket as unknown as Prisma.InputJsonValue,
        } as Prisma.InputJsonValue,
      },
    });

    return { order: created, idempotentReplay: false };
  }

  // ============================================================================
  // STAFF FLOOR & SESSION ACTIVATION FLOWS
  // ============================================================================

  async listFloorSessions(principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);

    return this.prisma.runInTenantTx(async (tx) => {
      const tables = await tx.restaurantTable.findMany({
        where: { outletId: ctx.outletId, isActive: true },
        orderBy: { tableNumber: 'asc' },
        include: {
          assignedWaiter: {
            select: {
              id: true,
              user: { select: { name: true, phone: true } },
            },
          },
          diningSessions: {
            where: { status: { not: PrismaDiningSessionStatus.CLOSED } },
            take: 1,
            include: {
              outlet: { select: { gstRateBps: true } },
              bills: {
                where: { status: { not: PrismaBillStatus.VOID } },
                take: 1,
                orderBy: { createdAt: 'desc' },
                select: {
                  id: true,
                  billNumber: true,
                  status: true,
                  subtotalPaise: true,
                  discountPaise: true,
                  taxMode: true,
                  gstRateBps: true,
                  cgstPaise: true,
                  sgstPaise: true,
                  roundOffPaise: true,
                  totalPaise: true,
                  paidPaise: true,
                  refundedPaise: true,
                },
              },
              guests: {
                where: { status: { not: PrismaGuestJoinStatus.REVOKED } },
                orderBy: { joinedAt: 'asc' },
                select: {
                  id: true,
                  displayLabel: true,
                  status: true,
                  joinedAt: true,
                  approvedAt: true,
                },
              },
              orders: {
                orderBy: [{ roundNumber: 'asc' }, { createdAt: 'asc' }],
                include: {
                  items: { orderBy: { createdAt: 'asc' } },
                },
              },
            },
          },
        },
      });

      const sortedTables = [...tables].sort((a, b) =>
        a.tableNumber.localeCompare(b.tableNumber, undefined, {
          numeric: true,
          sensitivity: 'base',
        }),
      );

      return sortedTables.map((table) => {
        const activeSession = table.diningSessions[0] ?? null;
        const gstRateBps =
          (activeSession as { outlet?: { gstRateBps?: number } } | null)?.outlet?.gstRateBps ?? 500;
        const balance = activeSession
          ? computeSessionBalanceSummary(activeSession.orders, gstRateBps)
          : null;
        const lifecycleStage = activeSession
          ? mapSessionStatusToStage(activeSession.status as unknown as SharedDiningSessionStatus)
          : 'AVAILABLE';
        const readyToServeCount = activeSession
          ? activeSession.orders.filter((o) => o.kitchenStatus === PrismaKitchenStatus.READY).length
          : 0;
        const unackedCount = activeSession
          ? activeSession.orders.filter(
              (o) => o.kitchenStatus === PrismaKitchenStatus.NEW && !o.acknowledgedAt,
            ).length
          : 0;
        const rawActiveBill =
          (
            activeSession as {
              bills?: Array<{
                id: string;
                billNumber: string;
                status: string;
                subtotalPaise: number;
                discountPaise: number;
                taxMode: string;
                gstRateBps: number;
                cgstPaise: number;
                sgstPaise: number;
                roundOffPaise: number;
                totalPaise: number;
                paidPaise: number;
                refundedPaise: number;
              }>;
            } | null
          )?.bills?.[0] ?? null;
        const activeBill = rawActiveBill
          ? {
              ...rawActiveBill,
              netPaidPaise: Math.max(0, rawActiveBill.paidPaise - rawActiveBill.refundedPaise),
              duePaise: Math.max(
                0,
                rawActiveBill.totalPaise -
                  Math.max(0, rawActiveBill.paidPaise - rawActiveBill.refundedPaise),
              ),
            }
          : null;

        return {
          id: table.id,
          tableNumber: table.tableNumber,
          label: table.label,
          floorSection: table.floorSection ?? null,
          capacity: table.capacity,
          tableStatus: table.status,
          assignedWaiter: table.assignedWaiter
            ? {
                id: table.assignedWaiter.id,
                name: table.assignedWaiter.user?.name ?? 'Waiter',
                phone: table.assignedWaiter.user?.phone ?? null,
              }
            : null,
          lifecycleStage,
          activeSession: activeSession
            ? {
                id: activeSession.id,
                status: activeSession.status,
                lifecycleStage,
                joinCode: activeSession.joinCode,
                joinCodeExpiresAt: activeSession.joinCodeExpiresAt,
                openedAt: activeSession.openedAt,
                billRequestedAt: activeSession.billRequestedAt,
                settledAt: activeSession.settledAt,
                runningTotalPaise: balance?.subtotalPaise ?? 0,
                balance,
                activeBill,
                readyToServeCount,
                unackedCount,
                pendingGuestsCount: activeSession.guests.filter(
                  (g) => g.status === PrismaGuestJoinStatus.PENDING_APPROVAL,
                ).length,
                guests: activeSession.guests,
                orders: activeSession.orders,
              }
            : null,
        };
      });
    }, ctx.tenantId);
  }

  async openTableSession(principal: AuthenticatedPrincipal, tableId: string) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    const attemptOpen = async () =>
      this.prisma.runInTenantTx(async (tx) => {
        await this.assertTenantOrderingActive(tx, ctx.tenantId);

        const table = await tx.restaurantTable.findFirst({
          where: { id: tableId, outletId: ctx.outletId, isActive: true },
        });
        if (!table) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Active table not found.',
          });
        }

        const existing = await tx.diningSession.findFirst({
          where: { tableId: table.id, status: { not: PrismaDiningSessionStatus.CLOSED } },
        });

        if (existing) {
          if (
            existing.status === PrismaDiningSessionStatus.BILL_REQUESTED ||
            existing.status === PrismaDiningSessionStatus.SETTLED
          ) {
            throw new ConflictException({
              code: ErrorCode.SESSION_NOT_ACTIVE,
              message:
                existing.status === PrismaDiningSessionStatus.SETTLED
                  ? 'Table session is settled and awaiting reset before seating a new party.'
                  : 'Table is awaiting checkout settlement and cannot start a new party.',
            });
          }
          return { session: existing, alreadyOpen: true };
        }

        const session = await tx.diningSession.create({
          data: {
            tenantId: ctx.tenantId,
            outletId: ctx.outletId,
            tableId: table.id,
            status: PrismaDiningSessionStatus.ACTIVE,
            joinCode: this.generateJoinCode(),
            joinCodeExpiresAt: this.nextJoinCodeExpiry(),
            openedByMembershipId: ctx.membershipId ?? null,
          },
        });

        await tx.restaurantTable.update({
          where: { id: table.id },
          data: { status: PrismaTableStatus.OCCUPIED },
        });

        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            actorRole: ctx.role,
            action: 'DINING_SESSION_OPENED',
            entityType: 'DiningSession',
            entityId: session.id,
            afterJson: { tableId: table.id, tableNumber: table.tableNumber },
            ipAddress,
          },
        });

        await this.emitSessionOutboxEvent(tx, {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          sessionId: session.id,
          tableId: table.id,
          status: session.status,
          action: 'opened',
        });

        return { session, alreadyOpen: false };
      }, ctx.tenantId);

    try {
      return await attemptOpen();
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        const raced = await this.prisma.runInTenantTx(
          (tx) =>
            tx.diningSession.findFirst({
              where: { tableId, status: { not: PrismaDiningSessionStatus.CLOSED } },
            }),
          ctx.tenantId,
        );
        if (raced) {
          if (
            raced.status === PrismaDiningSessionStatus.BILL_REQUESTED ||
            raced.status === PrismaDiningSessionStatus.SETTLED
          ) {
            throw new ConflictException({
              code: ErrorCode.SESSION_NOT_ACTIVE,
              message: 'Table session is awaiting checkout reset.',
            });
          }
          return { session: raced, alreadyOpen: true };
        }
      }
      throw err;
    }
  }

  async rotateSessionJoinCode(principal: AuthenticatedPrincipal, sessionId: string) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.diningSession.findFirst({
        where: { id: sessionId, outletId: ctx.outletId, status: PrismaDiningSessionStatus.ACTIVE },
      });
      if (!session) {
        throw new NotFoundException({
          code: ErrorCode.SESSION_NOT_ACTIVE,
          message: 'Active dining session not found.',
        });
      }

      const nextCode = this.generateJoinCode();
      const nextExpiry = this.nextJoinCodeExpiry();
      const updated = await tx.diningSession.update({
        where: { id: session.id },
        data: { joinCode: nextCode, joinCodeExpiresAt: nextExpiry },
        select: { id: true, joinCode: true, joinCodeExpiresAt: true, status: true },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'SESSION_JOIN_CODE_ROTATED',
          entityType: 'DiningSession',
          entityId: session.id,
          afterJson: { joinCodeExpiresAt: nextExpiry.toISOString() },
          ipAddress,
        },
      });

      await this.emitSessionOutboxEvent(tx, {
        tenantId: ctx.tenantId,
        outletId: ctx.outletId,
        sessionId: session.id,
        tableId: session.tableId,
        status: updated.status,
        action: 'join_code_rotated',
      });

      return updated;
    }, ctx.tenantId);
  }

  async updateGuestJoinStatus(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    guestId: string,
    status: GuestJoinStatus.APPROVED | GuestJoinStatus.REVOKED,
  ) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.diningSession.findFirst({
        where: {
          id: sessionId,
          outletId: ctx.outletId,
          status: PrismaDiningSessionStatus.ACTIVE,
        },
      });
      if (!session) {
        throw new NotFoundException({
          code: ErrorCode.SESSION_NOT_ACTIVE,
          message: 'Active dining session not found.',
        });
      }

      const guest = await tx.sessionGuest.findFirst({
        where: {
          id: guestId,
          sessionId: session.id,
        },
      });
      if (!guest) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Session guest request not found.',
        });
      }

      const updated = await tx.sessionGuest.update({
        where: { id: guest.id },
        data: {
          status: status as PrismaGuestJoinStatus,
          approvedByMembershipId: ctx.membershipId ?? null,
          ...(status === GuestJoinStatus.APPROVED ? { approvedAt: new Date() } : {}),
        },
        select: {
          id: true,
          displayLabel: true,
          status: true,
          approvedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action:
            status === GuestJoinStatus.APPROVED
              ? 'SESSION_GUEST_APPROVED'
              : 'SESSION_GUEST_REVOKED',
          entityType: 'SessionGuest',
          entityId: guest.id,
          beforeJson: { status: guest.status },
          afterJson: { status: updated.status },
          ipAddress,
        },
      });

      await this.emitSessionOutboxEvent(tx, {
        tenantId: ctx.tenantId,
        outletId: ctx.outletId,
        sessionId: guest.sessionId,
        tableId: session.tableId,
        status: PrismaDiningSessionStatus.ACTIVE,
        action: status === GuestJoinStatus.APPROVED ? 'guest_approved' : 'guest_revoked',
      });

      return updated;
    }, ctx.tenantId);
  }

  async getSessionOrders(principal: AuthenticatedPrincipal, sessionId: string) {
    const ctx = requireOutletContext(principal);

    return this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.diningSession.findFirst({
        where: { id: sessionId, outletId: ctx.outletId },
        include: {
          table: { select: { id: true, tableNumber: true, label: true } },
          orders: {
            orderBy: [{ roundNumber: 'asc' }, { createdAt: 'asc' }],
            include: { items: { orderBy: { createdAt: 'asc' } } },
          },
        },
      });
      if (!session) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Dining session not found.',
        });
      }
      return session;
    }, ctx.tenantId);
  }

  private async resolveOrOpenTableSessionTx(params: {
    tx: Prisma.TransactionClient;
    tenantId: string;
    outletId: string;
    tableId: string;
    membershipId?: string;
    openIfAvailable?: boolean;
  }) {
    const { tx, tenantId, outletId, tableId, membershipId, openIfAvailable } = params;
    const table = await tx.restaurantTable.findFirst({
      where: { id: tableId, outletId, isActive: true },
    });
    if (!table) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Active table not found.',
      });
    }

    let session = await tx.diningSession.findFirst({
      where: { tableId: table.id, outletId, status: { not: PrismaDiningSessionStatus.CLOSED } },
    });

    if (!session) {
      if (openIfAvailable === false) {
        throw new ConflictException({
          code: ErrorCode.SESSION_NOT_ACTIVE,
          message: 'No active dining session on this table.',
        });
      }

      session = await tx.diningSession.create({
        data: {
          tenantId,
          outletId,
          tableId: table.id,
          orderType: PrismaOrderType.DINE_IN,
          status: PrismaDiningSessionStatus.ACTIVE,
          joinCode: this.generateJoinCode(),
          joinCodeExpiresAt: this.nextJoinCodeExpiry(),
          openedByMembershipId: membershipId ?? null,
        },
      });

      await tx.restaurantTable.update({
        where: { id: table.id },
        data: { status: PrismaTableStatus.OCCUPIED },
      });

      await this.emitSessionOutboxEvent(tx, {
        tenantId,
        outletId,
        sessionId: session.id,
        tableId: table.id,
        status: session.status,
        action: 'opened',
      });
    } else if (session.status !== PrismaDiningSessionStatus.ACTIVE) {
      throw new ConflictException({
        code: ErrorCode.SESSION_NOT_ACTIVE,
        message:
          session.status === PrismaDiningSessionStatus.SETTLED
            ? 'Table session is settled and must be closed before accepting new orders.'
            : 'Table session is locked for billing and cannot accept new orders.',
      });
    }

    return { table, session };
  }

  async placeStaffOrder(
    principal: AuthenticatedPrincipal,
    dto: PlaceStaffOrderDto,
    rawIdempotencyKey?: string,
  ) {
    const ctx = requireOutletContext(principal);
    const idempotencyKey = this.assertIdempotencyKey(rawIdempotencyKey);

    try {
      return await this.prisma.runInTenantTx(async (tx) => {
        await this.assertTenantOrderingActive(tx, ctx.tenantId);

        const { table, session } = await this.resolveOrOpenTableSessionTx({
          tx,
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          tableId: dto.tableId,
          membershipId: ctx.membershipId,
          openIfAvailable: dto.openIfAvailable,
        });

        return this.executePlaceOrderTx({
          tx,
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          sessionId: session.id,
          tableId: table.id,
          tableNumber: table.tableNumber,
          tableLabel: table.label,
          idempotencyKey,
          dto,
          actor: {
            source: OrderSource.STAFF_POS,
            placedByMembershipId: ctx.membershipId,
            actorType: 'STAFF',
            actorId: ctx.userId,
          },
        });
      }, ctx.tenantId);
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        const replayed = await this.prisma.runInTenantTx(
          (tx) =>
            tx.order.findFirst({
              where: { idempotencyKey, outletId: ctx.outletId },
              include: { items: { orderBy: { createdAt: 'asc' } } },
            }),
          ctx.tenantId,
        );
        if (replayed) {
          return { order: replayed, idempotentReplay: true };
        }
      }
      throw err;
    }
  }

  /**
   * Replays an offline-queued staff order through authoritative server pricing,
   * stock checks, outlet/session validation, KOT sequencing, and audit logging.
   */
  async placeOfflineStaffOrder(
    principal: AuthenticatedPrincipal,
    input: {
      tableId?: string;
      sessionId?: string;
      orderType?: 'DINE_IN' | 'COUNTER' | 'TAKEAWAY';
      openIfAvailable?: boolean;
      dto: PlaceCustomerOrderDto;
    },
    rawIdempotencyKey: string,
  ) {
    const ctx = requireOutletContext(principal);
    const idempotencyKey = this.assertIdempotencyKey(rawIdempotencyKey);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    try {
      return await this.prisma.runInTenantTx(async (tx) => {
        const preExisting = await tx.order.findFirst({
          where: { idempotencyKey },
          include: { items: { orderBy: { createdAt: 'asc' } } },
        });
        if (preExisting) {
          if (preExisting.outletId !== ctx.outletId) {
            throw new ConflictException({
              code: ErrorCode.CONFLICT,
              message: 'Idempotency-Key was already used in another outlet.',
            });
          }
          return { order: preExisting, idempotentReplay: true };
        }

        await this.assertTenantOrderingActive(tx, ctx.tenantId);

        let sessionId: string;
        let tableId: string;
        let tableNumber: string;
        let tableLabel: string | null = null;
        let resolvedOrderType: PrismaOrderType = PrismaOrderType.DINE_IN;

        if (input.sessionId) {
          const existingSession = await tx.diningSession.findFirst({
            where: {
              id: input.sessionId,
              tenantId: ctx.tenantId,
              outletId: ctx.outletId,
            },
            include: {
              table: { select: { id: true, tableNumber: true, label: true } },
            },
          });
          if (!existingSession) {
            throw new NotFoundException({
              code: ErrorCode.NOT_FOUND,
              message: 'Target dining session not found in authorized outlet.',
            });
          }
          if (input.tableId && existingSession.tableId !== input.tableId) {
            throw new ConflictException({
              code: ErrorCode.CONFLICT,
              message: 'Session does not belong to the specified table.',
            });
          }
          if (existingSession.status !== PrismaDiningSessionStatus.ACTIVE) {
            throw new ConflictException({
              code: ErrorCode.SESSION_NOT_ACTIVE,
              message:
                existingSession.status === PrismaDiningSessionStatus.SETTLED
                  ? 'Dining session is settled and cannot accept new orders.'
                  : 'Dining session is no longer active on server.',
            });
          }
          sessionId = existingSession.id;
          resolvedOrderType = existingSession.orderType;
          tableId = existingSession.table?.id ?? existingSession.id;
          tableNumber = existingSession.table?.tableNumber ?? 'Counter';
          tableLabel = existingSession.table?.label ?? null;
        } else if (input.tableId) {
          const resolved = await this.resolveOrOpenTableSessionTx({
            tx,
            tenantId: ctx.tenantId,
            outletId: ctx.outletId,
            tableId: input.tableId,
            membershipId: ctx.membershipId,
            openIfAvailable: input.openIfAvailable,
          });
          sessionId = resolved.session.id;
          tableId = resolved.table.id;
          tableNumber = resolved.table.tableNumber;
          tableLabel = resolved.table.label;
        } else if (input.orderType === 'COUNTER' || input.orderType === 'TAKEAWAY') {
          resolvedOrderType =
            input.orderType === 'TAKEAWAY' ? PrismaOrderType.TAKEAWAY : PrismaOrderType.COUNTER;
          const virtualSession = await tx.diningSession.create({
            data: {
              tenantId: ctx.tenantId,
              outletId: ctx.outletId,
              tableId: null,
              orderType: resolvedOrderType,
              status: PrismaDiningSessionStatus.ACTIVE,
              openedByMembershipId: ctx.membershipId ?? null,
            },
          });
          sessionId = virtualSession.id;
          tableId = virtualSession.id;
          tableNumber = resolvedOrderType === PrismaOrderType.TAKEAWAY ? 'Takeaway' : 'Counter';
        } else {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Offline order requires a valid sessionId, tableId, or COUNTER/TAKEAWAY type.',
          });
        }

        const result = await this.executePlaceOrderTx({
          tx,
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          sessionId,
          tableId,
          tableNumber,
          tableLabel,
          orderType: resolvedOrderType,
          idempotencyKey,
          dto: input.dto,
          actor: {
            source: OrderSource.STAFF_POS,
            placedByMembershipId: ctx.membershipId,
            actorType: 'STAFF',
            actorId: ctx.userId,
          },
        });

        if (!result.idempotentReplay) {
          await tx.auditLog.create({
            data: {
              tenantId: ctx.tenantId,
              actorUserId: ctx.userId,
              actorRole: ctx.role,
              action: 'OFFLINE_ORDER_SYNCED',
              entityType: 'Order',
              entityId: result.order.id,
              afterJson: {
                outletId: ctx.outletId,
                sessionId,
                orderType: resolvedOrderType,
                kotNumber: result.order.kotNumber,
                subtotalPaise: result.order.subtotalPaise,
                idempotencyKey,
              },
              ipAddress,
            },
          });
        }

        return result;
      }, ctx.tenantId);
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        const replayed = await this.prisma.runInTenantTx(
          (tx) =>
            tx.order.findFirst({
              where: { idempotencyKey, outletId: ctx.outletId },
              include: { items: { orderBy: { createdAt: 'asc' } } },
            }),
          ctx.tenantId,
        );
        if (replayed) {
          return { order: replayed, idempotentReplay: true };
        }
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: 'Idempotency-Key conflict across outlets or concurrent replay.',
        });
      }
      throw err;
    }
  }

  // ============================================================================
  // CUSTOMER QR ENTRY, SESSION JOIN, ORDER PLACEMENT & STATUS POLLING
  // ============================================================================

  async joinSessionViaQr(rawToken: string, dto: JoinSessionDto) {
    const resolved = await this.tablesService.verifyQrTokenAndGetTable(rawToken);
    this.assertResolvedQrOrderingAllowed(resolved.tenant_status);

    const txResult = await this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.diningSession.findFirst({
        where: {
          tableId: resolved.table_id,
          status: { not: PrismaDiningSessionStatus.CLOSED },
        },
      });

      if (!session || session.status !== PrismaDiningSessionStatus.ACTIVE) {
        throw new ConflictException({
          code: ErrorCode.SESSION_NOT_ACTIVE,
          message:
            session?.status === PrismaDiningSessionStatus.BILL_REQUESTED
              ? 'Bill has already been requested for this table. Checkout is in progress.'
              : session?.status === PrismaDiningSessionStatus.SETTLED
                ? 'This table session is settled and awaiting reset.'
                : 'Table session has not been started yet. Please ask your waiter to activate your table.',
        });
      }

      let guestStatus: PrismaGuestJoinStatus = PrismaGuestJoinStatus.PENDING_APPROVAL;

      if (dto.joinCode) {
        const redisJoinKey = `ordino:lock:join:${session.id}`;
        const redisLookup = this.redisHealth
          ? await this.redisHealth.getLockoutState(redisJoinKey)
          : { handledByRedis: false, state: null };
        const joinLock = redisLookup.handledByRedis
          ? redisLookup.state
          : this.failedJoinAttempts.get(session.id);
        if (joinLock && joinLock.lockedUntil > Date.now()) {
          throw new ForbiddenException({
            code: ErrorCode.INVALID_JOIN_CODE,
            message:
              'Too many invalid join code attempts. Please ask your waiter for a fresh code.',
          });
        }
        const isRevoked = !session.joinCode;
        const isExpired = Boolean(
          session.joinCodeExpiresAt && session.joinCodeExpiresAt <= new Date(),
        );
        if (isRevoked || isExpired || !this.verifyJoinCodeMatches(dto.joinCode, session.joinCode)) {
          const priorCount =
            joinLock && (joinLock.lockedUntil === 0 || joinLock.lockedUntil > Date.now())
              ? joinLock.count
              : 0;
          const nextCount = priorCount + 1;
          const lockExceeded = nextCount >= MAX_FAILED_JOIN_CODE_ATTEMPTS;
          const nextLockedUntil = lockExceeded ? Date.now() + JOIN_CODE_TTL_MS : 0;
          if (redisLookup.handledByRedis && this.redisHealth) {
            await this.redisHealth.setLockoutState(
              redisJoinKey,
              nextCount,
              nextLockedUntil,
              JOIN_CODE_TTL_MS,
            );
          } else {
            this.failedJoinAttempts.set(session.id, {
              count: nextCount,
              lockedUntil: nextLockedUntil,
            });
          }
          const message = lockExceeded
            ? 'Too many invalid join code attempts. This code has been revoked; ask your waiter for a new code.'
            : isRevoked || isExpired
              ? 'This table join code has expired or been revoked. Please ask your waiter for a fresh code.'
              : 'Invalid table join code. Please check the 4-digit code with your waiter.';
          if (lockExceeded && session.joinCode) {
            // Commit join-code revocation outside an exception rollback so brute-force lock persists in PostgreSQL.
            await tx.diningSession.update({
              where: { id: session.id },
              data: { joinCode: null, joinCodeExpiresAt: null },
            });
            return {
              __joinError: {
                code: ErrorCode.INVALID_JOIN_CODE,
                message,
              },
            };
          }
          throw new ForbiddenException({
            code: ErrorCode.INVALID_JOIN_CODE,
            message,
          });
        }
        if (redisLookup.handledByRedis && this.redisHealth) {
          await this.redisHealth.clearLockoutState(redisJoinKey);
        } else {
          this.failedJoinAttempts.delete(session.id);
        }
        guestStatus = PrismaGuestJoinStatus.APPROVED;
      } else if (resolved.require_waiter_approval === false) {
        if (resolved.table_pin_enabled !== false) {
          throw new ForbiddenException({
            code: ErrorCode.INVALID_JOIN_CODE,
            message: 'A 4-digit table join code is required to join this table.',
          });
        }
        guestStatus = PrismaGuestJoinStatus.APPROVED;
      }

      const rawGuestToken = generateOpaqueToken(32);
      const guestTokenHash = sha256Hex(rawGuestToken);
      const existingCount = await tx.sessionGuest.count({
        where: { sessionId: session.id },
      });

      const guest = await tx.sessionGuest.create({
        data: {
          tenantId: resolved.tenant_id,
          sessionId: session.id,
          guestTokenHash,
          displayLabel: dto.displayLabel?.trim() || `Guest ${existingCount + 1}`,
          status: guestStatus,
          ...(guestStatus === PrismaGuestJoinStatus.APPROVED ? { approvedAt: new Date() } : {}),
        },
      });

      await this.emitSessionOutboxEvent(tx, {
        tenantId: resolved.tenant_id,
        outletId: resolved.outlet_id,
        sessionId: session.id,
        tableId: resolved.table_id,
        status: session.status,
        action: 'guest_joined',
      });

      return {
        guestToken: rawGuestToken,
        guestId: guest.id,
        displayLabel: guest.displayLabel,
        status: guest.status,
        sessionId: session.id,
        tableNumber: resolved.table_number,
      };
    }, resolved.tenant_id);

    if ('__joinError' in txResult) {
      throw new ForbiddenException(txResult.__joinError);
    }
    return txResult;
  }

  async getCustomerSessionState(rawToken: string, rawGuestToken?: string) {
    if (!rawGuestToken || rawGuestToken.trim().length < 20) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'Guest session token is required.',
      });
    }

    const resolved = await this.tablesService.verifyQrTokenAndGetTable(rawToken);
    const guestHash = sha256Hex(rawGuestToken.trim());

    return this.prisma.runInTenantTx(async (tx) => {
      const session = await tx.diningSession.findFirst({
        where: {
          tableId: resolved.table_id,
          status: { not: PrismaDiningSessionStatus.CLOSED },
        },
        include: {
          outlet: { select: { gstRateBps: true } },
        },
      });

      if (!session) {
        return {
          hasActiveSession: false,
          lifecycleStage: 'AVAILABLE' as const,
          sessionStatus: null,
          guestStatus: null,
          orders: [],
          runningTotalPaise: 0,
          balance: computeSessionBalanceSummary([], 500),
        };
      }

      const lifecycleStage = mapSessionStatusToStage(
        session.status as unknown as SharedDiningSessionStatus,
      );

      const guest = await tx.sessionGuest.findFirst({
        where: { sessionId: session.id, guestTokenHash: guestHash },
      });

      if (!guest || guest.status === PrismaGuestJoinStatus.REVOKED) {
        return {
          hasActiveSession: true,
          lifecycleStage,
          sessionStatus: session.status,
          guestStatus: guest?.status ?? null,
          orders: [],
          runningTotalPaise: 0,
        };
      }

      await tx.sessionGuest.update({
        where: { id: guest.id },
        data: { lastSeenAt: new Date() },
      });

      if (guest.status !== PrismaGuestJoinStatus.APPROVED) {
        return {
          hasActiveSession: true,
          lifecycleStage,
          sessionStatus: session.status,
          guestStatus: guest.status,
          displayLabel: guest.displayLabel,
          orders: [],
          runningTotalPaise: 0,
        };
      }

      const orders = await tx.order.findMany({
        where: { sessionId: session.id },
        orderBy: [{ roundNumber: 'asc' }, { createdAt: 'asc' }],
        include: {
          items: { orderBy: { createdAt: 'asc' } },
        },
      });

      const gstRateBps =
        (session as { outlet?: { gstRateBps?: number } }).outlet?.gstRateBps ?? 500;
      const balance = computeSessionBalanceSummary(orders, gstRateBps);

      const rawBill = await tx.bill?.findFirst?.({
        where: { sessionId: session.id, status: { not: PrismaBillStatus.VOID } },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          billNumber: true,
          status: true,
          subtotalPaise: true,
          discountPaise: true,
          discountReason: true,
          taxMode: true,
          gstRateBps: true,
          cgstPaise: true,
          sgstPaise: true,
          roundOffPaise: true,
          totalPaise: true,
          paidPaise: true,
          refundedPaise: true,
          finalizedAt: true,
          paidAt: true,
        },
      });
      const activeBill = rawBill
        ? {
            ...rawBill,
            netPaidPaise: Math.max(0, rawBill.paidPaise - rawBill.refundedPaise),
            duePaise: Math.max(
              0,
              rawBill.totalPaise - Math.max(0, rawBill.paidPaise - rawBill.refundedPaise),
            ),
          }
        : null;

      return {
        hasActiveSession: true,
        sessionId: session.id,
        lifecycleStage,
        sessionStatus: session.status,
        billRequestedAt: session.billRequestedAt ?? null,
        settledAt: session.settledAt ?? null,
        guestStatus: guest.status,
        displayLabel: guest.displayLabel,
        orders,
        runningTotalPaise: balance.subtotalPaise,
        balance,
        activeBill,
      };
    }, resolved.tenant_id);
  }

  async placeCustomerOrder(
    rawToken: string,
    rawGuestTokenInput: string | undefined,
    dto: PlaceCustomerOrderDto,
    rawIdempotencyKey?: string,
  ) {
    let rawGuestToken = rawGuestTokenInput?.trim();
    const resolved = await this.tablesService.verifyQrTokenAndGetTable(rawToken);
    this.assertResolvedQrOrderingAllowed(resolved.tenant_status);

    if (!rawGuestToken || rawGuestToken.length < 20) {
      if (resolved.require_waiter_approval !== false || resolved.table_pin_enabled === true) {
        throw new UnauthorizedException({
          code: ErrorCode.GUEST_NOT_APPROVED,
          message: 'Join the table session before placing an order.',
        });
      }
      rawGuestToken = generateOpaqueToken(32);
    }

    const idempotencyKey = this.assertIdempotencyKey(rawIdempotencyKey);
    const guestHash = sha256Hex(rawGuestToken);

    try {
      return await this.prisma.runInTenantTx(async (tx) => {
        const outletSettings = await tx.outletSettings?.findUnique?.({
          where: { outletId: resolved.outlet_id },
        });
        if (outletSettings && outletSettings.qrOrderingEnabled === false) {
          throw new BadRequestException({
            code: ErrorCode.QR_ORDERING_DISABLED,
            message: 'Digital QR ordering is currently disabled for this outlet.',
          });
        }

        const existingSession = await tx.diningSession.findFirst({
          where: {
            tableId: resolved.table_id,
            status: { not: PrismaDiningSessionStatus.CLOSED },
          },
        });

        if (existingSession) {
          if (
            existingSession.status === PrismaDiningSessionStatus.BILL_REQUESTED ||
            existingSession.status === PrismaDiningSessionStatus.SETTLED
          ) {
            throw new ConflictException({
              code: ErrorCode.SESSION_NOT_ACTIVE,
              message:
                existingSession.status === PrismaDiningSessionStatus.SETTLED
                  ? 'Table session is settled and awaiting reset before seating a new party.'
                  : 'Table is awaiting checkout settlement and cannot accept new orders.',
            });
          }
        }

        let session =
          existingSession && existingSession.status === PrismaDiningSessionStatus.ACTIVE
            ? existingSession
            : null;

        if (!session) {
          if (resolved.require_waiter_approval !== false) {
            throw new ConflictException({
              code: ErrorCode.SESSION_NOT_ACTIVE,
              message: 'This table does not have an active dining session for ordering.',
            });
          }

          // Frictionless: auto-open dining session on first customer order
          session = await tx.diningSession.create({
            data: {
              tenantId: resolved.tenant_id,
              outletId: resolved.outlet_id,
              tableId: resolved.table_id,
              status: PrismaDiningSessionStatus.ACTIVE,
            },
          });
          await tx.restaurantTable.update({
            where: { id: resolved.table_id },
            data: { status: PrismaTableStatus.OCCUPIED },
          });
        }

        let guest = await tx.sessionGuest.findFirst({
          where: {
            sessionId: session.id,
            guestTokenHash: guestHash,
          },
        });

        if (!guest) {
          if (resolved.require_waiter_approval !== false) {
            throw new ForbiddenException({
              code: ErrorCode.GUEST_NOT_APPROVED,
              message: 'Join the table session before placing an order.',
            });
          }
          const existingCount = await tx.sessionGuest.count({
            where: { sessionId: session.id },
          });
          guest = await tx.sessionGuest.create({
            data: {
              tenantId: resolved.tenant_id,
              sessionId: session.id,
              guestTokenHash: guestHash,
              displayLabel: `Guest ${existingCount + 1}`,
              status: PrismaGuestJoinStatus.APPROVED,
              approvedAt: new Date(),
            },
          });
        } else if (guest.status === PrismaGuestJoinStatus.PENDING_APPROVAL) {
          if (resolved.require_waiter_approval !== false) {
            throw new ForbiddenException({
              code: ErrorCode.GUEST_NOT_APPROVED,
              message: 'Waiting for waiter approval before ordering.',
            });
          }
          guest = await tx.sessionGuest.update({
            where: { id: guest.id },
            data: {
              status: PrismaGuestJoinStatus.APPROVED,
              approvedAt: new Date(),
              lastSeenAt: new Date(),
            },
          });
        } else if (guest.status !== PrismaGuestJoinStatus.APPROVED) {
          throw new ForbiddenException({
            code: ErrorCode.GUEST_NOT_APPROVED,
            message: 'Your guest access is not active for this table.',
          });
        } else {
          await tx.sessionGuest.update({
            where: { id: guest.id },
            data: { lastSeenAt: new Date() },
          });
        }

        const placed = await this.executePlaceOrderTx({
          tx,
          tenantId: resolved.tenant_id,
          outletId: resolved.outlet_id,
          sessionId: session.id,
          tableId: resolved.table_id,
          tableNumber: resolved.table_number,
          tableLabel: resolved.table_label,
          idempotencyKey,
          dto,
          actor: {
            source: OrderSource.CUSTOMER_QR,
            guestId: guest.id,
            actorType: 'CUSTOMER',
            actorId: guest.id,
          },
        });

        return {
          ...placed,
          guestToken: rawGuestToken,
          guestId: guest.id,
          sessionId: session.id,
        };
      }, resolved.tenant_id);
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        const replayed = await this.prisma.runInTenantTx(async (tx) => {
          const order = await tx.order.findFirst({
            where: { idempotencyKey, outletId: resolved.outlet_id },
            include: { items: { orderBy: { createdAt: 'asc' } } },
          });
          return order ? this.loadOrderSnapshot(tx, order.id) : null;
        }, resolved.tenant_id);

        if (replayed) {
          return { order: replayed, idempotentReplay: true };
        }
      }
      throw err;
    }
  }

  private async assertTenantOrderingActive(tx: Prisma.TransactionClient, tenantId: string) {
    const tenant = await tx.tenant?.findUnique?.({
      where: { id: tenantId },
      select: { status: true },
    });
    if (!tenant) return;

    if (tenant.status === PrismaTenantStatus.REJECTED) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_REJECTED,
        message: 'Restaurant registration was rejected. Ordering is disabled.',
      });
    }

    if (tenant.status === PrismaTenantStatus.SUSPENDED) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_SUSPENDED,
        message: 'Restaurant account is suspended. New tables and orders are blocked.',
      });
    }

    if (tenant.status === PrismaTenantStatus.LOCKED) {
      throw new ForbiddenException({
        code: ErrorCode.SUBSCRIPTION_LOCKED,
        message:
          'Subscription expired or suspension pending. New tables and orders are disabled; only open table settlement is allowed.',
      });
    }
  }

  private assertResolvedQrOrderingAllowed(tenantStatus: string | undefined) {
    if (tenantStatus === 'REJECTED') {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_REJECTED,
        message: 'Restaurant is unavailable for ordering.',
      });
    }
    if (tenantStatus === 'SUSPENDED') {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_SUSPENDED,
        message: 'Restaurant account is temporarily unavailable for new orders.',
      });
    }
    if (tenantStatus === 'LOCKED') {
      throw new ForbiddenException({
        code: ErrorCode.SUBSCRIPTION_LOCKED,
        message:
          'New ordering is paused at this restaurant right now. Existing diners can still view their bill and complete payment.',
      });
    }
  }
}
