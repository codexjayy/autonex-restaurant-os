import { BadRequestException, ConflictException } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import {
  StaffRole,
  SYSTEM_ROLE_SUPER_ADMIN,
  SubscriptionBillingCycle,
  SubscriptionInvoiceStatus,
  SubscriptionPaymentMethod,
  SubscriptionPaymentSubmissionStatus,
  SubscriptionStatus,
} from '@autonex/shared';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PERMISSIONS_KEY } from '../../common/decorators/require-permissions.decorator';
import { AdminController } from '../admin/admin.controller';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionUpiService, UploadedImageFile } from './subscription-upi.service';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const OUTLET_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_USER_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_USER_ID = '44444444-4444-4444-8444-444444444444';
const INVOICE_ID = '55555555-5555-4555-8555-555555555555';
const SUB_ID = '66666666-6666-4666-8666-666666666666';
const SUBMISSION_ID = '77777777-7777-4777-8777-777777777777';
const PLAN_ID = '88888888-8888-4888-8888-888888888888';

const OWNER_PRINCIPAL = {
  userId: OWNER_USER_ID,
  tenantId: TENANT_ID,
  outletId: OUTLET_ID,
  role: StaffRole.OWNER,
  isSuperAdmin: false,
  permissions: [Permissions.TENANT_READ, Permissions.TENANT_UPDATE],
};

const SUPER_ADMIN_PRINCIPAL = {
  userId: ADMIN_USER_ID,
  tenantId: null,
  outletId: null,
  role: SYSTEM_ROLE_SUPER_ADMIN,
  isSuperAdmin: true,
  permissions: [Permissions.ADMIN_PLATFORM],
};

describe('SubscriptionUpiService — Security, Verification & Revenue', () => {
  function createMocks() {
    const txMock = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: SUBMISSION_ID }]),
      platformSettings: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'default',
          upiId: 'mrjackk26@oksbi',
          upiMerchantName: 'Jackk',
          upiQrImageKey: 'platform/autonex-upi-qr.jpg',
          upiPaymentInstructions: 'Pay exact total',
          supportEmail: 'support@autonex.in',
          supportPhone: '+919999999999',
          supportedPaymentMethodsJson: ['STATIC_UPI', 'ADMIN_ASSISTED'],
          saasGstRateBps: 1800,
          updatedAt: new Date(),
        }),
        create: jest.fn(),
        update: jest.fn(),
      },
      subscriptionInvoice: {
        findFirst: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      subscription: {
        findUniqueOrThrow: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      subscriptionPaymentSubmission: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        groupBy: jest.fn(),
      },
      plan: {
        findMany: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };

    const prisma = {
      runAsSystemAdmin: jest.fn((fn: (db: typeof txMock & { $transaction: unknown }) => unknown) =>
        fn({
          ...txMock,
          $transaction: (cb: (t: typeof txMock) => unknown) => cb(txMock),
        }),
      ),
      runInTenantTx: jest.fn((fn: (t: typeof txMock) => unknown) => fn(txMock)),
    };

    const tenantContext = { get: jest.fn().mockReturnValue({ ipAddress: '127.0.0.1' }) };
    const subscriptionsService = {
      evaluateAndSyncTenantSubscription: jest.fn().mockResolvedValue({
        id: SUB_ID,
        status: SubscriptionStatus.ACTIVE,
      }),
      getOwnerInvoiceReceipt: jest.fn(),
    };
    const realtimeEvents = { emit: jest.fn() };

    const service = new SubscriptionUpiService(
      prisma as never,
      tenantContext as never,
      subscriptionsService as never,
      undefined,
      realtimeEvents as never,
    );

    return { service, txMock, prisma, tenantContext, subscriptionsService, realtimeEvents };
  }

  it('reports isConfigured=false and blocks submission when platform UPI QR is not configured', async () => {
    const { service, txMock } = createMocks();
    txMock.platformSettings.findUnique.mockResolvedValueOnce({
      id: 'default',
      upiId: null,
      upiMerchantName: null,
      upiQrImageKey: null,
      upiPaymentInstructions: null,
      supportEmail: 'support@autonex.in',
      supportPhone: '+919999999999',
      supportedPaymentMethodsJson: ['ADMIN_ASSISTED'],
      saasGstRateBps: 1800,
    });

    const cfg = await service.getPublicPaymentConfig();
    expect(cfg.isConfigured).toBe(false);
    expect(cfg.upiId).toBeNull();
    expect(cfg.renewalMode).toBe('MANUAL_UPI');

    txMock.platformSettings.findUnique.mockResolvedValueOnce({
      id: 'default',
      upiId: null,
      upiMerchantName: null,
      upiQrImageKey: null,
      upiPaymentInstructions: null,
      supportEmail: 'support@autonex.in',
      supportPhone: '+919999999999',
      supportedPaymentMethodsJson: ['ADMIN_ASSISTED'],
      saasGstRateBps: 1800,
    });

    await expect(
      service.submitOwnerUpiPaymentProof(OWNER_PRINCIPAL as never, INVOICE_ID, {
        utrReference: '434512345678',
        submittedAmountPaise: 117882,
        paidAt: new Date().toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('submits valid UPI proof into SUBMITTED state and NEVER activates subscription', async () => {
    const { service, txMock } = createMocks();
    txMock.subscriptionInvoice.findFirst.mockResolvedValue({
      id: INVOICE_ID,
      tenantId: TENANT_ID,
      subscriptionId: SUB_ID,
      invoiceNumber: 'SUB-202612-0001',
      totalPaise: 117882,
      status: SubscriptionInvoiceStatus.PENDING,
      plan: { name: 'Pro' },
    });
    txMock.subscriptionPaymentSubmission.create.mockResolvedValue({
      id: SUBMISSION_ID,
      invoiceId: INVOICE_ID,
      utrReference: '434512345678',
      submittedAmountPaise: 117882,
      paidAtClient: new Date(),
      upiApp: 'Google Pay',
      payerName: 'Owner',
      screenshotKey: null,
      status: SubscriptionPaymentSubmissionStatus.SUBMITTED,
      createdAt: new Date(),
    });

    const result = await service.submitOwnerUpiPaymentProof(OWNER_PRINCIPAL as never, INVOICE_ID, {
      utrReference: '434512345678',
      submittedAmountPaise: 117882,
      paidAt: new Date().toISOString(),
      upiApp: 'Google Pay',
      payerName: 'Owner',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain('Your subscription will activate after AutoNex verifies');
    expect(txMock.subscriptionInvoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: SubscriptionInvoiceStatus.SUBMITTED }),
      }),
    );
    expect(txMock.subscription.update).not.toHaveBeenCalled();
  });

  it('rejects duplicate UTR submission with ConflictException', async () => {
    const { service, txMock } = createMocks();
    txMock.subscriptionPaymentSubmission.findFirst.mockResolvedValueOnce({
      id: 'existing-sub',
      status: SubscriptionPaymentSubmissionStatus.SUBMITTED,
    });

    await expect(
      service.submitOwnerUpiPaymentProof(OWNER_PRINCIPAL as never, INVOICE_ID, {
        utrReference: '434512345678',
        submittedAmountPaise: 117882,
        paidAt: new Date().toISOString(),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects mismatched payment amount with BadRequestException', async () => {
    const { service, txMock } = createMocks();
    txMock.subscriptionInvoice.findFirst.mockResolvedValue({
      id: INVOICE_ID,
      tenantId: TENANT_ID,
      subscriptionId: SUB_ID,
      invoiceNumber: 'SUB-202612-0001',
      totalPaise: 117882,
      status: SubscriptionInvoiceStatus.PENDING,
      plan: { name: 'Pro' },
    });

    await expect(
      service.submitOwnerUpiPaymentProof(OWNER_PRINCIPAL as never, INVOICE_ID, {
        utrReference: '434599999999',
        submittedAmountPaise: 50000,
        paidAt: new Date().toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid or oversized screenshot upload', async () => {
    const { service } = createMocks();
    const fakeExecutable: UploadedImageFile = {
      buffer: Buffer.from('not-an-image-script'),
      mimetype: 'image/png',
      originalname: 'evil.png',
      size: 19,
    };

    await expect(
      service.submitOwnerUpiPaymentProof(
        OWNER_PRINCIPAL as never,
        INVOICE_ID,
        {
          utrReference: '434511112222',
          submittedAmountPaise: 117882,
          paidAt: new Date().toISOString(),
        },
        fakeExecutable,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('atomically approves payment, marks invoice PAID, activates subscription, and blocks double approval', async () => {
    const { service, txMock, subscriptionsService } = createMocks();

    txMock.subscriptionPaymentSubmission.findUnique.mockResolvedValueOnce({
      id: SUBMISSION_ID,
      tenantId: TENANT_ID,
      subscriptionId: SUB_ID,
      invoiceId: INVOICE_ID,
      paymentMethod: SubscriptionPaymentMethod.STATIC_UPI,
      utrReference: '434512345678',
      submittedAmountPaise: 117882,
      status: SubscriptionPaymentSubmissionStatus.SUBMITTED,
    });
    txMock.subscriptionInvoice.findUniqueOrThrow.mockResolvedValueOnce({
      id: INVOICE_ID,
      invoiceNumber: 'SUB-202612-0001',
      planId: PLAN_ID,
      billingCycle: SubscriptionBillingCycle.MONTHLY,
      totalPaise: 117882,
      status: SubscriptionInvoiceStatus.SUBMITTED,
      plan: { graceDays: 3 },
    });
    txMock.subscription.findUniqueOrThrow.mockResolvedValueOnce({
      id: SUB_ID,
      tenantId: TENANT_ID,
      planId: PLAN_ID,
      status: SubscriptionStatus.GRACE,
      currentPeriodStart: null,
      currentPeriodEnd: null,
    });
    txMock.subscriptionPaymentSubmission.update.mockResolvedValueOnce({
      id: SUBMISSION_ID,
      status: SubscriptionPaymentSubmissionStatus.APPROVED,
    });
    txMock.subscriptionInvoice.update.mockResolvedValueOnce({
      id: INVOICE_ID,
      invoiceNumber: 'SUB-202612-0001',
      status: SubscriptionInvoiceStatus.PAID,
      totalPaise: 117882,
    });

    const approved = await service.approvePaymentSubmission(
      SUPER_ADMIN_PRINCIPAL as never,
      SUBMISSION_ID,
      { reviewNotes: 'Verified in SBI statement' },
    );

    expect(approved.success).toBe(true);
    expect(approved.invoiceStatus).toBe(SubscriptionInvoiceStatus.PAID);
    expect(txMock.subscription.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: SubscriptionStatus.ACTIVE,
          autoRenew: false,
        }),
      }),
    );
    expect(subscriptionsService.evaluateAndSyncTenantSubscription).toHaveBeenCalled();

    // Second approval attempt must fail with 409 Conflict
    txMock.subscriptionPaymentSubmission.findUnique.mockResolvedValueOnce({
      id: SUBMISSION_ID,
      status: SubscriptionPaymentSubmissionStatus.APPROVED,
    });
    await expect(
      service.approvePaymentSubmission(SUPER_ADMIN_PRINCIPAL as never, SUBMISSION_ID, {}),
    ).rejects.toThrow(ConflictException);
  });

  it('requires mandatory reason on rejection and does not activate subscription', async () => {
    const { service, txMock } = createMocks();

    await expect(
      service.rejectPaymentSubmission(SUPER_ADMIN_PRINCIPAL as never, SUBMISSION_ID, {
        reason: 'no',
      }),
    ).rejects.toThrow(BadRequestException);

    txMock.subscriptionPaymentSubmission.findUniqueOrThrow.mockResolvedValueOnce({
      id: SUBMISSION_ID,
      tenantId: TENANT_ID,
      invoiceId: INVOICE_ID,
      utrReference: '434512345678',
      status: SubscriptionPaymentSubmissionStatus.SUBMITTED,
      invoice: { status: SubscriptionInvoiceStatus.SUBMITTED },
    });
    txMock.subscriptionPaymentSubmission.update.mockResolvedValueOnce({
      id: SUBMISSION_ID,
      status: SubscriptionPaymentSubmissionStatus.REJECTED,
      rejectionReason: 'UTR not received in bank statement',
    });

    const res = await service.rejectPaymentSubmission(
      SUPER_ADMIN_PRINCIPAL as never,
      SUBMISSION_ID,
      { reason: 'UTR not received in bank statement' },
    );
    expect(res.status).toBe(SubscriptionPaymentSubmissionStatus.REJECTED);
    expect(txMock.subscription.update).not.toHaveBeenCalled();
  });

  it('counts ONLY verified PAID invoices in platform collected revenue', async () => {
    const { service, txMock } = createMocks();
    const now = new Date();
    txMock.subscriptionInvoice.findMany
      .mockResolvedValueOnce([
        // First query: status = PAID only
        {
          id: 'inv-paid',
          planId: PLAN_ID,
          amountPaise: 99900,
          taxPaise: 17982,
          totalPaise: 117882,
          status: SubscriptionInvoiceStatus.PAID,
          paidAt: now,
          createdAt: now,
          plan: { id: PLAN_ID, name: 'Pro', code: 'PRO' },
          tenant: { id: TENANT_ID, name: 'Test Bistro' },
        },
      ])
      .mockResolvedValueOnce([
        // Second query: all invoices (including SUBMITTED/REJECTED) for ledger view
        {
          id: 'inv-paid',
          invoiceNumber: 'SUB-1',
          tenantId: TENANT_ID,
          tenant: { id: TENANT_ID, name: 'Test Bistro' },
          planId: PLAN_ID,
          plan: { id: PLAN_ID, name: 'Pro', code: 'PRO' },
          billingCycle: 'MONTHLY',
          paymentMethod: 'STATIC_UPI',
          amountPaise: 99900,
          taxPaise: 17982,
          totalPaise: 117882,
          status: SubscriptionInvoiceStatus.PAID,
          paymentRef: 'UTR1',
          paidAt: now,
          verifiedByUser: { name: 'Super Admin', email: 'admin@autonex.in' },
          createdAt: now,
        },
        {
          id: 'inv-submitted',
          invoiceNumber: 'SUB-2',
          tenantId: TENANT_ID,
          tenant: { id: TENANT_ID, name: 'Test Bistro' },
          planId: PLAN_ID,
          plan: { id: PLAN_ID, name: 'Pro', code: 'PRO' },
          billingCycle: 'MONTHLY',
          paymentMethod: 'STATIC_UPI',
          amountPaise: 99900,
          taxPaise: 17982,
          totalPaise: 117882,
          status: SubscriptionInvoiceStatus.SUBMITTED,
          paymentRef: 'UTR2',
          paidAt: null,
          verifiedByUser: null,
          createdAt: now,
        },
      ]);
    txMock.plan.findMany.mockResolvedValueOnce([{ id: PLAN_ID, name: 'Pro' }]);
    txMock.subscription.findMany.mockResolvedValueOnce([
      { planId: PLAN_ID, status: SubscriptionStatus.ACTIVE, currentPeriodEnd: now },
    ]);
    txMock.subscriptionPaymentSubmission.groupBy.mockResolvedValueOnce([
      { status: SubscriptionPaymentSubmissionStatus.SUBMITTED, _count: { _all: 1 } },
      { status: SubscriptionPaymentSubmissionStatus.REJECTED, _count: { _all: 2 } },
    ]);

    const summary = await service.getAdminRevenueSummary({});
    expect(summary.summary.totalCollectedPaise).toBe(117882);
    expect(summary.summary.paidInvoicesCount).toBe(1);
    expect(summary.summary.pendingVerificationCount).toBe(1);
    expect(summary.summary.rejectedPaymentsCount).toBe(2);
  });

  it('enforces strict SUPER_ADMIN RBAC on AdminController and OWNER RBAC on UPI submission', () => {
    const adminRoles = Reflect.getMetadata(ROLES_KEY, AdminController);
    const adminPerms = Reflect.getMetadata(PERMISSIONS_KEY, AdminController);
    expect(adminRoles).toEqual([SYSTEM_ROLE_SUPER_ADMIN]);
    expect(adminPerms).toEqual([Permissions.ADMIN_PLATFORM]);

    const submitRoles = Reflect.getMetadata(
      ROLES_KEY,
      SubscriptionsController.prototype.submitUpiPaymentProof,
    );
    const submitPerms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      SubscriptionsController.prototype.submitUpiPaymentProof,
    );
    expect(submitRoles).toEqual([StaffRole.OWNER]);
    expect(submitPerms).toEqual([Permissions.TENANT_UPDATE]);
  });

  it('uses CDN_BASE_URL for QR URLs and S3 PutObject/GetObject when S3_STORAGE_DRIVER=s3', async () => {
    const { txMock, prisma, tenantContext, subscriptionsService, realtimeEvents } = createMocks();
    const mockConfig = {
      get: (key: string) => {
        const map: Record<string, string> = {
          S3_STORAGE_DRIVER: 's3',
          CDN_BASE_URL: 'https://cdn.ordino.in',
          S3_BUCKET: 'ordino-prod-media',
          S3_REGION: 'ap-south-1',
          S3_ACCESS_KEY_ID: 'AKIATEST',
          S3_SECRET_ACCESS_KEY: 'SECRETTEST',
        };
        return map[key];
      },
    };
    const s3Service = new SubscriptionUpiService(
      prisma as never,
      tenantContext as never,
      subscriptionsService as never,
      mockConfig as never,
      realtimeEvents as never,
    );

    const s3SendMock = jest.fn().mockResolvedValue({
      ContentType: 'image/png',
      Body: { transformToByteArray: async () => Uint8Array.from([1, 2, 3]) },
    });
    (s3Service as unknown as { s3Client: { send: typeof s3SendMock } }).s3Client = {
      send: s3SendMock,
    };

    const cfg = await s3Service.getPublicPaymentConfig();
    expect(cfg.upiQrImageUrl).toBe('https://cdn.ordino.in/platform/autonex-upi-qr.jpg');

    txMock.subscriptionPaymentSubmission.findFirst.mockResolvedValueOnce({
      screenshotKey: 'tenant-proof.png',
      screenshotMime: 'image/png',
    });
    const proof = await s3Service.getOwnerSubmissionScreenshot(
      OWNER_PRINCIPAL as never,
      SUBMISSION_ID,
    );
    expect(proof.buffer.length).toBe(3);
    expect(proof.mime).toBe('image/png');
    expect(s3SendMock).toHaveBeenCalledTimes(1);
  });
});
