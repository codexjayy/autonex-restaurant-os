import { Body, Controller, Get, Headers, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantStatusGuard } from '../../common/guards/tenant-status.guard';
import { CommunicationService } from './communication.service';
import {
  CustomerConsentDto,
  QueryCommunicationLogsDto,
  SendBillReceiptDto,
  SendDirectMessageDto,
  SendOrderReadyDto,
  UpdateCommunicationConfigDto,
} from './dto/communication.dto';

interface RequestPrincipal {
  userId: string;
  role: string;
  tenantId?: string;
  outletId?: string;
}

@Controller('communication')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard, TenantStatusGuard)
export class CommunicationController {
  constructor(private readonly communicationService: CommunicationService) {}

  @Get('config')
  @RequirePermissions(Permissions.COMMUNICATION_READ)
  async getConfig(
    @CurrentUser() principal: RequestPrincipal,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId;
    return this.communicationService.getConfig(principal.tenantId!, targetOutletId);
  }

  @Put('config')
  @RequirePermissions(Permissions.COMMUNICATION_MANAGE)
  async updateConfig(
    @CurrentUser() principal: RequestPrincipal,
    @Body() dto: UpdateCommunicationConfigDto,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId;
    return this.communicationService.updateConfig(principal.tenantId!, targetOutletId, dto);
  }

  @Post('send-test')
  @RequirePermissions(Permissions.COMMUNICATION_SEND)
  async sendTestMessage(
    @CurrentUser() principal: RequestPrincipal,
    @Body() dto: SendDirectMessageDto,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId;
    return this.communicationService.sendDirectMessage(principal.tenantId!, targetOutletId, dto);
  }

  @Post('send-bill-receipt')
  @RequirePermissions(Permissions.COMMUNICATION_SEND)
  async sendBillReceipt(
    @CurrentUser() principal: RequestPrincipal,
    @Body() dto: SendBillReceiptDto,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId;
    return this.communicationService.sendBillReceipt(principal.tenantId!, targetOutletId!, dto);
  }

  @Post('send-order-ready')
  @RequirePermissions(Permissions.COMMUNICATION_SEND)
  async sendOrderReady(
    @CurrentUser() principal: RequestPrincipal,
    @Body() dto: SendOrderReadyDto,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId;
    return this.communicationService.sendOrderReady(principal.tenantId!, targetOutletId!, dto);
  }

  @Post('consent')
  @Public()
  async recordConsent(@Body() dto: CustomerConsentDto, @Query('tenantId') tenantId?: string) {
    const resolvedTenantId = tenantId || '00000000-0000-0000-0000-000000000000';
    return this.communicationService.recordConsent(resolvedTenantId, dto);
  }

  @Get('logs')
  @RequirePermissions(Permissions.COMMUNICATION_READ)
  async listLogs(
    @CurrentUser() principal: RequestPrincipal,
    @Query() query: QueryCommunicationLogsDto,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId;
    return this.communicationService.listLogs(principal.tenantId!, targetOutletId, query);
  }

  @Post('webhooks/:provider')
  @Public()
  async handleWebhook(
    @Param('provider') provider: string,
    @Headers() headers: Record<string, string>,
    @Body() body: Record<string, unknown>,
  ) {
    return this.communicationService.handleInboundWebhook(provider, headers, body);
  }
}
