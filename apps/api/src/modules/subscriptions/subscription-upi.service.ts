import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, SYSTEM_ROLE_SUPER_ADMIN, SubscriptionPaymentMethod } from '@autonex/shared';
import {
  Prisma,
  SubscriptionBillingCycle as PrismaSubscriptionBillingCycle,
  SubscriptionInvoiceStatus as PrismaSubscriptionInvoiceStatus,
  SubscriptionPaymentMethod as PrismaSubscriptionPaymentMethod,
  SubscriptionPaymentSubmissionStatus as PrismaSubscriptionPaymentSubmissionStatus,
  SubscriptionStatus as PrismaSubscriptionStatus,
} from '@prisma/client';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { TenantContextService } from '../../common/context/tenant-context.service';
import {
  AuthenticatedPrincipal,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import {
  AdminRevenueQueryDto,
  ApprovePaymentSubmissionDto,
  ListPaymentSubmissionsQueryDto,
  MarkSubmissionUnderReviewDto,
  RejectPaymentSubmissionDto,
  SubmitUpiPaymentProofDto,
  UpdatePlatformPaymentConfigDto,
} from './dto/subscription-upi.dto';
import { SubscriptionsService } from './subscriptions.service';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface UploadedImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

export interface PlatformPaymentConfigDto {
  isConfigured: boolean;
  upiId: string | null;
  upiMerchantName: string | null;
  upiQrImageUrl: string | null;
  upiQrImageKey: string | null;
  upiPaymentInstructions: string | null;
  supportEmail: string;
  supportPhone: string;
  supportedPaymentMethods: string[];
  renewalMode: 'MANUAL_UPI';
  saasGstRateBps: number;
  updatedAt?: string;
}

@Injectable()
export class SubscriptionUpiService {
  private readonly driver: 'local' | 's3';
  private readonly cdnBaseUrl: string;
  private readonly s3Bucket: string;
  private readonly s3Client: S3Client | null;
  private readonly publicUploadDir: string;
  private readonly privateProofDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly subscriptionsService: SubscriptionsService,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {
    this.driver = this.config?.get<'local' | 's3'>('S3_STORAGE_DRIVER') === 's3' ? 's3' : 'local';
    this.cdnBaseUrl = (
      this.config?.get<string>('CDN_BASE_URL') ?? 'http://localhost:4000/uploads'
    ).replace(/\/+$/, '');
    this.s3Bucket = this.config?.get<string>('S3_BUCKET') ?? 'autonex-media';

    if (this.driver === 's3') {
      const endpoint = this.config?.get<string>('S3_ENDPOINT');
      const region = this.config?.get<string>('S3_REGION') ?? 'ap-south-1';
      const accessKeyId = this.config?.get<string>('S3_ACCESS_KEY_ID') ?? '';
      const secretAccessKey = this.config?.get<string>('S3_SECRET_ACCESS_KEY') ?? '';
      this.s3Client = new S3Client({
        region,
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
        credentials: { accessKeyId, secretAccessKey },
      });
    } else {
      this.s3Client = null;
    }

    const rawUploadDir = this.config?.get<string>('LOCAL_UPLOAD_DIR') ?? './uploads';
    this.publicUploadDir = path.resolve(rawUploadDir);
    this.privateProofDir = path.resolve(
      this.config?.get<string>('PRIVATE_UPLOAD_DIR') ??
        path.join(this.publicUploadDir, '..', 'private-uploads'),
      'subscription-proofs',
    );
  }

  private async validateAndSanitizeImage(
    file: UploadedImageFile,
  ): Promise<{ buffer: Buffer; ext: string; mime: string }> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Uploaded image file is empty.',
      });
    }
    if (file.size > MAX_UPLOAD_BYTES || file.buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Image exceeds the maximum allowed size of 5 MB.',
      });
    }

    let metadata: sharp.Metadata;
    try {
      metadata = await sharp(file.buffer).metadata();
    } catch {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid image file. Only PNG, JPG, and WebP images are allowed.',
      });
    }

    const format = metadata.format?.toLowerCase() ?? '';
    if (!ALLOWED_IMAGE_FORMATS.has(format)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Unsupported image format. Only PNG, JPG, and WebP images are allowed.',
      });
    }

    // Re-encode through sharp to strip EXIF/metadata and guarantee safe image bytes
    if (format === 'png') {
      const out = await sharp(file.buffer).rotate().png({ compressionLevel: 8 }).toBuffer();
      return { buffer: out, ext: 'png', mime: 'image/png' };
    }
    if (format === 'webp') {
      const out = await sharp(file.buffer).rotate().webp({ quality: 88 }).toBuffer();
      return { buffer: out, ext: 'webp', mime: 'image/webp' };
    }
    const out = await sharp(file.buffer).rotate().jpeg({ quality: 90 }).toBuffer();
    return { buffer: out, ext: 'jpg', mime: 'image/jpeg' };
  }

  private mapPlatformConfig(settings: {
    upiId: string | null;
    upiMerchantName: string | null;
    upiQrImageKey: string | null;
    upiPaymentInstructions: string | null;
    supportEmail: string;
    supportPhone: string;
    supportedPaymentMethodsJson: unknown;
    saasGstRateBps: number;
    updatedAt?: Date;
  }): PlatformPaymentConfigDto {
    const rawMethods = Array.isArray(settings.supportedPaymentMethodsJson)
      ? settings.supportedPaymentMethodsJson.map((m) => String(m))
      : [SubscriptionPaymentMethod.STATIC_UPI, SubscriptionPaymentMethod.ADMIN_ASSISTED];
    const methods = rawMethods.filter((m) => m !== 'RAZORPAY');

    const hasQrFile = Boolean(settings.upiQrImageKey);
    const isConfigured = Boolean(
      settings.upiId?.trim() && settings.upiMerchantName?.trim() && hasQrFile,
    );

    return {
      isConfigured,
      upiId: settings.upiId?.trim() || null,
      upiMerchantName: settings.upiMerchantName?.trim() || null,
      upiQrImageKey: settings.upiQrImageKey || null,
      upiQrImageUrl: settings.upiQrImageKey
        ? this.driver === 's3'
          ? `${this.cdnBaseUrl}/${settings.upiQrImageKey}`
          : `/uploads/${settings.upiQrImageKey}`
        : null,
      upiPaymentInstructions: settings.upiPaymentInstructions || null,
      supportEmail: settings.supportEmail,
      supportPhone: settings.supportPhone,
      supportedPaymentMethods: methods,
      renewalMode: 'MANUAL_UPI',
      saasGstRateBps: settings.saasGstRateBps ?? 1800,
      ...(settings.updatedAt ? { updatedAt: settings.updatedAt.toISOString() } : {}),
    };
  }

  async getPublicPaymentConfig(): Promise<PlatformPaymentConfigDto> {
    return this.prisma.runAsSystemAdmin(async (db) => {
      const existing = await db.platformSettings.findUnique({ where: { id: 'default' } });
      if (existing) {
        return this.mapPlatformConfig(existing);
      }
      const created = await db.platformSettings.create({ data: { id: 'default' } });
      return this.mapPlatformConfig(created);
    });
  }

  async getAdminPaymentConfig(): Promise<PlatformPaymentConfigDto> {
    return this.getPublicPaymentConfig();
  }

  async updateAdminPaymentConfig(
    principal: AuthenticatedPrincipal,
    dto: UpdatePlatformPaymentConfigDto,
  ): Promise<PlatformPaymentConfigDto> {
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runAsSystemAdmin((db) =>
      db.$transaction(async (tx) => {
        const before =
          (await tx.platformSettings.findUnique({ where: { id: 'default' } })) ??
          (await tx.platformSettings.create({ data: { id: 'default' } }));

        const updated = await tx.platformSettings.update({
          where: { id: 'default' },
          data: {
            ...(dto.upiId !== undefined ? { upiId: dto.upiId.trim() || null } : {}),
            ...(dto.upiMerchantName !== undefined
              ? { upiMerchantName: dto.upiMerchantName.trim() || null }
              : {}),
            ...(dto.upiPaymentInstructions !== undefined
              ? { upiPaymentInstructions: dto.upiPaymentInstructions.trim() || null }
              : {}),
            ...(dto.supportEmail !== undefined
              ? { supportEmail: dto.supportEmail.trim().toLowerCase() }
              : {}),
            ...(dto.supportPhone !== undefined ? { supportPhone: dto.supportPhone.trim() } : {}),
            ...(dto.supportedPaymentMethods !== undefined
              ? {
                  supportedPaymentMethodsJson: dto.supportedPaymentMethods.filter(
                    (m) => m !== SubscriptionPaymentMethod.RAZORPAY,
                  ) as unknown as Prisma.InputJsonValue,
                }
              : {}),
            updatedByUserId: principal.userId,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: null,
            actorUserId: principal.userId,
            actorRole: SYSTEM_ROLE_SUPER_ADMIN,
            action: 'PLATFORM_PAYMENT_CONFIG_UPDATED',
            entityType: 'PlatformSettings',
            entityId: '00000000-0000-0000-0000-000000000001',
            beforeJson: {
              upiId: before.upiId,
              upiMerchantName: before.upiMerchantName,
              upiQrImageKey: before.upiQrImageKey,
            },
            afterJson: {
              upiId: updated.upiId,
              upiMerchantName: updated.upiMerchantName,
              upiQrImageKey: updated.upiQrImageKey,
            },
            ipAddress,
          },
        });

        return this.mapPlatformConfig(updated);
      }),
    );
  }

  async uploadAdminUpiQr(
    principal: AuthenticatedPrincipal,
    file: UploadedImageFile,
  ): Promise<PlatformPaymentConfigDto> {
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;
    const sanitized = await this.validateAndSanitizeImage(file);

    const filename = `autonex-upi-qr-${randomUUID()}.${sanitized.ext}`;
    const relativeKey = `platform/${filename}`;

    if (this.driver === 's3' && this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.s3Bucket,
          Key: relativeKey,
          Body: sanitized.buffer,
          ContentType: sanitized.mime,
          CacheControl: 'public, max-age=86400',
        }),
      );
    } else {
      const platformDir = path.join(this.publicUploadDir, 'platform');
      mkdirSync(platformDir, { recursive: true });
      const fullPath = path.join(platformDir, filename);
      writeFileSync(fullPath, sanitized.buffer);
    }

    return this.prisma.runAsSystemAdmin((db) =>
      db.$transaction(async (tx) => {
        const before =
          (await tx.platformSettings.findUnique({ where: { id: 'default' } })) ??
          (await tx.platformSettings.create({ data: { id: 'default' } }));

        const updated = await tx.platformSettings.update({
          where: { id: 'default' },
          data: {
            upiQrImageKey: relativeKey,
            updatedByUserId: principal.userId,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: null,
            actorUserId: principal.userId,
            actorRole: SYSTEM_ROLE_SUPER_ADMIN,
            action: 'PLATFORM_UPI_QR_UPDATED',
            entityType: 'PlatformSettings',
            entityId: '00000000-0000-0000-0000-000000000001',
            beforeJson: { upiQrImageKey: before.upiQrImageKey },
            afterJson: { upiQrImageKey: updated.upiQrImageKey, mime: sanitized.mime },
            ipAddress,
          },
        });

        return this.mapPlatformConfig(updated);
      }),
    );
  }

  async submitOwnerUpiPaymentProof(
    principal: AuthenticatedPrincipal,
    invoiceId: string,
    dto: SubmitUpiPaymentProofDto,
    screenshotFile?: UploadedImageFile,
  ) {
    const ctx = requireOutletContext(principal);
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    const normalizedUtr = dto.utrReference.trim().toUpperCase();
    if (!/^[A-Z0-9-]{6,64}$/.test(normalizedUtr)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'UTR / UPI reference must be 6-64 alphanumeric characters.',
      });
    }

    const paidAtClient = new Date(dto.paidAt);
    if (Number.isNaN(paidAtClient.getTime())) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Valid payment date and time is required.',
      });
    }
    const now = new Date();
    if (paidAtClient.getTime() > now.getTime() + 10 * 60 * 1000) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Payment date/time cannot be in the future.',
      });
    }
    if (paidAtClient.getTime() < now.getTime() - 365 * MS_PER_DAY) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Payment date/time is too old. Please enter the actual transaction timestamp.',
      });
    }

    // Ensure platform UPI config exists before accepting UPI proof
    const paymentConfig = await this.getPublicPaymentConfig();
    if (!paymentConfig.isConfigured) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message:
          'AutoNex UPI payment configuration is currently incomplete. Please contact AutoNex billing support.',
      });
    }

    // Validate screenshot bytes before DB transaction
    let savedScreenshot: { key: string; mime: string } | null = null;
    if (screenshotFile) {
      const sanitized = await this.validateAndSanitizeImage(screenshotFile);
      const filename = `${ctx.tenantId}-${randomUUID()}.${sanitized.ext}`;
      if (this.driver === 's3' && this.s3Client) {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.s3Bucket,
            Key: `private/subscription-proofs/${filename}`,
            Body: sanitized.buffer,
            ContentType: sanitized.mime,
            CacheControl: 'private, no-store',
          }),
        );
      } else {
        mkdirSync(this.privateProofDir, { recursive: true });
        writeFileSync(path.join(this.privateProofDir, filename), sanitized.buffer);
      }
      savedScreenshot = { key: filename, mime: sanitized.mime };
    }

    // Check global UTR uniqueness across all tenants (outside RLS)
    const duplicateUtr = await this.prisma.runAsSystemAdmin((db) =>
      db.subscriptionPaymentSubmission.findFirst({
        where: {
          utrReference: { equals: normalizedUtr, mode: 'insensitive' },
          status: {
            in: [
              PrismaSubscriptionPaymentSubmissionStatus.SUBMITTED,
              PrismaSubscriptionPaymentSubmissionStatus.UNDER_REVIEW,
              PrismaSubscriptionPaymentSubmissionStatus.APPROVED,
            ],
          },
        },
        select: { id: true, status: true },
      }),
    );

    if (duplicateUtr) {
      throw new ConflictException({
        code: ErrorCode.CONFLICT,
        message:
          'This UTR / UPI reference number has already been submitted or verified. Duplicate UTR submissions are not allowed.',
      });
    }

    try {
      return await this.prisma.runInTenantTx(async (tx) => {
        const invoice = await tx.subscriptionInvoice.findFirst({
          where: { id: invoiceId, tenantId: ctx.tenantId },
          include: { plan: { select: { name: true } } },
        });

        if (!invoice) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Subscription invoice not found.',
          });
        }

        if (invoice.status === PrismaSubscriptionInvoiceStatus.PAID) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'This invoice is already paid and verified.',
          });
        }

        if (invoice.status === PrismaSubscriptionInvoiceStatus.VOID) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Cannot submit payment proof for a void invoice.',
          });
        }

        if (invoice.status === PrismaSubscriptionInvoiceStatus.SUBMITTED) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message:
              'Payment proof for this invoice has already been submitted and is awaiting AutoNex verification.',
          });
        }

        if (dto.submittedAmountPaise !== invoice.totalPaise) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: `Submitted amount (₹${(dto.submittedAmountPaise / 100).toFixed(2)}) must match the exact invoice payable total (₹${(invoice.totalPaise / 100).toFixed(2)}).`,
          });
        }

        const submission = await tx.subscriptionPaymentSubmission.create({
          data: {
            tenantId: ctx.tenantId,
            subscriptionId: invoice.subscriptionId,
            invoiceId: invoice.id,
            paymentMethod: PrismaSubscriptionPaymentMethod.STATIC_UPI,
            utrReference: normalizedUtr,
            submittedAmountPaise: dto.submittedAmountPaise,
            paidAtClient,
            upiApp: dto.upiApp?.trim() || null,
            payerName: dto.payerName?.trim() || null,
            screenshotKey: savedScreenshot?.key ?? null,
            screenshotMime: savedScreenshot?.mime ?? null,
            status: PrismaSubscriptionPaymentSubmissionStatus.SUBMITTED,
            submittedByUserId: ctx.userId,
          },
        });

        await tx.subscriptionInvoice.update({
          where: { id: invoice.id },
          data: {
            status: PrismaSubscriptionInvoiceStatus.SUBMITTED,
            paymentMethod: PrismaSubscriptionPaymentMethod.STATIC_UPI,
            paymentRef: normalizedUtr,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            actorRole: ctx.role,
            action: 'SUBSCRIPTION_UPI_PROOF_SUBMITTED',
            entityType: 'SubscriptionPaymentSubmission',
            entityId: submission.id,
            afterJson: {
              invoiceId: invoice.id,
              invoiceNumber: invoice.invoiceNumber,
              utrReference: normalizedUtr,
              submittedAmountPaise: dto.submittedAmountPaise,
              hasScreenshot: Boolean(savedScreenshot),
            },
            ipAddress,
          },
        });

        this.realtimeEvents?.emit({
          type: 'subscription.updated',
          tenantId: ctx.tenantId,
          tenantWide: true,
          payload: {
            tenantId: ctx.tenantId,
            invoiceId: invoice.id,
            submissionId: submission.id,
            status: PrismaSubscriptionInvoiceStatus.SUBMITTED,
          },
        });

        return {
          success: true,
          message:
            'Payment details submitted. Your subscription will activate after AutoNex verifies the payment.',
          submission: {
            id: submission.id,
            invoiceId: submission.invoiceId,
            invoiceNumber: invoice.invoiceNumber,
            utrReference: submission.utrReference,
            submittedAmountPaise: submission.submittedAmountPaise,
            paidAtClient: submission.paidAtClient.toISOString(),
            upiApp: submission.upiApp,
            payerName: submission.payerName,
            hasScreenshot: Boolean(submission.screenshotKey),
            status: submission.status,
            createdAt: submission.createdAt.toISOString(),
          },
        };
      }, ctx.tenantId);
    } catch (err) {
      if (
        (err as { code?: string })?.code === 'P2002' ||
        String((err as { message?: string })?.message ?? '').includes(
          'uq_subscription_payment_submission_active_utr',
        )
      ) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message:
            'This UTR / UPI reference number has already been submitted or verified. Duplicate UTR submissions are not allowed.',
        });
      }
      throw err;
    }
  }

  async getOwnerSubmissionScreenshot(
    principal: AuthenticatedPrincipal,
    submissionId: string,
  ): Promise<{ buffer: Buffer; mime: string }> {
    const ctx = requireOutletContext(principal);
    const submission = await this.prisma.runInTenantTx(
      (tx) =>
        tx.subscriptionPaymentSubmission.findFirst({
          where: { id: submissionId, tenantId: ctx.tenantId },
          select: { screenshotKey: true, screenshotMime: true },
        }),
      ctx.tenantId,
    );

    if (!submission || !submission.screenshotKey) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Payment screenshot not found.',
      });
    }

    return this.readPrivateScreenshot(submission.screenshotKey, submission.screenshotMime);
  }

  async getAdminSubmissionScreenshot(
    submissionId: string,
  ): Promise<{ buffer: Buffer; mime: string }> {
    const submission = await this.prisma.runAsSystemAdmin((db) =>
      db.subscriptionPaymentSubmission.findUnique({
        where: { id: submissionId },
        select: { screenshotKey: true, screenshotMime: true },
      }),
    );

    if (!submission || !submission.screenshotKey) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Payment screenshot not found.',
      });
    }

    return this.readPrivateScreenshot(submission.screenshotKey, submission.screenshotMime);
  }

  private async readPrivateScreenshot(
    screenshotKey: string,
    screenshotMime: string | null,
  ): Promise<{ buffer: Buffer; mime: string }> {
    const safeName = path.basename(screenshotKey);
    if (this.driver === 's3' && this.s3Client) {
      try {
        const res = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: this.s3Bucket,
            Key: `private/subscription-proofs/${safeName}`,
          }),
        );
        const bytes = await res.Body?.transformToByteArray();
        if (!bytes || bytes.length === 0) {
          throw new Error('Empty S3 body');
        }
        return {
          buffer: Buffer.from(bytes),
          mime: screenshotMime || res.ContentType || 'image/jpeg',
        };
      } catch {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Payment screenshot file is unavailable in object storage.',
        });
      }
    }

    const fullPath = path.resolve(this.privateProofDir, safeName);
    if (!fullPath.startsWith(this.privateProofDir) || !existsSync(fullPath)) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: 'Payment screenshot file is unavailable.',
      });
    }
    return {
      buffer: readFileSync(fullPath),
      mime: screenshotMime || 'image/jpeg',
    };
  }

  async listAdminPaymentSubmissions(query: ListPaymentSubmissionsQueryDto) {
    const take = Math.min(Math.max(query.limit ?? 100, 1), 200);
    const statusFilter =
      query.status && query.status !== 'ALL'
        ? (query.status as PrismaSubscriptionPaymentSubmissionStatus)
        : undefined;
    const search = query.search?.trim();

    return this.prisma.runAsSystemAdmin(async (db) => {
      const rows = await db.subscriptionPaymentSubmission.findMany({
        where: {
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(search
            ? {
                OR: [
                  { utrReference: { contains: search, mode: 'insensitive' } },
                  { payerName: { contains: search, mode: 'insensitive' } },
                  { invoice: { invoiceNumber: { contains: search, mode: 'insensitive' } } },
                  { tenant: { name: { contains: search, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
        take,
        include: {
          tenant: { select: { id: true, name: true, slug: true, status: true } },
          subscription: {
            select: {
              id: true,
              status: true,
              billingCycle: true,
              currentPeriodStart: true,
              currentPeriodEnd: true,
            },
          },
          invoice: {
            include: {
              plan: { select: { id: true, code: true, name: true } },
            },
          },
          submittedByUser: { select: { id: true, name: true, email: true, phone: true } },
          reviewedByUser: { select: { id: true, name: true, email: true } },
        },
      });

      const counts = await db.subscriptionPaymentSubmission.groupBy({
        by: ['status'],
        _count: { _all: true },
      });

      const statusCounts: Record<string, number> = {
        SUBMITTED: 0,
        UNDER_REVIEW: 0,
        APPROVED: 0,
        REJECTED: 0,
      };
      for (const c of counts) {
        statusCounts[c.status] = c._count._all;
      }

      return {
        counts: statusCounts,
        submissions: rows.map((row) => ({
          id: row.id,
          tenantId: row.tenantId,
          tenantName: row.tenant.name,
          tenantStatus: row.tenant.status,
          invoiceId: row.invoiceId,
          invoiceNumber: row.invoice.invoiceNumber,
          invoiceStatus: row.invoice.status,
          planId: row.invoice.plan.id,
          planName: row.invoice.plan.name,
          billingCycle: row.invoice.billingCycle,
          expectedAmountPaise: row.invoice.totalPaise,
          baseAmountPaise: row.invoice.amountPaise,
          taxPaise: row.invoice.taxPaise,
          submittedAmountPaise: row.submittedAmountPaise,
          amountMatches: row.submittedAmountPaise === row.invoice.totalPaise,
          paymentMethod: row.paymentMethod,
          utrReference: row.utrReference,
          paidAtClient: row.paidAtClient.toISOString(),
          upiApp: row.upiApp,
          payerName: row.payerName,
          hasScreenshot: Boolean(row.screenshotKey),
          status: row.status,
          submittedBy: row.submittedByUser
            ? {
                id: row.submittedByUser.id,
                name: row.submittedByUser.name,
                email: row.submittedByUser.email,
                phone: row.submittedByUser.phone,
              }
            : null,
          reviewedBy: row.reviewedByUser
            ? {
                id: row.reviewedByUser.id,
                name: row.reviewedByUser.name,
                email: row.reviewedByUser.email,
              }
            : null,
          reviewedAt: row.reviewedAt?.toISOString() ?? null,
          reviewNotes: row.reviewNotes,
          rejectionReason: row.rejectionReason,
          infoRequestMessage: row.infoRequestMessage,
          subscriptionStatus: row.subscription.status,
          currentPeriodEnd: row.subscription.currentPeriodEnd?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    });
  }

  async approvePaymentSubmission(
    principal: AuthenticatedPrincipal,
    submissionId: string,
    dto: ApprovePaymentSubmissionDto,
  ) {
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runAsSystemAdmin((db) =>
      db.$transaction(async (tx) => {
        // Lock submission row FOR UPDATE to prevent concurrent double-approval
        const lockedSubs = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM subscription_payment_submissions WHERE id = ${submissionId}::uuid FOR UPDATE
        `;
        if (!lockedSubs.length) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Payment submission not found.',
          });
        }

        const submission = await tx.subscriptionPaymentSubmission.findUnique({
          where: { id: submissionId },
          include: {
            invoice: { include: { plan: true } },
          },
        });
        if (!submission) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Payment submission not found.',
          });
        }

        if (submission.status === PrismaSubscriptionPaymentSubmissionStatus.APPROVED) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'This payment submission has already been approved.',
          });
        }
        if (submission.status === PrismaSubscriptionPaymentSubmissionStatus.REJECTED) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'Cannot approve a rejected payment submission.',
          });
        }

        // Lock invoice and subscription rows FOR UPDATE
        await tx.$queryRaw`
          SELECT id FROM subscription_invoices WHERE id = ${submission.invoiceId}::uuid FOR UPDATE
        `;
        await tx.$queryRaw`
          SELECT id FROM subscriptions WHERE id = ${submission.subscriptionId}::uuid FOR UPDATE
        `;

        const invoice = await tx.subscriptionInvoice.findUniqueOrThrow({
          where: { id: submission.invoiceId },
          include: { plan: true },
        });
        const subscription = await tx.subscription.findUniqueOrThrow({
          where: { id: submission.subscriptionId },
        });

        if (invoice.status === PrismaSubscriptionInvoiceStatus.PAID) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'Invoice is already marked PAID.',
          });
        }
        if (invoice.status === PrismaSubscriptionInvoiceStatus.VOID) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Cannot approve payment for a VOID invoice.',
          });
        }

        if (submission.submittedAmountPaise !== invoice.totalPaise) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Submitted payment amount does not match invoice payable total.',
          });
        }

        // Re-verify UTR has not been approved on any other submission
        const alreadyApprovedUtr = await tx.subscriptionPaymentSubmission.findFirst({
          where: {
            id: { not: submission.id },
            utrReference: { equals: submission.utrReference, mode: 'insensitive' },
            status: PrismaSubscriptionPaymentSubmissionStatus.APPROVED,
          },
          select: { id: true, invoiceId: true },
        });
        if (alreadyApprovedUtr) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'This UTR reference has already been approved for another invoice.',
          });
        }

        const now = new Date();

        // Compute new period safely without shortening an active newer period
        const isSamePlanActiveRenewal =
          subscription.status === PrismaSubscriptionStatus.ACTIVE &&
          subscription.planId === invoice.planId &&
          subscription.currentPeriodEnd &&
          subscription.currentPeriodEnd.getTime() > now.getTime();

        const periodStart = isSamePlanActiveRenewal
          ? new Date(subscription.currentPeriodEnd!.getTime())
          : now;
        const periodEnd = new Date(periodStart);
        if (invoice.billingCycle === PrismaSubscriptionBillingCycle.YEARLY) {
          periodEnd.setFullYear(periodEnd.getFullYear() + 1);
        } else {
          periodEnd.setMonth(periodEnd.getMonth() + 1);
        }

        // Guard against older invoice overwriting a newer active subscription period
        const effectivePeriodEnd =
          subscription.status === PrismaSubscriptionStatus.ACTIVE &&
          subscription.currentPeriodEnd &&
          subscription.currentPeriodEnd.getTime() > periodEnd.getTime()
            ? subscription.currentPeriodEnd
            : periodEnd;

        const graceDays = invoice.plan?.graceDays ?? 3;
        const graceEndsAt = new Date(effectivePeriodEnd.getTime() + graceDays * MS_PER_DAY);

        const updatedSubmission = await tx.subscriptionPaymentSubmission.update({
          where: { id: submission.id },
          data: {
            status: PrismaSubscriptionPaymentSubmissionStatus.APPROVED,
            reviewedByUserId: principal.userId,
            reviewedAt: now,
            reviewNotes: dto.reviewNotes?.trim() || null,
          },
        });

        const updatedInvoice = await tx.subscriptionInvoice.update({
          where: { id: invoice.id },
          data: {
            status: PrismaSubscriptionInvoiceStatus.PAID,
            paidAt: now,
            paymentRef: submission.utrReference,
            paymentMethod: submission.paymentMethod,
            verifiedByUserId: principal.userId,
            verifiedAt: now,
            periodStart,
            periodEnd: effectivePeriodEnd,
          },
        });

        await tx.subscription.update({
          where: { id: subscription.id },
          data: {
            planId: invoice.planId,
            billingCycle: invoice.billingCycle,
            status: PrismaSubscriptionStatus.ACTIVE,
            currentPeriodStart: isSamePlanActiveRenewal
              ? (subscription.currentPeriodStart ?? now)
              : periodStart,
            currentPeriodEnd: effectivePeriodEnd,
            graceEndsAt,
            autoRenew: false,
            suspendedAt: null,
            cancelledAt: null,
          },
        });

        const evaluatedSub = await this.subscriptionsService.evaluateAndSyncTenantSubscription(
          tx,
          submission.tenantId,
          { userId: principal.userId, role: principal.role },
          now,
        );

        await tx.auditLog.create({
          data: {
            tenantId: submission.tenantId,
            actorUserId: principal.userId,
            actorRole: SYSTEM_ROLE_SUPER_ADMIN,
            action: 'SUBSCRIPTION_UPI_PAYMENT_APPROVED',
            entityType: 'SubscriptionPaymentSubmission',
            entityId: submission.id,
            beforeJson: {
              submissionStatus: submission.status,
              invoiceStatus: invoice.status,
              subscriptionStatus: subscription.status,
            },
            afterJson: {
              submissionStatus: updatedSubmission.status,
              invoiceStatus: updatedInvoice.status,
              invoiceNumber: updatedInvoice.invoiceNumber,
              utrReference: submission.utrReference,
              totalPaise: updatedInvoice.totalPaise,
              planId: invoice.planId,
              billingCycle: invoice.billingCycle,
              periodStart: periodStart.toISOString(),
              periodEnd: effectivePeriodEnd.toISOString(),
              reviewNotes: dto.reviewNotes?.trim() || null,
            },
            ipAddress,
          },
        });

        this.realtimeEvents?.emit({
          type: 'subscription.updated',
          tenantId: submission.tenantId,
          tenantWide: true,
          payload: {
            tenantId: submission.tenantId,
            invoiceId: updatedInvoice.id,
            submissionId: updatedSubmission.id,
            status: PrismaSubscriptionInvoiceStatus.PAID,
          },
        });

        return {
          success: true,
          submissionId: updatedSubmission.id,
          invoiceId: updatedInvoice.id,
          invoiceNumber: updatedInvoice.invoiceNumber,
          invoiceStatus: updatedInvoice.status,
          subscription: evaluatedSub,
        };
      }),
    );
  }

  async rejectPaymentSubmission(
    principal: AuthenticatedPrincipal,
    submissionId: string,
    dto: RejectPaymentSubmissionDto,
  ) {
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;
    const reason = dto.reason.trim();
    if (reason.length < 5) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'A clear rejection reason (minimum 5 characters) is mandatory.',
      });
    }

    return this.prisma.runAsSystemAdmin((db) =>
      db.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM subscription_payment_submissions WHERE id = ${submissionId}::uuid FOR UPDATE
        `;
        if (!locked.length) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Payment submission not found.',
          });
        }

        const submission = await tx.subscriptionPaymentSubmission.findUniqueOrThrow({
          where: { id: submissionId },
          include: { invoice: true },
        });

        if (submission.status === PrismaSubscriptionPaymentSubmissionStatus.APPROVED) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'Cannot reject an already approved payment submission.',
          });
        }
        if (submission.status === PrismaSubscriptionPaymentSubmissionStatus.REJECTED) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'Payment submission is already rejected.',
          });
        }

        const now = new Date();
        const updatedSubmission = await tx.subscriptionPaymentSubmission.update({
          where: { id: submission.id },
          data: {
            status: PrismaSubscriptionPaymentSubmissionStatus.REJECTED,
            reviewedByUserId: principal.userId,
            reviewedAt: now,
            rejectionReason: reason,
            reviewNotes: dto.reviewNotes?.trim() || null,
          },
        });

        if (submission.invoice.status !== PrismaSubscriptionInvoiceStatus.PAID) {
          await tx.subscriptionInvoice.update({
            where: { id: submission.invoiceId },
            data: {
              status: PrismaSubscriptionInvoiceStatus.REJECTED,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            tenantId: submission.tenantId,
            actorUserId: principal.userId,
            actorRole: SYSTEM_ROLE_SUPER_ADMIN,
            action: 'SUBSCRIPTION_UPI_PAYMENT_REJECTED',
            entityType: 'SubscriptionPaymentSubmission',
            entityId: submission.id,
            beforeJson: { status: submission.status, invoiceStatus: submission.invoice.status },
            afterJson: {
              status: updatedSubmission.status,
              invoiceStatus: PrismaSubscriptionInvoiceStatus.REJECTED,
              utrReference: submission.utrReference,
              rejectionReason: reason,
            },
            ipAddress,
          },
        });

        this.realtimeEvents?.emit({
          type: 'subscription.updated',
          tenantId: submission.tenantId,
          tenantWide: true,
          payload: {
            tenantId: submission.tenantId,
            invoiceId: submission.invoiceId,
            submissionId: updatedSubmission.id,
            status: PrismaSubscriptionInvoiceStatus.REJECTED,
          },
        });

        return {
          success: true,
          submissionId: updatedSubmission.id,
          status: updatedSubmission.status,
          rejectionReason: updatedSubmission.rejectionReason,
        };
      }),
    );
  }

  async markSubmissionUnderReview(
    principal: AuthenticatedPrincipal,
    submissionId: string,
    dto: MarkSubmissionUnderReviewDto,
  ) {
    const ipAddress = this.tenantContext.get()?.ipAddress ?? null;

    return this.prisma.runAsSystemAdmin((db) =>
      db.$transaction(async (tx) => {
        const submission = await tx.subscriptionPaymentSubmission.findUnique({
          where: { id: submissionId },
          include: { invoice: true },
        });
        if (!submission) {
          throw new NotFoundException({
            code: ErrorCode.NOT_FOUND,
            message: 'Payment submission not found.',
          });
        }
        if (submission.status === PrismaSubscriptionPaymentSubmissionStatus.APPROVED) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: 'Cannot place an approved submission under review.',
          });
        }

        const now = new Date();
        const updated = await tx.subscriptionPaymentSubmission.update({
          where: { id: submission.id },
          data: {
            status: PrismaSubscriptionPaymentSubmissionStatus.UNDER_REVIEW,
            reviewedByUserId: principal.userId,
            reviewedAt: now,
            reviewNotes: dto.reviewNotes?.trim() || submission.reviewNotes,
            infoRequestMessage: dto.infoRequestMessage?.trim() || submission.infoRequestMessage,
          },
        });

        if (submission.invoice.status !== PrismaSubscriptionInvoiceStatus.PAID) {
          await tx.subscriptionInvoice.update({
            where: { id: submission.invoiceId },
            data: { status: PrismaSubscriptionInvoiceStatus.UNDER_REVIEW },
          });
        }

        await tx.auditLog.create({
          data: {
            tenantId: submission.tenantId,
            actorUserId: principal.userId,
            actorRole: SYSTEM_ROLE_SUPER_ADMIN,
            action: 'SUBSCRIPTION_UPI_PAYMENT_UNDER_REVIEW',
            entityType: 'SubscriptionPaymentSubmission',
            entityId: submission.id,
            beforeJson: { status: submission.status },
            afterJson: {
              status: updated.status,
              reviewNotes: updated.reviewNotes,
              infoRequestMessage: updated.infoRequestMessage,
            },
            ipAddress,
          },
        });

        this.realtimeEvents?.emit({
          type: 'subscription.updated',
          tenantId: submission.tenantId,
          tenantWide: true,
          payload: {
            tenantId: submission.tenantId,
            invoiceId: submission.invoiceId,
            submissionId: updated.id,
            status: PrismaSubscriptionInvoiceStatus.UNDER_REVIEW,
          },
        });

        return {
          success: true,
          submissionId: updated.id,
          status: updated.status,
          reviewNotes: updated.reviewNotes,
          infoRequestMessage: updated.infoRequestMessage,
        };
      }),
    );
  }

  async getAdminRevenueSummary(query: AdminRevenueQueryDto) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const next7Days = new Date(now.getTime() + 7 * MS_PER_DAY);

    const fromDate = query.from ? new Date(query.from) : undefined;
    const toDate = query.to ? new Date(query.to) : undefined;
    if (toDate && !Number.isNaN(toDate.getTime())) {
      toDate.setHours(23, 59, 59, 999);
    }

    const baseInvoiceWhere: Prisma.SubscriptionInvoiceWhereInput = {
      ...(query.planId ? { planId: query.planId } : {}),
      ...(query.billingCycle
        ? { billingCycle: query.billingCycle as PrismaSubscriptionBillingCycle }
        : {}),
      ...(query.paymentMethod
        ? { paymentMethod: query.paymentMethod as PrismaSubscriptionPaymentMethod }
        : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate && !Number.isNaN(fromDate.getTime()) ? { gte: fromDate } : {}),
              ...(toDate && !Number.isNaN(toDate.getTime()) ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    return this.prisma.runAsSystemAdmin(async (db) => {
      const [paidInvoices, filteredInvoices, allPlans, allSubscriptions, submissionCounts] =
        await Promise.all([
          // STRICT: Only PAID invoices contribute to collected revenue
          db.subscriptionInvoice.findMany({
            where: {
              ...baseInvoiceWhere,
              status: PrismaSubscriptionInvoiceStatus.PAID,
            },
            include: {
              plan: { select: { id: true, name: true, code: true } },
              tenant: { select: { id: true, name: true } },
            },
            orderBy: { paidAt: 'desc' },
          }),
          db.subscriptionInvoice.findMany({
            where: {
              ...baseInvoiceWhere,
              ...(query.status ? { status: query.status as PrismaSubscriptionInvoiceStatus } : {}),
            },
            include: {
              plan: { select: { id: true, name: true, code: true } },
              tenant: { select: { id: true, name: true } },
              verifiedByUser: { select: { name: true, email: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 250,
          }),
          db.plan.findMany({ orderBy: { sortOrder: 'asc' } }),
          db.subscription.findMany({
            include: { plan: { select: { id: true, name: true } } },
          }),
          db.subscriptionPaymentSubmission.groupBy({
            by: ['status'],
            _count: { _all: true },
          }),
        ]);

      let totalCollectedPaise = 0;
      let monthlyCollectedPaise = 0;
      let yearlyCollectedPaise = 0;
      let totalTaxCollectedPaise = 0;
      const planRevenueMap = new Map<
        string,
        {
          planId: string;
          planName: string;
          activeSubscriptions: number;
          paidInvoicesCount: number;
          collectedPaise: number;
        }
      >();

      for (const p of allPlans) {
        planRevenueMap.set(p.id, {
          planId: p.id,
          planName: p.name,
          activeSubscriptions: 0,
          paidInvoicesCount: 0,
          collectedPaise: 0,
        });
      }

      for (const inv of paidInvoices) {
        totalCollectedPaise += inv.totalPaise;
        totalTaxCollectedPaise += inv.taxPaise;
        const settledAt = inv.paidAt ?? inv.createdAt;
        if (settledAt >= monthStart) {
          monthlyCollectedPaise += inv.totalPaise;
        }
        if (settledAt >= yearStart) {
          yearlyCollectedPaise += inv.totalPaise;
        }
        const entry = planRevenueMap.get(inv.planId) ?? {
          planId: inv.planId,
          planName: inv.plan.name,
          activeSubscriptions: 0,
          paidInvoicesCount: 0,
          collectedPaise: 0,
        };
        entry.paidInvoicesCount += 1;
        entry.collectedPaise += inv.totalPaise;
        planRevenueMap.set(inv.planId, entry);
      }

      let activeSubscriptionsCount = 0;
      let expiredOrGraceCount = 0;
      let upcomingRenewalsCount = 0;

      for (const sub of allSubscriptions) {
        if (sub.status === PrismaSubscriptionStatus.ACTIVE) {
          activeSubscriptionsCount += 1;
          const entry = planRevenueMap.get(sub.planId);
          if (entry) entry.activeSubscriptions += 1;
          if (
            sub.currentPeriodEnd &&
            sub.currentPeriodEnd >= now &&
            sub.currentPeriodEnd <= next7Days
          ) {
            upcomingRenewalsCount += 1;
          }
        } else if (
          sub.status === PrismaSubscriptionStatus.EXPIRED ||
          sub.status === PrismaSubscriptionStatus.GRACE ||
          sub.status === PrismaSubscriptionStatus.PAST_DUE
        ) {
          expiredOrGraceCount += 1;
        }
      }

      const subCountsMap: Record<string, number> = {
        SUBMITTED: 0,
        UNDER_REVIEW: 0,
        APPROVED: 0,
        REJECTED: 0,
      };
      for (const sc of submissionCounts) {
        subCountsMap[sc.status] = sc._count._all;
      }

      return {
        summary: {
          totalCollectedPaise,
          totalTaxCollectedPaise,
          monthlyCollectedPaise,
          yearlyCollectedPaise,
          paidInvoicesCount: paidInvoices.length,
          pendingVerificationCount: subCountsMap.SUBMITTED,
          underReviewCount: subCountsMap.UNDER_REVIEW,
          rejectedPaymentsCount: subCountsMap.REJECTED,
          activeSubscriptionsCount,
          expiredOrGraceCount,
          upcomingRenewalsCount,
        },
        planBreakdown: Array.from(planRevenueMap.values()),
        transactions: filteredInvoices.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          tenantId: inv.tenantId,
          tenantName: inv.tenant.name,
          planId: inv.planId,
          planName: inv.plan.name,
          billingCycle: inv.billingCycle,
          paymentMethod: inv.paymentMethod,
          amountPaise: inv.amountPaise,
          taxPaise: inv.taxPaise,
          totalPaise: inv.totalPaise,
          status: inv.status,
          paymentRef: inv.paymentRef,
          paidAt: inv.paidAt?.toISOString() ?? null,
          verifiedBy: inv.verifiedByUser?.name ?? inv.verifiedByUser?.email ?? null,
          createdAt: inv.createdAt.toISOString(),
        })),
      };
    });
  }

  async exportAdminRevenueCsv(query: AdminRevenueQueryDto): Promise<string> {
    const data = await this.getAdminRevenueSummary(query);
    const header = [
      'Invoice Number',
      'Restaurant',
      'Plan',
      'Billing Cycle',
      'Payment Method',
      'Status',
      'Base Amount (INR)',
      'GST (INR)',
      'Total Payable (INR)',
      'UTR / Reference',
      'Paid At',
      'Verified By',
      'Created At',
    ];
    const rows = data.transactions.map((t) => [
      t.invoiceNumber,
      t.tenantName,
      t.planName,
      t.billingCycle,
      t.paymentMethod,
      t.status,
      (t.amountPaise / 100).toFixed(2),
      (t.taxPaise / 100).toFixed(2),
      (t.totalPaise / 100).toFixed(2),
      t.paymentRef ?? '',
      t.paidAt ?? '',
      t.verifiedBy ?? '',
      t.createdAt,
    ]);
    return [header, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
  }

  async generateOwnerInvoicePdf(
    principal: AuthenticatedPrincipal,
    invoiceId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const receipt = await this.subscriptionsService.getOwnerInvoiceReceipt(principal, invoiceId);

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(20).font('Helvetica-Bold').text('ORDINO — Tax Invoice / Receipt');
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#475569')
        .text(`${receipt.issuer.company} • ${receipt.issuer.product}`)
        .text(`${receipt.issuer.address} • ${receipt.issuer.supportEmail}`)
        .moveDown(1);

      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(12)
        .text(`Invoice Number: ${receipt.receiptNumber}`)
        .font('Helvetica')
        .fontSize(10)
        .text(`Status: ${receipt.status}`)
        .text(`Invoice Date: ${new Date(receipt.invoiceDate).toLocaleDateString('en-IN')}`)
        .text(
          `Paid At: ${receipt.paidAt ? new Date(receipt.paidAt).toLocaleString('en-IN') : 'Pending Verification'}`,
        )
        .text(`Payment Reference / UTR: ${receipt.paymentRef ?? '—'}`)
        .text(`SAC Code: ${receipt.hsnSacCode}`)
        .moveDown(1);

      doc.font('Helvetica-Bold').text('Billed To:');
      doc.font('Helvetica').text(receipt.billTo.restaurantName);
      if (receipt.billTo.gstin) doc.text(`GSTIN: ${receipt.billTo.gstin}`);
      if (receipt.billTo.address) doc.text(receipt.billTo.address);
      if (receipt.billTo.phone) doc.text(`Phone: ${receipt.billTo.phone}`);
      if (receipt.billTo.email) doc.text(`Email: ${receipt.billTo.email}`);
      doc.moveDown(1);

      doc.font('Helvetica-Bold').text('Line Items:');
      for (const item of receipt.lineItems) {
        doc
          .font('Helvetica')
          .text(
            `• ${item.description} (${item.period}) — INR ${(item.amountPaise / 100).toFixed(2)}`,
          );
      }
      doc.moveDown(1);

      doc
        .font('Helvetica')
        .text(`Subtotal: INR ${(receipt.summary.subtotalPaise / 100).toFixed(2)}`)
        .text(`CGST (9%): INR ${(receipt.taxDetails.cgstPaise / 100).toFixed(2)}`)
        .text(`SGST (9%): INR ${(receipt.taxDetails.sgstPaise / 100).toFixed(2)}`)
        .font('Helvetica-Bold')
        .fontSize(12)
        .text(`Total Payable: INR ${(receipt.summary.totalPaise / 100).toFixed(2)}`)
        .moveDown(1.5);

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#64748b')
        .text('This is a computer-generated SaaS tax invoice issued by AutoNex Technologies.');

      doc.end();
    });

    return {
      buffer,
      filename: `${receipt.receiptNumber}.pdf`,
    };
  }
}
