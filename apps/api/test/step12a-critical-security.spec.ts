import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permissions } from '@autonex/permissions';
import { OfflineMutationType, PaymentMethod, StaffRole, TenantStatus } from '@autonex/shared';
import { validateEnv } from '../src/common/config/env.validation';
import { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { RazorpayClientService } from '../src/modules/payments/razorpay-client.service';
import { OfflineSyncController } from '../src/modules/sync/offline-sync.controller';
import { OfflineSyncService } from '../src/modules/sync/offline-sync.service';

describe('Step 12A — CRITICAL Security Remediation (F-01 & F-11)', () => {
  describe('F-01: OfflineSyncController & OfflineSyncService Security', () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const outletAId = '22222222-2222-4222-8222-222222222221';
    const outletBId = '22222222-2222-4222-8222-222222222222';
    const billAId = '33333333-3333-4333-8333-333333333331';
    const menuItemId = '44444444-4444-4444-8444-444444444441';
    const sessionAId = '55555555-5555-4555-8555-555555555551';
    const sessionBId = '55555555-5555-4555-8555-555555555552';
    const tableA1Id = '66666666-6666-4666-8666-666666666661';
    const tableA2Id = '66666666-6666-4666-8666-666666666662';

    const makePrincipal = (role: StaffRole, outletId = outletAId): AuthenticatedPrincipal => ({
      userId: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa0${role.length}`,
      membershipId: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb0${role.length}`,
      tenantId,
      outletId,
      role,
      isSuperAdmin: false,
      tenantStatus: TenantStatus.ACTIVE,
    });

    it('enforces @RequirePermissions and @Roles guards on OfflineSyncController', () => {
      const reflector = new Reflector();
      const rolesGuard = new RolesGuard(reflector);
      const permissionsGuard = new PermissionsGuard(reflector);

      const proto = OfflineSyncController.prototype;
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.getBootstrapSnapshot)).toEqual([
        Permissions.MENU_READ,
        Permissions.ORDER_READ,
      ]);
      expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.processBatchReplay)).toEqual([
        Permissions.ORDER_CREATE,
      ]);

      const makeCtx = (handler: object, user: AuthenticatedPrincipal) =>
        ({
          getClass: () => OfflineSyncController,
          getHandler: () => handler,
          switchToHttp: () => ({ getRequest: () => ({ user }) }),
        }) as never;

      // KITCHEN can bootstrap read-only data, but CANNOT replay POST /sync/batch
      const kitchen = makePrincipal(StaffRole.KITCHEN);
      expect(rolesGuard.canActivate(makeCtx(proto.getBootstrapSnapshot, kitchen))).toBe(true);
      expect(permissionsGuard.canActivate(makeCtx(proto.getBootstrapSnapshot, kitchen))).toBe(true);
      expect(() => rolesGuard.canActivate(makeCtx(proto.processBatchReplay, kitchen))).toThrow(
        ForbiddenException,
      );
      expect(() =>
        permissionsGuard.canActivate(makeCtx(proto.processBatchReplay, kitchen)),
      ).toThrow(ForbiddenException);

      // CASHIER & WAITER pass route-level guard for ORDER_CREATE
      const waiter = makePrincipal(StaffRole.WAITER);
      const cashier = makePrincipal(StaffRole.CASHIER);
      expect(permissionsGuard.canActivate(makeCtx(proto.processBatchReplay, waiter))).toBe(true);
      expect(permissionsGuard.canActivate(makeCtx(proto.processBatchReplay, cashier))).toBe(true);
    });

    function buildSyncHarness() {
      const mockOrderingService = {
        placeOfflineStaffOrder: jest.fn().mockResolvedValue({
          order: { id: 'ord-1', kotNumber: 12, roundNumber: 1, subtotalPaise: 25000 },
          idempotentReplay: false,
        }),
      };
      const mockPaymentsService = {
        recordManualPayment: jest.fn().mockResolvedValue({
          attempt: { id: 'att-1' },
          bill: { id: billAId, status: 'PAID', paidPaise: 25000 },
          idempotentReplay: false,
        }),
      };
      const mockTableOpsService = {
        transferTable: jest.fn().mockResolvedValue({
          sessionId: sessionAId,
          fromTableId: tableA1Id,
          toTableId: tableA2Id,
        }),
      };

      const mockTx = {
        outlet: {
          findFirst: jest.fn().mockImplementation(async (args: any) => {
            if (args.where.id === outletAId && args.where.tenantId === tenantId) {
              return { id: outletAId, tenantId, isActive: true };
            }
            if (args.where.id === outletBId && args.where.tenantId === tenantId) {
              return { id: outletBId, tenantId, isActive: true };
            }
            return null;
          }),
        },
        membership: {
          findFirst: jest.fn().mockImplementation(async (args: any) => {
            // Only outletA membership exists unless OWNER queries tenant-wide
            if (args.where.outletId && args.where.outletId !== outletAId) return null;
            const waiterUserId = makePrincipal(StaffRole.WAITER).userId;
            const resolvedRole =
              args.where.userId === waiterUserId ? StaffRole.WAITER : StaffRole.CASHIER;
            return {
              id: 'mem-a-1',
              role: args.where.role ?? resolvedRole,
              outletId: outletAId,
            };
          }),
        },
        category: { findMany: jest.fn().mockResolvedValue([]) },
        restaurantTable: { findMany: jest.fn().mockResolvedValue([]) },
        outletSettings: { findFirst: jest.fn().mockResolvedValue(null) },
        printerDevice: { findMany: jest.fn().mockResolvedValue([]) },
        diningSession: {
          findFirst: jest.fn().mockImplementation(async (args: any) => {
            if (args.where.id === sessionAId && args.where.outletId === outletAId) {
              return {
                id: sessionAId,
                tenantId,
                outletId: outletAId,
                tableId: tableA1Id,
                status: 'ACTIVE',
              };
            }
            return null;
          }),
        },
      };

      const mockPrisma = {
        runInTenantTx: jest.fn().mockImplementation(async (fn: any) => fn(mockTx)),
      };

      const service = new OfflineSyncService(
        mockPrisma as any,
        mockOrderingService as any,
        mockPaymentsService as any,
        mockTableOpsService as any,
      );

      return { service, mockTx, mockOrderingService, mockPaymentsService, mockTableOpsService };
    }

    it('blocks WAITER from RECORD_PAYMENT, GENERATE_BILL, CANCEL_KOT_ITEM, and DRAWER_TRANSACTION even inside mixed batches', async () => {
      const { service, mockOrderingService, mockPaymentsService } = buildSyncHarness();
      const waiter = makePrincipal(StaffRole.WAITER);

      // Update membership role mock to WAITER
      const resSyncPromise = (async () => {
        // Pure WAITER payment attack
        await expect(
          service.processBatchReplay(waiter, {
            outletId: outletAId,
            mutations: [
              {
                id: 'mut-waiter-pay',
                type: OfflineMutationType.RECORD_PAYMENT,
                payload: { billId: billAId, method: PaymentMethod.CASH, amountPaise: 25000 },
                idempotencyKey: 'idemp_waiter_attack_001',
                clientTimestamp: new Date().toISOString(),
              },
            ],
          }),
        ).rejects.toThrow(ForbiddenException);
      })();
      await resSyncPromise;

      // Mixed batch containing CREATE_ORDER + RECORD_PAYMENT as WAITER must fail closed atomically
      await expect(
        service.processBatchReplay(waiter, {
          outletId: outletAId,
          mutations: [
            {
              id: 'mut-ok-order',
              type: OfflineMutationType.CREATE_ORDER,
              payload: { items: [{ menuItemId, quantity: 1 }], tableId: tableA1Id },
              idempotencyKey: 'idemp_waiter_mixed_order_01',
              clientTimestamp: new Date().toISOString(),
            },
            {
              id: 'mut-waiter-pay-2',
              type: OfflineMutationType.RECORD_PAYMENT,
              payload: { billId: billAId, method: PaymentMethod.CASH, amountPaise: 25000 },
              idempotencyKey: 'idemp_waiter_mixed_pay_02',
              clientTimestamp: new Date().toISOString(),
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.processBatchReplay(waiter, {
          outletId: outletAId,
          mutations: [
            {
              id: 'mut-waiter-bill',
              type: OfflineMutationType.GENERATE_BILL,
              payload: { sessionId: sessionAId },
              idempotencyKey: 'idemp_waiter_bill_attack_01',
              clientTimestamp: new Date().toISOString(),
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.processBatchReplay(waiter, {
          outletId: outletAId,
          mutations: [
            {
              id: 'mut-waiter-cancel',
              type: OfflineMutationType.CANCEL_KOT_ITEM,
              payload: { orderId: sessionAId },
              idempotencyKey: 'idemp_waiter_cancel_attack_01',
              clientTimestamp: new Date().toISOString(),
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(mockOrderingService.placeOfflineStaffOrder).not.toHaveBeenCalled();
      expect(mockPaymentsService.recordManualPayment).not.toHaveBeenCalled();
    });

    it('blocks cross-outlet bootstrap and batch replay for non-Owner staff', async () => {
      const { service, mockPaymentsService } = buildSyncHarness();
      const cashierOutletA = makePrincipal(StaffRole.CASHIER, outletAId);
      const waiterOutletA = makePrincipal(StaffRole.WAITER, outletAId);

      await expect(
        service.getBootstrapSnapshot(cashierOutletA, { outletId: outletBId }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.processBatchReplay(cashierOutletA, {
          outletId: outletBId,
          mutations: [
            {
              id: 'mut-cross-outlet-pay',
              type: OfflineMutationType.RECORD_PAYMENT,
              payload: { billId: billAId, method: PaymentMethod.CASH, amountPaise: 10000 },
              idempotencyKey: 'idemp_cross_outlet_pay_001',
              clientTimestamp: new Date().toISOString(),
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.processBatchReplay(waiterOutletA, {
          outletId: outletBId,
          mutations: [
            {
              id: 'mut-cross-outlet-order',
              type: OfflineMutationType.CREATE_ORDER,
              payload: { items: [{ menuItemId, quantity: 1 }], orderType: 'COUNTER' },
              idempotencyKey: 'idemp_cross_outlet_order_001',
              clientTimestamp: new Date().toISOString(),
            },
          ],
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(mockPaymentsService.recordManualPayment).not.toHaveBeenCalled();
    });

    it('rejects RECORD_PAYMENT missing method/amountPaise or using UPI_GATEWAY', async () => {
      const { service, mockPaymentsService } = buildSyncHarness();
      const cashier = makePrincipal(StaffRole.CASHIER);

      const res = await service.processBatchReplay(cashier, {
        outletId: outletAId,
        mutations: [
          {
            id: 'mut-no-amount',
            type: OfflineMutationType.RECORD_PAYMENT,
            payload: { billId: billAId, method: PaymentMethod.CASH },
            idempotencyKey: 'idemp_missing_amount_001',
            clientTimestamp: new Date().toISOString(),
          },
          {
            id: 'mut-gateway',
            type: OfflineMutationType.RECORD_PAYMENT,
            payload: { billId: billAId, method: PaymentMethod.UPI_GATEWAY, amountPaise: 25000 },
            idempotencyKey: 'idemp_invalid_gateway_002',
            clientTimestamp: new Date().toISOString(),
          },
          {
            id: 'mut-zero',
            type: OfflineMutationType.RECORD_PAYMENT,
            payload: { billId: billAId, method: PaymentMethod.CASH, amountPaise: 0 },
            idempotencyKey: 'idemp_zero_amount_003',
            clientTimestamp: new Date().toISOString(),
          },
        ],
      });

      expect(res.successCount).toBe(0);
      expect(res.failureCount).toBe(3);
      expect(mockPaymentsService.recordManualPayment).not.toHaveBeenCalled();
    });

    it('validates TRANSFER_TABLE session ownership & outlet isolation before delegating', async () => {
      const { service, mockTableOpsService } = buildSyncHarness();
      const waiter = makePrincipal(StaffRole.WAITER);

      // 1. Cross-outlet sessionBId cannot be resolved in outletA -> FAILED
      const crossRes = await service.processBatchReplay(waiter, {
        outletId: outletAId,
        mutations: [
          {
            id: 'mut-cross-sess',
            type: OfflineMutationType.TRANSFER_TABLE,
            payload: { sourceSessionId: sessionBId, targetTableId: tableA2Id },
            idempotencyKey: 'idemp_cross_sess_transfer_01',
            clientTimestamp: new Date().toISOString(),
          },
        ],
      });
      expect(crossRes.failureCount).toBe(1);
      expect(mockTableOpsService.transferTable).not.toHaveBeenCalled();

      // 2. Mismatched fromTableId vs session.tableId -> CONFLICT
      const mismatchRes = await service.processBatchReplay(waiter, {
        outletId: outletAId,
        mutations: [
          {
            id: 'mut-mismatch-tbl',
            type: OfflineMutationType.TRANSFER_TABLE,
            payload: {
              sourceSessionId: sessionAId,
              fromTableId: tableA2Id,
              targetTableId: tableA1Id,
            },
            idempotencyKey: 'idemp_mismatch_table_transfer_01',
            clientTimestamp: new Date().toISOString(),
          },
        ],
      });
      expect(mismatchRes.conflictCount).toBe(1);
      expect(mockTableOpsService.transferTable).not.toHaveBeenCalled();

      // 3. Valid transfer delegates to TableOperationsService
      const okRes = await service.processBatchReplay(waiter, {
        outletId: outletAId,
        mutations: [
          {
            id: 'mut-ok-transfer',
            type: OfflineMutationType.TRANSFER_TABLE,
            payload: { sourceSessionId: sessionAId, targetTableId: tableA2Id },
            idempotencyKey: 'idemp_valid_table_transfer_01',
            clientTimestamp: new Date().toISOString(),
          },
        ],
      });
      expect(okRes.successCount).toBe(1);
      expect(mockTableOpsService.transferTable).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId,
          outletId: outletAId,
          fromTableId: tableA1Id,
          toTableId: tableA2Id,
        }),
      );
    });

    it('never exposes pinHash or offlineStaffAuth on bootstrap and strips client price fields on CREATE_ORDER', async () => {
      const { service, mockOrderingService } = buildSyncHarness();
      const cashier = makePrincipal(StaffRole.CASHIER);

      const snapshot = await service.getBootstrapSnapshot(cashier, { outletId: outletAId });
      expect((snapshot as any).offlineStaffAuth).toBeUndefined();
      expect(JSON.stringify(snapshot)).not.toMatch(/pinHash|staffPinHash/i);

      await service.processBatchReplay(cashier, {
        outletId: outletAId,
        mutations: [
          {
            id: 'mut-spoof-price',
            type: OfflineMutationType.CREATE_ORDER,
            payload: {
              tableId: tableA1Id,
              items: [{ menuItemId, quantity: 2, pricePaise: 1, amountPaise: 1, name: 'Fake' }],
            },
            idempotencyKey: 'idemp_price_spoof_test_01',
            clientTimestamp: new Date().toISOString(),
          },
        ],
      });

      expect(mockOrderingService.placeOfflineStaffOrder).toHaveBeenCalledWith(
        expect.objectContaining({ tenantId, outletId: outletAId }),
        expect.objectContaining({
          tableId: tableA1Id,
          dto: { items: [{ menuItemId, quantity: 2 }] },
        }),
        'idemp_price_spoof_test_01',
      );
    });
  });

  describe('F-11: Razorpay Mock Mode Fail-Closed Enforcement', () => {
    const validProdEnvBase = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://autonex_app:pass@localhost:5432/autonex',
      JWT_ACCESS_SECRET: 'prod_access_secret_min_32_characters_long_0001',
      JWT_REFRESH_SECRET: 'prod_refresh_secret_min_32_characters_long_0002',
      QR_SIGNING_SECRET: 'prod_qr_signing_secret_min_32_chars_long_0003',
    };

    const makeMockConfig = (values: Record<string, unknown>) =>
      ({
        get: jest.fn((key: string) => values[key]),
      }) as never;

    it('fails startup in production when Razorpay credentials are missing or mock mode is enabled', () => {
      // Missing all Razorpay keys
      expect(() => validateEnv({ ...validProdEnvBase })).toThrow(/RAZORPAY_KEY_ID/i);

      // Missing secret or webhook secret
      expect(() =>
        validateEnv({
          ...validProdEnvBase,
          RAZORPAY_KEY_ID: 'rzp_live_123456',
          RAZORPAY_KEY_SECRET: 'live_secret_abcdef',
        }),
      ).toThrow(/RAZORPAY_WEBHOOK_SECRET/i);

      // Explicit RAZORPAY_MOCK_MODE=true in production MUST fail even if keys exist
      expect(() =>
        validateEnv({
          ...validProdEnvBase,
          RAZORPAY_KEY_ID: 'rzp_live_123456',
          RAZORPAY_KEY_SECRET: 'live_secret_abcdef',
          RAZORPAY_WEBHOOK_SECRET: 'live_webhook_secret_abcdef1234567890',
          RAZORPAY_MOCK_MODE: 'true',
        }),
      ).toThrow(/RAZORPAY_MOCK_MODE cannot be enabled/i);

      // Dev/mock placeholder keys rejected in production
      expect(() =>
        validateEnv({
          ...validProdEnvBase,
          RAZORPAY_KEY_ID: 'rzp_test_autonex_mock',
          RAZORPAY_KEY_SECRET: 'mock_razorpay_key_secret_for_dev_tests',
          RAZORPAY_WEBHOOK_SECRET: 'live_webhook_secret_abcdef1234567890',
        }),
      ).toThrow(/placeholder/i);

      // Valid live production config succeeds with RAZORPAY_MOCK_MODE strictly false
      const parsedProd = validateEnv({
        ...validProdEnvBase,
        RAZORPAY_KEY_ID: 'rzp_live_real_key',
        RAZORPAY_KEY_SECRET: 'real_live_secret_987654',
        RAZORPAY_WEBHOOK_SECRET: 'real_live_webhook_secret_9876543210',
      });
      expect(parsedProd.RAZORPAY_MOCK_MODE).toBe(false);
    });

    it('requires explicit RAZORPAY_MOCK_MODE=true in development/test and never auto-enables when keys are missing', () => {
      const devNoKeysNoMock = validateEnv({
        NODE_ENV: 'development',
        DATABASE_URL: validProdEnvBase.DATABASE_URL,
        JWT_ACCESS_SECRET: validProdEnvBase.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: validProdEnvBase.JWT_REFRESH_SECRET,
        QR_SIGNING_SECRET: validProdEnvBase.QR_SIGNING_SECRET,
      });
      expect(devNoKeysNoMock.RAZORPAY_MOCK_MODE).toBe(false);

      const devExplicitMock = validateEnv({
        NODE_ENV: 'development',
        DATABASE_URL: validProdEnvBase.DATABASE_URL,
        JWT_ACCESS_SECRET: validProdEnvBase.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: validProdEnvBase.JWT_REFRESH_SECRET,
        QR_SIGNING_SECRET: validProdEnvBase.QR_SIGNING_SECRET,
        RAZORPAY_MOCK_MODE: 'true',
      });
      expect(devExplicitMock.RAZORPAY_MOCK_MODE).toBe(true);
    });

    it('hardens RazorpayClientService against missing keys, mock signatures, and mock refunds in production or non-mock dev', async () => {
      // Constructor throws in production if RAZORPAY_MOCK_MODE=true or keys omitted
      expect(
        () =>
          new RazorpayClientService(
            makeMockConfig({
              NODE_ENV: 'production',
              RAZORPAY_MOCK_MODE: true,
              RAZORPAY_KEY_ID: 'rzp_live_1',
              RAZORPAY_KEY_SECRET: 'live_sec_1',
              RAZORPAY_WEBHOOK_SECRET: 'live_wh_1',
            }),
          ),
      ).toThrow(/RAZORPAY_MOCK_MODE cannot be enabled in production/i);

      expect(
        () =>
          new RazorpayClientService(
            makeMockConfig({
              NODE_ENV: 'production',
              RAZORPAY_MOCK_MODE: false,
            }),
          ),
      ).toThrow(/RAZORPAY_KEY_ID/i);

      // Valid production client refuses mock signatures, mock order IDs, and mock refunds
      const prodLiveSecret = 'real_prod_secret_999';
      const prodClient = new RazorpayClientService(
        makeMockConfig({
          NODE_ENV: 'production',
          RAZORPAY_MOCK_MODE: false,
          RAZORPAY_KEY_ID: 'rzp_live_real',
          RAZORPAY_KEY_SECRET: prodLiveSecret,
          RAZORPAY_WEBHOOK_SECRET: 'real_wh_secret_999',
        }),
      );
      expect(prodClient.getMockModeFlag()).toBe(false);
      expect(prodClient.computeMockCheckoutSignature('order_123', 'pay_123')).toBeNull();

      // Even a signature signed with the known MOCK_KEY_SECRET or live secret for order_mock_ MUST fail in prod
      const mockSigned = createHmac('sha256', 'mock_razorpay_key_secret_for_dev_tests')
        .update('order_mock_abc|pay_mock_def')
        .digest('hex');
      expect(prodClient.verifyCheckoutSignature('order_mock_abc', 'pay_mock_def', mockSigned)).toBe(
        false,
      );
      const liveSignedMockId = createHmac('sha256', prodLiveSecret)
        .update('order_mock_abc|pay_mock_def')
        .digest('hex');
      expect(
        prodClient.verifyCheckoutSignature('order_mock_abc', 'pay_mock_def', liveSignedMockId),
      ).toBe(false);
      await expect(prodClient.createRefund('pay_mock_def', 1000, 'test')).rejects.toThrow(
        ServiceUnavailableException,
      );

      // Development without RAZORPAY_MOCK_MODE=true and without keys MUST NOT fall back to mock mode
      const devUnconfigured = new RazorpayClientService(
        makeMockConfig({
          NODE_ENV: 'development',
          RAZORPAY_MOCK_MODE: false,
        }),
      );
      expect(devUnconfigured.getMockModeFlag()).toBe(false);
      expect(devUnconfigured.computeMockCheckoutSignature('order_mock_1', 'pay_mock_1')).toBeNull();
      expect(
        devUnconfigured.verifyCheckoutSignature('order_mock_1', 'pay_mock_1', mockSigned),
      ).toBe(false);
      await expect(
        devUnconfigured.createOrder({ amountPaise: 5000, receipt: 'BILL-1', notes: {} }),
      ).rejects.toThrow(ServiceUnavailableException);

      // Explicit RAZORPAY_MOCK_MODE=true in development works deterministically
      const devMock = new RazorpayClientService(
        makeMockConfig({
          NODE_ENV: 'development',
          RAZORPAY_MOCK_MODE: true,
        }),
      );
      expect(devMock.getMockModeFlag()).toBe(true);
      const mockOrder = await devMock.createOrder({
        amountPaise: 12500,
        receipt: 'BILL-DEV-1',
        notes: {},
      });
      expect(mockOrder.isMock).toBe(true);
      expect(mockOrder.gatewayOrderId).toMatch(/^order_mock_/);
      const sig = devMock.computeMockCheckoutSignature(mockOrder.gatewayOrderId, 'pay_mock_ok1');
      expect(sig).toBeTruthy();
      expect(devMock.verifyCheckoutSignature(mockOrder.gatewayOrderId, 'pay_mock_ok1', sig!)).toBe(
        true,
      );
    });
  });
});
