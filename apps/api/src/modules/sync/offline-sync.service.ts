import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { hasAllPermissions, type Permission, Permissions } from '@autonex/permissions';
import {
  type ActorRole,
  ErrorCode,
  MutationExecutionResult,
  OfflineMutationType,
  StaffRole,
  SyncBatchResponse,
  validateIdempotencyKey,
} from '@autonex/shared';
import { isUUID } from 'class-validator';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OrderingService } from '../ordering/ordering.service';
import { MANUAL_PAYMENT_METHODS, type ManualPaymentMethod } from '../payments/dto/payments.dto';
import { PaymentsService } from '../payments/payments.service';
import { TableOperationsService } from '../tables/table-operations.service';
import { BootstrapQueryDto, SyncBatchDto } from './dto/sync.dto';

interface MutationAuthPolicy {
  roles: readonly ActorRole[];
  permissions: readonly Permission[];
}

const MUTATION_AUTH_POLICY: Record<OfflineMutationType, MutationAuthPolicy> = {
  [OfflineMutationType.CREATE_ORDER]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER],
    permissions: [Permissions.ORDER_CREATE],
  },
  [OfflineMutationType.FIRE_KOT]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER],
    permissions: [Permissions.ORDER_CREATE],
  },
  [OfflineMutationType.TRANSFER_TABLE]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER],
    permissions: [Permissions.TABLE_OPERATIONS],
  },
  [OfflineMutationType.RECORD_PAYMENT]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
    permissions: [Permissions.PAYMENT_MANAGE],
  },
  [OfflineMutationType.GENERATE_BILL]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
    permissions: [Permissions.BILLING_MANAGE],
  },
  [OfflineMutationType.CANCEL_KOT_ITEM]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER],
    permissions: [Permissions.APPROVAL_MANAGE],
  },
  [OfflineMutationType.MERGE_TABLES]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER],
    permissions: [Permissions.TABLE_OPERATIONS],
  },
  [OfflineMutationType.DRAWER_TRANSACTION]: {
    roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
    permissions: [Permissions.PAYMENT_MANAGE],
  },
};

const CONFLICT_ERROR_CODES = new Set<string>([
  ErrorCode.CONFLICT,
  ErrorCode.BILL_ALREADY_PAID,
  ErrorCode.BILL_VOIDED,
  ErrorCode.SESSION_NOT_ACTIVE,
  ErrorCode.OUT_OF_STOCK,
  ErrorCode.STALE_MENU_PRICE,
]);

@Injectable()
export class OfflineSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orderingService: OrderingService,
    private readonly paymentsService: PaymentsService,
    private readonly tableOperationsService: TableOperationsService,
  ) {}

  private extractErrorCode(err: unknown): string | undefined {
    if (!(err instanceof HttpException)) return undefined;
    const response = err.getResponse();
    if (typeof response === 'object' && response !== null && 'code' in response) {
      return String((response as { code?: unknown }).code);
    }
    return undefined;
  }

  private assertMutationAuthorized(role: ActorRole, type: OfflineMutationType): void {
    const policy = MUTATION_AUTH_POLICY[type];
    if (
      !policy ||
      !policy.roles.includes(role) ||
      !hasAllPermissions(role, [...policy.permissions])
    ) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: `Role ${role} is not authorized to replay ${type} offline mutations.`,
      });
    }
  }

  private async resolveAuthorizedOutletScope(
    tx: any,
    principal: AuthenticatedPrincipal,
    targetOutletId: string,
  ): Promise<AuthenticatedPrincipal> {
    if (!principal.tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Tenant context is required for offline sync.',
      });
    }

    if (
      principal.role !== StaffRole.OWNER &&
      principal.outletId &&
      principal.outletId !== targetOutletId
    ) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Cross-outlet offline sync access is denied.',
      });
    }

    const targetOutlet = await tx.outlet?.findFirst?.({
      where: {
        id: targetOutletId,
        tenantId: principal.tenantId,
        deletedAt: null,
        isActive: true,
      },
      select: { id: true, tenantId: true, isActive: true },
    });
    if (!targetOutlet) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Target outlet is invalid or inaccessible for this tenant.',
      });
    }

    let resolvedMembershipId = principal.membershipId;
    if (principal.role === StaffRole.OWNER) {
      const ownerMembership = await tx.membership?.findFirst?.({
        where: {
          tenantId: principal.tenantId,
          userId: principal.userId,
          role: StaffRole.OWNER,
          isActive: true,
          deletedAt: null,
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, outletId: true },
      });
      if (!ownerMembership) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: 'Active owner membership is required for offline sync.',
        });
      }
      resolvedMembershipId = ownerMembership.id;
    } else {
      const outletMembership = await tx.membership?.findFirst?.({
        where: {
          tenantId: principal.tenantId,
          outletId: targetOutletId,
          userId: principal.userId,
          isActive: true,
          deletedAt: null,
        },
        select: { id: true, role: true },
      });
      if (!outletMembership || String(outletMembership.role) !== String(principal.role)) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: 'Active outlet membership matching your role is required for offline sync.',
        });
      }
      resolvedMembershipId = outletMembership.id;
    }

    return {
      ...principal,
      outletId: targetOutletId,
      membershipId: resolvedMembershipId,
    };
  }

  private parseOrderMutationPayload(raw: Record<string, unknown>) {
    const tableId =
      typeof raw.tableId === 'string' && raw.tableId.trim().length > 0
        ? raw.tableId.trim()
        : undefined;
    if (tableId && !isUUID(tableId)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid tableId in offline order payload.',
      });
    }

    const sessionId =
      typeof raw.sessionId === 'string' && raw.sessionId.trim().length > 0
        ? raw.sessionId.trim()
        : undefined;
    if (sessionId && !isUUID(sessionId)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid sessionId in offline order payload.',
      });
    }

    const rawOrderType =
      typeof raw.orderType === 'string' ? raw.orderType.trim().toUpperCase() : undefined;
    if (rawOrderType && !['DINE_IN', 'COUNTER', 'TAKEAWAY'].includes(rawOrderType)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: `Unsupported offline orderType: ${rawOrderType}.`,
      });
    }
    const orderType = rawOrderType as 'DINE_IN' | 'COUNTER' | 'TAKEAWAY' | undefined;

    if (!Array.isArray(raw.items) || raw.items.length === 0 || raw.items.length > 50) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Offline order requires between 1 and 50 items.',
      });
    }

    const items = raw.items.map((entry: unknown) => {
      if (!entry || typeof entry !== 'object') {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Invalid order item entry in offline payload.',
        });
      }
      const line = entry as Record<string, unknown>;
      const menuItemId = typeof line.menuItemId === 'string' ? line.menuItemId.trim() : '';
      if (!isUUID(menuItemId)) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Each offline order item requires a valid menuItemId UUID.',
        });
      }

      const quantity = Number(line.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Each offline order item quantity must be an integer between 1 and 50.',
        });
      }

      const rawOptions = line.selectedOptionIds ?? line.selectedModifierOptionIds;
      let selectedOptionIds: string[] | undefined;
      if (rawOptions !== undefined) {
        if (
          !Array.isArray(rawOptions) ||
          rawOptions.some((id) => typeof id !== 'string' || !isUUID(id))
        ) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'selectedOptionIds must be valid UUIDs.',
          });
        }
        selectedOptionIds = rawOptions;
      }

      const rawNotes = line.prepNotes ?? line.notes;
      const prepNotes = typeof rawNotes === 'string' ? rawNotes.trim().slice(0, 200) : undefined;

      // Client-supplied pricePaise / amountPaise / name are intentionally ignored;
      // OrderingService resolves authoritative DB pricing and snapshots.
      return {
        menuItemId,
        quantity,
        ...(selectedOptionIds ? { selectedOptionIds } : {}),
        ...(prepNotes ? { prepNotes } : {}),
      };
    });

    const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 250) : undefined;
    const expectedSubtotalPaise =
      typeof raw.expectedSubtotalPaise === 'number' &&
      Number.isInteger(raw.expectedSubtotalPaise) &&
      raw.expectedSubtotalPaise >= 0
        ? raw.expectedSubtotalPaise
        : undefined;
    const openIfAvailable =
      typeof raw.openIfAvailable === 'boolean' ? raw.openIfAvailable : undefined;

    return {
      tableId,
      sessionId,
      orderType,
      openIfAvailable,
      dto: {
        items,
        ...(notes ? { notes } : {}),
        ...(expectedSubtotalPaise !== undefined ? { expectedSubtotalPaise } : {}),
      },
    };
  }

  private parseRecordPaymentPayload(raw: Record<string, unknown>): {
    billId: string;
    method: ManualPaymentMethod;
    amountPaise: number;
    receiptRef?: string;
  } {
    const billId = typeof raw.billId === 'string' ? raw.billId.trim() : '';
    if (!isUUID(billId)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'RECORD_PAYMENT requires a valid billId UUID.',
      });
    }

    const method = raw.method as ManualPaymentMethod;
    if (!MANUAL_PAYMENT_METHODS.includes(method)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: `RECORD_PAYMENT method must be one of: ${MANUAL_PAYMENT_METHODS.join(', ')}.`,
      });
    }

    const amountPaise = Number(raw.amountPaise);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'RECORD_PAYMENT requires a positive integer amountPaise.',
      });
    }

    const receiptRef =
      typeof raw.receiptRef === 'string' && raw.receiptRef.trim().length > 0
        ? raw.receiptRef.trim().slice(0, 120)
        : undefined;

    return { billId, method, amountPaise, receiptRef };
  }

  private parseTransferTablePayload(raw: Record<string, unknown>) {
    const sourceSessionId =
      typeof raw.sourceSessionId === 'string' && raw.sourceSessionId.trim().length > 0
        ? raw.sourceSessionId.trim()
        : undefined;
    if (sourceSessionId && !isUUID(sourceSessionId)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid sourceSessionId UUID in TRANSFER_TABLE payload.',
      });
    }

    const fromTableRaw = raw.fromTableId;
    const fromTableId =
      typeof fromTableRaw === 'string' && fromTableRaw.trim().length > 0
        ? fromTableRaw.trim()
        : undefined;
    if (fromTableId && !isUUID(fromTableId)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid fromTableId UUID in TRANSFER_TABLE payload.',
      });
    }

    const toTableRaw = raw.toTableId ?? raw.targetTableId;
    const toTableId = typeof toTableRaw === 'string' ? toTableRaw.trim() : '';
    if (!isUUID(toTableId)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'TRANSFER_TABLE requires a valid targetTableId/toTableId UUID.',
      });
    }

    if (!sourceSessionId && !fromTableId) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'TRANSFER_TABLE requires sourceSessionId or fromTableId.',
      });
    }

    const reason =
      typeof raw.reason === 'string' && raw.reason.trim().length > 0
        ? raw.reason.trim().slice(0, 200)
        : undefined;
    const managerPin =
      typeof raw.managerPin === 'string' && raw.managerPin.trim().length > 0
        ? raw.managerPin.trim()
        : undefined;

    return { sourceSessionId, fromTableId, toTableId, reason, managerPin };
  }

  /**
   * Fetches lightweight offline cache snapshot for authorized outlet operations.
   * Excludes staff credential/PIN verifiers (`pinHash` / `staffPinHash`) from client payloads.
   */
  async getBootstrapSnapshot(principal: AuthenticatedPrincipal, query: BootstrapQueryDto) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      await this.resolveAuthorizedOutletScope(tx, principal, query.outletId);

      // 1. Categories & Menu Items
      const rawCategories = await tx.category.findMany({
        where: { tenantId: principal.tenantId, outletId: query.outletId, isActive: true },
        include: {
          menuItems: {
            where: { isActive: true },
            include: {
              modifierGroups: {
                include: {
                  options: true,
                },
              },
            },
          },
        },
        orderBy: { sortOrder: 'asc' },
      });

      const categories = rawCategories.map(({ menuItems, ...cat }: any) => ({
        ...cat,
        items: menuItems ?? [],
      }));

      // 2. Tables & Sections
      const tables = await tx.restaurantTable.findMany({
        where: { tenantId: principal.tenantId, outletId: query.outletId, isActive: true },
        orderBy: { tableNumber: 'asc' },
      });

      // 3. Outlet & Tax Settings
      const settings = await tx.outletSettings.findFirst({
        where: { tenantId: principal.tenantId, outletId: query.outletId },
      });

      // 4. Printers configuration
      const printers = await tx.printerDevice.findMany({
        where: { tenantId: principal.tenantId, outletId: query.outletId, isActive: true },
      });

      return {
        tenantId: principal.tenantId,
        outletId: query.outletId,
        syncedAt: new Date().toISOString(),
        categories,
        tables,
        settings,
        printers,
      };
    }, principal.tenantId);
  }

  /**
   * Processes a queued batch of offline client mutations idempotently through
   * service-layer authorization, outlet membership verification, and audit logging.
   */
  async processBatchReplay(
    principal: AuthenticatedPrincipal,
    dto: SyncBatchDto,
  ): Promise<SyncBatchResponse> {
    const scopedPrincipal = await this.prisma.runInTenantTx(
      (tx: any) => this.resolveAuthorizedOutletScope(tx, principal, dto.outletId),
      principal.tenantId,
    );

    // Pre-verify role & permission eligibility for every mutation in the batch before any writes
    for (const item of dto.mutations) {
      this.assertMutationAuthorized(scopedPrincipal.role, item.type);
    }

    const results: MutationExecutionResult[] = [];
    let successCount = 0;
    let failureCount = 0;
    let conflictCount = 0;

    for (const item of dto.mutations) {
      if (!validateIdempotencyKey(item.idempotencyKey)) {
        results.push({
          mutationId: item.id,
          idempotencyKey: item.idempotencyKey,
          status: 'FAILED',
          error: 'Invalid idempotency key format.',
        });
        failureCount++;
        continue;
      }

      try {
        switch (item.type) {
          case OfflineMutationType.CREATE_ORDER:
          case OfflineMutationType.FIRE_KOT: {
            const parsed = this.parseOrderMutationPayload(item.payload);
            const orderResult = await this.orderingService.placeOfflineStaffOrder(
              scopedPrincipal,
              parsed,
              item.idempotencyKey,
            );

            results.push({
              mutationId: item.id,
              idempotencyKey: item.idempotencyKey,
              status: 'SUCCESS',
              data: {
                orderId: orderResult.order.id,
                kotNumber: orderResult.order.kotNumber,
                roundNumber: orderResult.order.roundNumber,
                subtotalPaise: orderResult.order.subtotalPaise,
                ...(orderResult.idempotentReplay ? { idempotentReplay: true } : {}),
              },
            });
            successCount++;
            break;
          }

          case OfflineMutationType.RECORD_PAYMENT: {
            const parsed = this.parseRecordPaymentPayload(item.payload);
            const paymentResult = await this.paymentsService.recordManualPayment(
              scopedPrincipal,
              parsed.billId,
              {
                method: parsed.method,
                amountPaise: parsed.amountPaise,
                ...(parsed.receiptRef ? { receiptRef: parsed.receiptRef } : {}),
              },
              item.idempotencyKey,
            );

            results.push({
              mutationId: item.id,
              idempotencyKey: item.idempotencyKey,
              status: 'SUCCESS',
              data: {
                billId: paymentResult.bill.id,
                status: paymentResult.bill.status,
                paidPaise: paymentResult.bill.paidPaise,
                attemptId: paymentResult.attempt?.id ?? null,
                ...(paymentResult.idempotentReplay ? { idempotentReplay: true } : {}),
              },
            });
            successCount++;
            break;
          }

          case OfflineMutationType.TRANSFER_TABLE: {
            const parsed = this.parseTransferTablePayload(item.payload);
            const resolution = await this.prisma.runInTenantTx(async (tx: any) => {
              if (parsed.sourceSessionId) {
                const session = await tx.diningSession.findFirst({
                  where: {
                    id: parsed.sourceSessionId,
                    tenantId: scopedPrincipal.tenantId,
                    outletId: scopedPrincipal.outletId,
                  },
                });
                if (!session) {
                  throw new BadRequestException({
                    code: ErrorCode.NOT_FOUND,
                    message: 'Source dining session not found in authorized outlet.',
                  });
                }
                if (!['ACTIVE', 'BILL_REQUESTED'].includes(String(session.status))) {
                  throw new ConflictException({
                    code: ErrorCode.SESSION_NOT_ACTIVE,
                    message: 'Source dining session is not active on server.',
                  });
                }
                if (!session.tableId) {
                  throw new BadRequestException({
                    code: ErrorCode.VALIDATION_ERROR,
                    message:
                      'Counter or takeaway sessions cannot be transferred to a dining table.',
                  });
                }
                // Idempotent replay ONLY when a prior committed TABLE_TRANSFERRED audit log
                // confirms this exact session was already transferred to the destination table.
                if (session.tableId === parsed.toTableId && tx.auditLog?.findFirst) {
                  const priorTransfer = await tx.auditLog.findFirst({
                    where: {
                      tenantId: scopedPrincipal.tenantId,
                      action: 'TABLE_TRANSFERRED',
                      entityId: session.id,
                    },
                    orderBy: { createdAt: 'desc' },
                    select: { id: true, afterJson: true },
                  });
                  const after = (priorTransfer?.afterJson ?? null) as Record<
                    string,
                    unknown
                  > | null;
                  if (
                    priorTransfer &&
                    (!after?.toTableId || after.toTableId === parsed.toTableId)
                  ) {
                    return {
                      alreadyTransferred: true as const,
                      sessionId: session.id as string,
                      fromTableId: parsed.fromTableId ?? (session.tableId as string),
                      toTableId: session.tableId as string,
                    };
                  }
                }
                if (parsed.fromTableId && session.tableId !== parsed.fromTableId) {
                  throw new ConflictException({
                    code: ErrorCode.CONFLICT,
                    message: `Source session has already moved to another table (${session.tableId}); refusing to overwrite newer server state.`,
                  });
                }
                return {
                  alreadyTransferred: false as const,
                  fromTableId: session.tableId as string,
                };
              }
              return {
                alreadyTransferred: false as const,
                fromTableId: parsed.fromTableId!,
              };
            }, scopedPrincipal.tenantId);

            if (resolution.alreadyTransferred) {
              results.push({
                mutationId: item.id,
                idempotencyKey: item.idempotencyKey,
                status: 'SUCCESS',
                data: {
                  sessionId: resolution.sessionId,
                  fromTableId: resolution.fromTableId,
                  targetTableId: resolution.toTableId,
                  status: 'TRANSFERRED',
                  idempotentReplay: true,
                },
              });
              successCount++;
              break;
            }

            const transferResult = await this.tableOperationsService.transferTable({
              tenantId: scopedPrincipal.tenantId!,
              outletId: scopedPrincipal.outletId!,
              fromTableId: resolution.fromTableId,
              toTableId: parsed.toTableId,
              staffMembershipId: scopedPrincipal.membershipId!,
              staffUserId: scopedPrincipal.userId,
              reason: parsed.reason ?? 'Offline table transfer replay',
              managerPin: parsed.managerPin,
            });

            results.push({
              mutationId: item.id,
              idempotencyKey: item.idempotencyKey,
              status: 'SUCCESS',
              data: {
                sessionId: transferResult.sessionId,
                fromTableId: transferResult.fromTableId,
                targetTableId: transferResult.toTableId,
                status: 'TRANSFERRED',
              },
            });
            successCount++;
            break;
          }

          case OfflineMutationType.GENERATE_BILL:
          case OfflineMutationType.CANCEL_KOT_ITEM:
          case OfflineMutationType.MERGE_TABLES:
          case OfflineMutationType.DRAWER_TRANSACTION:
          default: {
            results.push({
              mutationId: item.id,
              idempotencyKey: item.idempotencyKey,
              status: 'FAILED',
              error: `Offline replay for ${item.type} is not supported; execute this operation online.`,
            });
            failureCount++;
            break;
          }
        }
      } catch (err: unknown) {
        if (err instanceof ForbiddenException) {
          throw err;
        }
        const errCode = this.extractErrorCode(err);
        const safeErrorMessage = err instanceof HttpException ? err.message : null;
        if (err instanceof ConflictException || (errCode && CONFLICT_ERROR_CODES.has(errCode))) {
          results.push({
            mutationId: item.id,
            idempotencyKey: item.idempotencyKey,
            status: 'CONFLICT',
            error: safeErrorMessage ?? 'Mutation conflict detected on server.',
          });
          conflictCount++;
        } else {
          results.push({
            mutationId: item.id,
            idempotencyKey: item.idempotencyKey,
            status: 'FAILED',
            error: safeErrorMessage ?? 'Offline mutation replay failed.',
          });
          failureCount++;
        }
      }
    }

    return {
      successCount,
      failureCount,
      conflictCount,
      results,
    };
  }
}
