/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { OrderChannel, StaffRole } from '@autonex/shared';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AcceptChannelOrderDto,
  DirectOnlineCheckoutDto,
  RejectChannelOrderDto,
  SimulateWebhookDto,
  UpdateChannelIntegrationDto,
  UpdateRiderStatusDto,
} from './dto/channel.dto';
import { ChannelsService } from './channels.service';

@Controller('channels')
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.CHANNEL_READ)
  @Get()
  listIntegrations(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId', ParseUUIDPipe) outletId: string,
  ) {
    return this.channelsService.listIntegrations(principal, outletId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.CHANNEL_READ)
  @Get(':channel')
  getIntegration(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId', ParseUUIDPipe) outletId: string,
    @Param('channel') channel: OrderChannel,
  ) {
    return this.channelsService.getIntegration(principal, outletId, channel);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.CHANNEL_MANAGE)
  @Patch(':channel')
  updateIntegration(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId', ParseUUIDPipe) outletId: string,
    @Param('channel') channel: OrderChannel,
    @Body() dto: UpdateChannelIntegrationDto,
  ) {
    return this.channelsService.updateIntegration(principal, outletId, channel, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('orders/:id/accept')
  acceptChannelOrder(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptChannelOrderDto,
  ) {
    return this.channelsService.acceptChannelOrder(principal, id, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('orders/:id/reject')
  rejectChannelOrder(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectChannelOrderDto,
  ) {
    return this.channelsService.rejectChannelOrder(principal, id, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('orders/:id/ready')
  markChannelOrderReady(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.channelsService.markChannelOrderReady(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('orders/:id/rider-update')
  updateRiderStatus(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRiderStatusDto,
  ) {
    return this.channelsService.updateRiderStatus(principal, id, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.CHANNEL_MANAGE)
  @Post('sandbox/simulate')
  simulateSandboxWebhook(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId', ParseUUIDPipe) outletId: string,
    @Body() dto: SimulateWebhookDto,
  ) {
    return this.channelsService.simulateSandboxWebhook(principal, outletId, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.CHANNEL_READ)
  @Get(':channel/menu-export')
  exportMenuCatalog(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId', ParseUUIDPipe) outletId: string,
    @Param('channel') channel: OrderChannel,
  ) {
    return this.channelsService.exportMenuCatalog(principal, outletId, channel);
  }

  /**
   * Public webhook receiver endpoint for food delivery aggregators
   */
  @Public()
  @Post(':channel/webhook')
  ingestWebhook(
    @Param('channel') channel: OrderChannel,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() rawBody: any,
  ) {
    return this.channelsService.ingestWebhook(channel, headers, rawBody);
  }

  /**
   * Public direct online order placement from customer-facing web store
   */
  @Public()
  @Post('direct/checkout')
  directOnlineCheckout(@Body() dto: DirectOnlineCheckoutDto) {
    return this.channelsService.directOnlineCheckout(dto);
  }
}
