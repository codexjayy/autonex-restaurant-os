import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { FoodWasteService } from './food-waste.service';
import { KdsOrdersQueryDto, LogFoodWasteDto, UpdateKdsStatusDto } from './dto/kds.dto';
import { KitchenService } from './kitchen.service';

@Controller('kds')
export class KitchenController {
  constructor(
    private readonly kitchenService: KitchenService,
    private readonly foodWasteService: FoodWasteService,
  ) {}

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.KITCHEN, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_READ)
  @Get('orders')
  getKdsBoard(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: KdsOrdersQueryDto) {
    return this.kitchenService.getKdsBoard(principal, query);
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.KITCHEN, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_READ)
  @Get('orders/:orderId')
  getKdsTicket(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.kitchenService.getKdsTicket(principal, orderId);
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.KITCHEN_UPDATE)
  @Post('orders/:orderId/acknowledge')
  acknowledgeOrder(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.kitchenService.acknowledgeOrder(principal, orderId);
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN, StaffRole.WAITER)
  @RequirePermissions(Permissions.KITCHEN_UPDATE)
  @Patch('orders/:orderId/status')
  transitionStatus(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: UpdateKdsStatusDto,
  ) {
    return this.kitchenService.transitionOrderStatus(principal, orderId, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.WASTE_MANAGE)
  @Post('waste')
  logWaste(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: LogFoodWasteDto) {
    const ctx = requireOutletContext(principal);
    return this.foodWasteService.logWaste({
      tenantId: ctx.tenantId,
      outletId: ctx.outletId,
      userId: ctx.userId,
      role: ctx.role,
      staffMembershipId: ctx.membershipId!,
      dto,
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.WASTE_MANAGE)
  @Get('waste')
  listWaste(@CurrentUser() principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);
    return this.foodWasteService.listWasteLogs(ctx.tenantId, ctx.outletId);
  }
}
