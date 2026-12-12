import {
  BadGatewayException,
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BillStatus as PrismaBillStatus,
  DiningSessionStatus as PrismaDiningSessionStatus,
  ManagerApprovalAction,
  PaymentMethod as PrismaPaymentMethod,
  PaymentProvider as PrismaPaymentProvider,
  PaymentStatus as PrismaPaymentStatus,
  RefundStatus as PrismaRefundStatus,
} from '@prisma/client';
import { StaffRole, TenantStatus } from '@autonex/shared';
import { validateEnv } from '../src/common/config/env.validation';
import { TenantContextService } from '../src/common/context/tenant-context.service';
import type { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisHealthService } from '../src/common/queue/redis-health.service';
import { RedisThrottlerStorage } from '../src/common/queue/redis-throttler.storage';
import { hashSecret } from '../src/common/security/crypto.util';
import { ManagerApprovalService } from '../src/modules/auth/manager-approval.service';
import { BillingService } from '../src/modules/billing/billing.service';
import { HealthController } from '../src/modules/health/health.controller';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { ReconciliationService } from '../src/modules/payments/reconciliation.service';

describe('Step 16A — Final Blocker Closure Verification', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';
  const membershipId = '44444444-4444-4444-8444-444444444444';
  const ownerPrincipal = {
    userId,
    membershipId,
    tenantId,
    outletId,
    role: StaffRole.OWNER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };

  describe('1. BillingService.applyAuditedDiscount row lock & guards', () => {
    it('acquires FOR UPDATE lock via $queryRaw before reading bill and blocks split parents & pending refunds', async () => {
      const queries: string[] = [];
      const billBase = {
        id: 'bill-1',
        outletId,
        tenantId,
        sessionId: 'sess-1',
        status: PrismaBillStatus.OPEN,
        subtotalPaise: 10000,
        discountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        totalPaise: 10000,
        paidPaise: 0,
        refundedPaise: 0,
        taxModeSnapshot: 'EXCLUSIVE',
        taxRateBpsSnapshot: 500,
        discountReason: null,
        lines: [],
        session: { id: 'sess-1', status: PrismaDiningSessionStatus.ACTIVE, table: null },
      };

      let splitChildMock: { id: string; parentBillId: string } | null = null;
      let pendingRefundMock: { id: string } | null = null;

      const txMock = {
        $queryRaw: jest.fn(async (sqlObj: { strings?: string[] }) => {
          queries.push((sqlObj?.strings ?? []).join('?'));
          return [{ id: 'bill-1' }];
        }),
        bill: {
          findFirst: jest.fn(async (args: { where?: { parentBillId?: string } }) => {
            if (args?.where?.parentBillId) return splitChildMock;
            return billBase;
          }),
        },
        refund: {
          findFirst: jest.fn(async () => pendingRefundMock),
        },
      };

      const prisma = {
        runInTenantTx: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock)),
      } as unknown as PrismaService;
      const tenantCtx = {
        get: () => ({ ipAddress: '127.0.0.1' }),
      } as unknown as TenantContextService;
      const billingService = new BillingService(prisma, tenantCtx, {} as never, {} as never);

      // 1a. Split parent with active child bill is rejected after FOR UPDATE lock
      splitChildMock = { id: 'child-bill-1', parentBillId: 'bill-1' };
      await expect(
        billingService.applyAuditedDiscount(ownerPrincipal, 'bill-1', {
          discountPaise: 500,
          reason: 'Should fail on split parent',
        }),
      ).rejects.toThrow(ConflictException);
      expect(queries.some((q) => q.includes('FOR UPDATE'))).toBe(true);

      // 1b. Pending refund blocks concurrent discount alteration
      splitChildMock = null;
      pendingRefundMock = { id: 'pending-refund-1' };
      await expect(
        billingService.applyAuditedDiscount(ownerPrincipal, 'bill-1', {
          discountPaise: 500,
          reason: 'Should fail while refund pending',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('2. Durable Idempotent Refund Recovery & Failure Injection', () => {
    function createRefundHarness(options?: {
      initialGatewayPaymentId?: string;
      failSecondTx?: boolean;
      createRefundStatus?: 'processed' | 'pending';
    }) {
      const store = {
        bill: {
          id: 'bill-ref-1',
          tenantId,
          outletId,
          sessionId: 'sess-ref-1',
          parentBillId: null as string | null,
          status: PrismaBillStatus.PAID,
          totalPaise: 10000,
          paidPaise: 10000,
          refundedPaise: 0,
          paidAt: new Date() as Date | null,
          session: {
            id: 'sess-ref-1',
            status: PrismaDiningSessionStatus.SETTLED,
            tableId: 'table-1',
          },
        },
        attempt: {
          id: 'att-ref-1',
          billId: 'bill-ref-1',
          tenantId,
          outletId,
          provider: PrismaPaymentProvider.RAZORPAY,
          method: PrismaPaymentMethod.UPI_MANUAL,
          status: PrismaPaymentStatus.SUCCEEDED,
          amountPaise: 10000,
          gatewayPaymentId: options?.initialGatewayPaymentId ?? 'pay_gw_123',
        },
        refunds: [] as Array<{
          id: string;
          tenantId: string;
          outletId: string;
          billId: string;
          paymentAttemptId: string;
          amountPaise: number;
          reason: string;
          status: PrismaRefundStatus;
          gatewayRefundId: string | null;
          idempotencyKey: string | null;
          processedByMembershipId: string | null;
          processedAt: Date | null;
          createdAt: Date;
        }>,
        auditLogs: [] as Array<Record<string, unknown>>,
        outbox: [] as Array<Record<string, unknown>>,
      };

      let pendingPostGatewayFailure = Boolean(options?.failSecondTx);
      const runInTenantTx = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        // Trigger DB failure strictly on Tx 2 right after razorpayClient.createRefund returns
        if (pendingPostGatewayFailure && razorpayClientMock.createRefund.mock.calls.length > 0) {
          pendingPostGatewayFailure = false;
          throw new Error('Simulated PostgreSQL transient error after Razorpay refund');
        }

        const tx = {
          $queryRaw: jest.fn(async () => [{ id: store.bill.id }]),
          bill: {
            findFirst: jest.fn(async (args: { where?: { id?: string } }) =>
              args?.where?.id === store.bill.id
                ? {
                    ...store.bill,
                    refunds: store.refunds.filter((r) => r.status === PrismaRefundStatus.PENDING),
                  }
                : null,
            ),
            findMany: jest.fn(async () => []),
            update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              Object.assign(store.bill, data);
              return { ...store.bill };
            }),
          },
          paymentAttempt: {
            findFirst: jest.fn(async (args: { where?: { id?: string; billId?: string } }) => {
              if (args?.where?.id && args.where.id !== store.attempt.id) return null;
              if (args?.where?.billId && args.where.billId !== store.attempt.billId) return null;
              return {
                ...store.attempt,
                refunds: store.refunds.filter((r) => r.status !== PrismaRefundStatus.FAILED),
              };
            }),
          },
          refund: {
            findFirst: jest.fn(
              async (args: {
                where?: {
                  id?: string;
                  idempotencyKey?: string;
                  OR?: Array<Record<string, string>>;
                };
              }) => {
                const w = args?.where;
                if (!w) return null;
                if (w.id) return store.refunds.find((r) => r.id === w.id) ?? null;
                if (w.idempotencyKey) {
                  return store.refunds.find((r) => r.idempotencyKey === w.idempotencyKey) ?? null;
                }
                if (w.OR) {
                  return (
                    store.refunds.find((r) =>
                      w.OR!.some(
                        (clause) =>
                          (clause.id && r.id === clause.id) ||
                          (clause.gatewayRefundId &&
                            r.gatewayRefundId === clause.gatewayRefundId) ||
                          (clause.idempotencyKey && r.idempotencyKey === clause.idempotencyKey),
                      ),
                    ) ?? null
                  );
                }
                return null;
              },
            ),
            findMany: jest.fn(async ({ where }: { where?: { status?: PrismaRefundStatus } }) =>
              store.refunds.filter((r) => (!where?.status ? true : r.status === where.status)),
            ),
            aggregate: jest.fn(async () => {
              const sum = store.refunds
                .filter((r) => r.status === PrismaRefundStatus.SUCCEEDED)
                .reduce((acc, r) => acc + r.amountPaise, 0);
              return { _sum: { amountPaise: sum } };
            }),
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              const created = {
                id: `refund-${store.refunds.length + 1}`,
                tenantId: data.tenantId as string,
                outletId: data.outletId as string,
                billId: data.billId as string,
                paymentAttemptId: data.paymentAttemptId as string,
                amountPaise: data.amountPaise as number,
                reason: data.reason as string,
                status: data.status as PrismaRefundStatus,
                gatewayRefundId: (data.gatewayRefundId as string | null) ?? null,
                idempotencyKey: (data.idempotencyKey as string | null) ?? null,
                processedByMembershipId: (data.processedByMembershipId as string | null) ?? null,
                processedAt: (data.processedAt as Date | null) ?? null,
                createdAt: new Date(Date.now() - 5 * 60 * 1000),
              };
              store.refunds.push(created);
              return { ...created };
            }),
            update: jest.fn(
              async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
                const target = store.refunds.find((r) => r.id === where.id);
                if (!target) throw new Error('Refund not found');
                Object.assign(target, data);
                return { ...target };
              },
            ),
            updateMany: jest.fn(
              async ({
                where,
                data,
              }: {
                where: { id: string; status?: PrismaRefundStatus };
                data: Record<string, unknown>;
              }) => {
                const target = store.refunds.find(
                  (r) => r.id === where.id && (!where.status || r.status === where.status),
                );
                if (!target) return { count: 0 };
                Object.assign(target, data);
                return { count: 1 };
              },
            ),
          },
          diningSession: {
            update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              Object.assign(store.bill.session, data);
              return store.bill.session;
            }),
          },
          restaurantTable: {
            update: jest.fn(async () => ({})),
          },
          auditLog: {
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              store.auditLogs.push(data);
              return data;
            }),
          },
          outboxEvent: {
            create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
              store.outbox.push(data);
              return data;
            }),
          },
        };

        return fn(tx);
      });

      const runAsSystemAdmin = jest.fn(async (fn: (db: unknown) => Promise<unknown>) =>
        fn({
          refund: {
            findMany: jest.fn(async () =>
              store.refunds
                .filter((r) => r.status === PrismaRefundStatus.PENDING)
                .map((r) => ({
                  ...r,
                  paymentAttempt: {
                    id: store.attempt.id,
                    provider: store.attempt.provider,
                    gatewayPaymentId: store.attempt.gatewayPaymentId,
                  },
                })),
            ),
          },
          paymentAttempt: {
            findMany: jest.fn(async () => []),
          },
        }),
      );

      const prisma = { runInTenantTx, runAsSystemAdmin } as unknown as PrismaService;
      const tenantCtx = {
        get: () => ({ ipAddress: '127.0.0.1' }),
      } as unknown as TenantContextService;
      const billingServiceMock = {
        getBill: jest.fn(async () => ({ ...store.bill })),
      } as unknown as BillingService;

      const razorpayClientMock = {
        createRefund: jest.fn(async () => ({
          gatewayRefundId: 'rfnd_gw_recovered_1',
          status: options?.createRefundStatus ?? 'processed',
        })),
        fetchPaymentRefunds: jest.fn(async () => ({
          ok: true,
          refunds: [] as Array<{
            gatewayRefundId: string;
            gatewayPaymentId: string;
            amountPaise: number;
            status: string;
            notes?: Record<string, string>;
          }>,
        })),
        fetchOrderPayments: jest.fn(async () => ({ ok: true, payments: [] })),
      };

      const paymentsService = new PaymentsService(
        prisma,
        tenantCtx,
        {} as never,
        billingServiceMock,
        razorpayClientMock as never,
      );

      const configMock = {
        get: jest.fn(() => 'test'),
      } as unknown as ConfigService;

      const reconciliationService = new ReconciliationService(
        prisma,
        configMock as never,
        razorpayClientMock as never,
        paymentsService,
      );

      return { store, paymentsService, reconciliationService, razorpayClientMock };
    }

    it('preserves PENDING state if Tx 2 fails after Razorpay refund succeeds, and reconciles via ReconciliationService only after gateway confirmation', async () => {
      const { store, paymentsService, reconciliationService, razorpayClientMock } =
        createRefundHarness({ failSecondTx: true });

      await expect(
        paymentsService.issueRefund(
          ownerPrincipal,
          'bill-ref-1',
          { paymentAttemptId: 'att-ref-1', amountPaise: 4000, reason: 'Overcharged item' },
          'idem-refund-16a-fail',
        ),
      ).rejects.toThrow('Simulated PostgreSQL transient error');

      // Correlation notes were passed to Razorpay
      expect(razorpayClientMock.createRefund).toHaveBeenCalledWith(
        'pay_gw_123',
        4000,
        'Overcharged item',
        { refundId: 'refund-1', idempotencyKey: 'idem-refund-16a-fail' },
      );

      // CRITICAL: Refund stayed PENDING (NOT falsely marked FAILED or SUCCEEDED) and bill refundedPaise is untouched
      expect(store.refunds).toHaveLength(1);
      expect(store.refunds[0]!.status).toBe(PrismaRefundStatus.PENDING);
      expect(store.refunds[0]!.gatewayRefundId).toBe('rfnd_gw_recovered_1');
      expect(store.bill.refundedPaise).toBe(0);

      // Reconciler when gateway is unreachable MUST NOT mark refund SUCCEEDED
      razorpayClientMock.fetchPaymentRefunds.mockResolvedValueOnce({
        ok: false,
        refunds: [],
      });
      const offlineScan = await reconciliationService.reconcileStaleRefunds();
      expect(offlineScan.finalized).toBe(0);
      expect(store.refunds[0]!.status).toBe(PrismaRefundStatus.PENDING);
      expect(store.bill.refundedPaise).toBe(0);

      // Reconciler when gateway confirms `status: 'processed'` finalizes refund + bill + audit + outbox
      razorpayClientMock.fetchPaymentRefunds.mockResolvedValueOnce({
        ok: true,
        refunds: [
          {
            gatewayRefundId: 'rfnd_gw_recovered_1',
            gatewayPaymentId: 'pay_gw_123',
            amountPaise: 4000,
            status: 'processed',
            notes: { refundId: 'refund-1', idempotencyKey: 'idem-refund-16a-fail' },
          },
        ],
      });
      const recoveredScan = await reconciliationService.reconcileStaleRefunds();
      expect(recoveredScan).toEqual({
        scanned: 1,
        finalized: 1,
        failed: 0,
        stillPending: 0,
        errors: 0,
      });
      expect(store.refunds[0]!.status).toBe(PrismaRefundStatus.SUCCEEDED);
      expect(store.bill.refundedPaise).toBe(4000);
      expect(store.bill.status).toBe(PrismaBillStatus.PARTIALLY_PAID);
      expect(store.auditLogs).toHaveLength(1);
      expect(store.outbox).toHaveLength(1);

      // Re-running reconciler afterward is idempotent
      const secondScan = await reconciliationService.reconcileStaleRefunds();
      expect(secondScan.scanned).toBe(0);
      expect(store.bill.refundedPaise).toBe(4000);
    });

    it('self-heals PENDING refund when client retries with the same Idempotency-Key after gateway confirmation', async () => {
      const { store, paymentsService, razorpayClientMock } = createRefundHarness({
        failSecondTx: true,
      });

      await expect(
        paymentsService.issueRefund(
          ownerPrincipal,
          'bill-ref-1',
          { paymentAttemptId: 'att-ref-1', amountPaise: 10000, reason: 'Full refund' },
          'idem-refund-16a-retry',
        ),
      ).rejects.toThrow();

      // Clear Tx 2 fault via non-failing subsequent calls; retry same Idempotency-Key
      razorpayClientMock.fetchPaymentRefunds.mockResolvedValueOnce({
        ok: true,
        refunds: [
          {
            gatewayRefundId: 'rfnd_gw_recovered_1',
            gatewayPaymentId: 'pay_gw_123',
            amountPaise: 10000,
            status: 'processed',
            notes: { refundId: 'refund-1', idempotencyKey: 'idem-refund-16a-retry' },
          },
        ],
      });

      const replayResult = await paymentsService.issueRefund(
        ownerPrincipal,
        'bill-ref-1',
        { paymentAttemptId: 'att-ref-1', amountPaise: 10000, reason: 'Full refund' },
        'idem-refund-16a-retry',
      );

      // Never issued a second gateway createRefund call
      expect(razorpayClientMock.createRefund).toHaveBeenCalledTimes(1);
      expect(replayResult.refund.status).toBe(PrismaRefundStatus.SUCCEEDED);
      expect(store.bill.refundedPaise).toBe(10000);
      expect(store.bill.status).toBe(PrismaBillStatus.OPEN);
    });

    it('marks stale timed-out PENDING refund FAILED if gateway explicitly says failed or absent past 15m', async () => {
      const { store, reconciliationService, razorpayClientMock } = createRefundHarness();
      store.refunds.push({
        id: 'refund-old-1',
        tenantId,
        outletId,
        billId: 'bill-ref-1',
        paymentAttemptId: 'att-ref-1',
        amountPaise: 2000,
        reason: 'Timed out test',
        status: PrismaRefundStatus.PENDING,
        gatewayRefundId: null,
        idempotencyKey: 'idem-old-1',
        processedByMembershipId: membershipId,
        processedAt: null,
        createdAt: new Date(Date.now() - 20 * 60 * 1000),
      });

      razorpayClientMock.fetchPaymentRefunds.mockResolvedValueOnce({
        ok: true,
        refunds: [],
      });

      const res = await reconciliationService.reconcileStaleRefunds();
      expect(res.failed).toBe(1);
      expect(store.refunds[0]!.status).toBe(PrismaRefundStatus.FAILED);
      expect(store.bill.refundedPaise).toBe(0);
    });

    it('rejects same-key retry with BadGatewayException if gateway reports refund failed', async () => {
      const { store, paymentsService, razorpayClientMock } = createRefundHarness({
        failSecondTx: true,
      });

      await expect(
        paymentsService.issueRefund(
          ownerPrincipal,
          'bill-ref-1',
          { paymentAttemptId: 'att-ref-1', amountPaise: 4000, reason: 'Failed gw refund' },
          'idem-refund-16a-gwfail',
        ),
      ).rejects.toThrow();

      razorpayClientMock.fetchPaymentRefunds.mockResolvedValueOnce({
        ok: true,
        refunds: [
          {
            gatewayRefundId: 'rfnd_gw_recovered_1',
            gatewayPaymentId: 'pay_gw_123',
            amountPaise: 4000,
            status: 'failed',
            notes: { refundId: 'refund-1', idempotencyKey: 'idem-refund-16a-gwfail' },
          },
        ],
      });

      await expect(
        paymentsService.issueRefund(
          ownerPrincipal,
          'bill-ref-1',
          { paymentAttemptId: 'att-ref-1', amountPaise: 4000, reason: 'Failed gw refund' },
          'idem-refund-16a-gwfail',
        ),
      ).rejects.toThrow(BadGatewayException);
      expect(store.refunds[0]!.status).toBe(PrismaRefundStatus.FAILED);
      expect(store.bill.refundedPaise).toBe(0);
    });
  });

  describe('3. Redis Multi-Instance Boundary & Fail-Closed Enforcement', () => {
    const validProdBase = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://app:secret@localhost:5432/autonex',
      JWT_ACCESS_SECRET: 'prod_access_secret_min_32_characters_long',
      JWT_REFRESH_SECRET: 'prod_refresh_secret_min_32_characters_long',
      QR_SIGNING_SECRET: 'prod_qr_signing_secret_min_32_chars_long',
      CORS_ORIGIN: 'https://ordino.example.com',
      RAZORPAY_MOCK_MODE: 'false',
      RAZORPAY_KEY_ID: 'rzp_live_123456',
      RAZORPAY_KEY_SECRET: 'rzp_live_secret_123456',
      RAZORPAY_WEBHOOK_SECRET: 'rzp_live_webhook_secret_32_chars_long',
    };

    it('rejects multi-instance production when Redis is disabled or unset, while allowing explicit single-instance pilot', () => {
      expect(() =>
        validateEnv({
          ...validProdBase,
          DEPLOYMENT_TOPOLOGY: 'multi-instance',
          API_INSTANCE_COUNT: '2',
          REDIS_ENABLED: 'false',
        }),
      ).toThrow(/Multi-instance production/i);

      expect(() =>
        validateEnv({
          ...validProdBase,
          DEPLOYMENT_TOPOLOGY: 'single-instance',
          API_INSTANCE_COUNT: '3',
          REDIS_URL: '',
        }),
      ).toThrow(/Multi-instance production/i);

      const singlePilot = validateEnv({
        ...validProdBase,
        DEPLOYMENT_TOPOLOGY: 'single-instance',
        API_INSTANCE_COUNT: '1',
        REDIS_ENABLED: 'false',
      });
      expect(singlePilot.DEPLOYMENT_TOPOLOGY).toBe('single-instance');
      expect(singlePilot.API_INSTANCE_COUNT).toBe(1);

      const multiProd = validateEnv({
        ...validProdBase,
        DEPLOYMENT_TOPOLOGY: 'multi-instance',
        API_INSTANCE_COUNT: '2',
        REDIS_ENABLED: 'true',
        SKIP_REDIS_CONNECT: 'false',
        REDIS_URL: 'redis://redis.internal:6379',
      });
      expect(multiProd.DEPLOYMENT_TOPOLOGY).toBe('multi-instance');
    });

    it('fails closed (503) in ThrottlerStorage and ManagerApprovalService in multi-instance production when Redis is down', async () => {
      const multiConfig = {
        get: jest.fn((key: string) => {
          const map: Record<string, unknown> = {
            NODE_ENV: 'production',
            DEPLOYMENT_TOPOLOGY: 'multi-instance',
            API_INSTANCE_COUNT: 2,
            REDIS_ENABLED: false,
            SKIP_REDIS_CONNECT: true,
            REDIS_URL: '',
          };
          return map[key];
        }),
      } as unknown as ConfigService;

      const redisHealth = new RedisHealthService(multiConfig as never);
      expect(redisHealth.isMultiInstanceProduction()).toBe(true);
      await expect(redisHealth.onModuleInit()).rejects.toThrow(
        /Multi-instance production startup aborted/i,
      );

      const storage = new RedisThrottlerStorage(redisHealth);
      await expect(storage.increment('key-1', 60_000, 100, 60_000, 'default')).rejects.toThrow(
        ServiceUnavailableException,
      );

      const managerApproval = new ManagerApprovalService({} as PrismaService, redisHealth);
      await expect(
        managerApproval.authorizeAction({
          tenantId,
          outletId,
          managerPin: '1234',
          reason: 'Multi-instance lockout fail-closed test',
          actionType: ManagerApprovalAction.DISCOUNT_OVERRIDE,
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('properly tracks single-instance in-memory Manager PIN lockout counter when lockedUntil === 0', async () => {
      const staffPinHash = hashSecret('2468');
      const prisma = {
        runAsSystemAdmin: jest.fn(async (fn: (db: unknown) => Promise<unknown>) =>
          fn({
            membership: {
              findMany: jest.fn(async () => [
                {
                  id: membershipId,
                  tenantId,
                  outletId: 'outlet-lockout-test',
                  role: StaffRole.MANAGER,
                  isActive: true,
                  staffPinHash,
                  user: { name: 'Manager' },
                },
              ]),
            },
            managerApproval: {
              create: jest.fn(async () => ({ id: 'app-lockout', createdAt: new Date() })),
            },
          }),
        ),
      } as unknown as PrismaService;

      const managerApproval = new ManagerApprovalService(prisma);

      // 5 wrong attempts must trigger TOO_MANY_FAILED_ATTEMPTS / lockout on the 6th
      for (let i = 0; i < 5; i++) {
        await expect(
          managerApproval.authorizeAction({
            tenantId,
            outletId: 'outlet-lockout-test',
            managerPin: '0000',
            reason: 'Wrong PIN attempt test',
            actionType: ManagerApprovalAction.DISCOUNT_OVERRIDE,
          }),
        ).rejects.toThrow(UnauthorizedException);
      }

      // Even the correct PIN is now blocked by active lockout
      await expect(
        managerApproval.authorizeAction({
          tenantId,
          outletId: 'outlet-lockout-test',
          managerPin: '2468',
          reason: 'Locked out test',
          actionType: ManagerApprovalAction.DISCOUNT_OVERRIDE,
        }),
      ).rejects.toThrow(/Too many failed manager PIN attempts/i);
    });
  });

  describe('4. Health Liveness vs Readiness Probe', () => {
    it('keeps /health liveness returning 200 while /health/ready returns 503 when PostgreSQL or multi-instance Redis is down', async () => {
      const queryRawMock = jest.fn(async () => [{ '?column?': 1 }]);
      const prismaMock = {
        adminClient: {
          $queryRaw: queryRawMock,
        },
      } as unknown as PrismaService;

      const redisHealthMock = {
        checkStatus: jest.fn(async () => ({ enabled: false, status: 'disabled' as const })),
        isMultiInstanceProduction: jest.fn(() => false),
      } as unknown as RedisHealthService;

      const controller = new HealthController(prismaMock, redisHealthMock);

      // Healthy single-instance
      await expect(controller.readiness()).resolves.toMatchObject({
        status: 'ready',
        dependencies: { database: 'connected' },
      });

      // DB disconnected -> liveness still ok, readiness returns 503
      queryRawMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      await expect(controller.check()).resolves.toMatchObject({ status: 'ok' });
      queryRawMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      await expect(controller.readiness()).rejects.toThrow(ServiceUnavailableException);

      // Multi-instance Redis disconnected -> readiness returns 503 even when DB is up
      redisHealthMock.isMultiInstanceProduction = jest.fn(() => true);
      redisHealthMock.checkStatus = jest.fn(async () => ({
        enabled: true,
        status: 'disconnected' as const,
      }));
      await expect(controller.readiness()).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
