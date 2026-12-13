import { Permissions } from '@autonex/permissions';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { StaffRole } from '@autonex/shared';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import { AllowPendingTenant } from '../../common/decorators/allow-pending-tenant.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AddSupportNoteDto,
  CancelSubscriptionDto,
  ChangePlanDto,
  CreateSupportCaseDto,
} from './dto/subscriptions.dto';
import { SubmitUpiPaymentProofDto } from './dto/subscription-upi.dto';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionUpiService, UploadedImageFile } from './subscription-upi.service';
import { SupportCasesService } from './support-cases.service';

@AllowPendingTenant()
@AllowDuringLockOrSettlement()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly subscriptionUpiService: SubscriptionUpiService,
    private readonly supportCasesService: SupportCasesService,
  ) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('current')
  getCurrentSubscription(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('summaryOnly') summaryOnly?: string,
  ) {
    return this.subscriptionsService.getOwnerCurrentSubscription(
      principal,
      summaryOnly === 'true' || summaryOnly === '1',
    );
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.USER_READ)
  @Get('plans')
  listAvailablePlans() {
    return this.subscriptionsService.listPlans(false);
  }

  @Roles(StaffRole.OWNER)
  @RequirePermissions(Permissions.TENANT_UPDATE)
  @Post('change-plan')
  changePlan(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: ChangePlanDto) {
    return this.subscriptionsService.ownerChangePlan(principal, dto);
  }

  @Roles(StaffRole.OWNER)
  @RequirePermissions(Permissions.TENANT_UPDATE)
  @Post('cancel')
  cancelSubscription(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CancelSubscriptionDto,
  ) {
    return this.subscriptionsService.ownerCancelSubscription(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('invoices')
  listInvoices(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.subscriptionsService.listOwnerInvoices(principal);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('invoices/:id/receipt')
  getInvoiceReceipt(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.subscriptionsService.getOwnerInvoiceReceipt(principal, invoiceId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('invoices/:id/receipt/pdf')
  async downloadInvoiceReceiptPdf(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) invoiceId: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.subscriptionUpiService.generateOwnerInvoicePdf(
      principal,
      invoiceId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('payment-config')
  getPublicPaymentConfig() {
    return this.subscriptionUpiService.getPublicPaymentConfig();
  }

  @Roles(StaffRole.OWNER)
  @RequirePermissions(Permissions.TENANT_UPDATE)
  @Post('invoices/:id/upi-submission')
  @UseInterceptors(
    FileInterceptor('screenshot', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  submitUpiPaymentProof(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) invoiceId: string,
    @Body() dto: SubmitUpiPaymentProofDto,
    @UploadedFile() screenshot?: UploadedImageFile,
  ) {
    return this.subscriptionUpiService.submitOwnerUpiPaymentProof(
      principal,
      invoiceId,
      dto,
      screenshot,
    );
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('payment-submissions/:id/screenshot')
  async getOwnerSubmissionScreenshot(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) submissionId: string,
    @Res() res: Response,
  ) {
    const { buffer, mime } = await this.subscriptionUpiService.getOwnerSubmissionScreenshot(
      principal,
      submissionId,
    );
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Public()
  @Post('webhook/:provider')
  processWebhook(
    @Param('provider') provider: string,
    @Headers('x-razorpay-signature') razorpaySig: string | undefined,
    @Headers('x-webhook-signature') genericSig: string | undefined,
    @Body() payload: unknown,
    @Req() req: { rawBody?: Buffer | string },
  ) {
    const signature = razorpaySig || genericSig || '';
    const isProd =
      String(process.env.NODE_ENV ?? '')
        .trim()
        .toLowerCase() === 'production';
    if (isProd && !req.rawBody) {
      throw new BadRequestException('Raw webhook request body is required in production.');
    }
    const rawBody = req.rawBody ?? JSON.stringify(payload);
    return this.subscriptionsService.processSubscriptionWebhook(
      provider,
      rawBody,
      signature,
      payload,
    );
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('daily-summary')
  getDailySummary(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.subscriptionsService.getOwnerDailySummary(principal);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('support-cases')
  listTenantSupportCases(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.supportCasesService.listTenantSupportCases(principal);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get('support-cases/:id')
  getTenantSupportCase(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) caseId: string,
  ) {
    return this.supportCasesService.getTenantSupportCase(principal, caseId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Post('support-cases')
  createTenantSupportCase(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CreateSupportCaseDto,
  ) {
    return this.supportCasesService.createTenantSupportCase(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Post('support-cases/:id/notes')
  addTenantSupportNote(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) caseId: string,
    @Body() dto: AddSupportNoteDto,
  ) {
    return this.supportCasesService.addTenantSupportNote(principal, caseId, dto);
  }
}
