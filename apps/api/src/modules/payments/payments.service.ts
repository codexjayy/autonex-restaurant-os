import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  BillStatus,
  computeBillPaymentProgress,
  ErrorCode,
  ManagerApprovalAction,
  StaffRole,
} from '@autonex/shared';
import {
  BillStatus as PrismaBillStatus,
  DiningSessionStatus as PrismaDiningSessionStatus,
  KitchenStatus as PrismaKitchenStatus,
  OrderItemStatus as PrismaOrderItemStatus,
  OutboxStatus as PrismaOutboxStatus,
  PaymentMethod as PrismaPaymentMethod,
  PaymentProvider as PrismaPaymentProvider,
  PaymentStatus as PrismaPaymentStatus,
  Prisma,
  RefundStatus as PrismaRefundStatus,
  SplitType as PrismaSplitType,
  TableStatus as PrismaTableStatus,
} from '@prisma/client';
import { TenantContextService } from '../../common/context/tenant-context.service';
import {
  AuthenticatedPrincipal,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ManagerApprovalService } from '../auth/manager-approval.service';
import { BillingService } from '../billing/billing.service';
import { CreateRefundDto, RecordManualPaymentDto } from './dto/payments.dto';

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{8,120}$/;

const PAYMENT_STAFF_ROLES = new Set<string>([
  StaffRole.OWNER,
  StaffRole.MANAGER,
  StaffRole.CASHIER,
]);

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly billingService: BillingService,
    @Optional() private readonly managerApproval?: ManagerApprovalService,
  ) {}

  private async lockBillRow(tx: Prisma.TransactionClient, billId: string): Promise<void> {
    const queryRaw = (tx as unknown as { $queryRaw?: unknown }).$queryRaw;
    if (typeof queryRaw === 'function') {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM bills WHERE id = ${billId}::uuid FOR UPDATE`);
    }
  }

  private async lockAttemptAndBillRows(
    tx: Prisma.TransactionClient,
    attemptId: string,
  ): Promise<void> {
    const queryRaw = (tx as unknown as { $queryRaw?: unknown }).$queryRaw;
    if (typeof queryRaw === 'function') {
      await tx.$queryRaw(
        Prisma.sql`SELECT b.id FROM bills b INNER JOIN payment_attempts pa ON pa.bill_id = b.id WHERE pa.id = ${attemptId}::uuid FOR UPDATE`,
      );
    }
  }

  private assertIdempotencyKey(rawKey?: string): string {
    const key = rawKey?.trim();
    if (!key || !IDEMPOTENCY_KEY_REGEX.test(key)) {
      throw new BadRequestException({
        code: ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        message: 'A valid Idempotency-Key header (8-120 alphanumeric chars) is required.',
      });
    }
    return key;
  }

  private async emitPaymentOutbox(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      outletId: string;
      topic: 'payment.succeeded' | 'payment.failed' | 'refund.processed' | 'session.updated';
      aggregateType: string;
      aggregateId: string;
      payload: Record<string, unknown>;
    },
  ) {
    await tx.outboxEvent.create({
      data: {
        tenantId: params.tenantId,
        topic: params.topic,
        aggregateType: params.aggregateType,
        aggregateId: params.aggregateId,
        payloadJson: {
          tenantId: params.tenantId,
          outletId: params.outletId,
          ...params.payload,
        } as Prisma.InputJsonValue,
        status: PrismaOutboxStatus.PENDING,
      },
    });
  }

  /**
   * Core idempotent payment capture & allocation ledger writer.
   * Ensures partial splits accumulate cleanly, late webhooks after manual counter settlement
   * never double-count paid balances, and full settlement moves the DiningSession to SETTLED.
   */
  async applyPaymentSuccessTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      outletId: string;
      attemptId: string;
      gatewayPaymentId?: string;
      receiptRef?: string;
      confirmedByMembershipId?: string | null;
      actorUserId: string | null;
      actorRole: string;
      actorGuestId?: string | null;
      ipAddress: string | null;
    },
  ) {
    await this.lockAttemptAndBillRows(tx, params.attemptId);

    const attempt = await tx.paymentAttempt.findFirst({
      where: { id: params.attemptId },
      include: {
        bill: {
          include: {
            session: { select: { id: true, status: true, tableId: true } },
          },
        },
      },
    });

    if (!attempt) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Payment attempt not found.',
      });
    }

    if (attempt.status === PrismaPaymentStatus.SUCCEEDED) {
      return { attempt, idempotentReplay: true, lateWebhookOverpayment: false };
    }

    if (params.gatewayPaymentId) {
      const existingByGatewayId = await tx.paymentAttempt.findFirst({
        where: { gatewayPaymentId: params.gatewayPaymentId },
      });
      if (existingByGatewayId && existingByGatewayId.id !== attempt.id) {
        return {
          attempt: existingByGatewayId,
          idempotentReplay: true,
          lateWebhookOverpayment: false,
        };
      }
    }

    const bill = attempt.bill;
    const now = new Date();
    const currentNetPaid = Math.max(0, bill.paidPaise - bill.refundedPaise);
    const currentDue = Math.max(0, bill.totalPaise - currentNetPaid);

    // Handle edge case where bill was already voided or paid manually while webhook lagged
    if (bill.status === PrismaBillStatus.VOID || currentDue === 0) {
      const updatedAttempt = await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: PrismaPaymentStatus.SUCCEEDED,
          ...(params.gatewayPaymentId ? { gatewayPaymentId: params.gatewayPaymentId } : {}),
          ...(params.receiptRef ? { receiptRef: params.receiptRef } : {}),
          confirmedByMembershipId: params.confirmedByMembershipId ?? null,
          completedAt: now,
          failureReason:
            bill.status === PrismaBillStatus.VOID
              ? 'Late capture on VOID bill — refund required'
              : 'Late gateway capture after bill already paid manually — refund review needed',
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: params.tenantId,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: 'PAYMENT_LATE_WEBHOOK_RECONCILED',
          entityType: 'PaymentAttempt',
          entityId: updatedAttempt.id,
          afterJson: {
            billId: bill.id,
            billNumber: bill.billNumber,
            billStatus: bill.status,
            amountPaise: attempt.amountPaise,
            gatewayPaymentId: params.gatewayPaymentId ?? null,
          },
          ipAddress: params.ipAddress,
        },
      });

      await this.emitPaymentOutbox(tx, {
        tenantId: params.tenantId,
        outletId: params.outletId,
        topic: 'payment.succeeded',
        aggregateType: 'Bill',
        aggregateId: bill.id,
        payload: {
          billId: bill.id,
          sessionId: bill.sessionId,
          tableId: bill.session.tableId,
          lateWebhookNeedsRefundReview: true,
        },
      });

      return { attempt: updatedAttempt, idempotentReplay: false, lateWebhookOverpayment: true };
    }

    const allocatedPaise = Math.min(attempt.amountPaise, currentDue);

    const updatedAttempt = await tx.paymentAttempt.update({
      where: { id: attempt.id },
      data: {
        status: PrismaPaymentStatus.SUCCEEDED,
        ...(params.gatewayPaymentId ? { gatewayPaymentId: params.gatewayPaymentId } : {}),
        ...(params.receiptRef ? { receiptRef: params.receiptRef } : {}),
        confirmedByMembershipId: params.confirmedByMembershipId ?? null,
        failureReason: null,
        completedAt: now,
      },
    });

    await tx.paymentAllocation.create({
      data: {
        tenantId: params.tenantId,
        paymentAttemptId: updatedAttempt.id,
        billId: bill.id,
        allocatedPaise,
      },
    });

    const nextPaidPaise = bill.paidPaise + allocatedPaise;
    const progress = computeBillPaymentProgress({
      totalPaise: bill.totalPaise,
      succeededAllocatedPaise: nextPaidPaise,
      refundedPaise: bill.refundedPaise,
    });

    await tx.bill.update({
      where: { id: bill.id },
      data: {
        paidPaise: nextPaidPaise,
        status: progress.status as unknown as PrismaBillStatus,
        paidAt: progress.status === BillStatus.PAID ? now : bill.paidAt,
      },
    });

    let parentSettledFromSplit = false;
    let splitSiblingBillIds: string[] = [];

    if (bill.parentBillId && tx.bill?.findFirst && tx.bill?.findMany) {
      await this.lockBillRow(tx, bill.parentBillId);
      const [parentBill, siblings] = await Promise.all([
        tx.bill.findFirst({ where: { id: bill.parentBillId } }),
        tx.bill.findMany({
          where: {
            parentBillId: bill.parentBillId,
            status: { not: PrismaBillStatus.VOID },
          },
          select: { id: true, paidPaise: true, refundedPaise: true, status: true },
        }),
      ]);

      if (parentBill && siblings.length > 0) {
        splitSiblingBillIds = siblings.map((s) => s.id);
        const aggregatedPaidPaise = siblings.reduce(
          (sum, c) => sum + (c.id === bill.id ? nextPaidPaise : c.paidPaise),
          0,
        );
        const aggregatedRefundedPaise = siblings.reduce((sum, c) => sum + c.refundedPaise, 0);
        const allChildrenPaid = siblings.every((c) =>
          c.id === bill.id
            ? progress.status === BillStatus.PAID
            : c.status === PrismaBillStatus.PAID,
        );
        const parentProgress = computeBillPaymentProgress({
          totalPaise: parentBill.totalPaise,
          succeededAllocatedPaise: aggregatedPaidPaise,
          refundedPaise: aggregatedRefundedPaise,
        });
        const nextParentStatus = allChildrenPaid
          ? PrismaBillStatus.PAID
          : (parentProgress.status as unknown as PrismaBillStatus);
        parentSettledFromSplit = allChildrenPaid;

        await tx.bill.update({
          where: { id: parentBill.id },
          data: {
            paidPaise: Math.min(parentBill.totalPaise, aggregatedPaidPaise),
            refundedPaise: aggregatedRefundedPaise,
            status: nextParentStatus,
            paidAt: allChildrenPaid ? (parentBill.paidAt ?? now) : null,
          },
        });
      }
    }

    const billGroupSettled = bill.parentBillId
      ? parentSettledFromSplit
      : progress.status === BillStatus.PAID;

    if (billGroupSettled && bill.session.status !== PrismaDiningSessionStatus.CLOSED) {
      let unbilledActiveItemsCount = 0;
      if (tx.orderItem?.count) {
        const coveredBillIds = bill.parentBillId
          ? [bill.parentBillId, ...splitSiblingBillIds]
          : [bill.id];
        const billedItemIds = await tx.billLine
          ?.findMany?.({
            where: { billId: { in: coveredBillIds }, orderItemId: { not: null } },
            select: { orderItemId: true },
          })
          .then((rows) => rows.map((r) => r.orderItemId).filter((id): id is string => Boolean(id)))
          .catch(() => []);

        unbilledActiveItemsCount = await tx.orderItem.count({
          where: {
            status: PrismaOrderItemStatus.ACTIVE,
            quantity: { gt: 0 },
            ...(billedItemIds && billedItemIds.length > 0 ? { id: { notIn: billedItemIds } } : {}),
            order: {
              sessionId: bill.sessionId,
              kitchenStatus: { not: PrismaKitchenStatus.CANCELLED },
            },
          },
        });
      }

      if (
        unbilledActiveItemsCount === 0 &&
        bill.session.status !== PrismaDiningSessionStatus.SETTLED
      ) {
        await tx.diningSession.update({
          where: { id: bill.sessionId },
          data: {
            status: PrismaDiningSessionStatus.SETTLED,
            settledAt: now,
            settledByMembershipId: params.confirmedByMembershipId ?? null,
          },
        });

        if (bill.session.tableId) {
          await tx.restaurantTable?.update?.({
            where: { id: bill.session.tableId },
            data: { status: PrismaTableStatus.AVAILABLE },
          });
        }

        await this.emitPaymentOutbox(tx, {
          tenantId: params.tenantId,
          outletId: params.outletId,
          topic: 'session.updated',
          aggregateType: 'DiningSession',
          aggregateId: bill.sessionId,
          payload: {
            sessionId: bill.sessionId,
            tableId: bill.session.tableId,
            status: PrismaDiningSessionStatus.SETTLED,
            tableStatus: PrismaTableStatus.AVAILABLE,
            lifecycleStage: 'SETTLED',
            action: 'payment_settled',
          },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: 'PAYMENT_ALLOCATED_SUCCEEDED',
        entityType: 'PaymentAttempt',
        entityId: updatedAttempt.id,
        afterJson: {
          billId: bill.id,
          billNumber: bill.billNumber,
          method: updatedAttempt.method,
          provider: updatedAttempt.provider,
          allocatedPaise,
          billStatusAfter: progress.status,
          duePaiseAfter: progress.duePaise,
        },
        ipAddress: params.ipAddress,
      },
    });

    await this.emitPaymentOutbox(tx, {
      tenantId: params.tenantId,
      outletId: params.outletId,
      topic: 'payment.succeeded',
      aggregateType: 'Bill',
      aggregateId: bill.id,
      payload: {
        billId: bill.id,
        sessionId: bill.sessionId,
        tableId: bill.session.tableId,
        paymentAttemptId: updatedAttempt.id,
        status: progress.status,
        allocatedPaise,
        duePaise: progress.duePaise,
      },
    });

    return { attempt: updatedAttempt, idempotentReplay: false, lateWebhookOverpayment: false };
  }

  async recordManualPayment(
    principal: AuthenticatedPrincipal,
    billId: string,
    dto: RecordManualPaymentDto,
    rawIdempotencyKey?: string,
  ) {
    const ctx = requireOutletContext(principal);
    if (!PAYMENT_STAFF_ROLES.has(ctx.role)) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only Owner, Manager, or Cashier can record counter payments.',
      });
    }
    const idempotencyKey = this.assertIdempotencyKey(rawIdempotencyKey);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    try {
      const txResult = await this.prisma.runInTenantTx(async (tx) => {
        await this.lockBillRow(tx, billId);

        const existingIdem = await tx.paymentAttempt.findFirst({
          where: { idempotencyKey },
        });
        if (existingIdem) {
          if (existingIdem.billId !== billId) {
            throw new ConflictException({
              code: ErrorCode.CONFLICT,
              message: 'Idempotency-Key was already used for another bill.',
            });
          }
          return {
            attempt: existingIdem,
            billId,
            idempotentReplay: true,
          };
        }

        const bill = await tx.bill.findFirst({
          where: { id: billId, outletId: ctx.outletId },
        });
        if (!bill) {
          throw new NotFoundException({
            code: ErrorCode.BILL_NOT_FOUND,
            message: 'Bill not found.',
          });
        }
        if (bill.status === PrismaBillStatus.VOID) {
          throw new ConflictException({
            code: ErrorCode.BILL_VOIDED,
            message: 'Cannot accept payment on a voided bill.',
          });
        }
        if (bill.splitType !== PrismaSplitType.NONE && !bill.parentBillId && tx.bill?.count) {
          const activeChildren = await tx.bill.count({
            where: { parentBillId: bill.id, status: { not: PrismaBillStatus.VOID } },
          });
          if (activeChildren > 0) {
            throw new ConflictException({
              code: ErrorCode.CONFLICT,
              message:
                'This bill has been split into sub-bills. Collect payments on the individual child shares.',
            });
          }
        }

        const netPaid = Math.max(0, bill.paidPaise - bill.refundedPaise);
        const duePaise = Math.max(0, bill.totalPaise - netPaid);
        if (duePaise <= 0 || bill.status === PrismaBillStatus.PAID) {
          throw new ConflictException({
            code: ErrorCode.BILL_ALREADY_PAID,
            message: 'Bill has already been paid in full.',
          });
        }

        const amountPaise = dto.amountPaise ?? duePaise;
        if (amountPaise > duePaise) {
          throw new BadRequestException({
            code: ErrorCode.PAYMENT_EXCEEDS_DUE,
            message: `Payment amount (${amountPaise} paise) exceeds balance due (${duePaise} paise).`,
          });
        }

        const created = await tx.paymentAttempt.create({
          data: {
            tenantId: ctx.tenantId,
            outletId: ctx.outletId,
            billId: bill.id,
            method: dto.method as PrismaPaymentMethod,
            provider: PrismaPaymentProvider.MANUAL,
            amountPaise,
            status: PrismaPaymentStatus.INITIATED,
            idempotencyKey,
            receiptRef: dto.receiptRef?.trim() || null,
            drawerSessionId: null,
          },
        });

        const result = await this.applyPaymentSuccessTx(tx, {
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          attemptId: created.id,
          receiptRef: dto.receiptRef?.trim() || undefined,
          confirmedByMembershipId: ctx.membershipId ?? null,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          ipAddress,
        });

        return {
          attempt: result.attempt,
          billId: bill.id,
          idempotentReplay: result.idempotentReplay,
        };
      }, ctx.tenantId);

      const updatedBill = await this.billingService.getBill(principal, txResult.billId);
      return {
        attempt: txResult.attempt,
        bill: updatedBill,
        idempotentReplay: txResult.idempotentReplay,
      };
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        const bill = await this.billingService.getBill(principal, billId);
        return { attempt: null, bill, idempotentReplay: true };
      }
      throw err;
    }
  }

  async issueRefund(
    principal: AuthenticatedPrincipal,
    billId: string,
    dto: CreateRefundDto,
    rawIdempotencyKey?: string,
  ) {
    const ctx = requireOutletContext(principal);
    if (!PAYMENT_STAFF_ROLES.has(ctx.role)) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only Owner, Manager, or Cashier can issue refunds.',
      });
    }
    const idempotencyKey = this.assertIdempotencyKey(rawIdempotencyKey);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    if (ctx.role === StaffRole.CASHIER) {
      if (!dto.managerPin) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: 'Manager approval PIN is required for cashiers to issue refunds.',
        });
      }
      if (!this.managerApproval) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: 'Manager approval service is unavailable.',
        });
      }
    }

    // Check idempotent replay first so replays do not re-check manager PIN or re-charge
    const existingByKey = await this.prisma.runInTenantTx(
      (tx) =>
        tx.refund.findFirst({
          where: { idempotencyKey },
        }),
      ctx.tenantId,
    );
    if (existingByKey) {
      if (existingByKey.billId !== billId) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: 'Idempotency-Key was already used for another bill refund.',
        });
      }
      if (existingByKey.status === PrismaRefundStatus.SUCCEEDED) {
        const updatedBill = await this.billingService.getBill(principal, billId);
        return { refund: existingByKey, bill: updatedBill, idempotentReplay: true };
      }
      if (existingByKey.status === PrismaRefundStatus.PENDING) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: 'A refund with this Idempotency-Key is already in progress.',
        });
      }
      throw new ConflictException({
        code: ErrorCode.CONFLICT,
        message: 'Previous refund with this Idempotency-Key failed; please retry with a new key.',
      });
    }

    if (ctx.role === StaffRole.CASHIER) {
      await this.managerApproval!.authorizeAction({
        tenantId: ctx.tenantId,
        outletId: ctx.outletId,
        actionType: ManagerApprovalAction.REFUND_BILL,
        managerPin: dto.managerPin!,
        reason: dto.reason.trim(),
        requestedByMembershipId: ctx.membershipId,
        metadata: {
          billId,
          paymentAttemptId: dto.paymentAttemptId,
          requestedAmountPaise: dto.amountPaise ?? null,
        },
      });
    }

    try {
      const pre = await this.prisma.runInTenantTx(async (tx) => {
        await this.lockBillRow(tx, billId);

        const concurrentSameKey = await tx.refund.findFirst({
          where: { idempotencyKey },
        });
        if (concurrentSameKey) {
          if (concurrentSameKey.billId !== billId) {
            throw new ConflictException({
              code: ErrorCode.CONFLICT,
              message: 'Idempotency-Key was already used for another bill refund.',
            });
          }
          if (concurrentSameKey.status === PrismaRefundStatus.SUCCEEDED) {
            return { replayRefund: concurrentSameKey, pendingRefund: null };
          }
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'A refund with this Idempotency-Key is already in progress or failed.',
          });
        }

        const bill = await tx.bill.findFirst({
          where: { id: billId, outletId: ctx.outletId },
          include: {
            session: { select: { id: true, status: true, tableId: true } },
            refunds: { where: { status: PrismaRefundStatus.PENDING } },
          },
        });
        if (!bill) {
          throw new NotFoundException({
            code: ErrorCode.BILL_NOT_FOUND,
            message: 'Bill not found.',
          });
        }

        const attempt = await tx.paymentAttempt.findFirst({
          where: { id: dto.paymentAttemptId, billId: bill.id },
          include: {
            refunds: { where: { status: { not: PrismaRefundStatus.FAILED } } },
          },
        });
        if (!attempt || attempt.status !== PrismaPaymentStatus.SUCCEEDED) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'Only succeeded payment attempts on this bill can be refunded.',
          });
        }

        const alreadyRefundedOnAttempt = attempt.refunds.reduce((s, r) => s + r.amountPaise, 0);
        const pendingBillRefunds = (bill.refunds ?? []).reduce((s, r) => s + r.amountPaise, 0);
        const refundableAttemptPaise = Math.max(0, attempt.amountPaise - alreadyRefundedOnAttempt);
        const netPaidBillPaise = Math.max(
          0,
          bill.paidPaise - bill.refundedPaise - pendingBillRefunds,
        );
        const maxAllowed = Math.min(refundableAttemptPaise, netPaidBillPaise);
        const refundAmount = dto.amountPaise ?? maxAllowed;

        if (refundAmount <= 0 || refundAmount > maxAllowed) {
          throw new BadRequestException({
            code: ErrorCode.REFUND_EXCEEDS_PAID,
            message: `Refund amount (${refundAmount} paise) exceeds refundable balance (${maxAllowed} paise).`,
          });
        }

        const now = new Date();
        const completedRefund = await tx.refund.create({
          data: {
            tenantId: ctx.tenantId,
            billId: bill.id,
            paymentAttemptId: attempt.id,
            amountPaise: refundAmount,
            reason: dto.reason.trim(),
            status: PrismaRefundStatus.SUCCEEDED,
            idempotencyKey,
            gatewayRefundId: null,
            initiatedByMembershipId: ctx.membershipId ?? null,
            processedAt: now,
          },
        });

        const progress = await this.finalizeBillRefundTx(tx, {
          bill,
          refundRow: completedRefund,
          refundAmount,
          reason: dto.reason.trim(),
          tenantId: ctx.tenantId,
          outletId: ctx.outletId,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          ipAddress,
        });

        return {
          replayRefund: null,
          completedRefund,
          bill,
          progressStatus: progress.status,
        };
      }, ctx.tenantId);

      if (pre.replayRefund) {
        const updatedBill = await this.billingService.getBill(principal, billId);
        return { refund: pre.replayRefund, bill: updatedBill, idempotentReplay: true };
      }

      const updatedBill = await this.billingService.getBill(principal, pre.bill.id);
      return { refund: pre.completedRefund, bill: updatedBill };
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        const replay = await this.prisma.runInTenantTx(
          (tx) => tx.refund.findFirst({ where: { idempotencyKey } }),
          ctx.tenantId,
        );
        if (replay && replay.billId === billId && replay.status === PrismaRefundStatus.SUCCEEDED) {
          const updatedBill = await this.billingService.getBill(principal, billId);
          return { refund: replay, bill: updatedBill, idempotentReplay: true };
        }
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: 'Concurrent duplicate Idempotency-Key refund detected.',
        });
      }
      throw err;
    }
  }

  private async finalizeBillRefundTx(
    tx: Prisma.TransactionClient,
    params: {
      bill: {
        id: string;
        sessionId: string;
        totalPaise: number;
        paidPaise: number;
        refundedPaise: number;
        session: { id: string; status: PrismaDiningSessionStatus; tableId: string | null };
      };
      refundRow: { id: string; paymentAttemptId: string };
      refundAmount: number;
      reason: string;
      tenantId: string;
      outletId: string;
      actorUserId: string | null;
      actorRole: string;
      ipAddress: string | null;
    },
  ) {
    const { bill, refundRow, refundAmount } = params;
    const nextRefundedPaise = bill.refundedPaise + refundAmount;
    const progress = computeBillPaymentProgress({
      totalPaise: bill.totalPaise,
      succeededAllocatedPaise: bill.paidPaise,
      refundedPaise: nextRefundedPaise,
    });

    await tx.bill.update({
      where: { id: bill.id },
      data: {
        refundedPaise: nextRefundedPaise,
        status: progress.status as unknown as PrismaBillStatus,
        ...(progress.status !== BillStatus.PAID ? { paidAt: null } : {}),
      },
    });

    const billWithParent = bill as { parentBillId?: string | null };
    if (billWithParent.parentBillId && tx.bill?.findFirst && tx.bill?.findMany) {
      await this.lockBillRow(tx, billWithParent.parentBillId);
      const [parentBill, siblings] = await Promise.all([
        tx.bill.findFirst({ where: { id: billWithParent.parentBillId } }),
        tx.bill.findMany({
          where: {
            parentBillId: billWithParent.parentBillId,
            status: { not: PrismaBillStatus.VOID },
          },
          select: { id: true, paidPaise: true, refundedPaise: true, status: true },
        }),
      ]);
      if (parentBill && siblings.length > 0) {
        const aggregatedPaidPaise = siblings.reduce((sum, c) => sum + c.paidPaise, 0);
        const aggregatedRefundedPaise = siblings.reduce(
          (sum, c) => sum + (c.id === bill.id ? nextRefundedPaise : c.refundedPaise),
          0,
        );
        const parentProgress = computeBillPaymentProgress({
          totalPaise: parentBill.totalPaise,
          succeededAllocatedPaise: aggregatedPaidPaise,
          refundedPaise: aggregatedRefundedPaise,
        });
        await tx.bill.update({
          where: { id: parentBill.id },
          data: {
            refundedPaise: aggregatedRefundedPaise,
            status: parentProgress.status as unknown as PrismaBillStatus,
            ...(parentProgress.status !== BillStatus.PAID ? { paidAt: null } : {}),
          },
        });
      }
    }

    if (
      progress.status !== BillStatus.PAID &&
      bill.session.status === PrismaDiningSessionStatus.SETTLED
    ) {
      await tx.diningSession.update({
        where: { id: bill.sessionId },
        data: {
          status: PrismaDiningSessionStatus.BILL_REQUESTED,
          settledAt: null,
          settledByMembershipId: null,
        },
      });

      if (bill.session.tableId) {
        await tx.restaurantTable?.update?.({
          where: { id: bill.session.tableId },
          data: { status: PrismaTableStatus.OCCUPIED },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: 'BILL_REFUND_ISSUED',
        entityType: 'Refund',
        entityId: refundRow.id,
        afterJson: {
          billId: bill.id,
          paymentAttemptId: refundRow.paymentAttemptId,
          refundAmountPaise: refundAmount,
          reason: params.reason,
          billStatusAfter: progress.status,
        },
        ipAddress: params.ipAddress,
      },
    });

    await this.emitPaymentOutbox(tx, {
      tenantId: params.tenantId,
      outletId: params.outletId,
      topic: 'refund.processed',
      aggregateType: 'Bill',
      aggregateId: bill.id,
      payload: {
        billId: bill.id,
        sessionId: bill.sessionId,
        tableId: bill.session.tableId,
        refundId: refundRow.id,
        amountPaise: refundAmount,
        billStatus: progress.status,
      },
    });

    return progress;
  }
}
