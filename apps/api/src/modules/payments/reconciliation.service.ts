import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode } from '@autonex/shared';
import { ForbiddenException } from '@nestjs/common';
import { StaffRole } from '@autonex/shared';
import { PaymentProvider, PaymentStatus, RefundStatus } from '@prisma/client';
import type { EnvConfig } from '../../common/config/env.validation';
import {
  AuthenticatedPrincipal,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PaymentsService } from './payments.service';
import { RazorpayClientService } from './razorpay-client.service';

const STALE_TIMEOUT_FAIL_MINUTES = 15;
const RECONCILE_INTERVAL_MS = 60_000;

@Injectable()
export class ReconciliationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new StructuredLoggerService(ReconciliationService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly razorpayClient: RazorpayClientService,
    private readonly paymentsService: PaymentsService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    if (nodeEnv === 'test') return;

    this.timer = setInterval(() => {
      void Promise.allSettled([this.reconcileStaleAttempts(), this.reconcileStaleRefunds()]).then(
        (results) => {
          for (const r of results) {
            if (r.status === 'rejected') {
              this.logger.error(
                `Payment reconciliation loop error: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`,
                r.reason instanceof Error ? r.reason.stack : undefined,
                ReconciliationService.name,
              );
            }
          }
        },
      );
    }, RECONCILE_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async reconcileStaleAttempts(outletFilterId?: string): Promise<{
    scanned: number;
    capturedCount: number;
    failedCount: number;
    stillPendingCount: number;
  }> {
    if (this.running) {
      return { scanned: 0, capturedCount: 0, failedCount: 0, stillPendingCount: 0 };
    }
    this.running = true;

    let scanned = 0;
    let capturedCount = 0;
    let failedCount = 0;
    let stillPendingCount = 0;

    try {
      const staleMinutes = Number(
        this.configService.get('PAYMENT_RECONCILE_STALE_MINUTES', { infer: true }) ?? 2,
      );
      const staleBefore = new Date(Date.now() - staleMinutes * 60_000);
      const expiryBefore = new Date(Date.now() - STALE_TIMEOUT_FAIL_MINUTES * 60_000);

      const candidates = await this.prisma.runAsSystemAdmin((adminDb) =>
        adminDb.paymentAttempt.findMany({
          where: {
            provider: PaymentProvider.RAZORPAY,
            status: { in: [PaymentStatus.INITIATED, PaymentStatus.PENDING] },
            createdAt: { lte: staleBefore },
            ...(outletFilterId ? { outletId: outletFilterId } : {}),
          },
          take: 50,
          orderBy: { createdAt: 'asc' },
        }),
      );

      scanned = candidates.length;

      for (const attempt of candidates) {
        const snapshots = attempt.gatewayOrderId
          ? await this.razorpayClient.fetchOrderPayments(attempt.gatewayOrderId)
          : [];

        const capturedSnap = snapshots.find((s) => s.status === 'captured');
        const allFailed = snapshots.length > 0 && snapshots.every((s) => s.status === 'failed');

        if (capturedSnap) {
          await this.prisma.runInTenantTx(async (tx) => {
            await tx.paymentAttempt.update({
              where: { id: attempt.id },
              data: {
                reconcileAttempts: attempt.reconcileAttempts + 1,
                lastReconciledAt: new Date(),
              },
            });
            await this.paymentsService.applyPaymentSuccessTx(tx, {
              tenantId: attempt.tenantId,
              outletId: attempt.outletId,
              attemptId: attempt.id,
              gatewayPaymentId: capturedSnap.id,
              receiptRef: capturedSnap.id,
              confirmedByMembershipId: null,
              actorUserId: attempt.tenantId,
              actorRole: 'RECONCILER',
              ipAddress: null,
            });
          }, attempt.tenantId);
          capturedCount += 1;
        } else if (allFailed || attempt.createdAt <= expiryBefore) {
          const reason =
            snapshots.find((s) => s.error_description)?.error_description ||
            'Payment timed out or abandoned before completion';

          await this.prisma.runInTenantTx(async (tx) => {
            await tx.paymentAttempt.update({
              where: { id: attempt.id },
              data: {
                reconcileAttempts: attempt.reconcileAttempts + 1,
                lastReconciledAt: new Date(),
              },
            });
            await this.paymentsService.applyPaymentFailureTx(tx, {
              tenantId: attempt.tenantId,
              outletId: attempt.outletId,
              attemptId: attempt.id,
              failureReason: reason,
              actorUserId: attempt.tenantId,
              actorRole: 'RECONCILER',
              ipAddress: null,
            });
          }, attempt.tenantId);
          failedCount += 1;
        } else {
          await this.prisma.runInTenantTx(
            (tx) =>
              tx.paymentAttempt.update({
                where: { id: attempt.id },
                data: {
                  reconcileAttempts: attempt.reconcileAttempts + 1,
                  lastReconciledAt: new Date(),
                },
              }),
            attempt.tenantId,
          );
          stillPendingCount += 1;
        }
      }

      return { scanned, capturedCount, failedCount, stillPendingCount };
    } finally {
      this.running = false;
    }
  }

  async runManualReconcile(principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);
    if (![StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER].includes(ctx.role as StaffRole)) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only Owner, Manager, or Cashier can run payment reconciliation.',
      });
    }
    const [attempts, refunds] = await Promise.all([
      this.reconcileStaleAttempts(ctx.outletId),
      this.reconcileStaleRefunds(ctx.outletId),
    ]);
    return {
      ...attempts,
      refundsScanned: refunds.scanned,
      refundsFinalized: refunds.finalized,
      refundsFailed: refunds.failed,
      refundErrors: refunds.errors,
    };
  }

  /**
   * Step 16A: Reconcile stale PENDING Razorpay refunds where the gateway refund
   * succeeded (or failed) externally but the follow-up DB completion write failed.
   * Never marks a refund SUCCEEDED without explicit gateway confirmation (`status === 'processed'`).
   */
  async reconcileStaleRefunds(outletFilterId?: string): Promise<{
    scanned: number;
    finalized: number;
    failed: number;
    stillPending: number;
    errors: number;
  }> {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - 2 * 60 * 1000);
    const timeoutBefore = new Date(now.getTime() - STALE_TIMEOUT_FAIL_MINUTES * 60 * 1000);

    const pendingRefunds = await this.prisma.runAsSystemAdmin((adminDb) => {
      if (
        typeof (adminDb as unknown as { refund?: { findMany?: unknown } }).refund?.findMany !==
        'function'
      ) {
        return Promise.resolve([]);
      }
      return adminDb.refund.findMany({
        where: {
          status: RefundStatus.PENDING,
          createdAt: { lte: staleBefore },
          ...(outletFilterId ? { outletId: outletFilterId } : {}),
        },
        include: {
          paymentAttempt: {
            select: {
              id: true,
              provider: true,
              gatewayPaymentId: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
    });

    let finalized = 0;
    let failed = 0;
    let stillPending = 0;
    let errors = 0;

    for (const refund of pendingRefunds) {
      if (
        refund.paymentAttempt?.provider !== PaymentProvider.RAZORPAY ||
        !refund.paymentAttempt?.gatewayPaymentId
      ) {
        stillPending += 1;
        continue;
      }

      try {
        const fetchRes = await this.razorpayClient.fetchPaymentRefunds(
          refund.paymentAttempt.gatewayPaymentId,
        );
        if (!fetchRes.ok) {
          stillPending += 1;
          continue;
        }

        const matched = fetchRes.refunds.find(
          (r) =>
            (refund.gatewayRefundId && r.gatewayRefundId === refund.gatewayRefundId) ||
            r.notes?.refundId === refund.id ||
            (refund.idempotencyKey && r.notes?.idempotencyKey === refund.idempotencyKey),
        );

        if (matched?.status === 'processed') {
          await this.paymentsService.completePendingGatewayRefund({
            tenantId: refund.tenantId,
            refundId: refund.id,
            gatewayRefundId: matched.gatewayRefundId,
            actorUserId: null,
            actorRole: 'RECONCILER',
            ipAddress: null,
          });
          finalized += 1;
          continue;
        }

        if (matched?.status === 'failed' || (!matched && refund.createdAt <= timeoutBefore)) {
          await this.prisma.runInTenantTx(
            (tx) =>
              tx.refund.updateMany({
                where: { id: refund.id, status: RefundStatus.PENDING },
                data: {
                  status: RefundStatus.FAILED,
                  ...(matched?.gatewayRefundId && !refund.gatewayRefundId
                    ? { gatewayRefundId: matched.gatewayRefundId }
                    : {}),
                  processedAt: new Date(),
                },
              }),
            refund.tenantId,
          );
          failed += 1;
          continue;
        }

        stillPending += 1;
      } catch (err) {
        errors += 1;
        this.logger.warn(
          `Failed to reconcile pending refund ${refund.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return {
      scanned: pendingRefunds.length,
      finalized,
      failed,
      stillPending,
      errors,
    };
  }
}
