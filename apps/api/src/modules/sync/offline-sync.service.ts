import { Injectable } from '@nestjs/common';
import {
  MutationExecutionResult,
  OfflineMutation,
  OfflineMutationType,
  resolveConflictDecision,
  SyncBatchResponse,
  validateIdempotencyKey,
} from '@autonex/shared';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BootstrapQueryDto, SyncBatchDto } from './dto/sync.dto';

@Injectable()
export class OfflineSyncService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Fetches lightweight offline cache snapshot for local client operation
   */
  async getBootstrapSnapshot(principal: AuthenticatedPrincipal, query: BootstrapQueryDto) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      // 1. Categories & Menu Items
      const categories = await tx.category.findMany({
        where: { tenantId: principal.tenantId, outletId: query.outletId, isActive: true },
        include: {
          items: {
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

      // 2. Tables & Sections
      const tables = await tx.restaurantTable.findMany({
        where: { tenantId: principal.tenantId, outletId: query.outletId, isActive: true },
        orderBy: { tableNumber: 'asc' },
      });

      // 3. Outlet & Tax Settings
      const settings = await tx.outletSettings.findFirst({
        where: { tenantId: principal.tenantId, outletId: query.outletId },
      });

      // 4. Staff PIN verifiers (offline waiter quick PIN auth)
      const memberships = await tx.membership.findMany({
        where: {
          tenantId: principal.tenantId,
          outletId: query.outletId,
          isActive: true,
          pinHash: { not: null },
        },
        include: {
          user: {
            select: { id: true, name: true, phone: true },
          },
          role: {
            select: { code: true, name: true },
          },
        },
      });

      const offlineStaffAuth = memberships.map((m: any) => ({
        membershipId: m.id,
        userId: m.userId,
        name: m.user.name,
        role: m.role.code,
        pinHash: m.pinHash,
      }));

      // 5. Printers configuration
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
        offlineStaffAuth,
        printers,
      };
    }, principal.tenantId);
  }

  /**
   * Processes a queued batch of offline client mutations idempotently
   */
  async processBatchReplay(
    principal: AuthenticatedPrincipal,
    dto: SyncBatchDto,
  ): Promise<SyncBatchResponse> {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const results: MutationExecutionResult[] = [];
      let successCount = 0;
      let failureCount = 0;
      let conflictCount = 0;

      for (const item of dto.mutations) {
        // Validate idempotency key structure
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
              // Check if order with this idempotency key was already created
              const existingOrder = await tx.order.findFirst({
                where: {
                  tenantId: principal.tenantId,
                  idempotencyKey: item.idempotencyKey,
                },
                include: { items: true },
              });

              const decision = resolveConflictDecision(
                item as unknown as OfflineMutation,
                existingOrder,
              );

              if (decision.action === 'SKIP_ALREADY_PROCESSED') {
                results.push({
                  mutationId: item.id,
                  idempotencyKey: item.idempotencyKey,
                  status: 'SUCCESS',
                  data: {
                    orderId: existingOrder!.id,
                    orderNumber: existingOrder!.orderNumber,
                    idempotentReplay: true,
                  },
                });
                successCount++;
                break;
              }

              // Otherwise create the order
              const payload = item.payload as any;
              const sessionId = payload.sessionId;
              const itemsList = Array.isArray(payload.items) ? payload.items : [];

              // Calculate sequence token
              const nextSeq = await tx.order.count({
                where: { tenantId: principal.tenantId, outletId: dto.outletId },
              });
              const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${nextSeq + 1}`;

              let createdOrder;
              try {
                createdOrder = await tx.order.create({
                  data: {
                    tenantId: principal.tenantId,
                    outletId: dto.outletId,
                    sessionId: sessionId ?? null,
                    orderNumber,
                    idempotencyKey: item.idempotencyKey,
                    orderType: payload.orderType ?? 'DINE_IN',
                    tokenNumber: payload.tokenNumber ?? (nextSeq % 999) + 1,
                    customerName: payload.customerName,
                    customerPhone: payload.customerPhone,
                    items: {
                      create: itemsList.map((line: any) => ({
                        tenantId: principal.tenantId,
                        menuItemId: line.menuItemId,
                        name: line.name ?? 'Item',
                        quantity: line.quantity ?? 1,
                        pricePaise: line.pricePaise ?? line.amountPaise ?? 0,
                        notes: line.notes,
                      })),
                    },
                  },
                });
              } catch (err: any) {
                // Handle concurrent race collision on unique idempotencyKey (Prisma P2002)
                if (err?.code === 'P2002' || String(err?.message).includes('idempotencyKey')) {
                  const resolved = await tx.order.findFirst({
                    where: { tenantId: principal.tenantId, idempotencyKey: item.idempotencyKey },
                  });
                  results.push({
                    mutationId: item.id,
                    idempotencyKey: item.idempotencyKey,
                    status: 'SUCCESS',
                    data: {
                      orderId: resolved?.id,
                      orderNumber: resolved?.orderNumber,
                      idempotentReplay: true,
                    },
                  });
                  successCount++;
                  break;
                }
                throw err;
              }

              results.push({
                mutationId: item.id,
                idempotencyKey: item.idempotencyKey,
                status: 'SUCCESS',
                data: {
                  orderId: createdOrder.id,
                  orderNumber: createdOrder.orderNumber,
                  tokenNumber: createdOrder.tokenNumber,
                },
              });
              successCount++;
              break;
            }

            case OfflineMutationType.RECORD_PAYMENT: {
              const payload = item.payload as any;
              const billId = payload.billId;

              const existingBill = await tx.bill.findFirst({
                where: { id: billId, tenantId: principal.tenantId },
              });

              const decision = resolveConflictDecision(
                item as unknown as OfflineMutation,
                existingBill,
              );

              if (decision.action === 'REJECT_CONFLICT') {
                results.push({
                  mutationId: item.id,
                  idempotencyKey: item.idempotencyKey,
                  status: 'CONFLICT',
                  error: decision.reason,
                });
                conflictCount++;
                break;
              }

              if (existingBill) {
                await tx.bill.update({
                  where: { id: existingBill.id },
                  data: {
                    status: 'PAID',
                  },
                });

                results.push({
                  mutationId: item.id,
                  idempotencyKey: item.idempotencyKey,
                  status: 'SUCCESS',
                  data: { billId: existingBill.id, status: 'PAID' },
                });
                successCount++;
              } else {
                results.push({
                  mutationId: item.id,
                  idempotencyKey: item.idempotencyKey,
                  status: 'FAILED',
                  error: `Target bill ${billId} not found on server.`,
                });
                failureCount++;
              }
              break;
            }

            case OfflineMutationType.TRANSFER_TABLE: {
              const payload = item.payload as any;
              const { sourceSessionId, targetTableId } = payload;

              // Check if target table is already occupied
              const targetTable = await tx.restaurantTable.findFirst({
                where: { id: targetTableId, tenantId: principal.tenantId },
              });

              if (!targetTable || targetTable.status === 'OCCUPIED') {
                results.push({
                  mutationId: item.id,
                  idempotencyKey: item.idempotencyKey,
                  status: 'CONFLICT',
                  error: 'Target table is already occupied on server.',
                });
                conflictCount++;
                break;
              }

              // Update session and tables
              await tx.diningSession.update({
                where: { id: sourceSessionId },
                data: { tableId: targetTableId },
              });
              await tx.restaurantTable.update({
                where: { id: targetTableId },
                data: { status: 'OCCUPIED' },
              });

              results.push({
                mutationId: item.id,
                idempotencyKey: item.idempotencyKey,
                status: 'SUCCESS',
                data: { targetTableId, status: 'TRANSFERRED' },
              });
              successCount++;
              break;
            }

            case OfflineMutationType.DRAWER_TRANSACTION: {
              const payload = item.payload as any;
              await tx.auditLog.create({
                data: {
                  tenantId: principal.tenantId,
                  userId: principal.userId,
                  action: 'OFFLINE_DRAWER_TRANSACTION_REPLAYED',
                  resource: 'cash_drawer',
                  detailsJson: {
                    idempotencyKey: item.idempotencyKey,
                    payload,
                  },
                },
              });

              results.push({
                mutationId: item.id,
                idempotencyKey: item.idempotencyKey,
                status: 'SUCCESS',
                data: { action: 'DRAWER_TRANSACTION_COMMITTED' },
              });
              successCount++;
              break;
            }

            default: {
              results.push({
                mutationId: item.id,
                idempotencyKey: item.idempotencyKey,
                status: 'FAILED',
                error: `Unsupported mutation type: ${item.type}`,
              });
              failureCount++;
              break;
            }
          }
        } catch (err: any) {
          results.push({
            mutationId: item.id,
            idempotencyKey: item.idempotencyKey,
            status: 'FAILED',
            error: err?.message ?? 'Internal mutation replay failure.',
          });
          failureCount++;
        }
      }

      return {
        successCount,
        failureCount,
        conflictCount,
        results,
      };
    }, principal.tenantId);
  }
}
