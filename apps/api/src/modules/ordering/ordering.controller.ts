import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { ErrorCode, GuestJoinStatus, StaffRole } from '@autonex/shared';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CounterTakeawayService } from './counter-takeaway.service';
import { DirectDeliveryService } from './direct-delivery.service';
import { OpenTableSessionDto } from './dto/join-session.dto';
import { PlaceStaffOrderDto } from './dto/place-order.dto';
import {
  CreateCounterOrderDto,
  CreateDirectDeliveryOrderDto,
  HoldTicketDto,
  UpdateDeliveryStatusDto,
} from './dto/pos-ordering.dto';
import { HoldRecallService } from './hold-recall.service';
import { OrderingService } from './ordering.service';

@Controller()
export class OrderingController {
  constructor(
    private readonly orderingService: OrderingService,
    private readonly counterTakeawayService: CounterTakeawayService,
    private readonly directDeliveryService: DirectDeliveryService,
    private readonly holdRecallService: HoldRecallService,
  ) {}

  private resolveTrustedOutlet(principal: AuthenticatedPrincipal, requestedOutletId?: string) {
    const ctx = requireOutletContext(principal);
    if (requestedOutletId && requestedOutletId !== ctx.outletId) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Requested outlet does not match the active authenticated outlet.',
      });
    }
    return ctx;
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_READ)
  @Get('sessions')
  listFloorSessions(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.orderingService.listFloorSessions(principal);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('sessions/open')
  openTableSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: OpenTableSessionDto,
  ) {
    return this.orderingService.openTableSession(principal, dto.tableId);
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('sessions/:id/rotate-join-code')
  rotateJoinCode(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) sessionId: string,
  ) {
    return this.orderingService.rotateSessionJoinCode(principal, sessionId);
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('sessions/:id/guests/:guestId/approve')
  approveGuest(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
  ) {
    return this.orderingService.updateGuestJoinStatus(
      principal,
      sessionId,
      guestId,
      GuestJoinStatus.APPROVED,
    );
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('sessions/:id/guests/:guestId/revoke')
  revokeGuest(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
  ) {
    return this.orderingService.updateGuestJoinStatus(
      principal,
      sessionId,
      guestId,
      GuestJoinStatus.REVOKED,
    );
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.ORDER_READ)
  @Get('orders/sessions/:sessionId')
  getSessionOrders(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.orderingService.getSessionOrders(principal, sessionId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('orders/staff')
  placeStaffOrder(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: PlaceStaffOrderDto,
  ) {
    return this.orderingService.placeStaffOrder(principal, dto, idempotencyKey);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('ordering/counter')
  createCounterOrder(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CreateCounterOrderDto,
  ) {
    const ctx = this.resolveTrustedOutlet(principal, dto.outletId);
    return this.counterTakeawayService.createCounterOrder({
      tenantId: ctx.tenantId,
      staffMembershipId: ctx.membershipId ?? ctx.userId,
      dto: { ...dto, outletId: ctx.outletId },
      orderType: dto.orderType as never,
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('ordering/delivery')
  createDeliveryOrder(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CreateDirectDeliveryOrderDto,
  ) {
    const ctx = this.resolveTrustedOutlet(principal, dto.outletId);
    return this.directDeliveryService.createDeliveryOrder({
      tenantId: ctx.tenantId,
      staffMembershipId: ctx.membershipId ?? ctx.userId,
      dto: { ...dto, outletId: ctx.outletId, deliveryChargePaise: dto.deliveryChargePaise ?? 0 },
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.ORDER_READ)
  @Get('ordering/delivery')
  listDeliveryOrders(@CurrentUser() principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);
    return this.directDeliveryService.listDeliveryOrders(ctx.tenantId, ctx.outletId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Patch('ordering/delivery/:id/status')
  updateDeliveryStatus(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeliveryStatusDto,
  ) {
    const ctx = requireOutletContext(principal);
    return this.directDeliveryService.updateDeliveryStatus({
      tenantId: ctx.tenantId,
      outletId: ctx.outletId,
      orderId: id,
      staffMembershipId: ctx.membershipId ?? ctx.userId,
      actorUserId: ctx.userId,
      dto: dto as never,
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('ordering/hold')
  holdTicket(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: HoldTicketDto) {
    const ctx = this.resolveTrustedOutlet(principal, dto.outletId);
    return this.holdRecallService.holdTicket({
      tenantId: ctx.tenantId,
      staffMembershipId: ctx.membershipId ?? ctx.userId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      dto: { ...dto, outletId: ctx.outletId, orderType: (dto.orderType as never) ?? 'DINE_IN' },
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_READ)
  @Get('ordering/hold')
  listHeldTickets(@CurrentUser() principal: AuthenticatedPrincipal) {
    const ctx = requireOutletContext(principal);
    return this.holdRecallService.listHeldTickets(ctx.tenantId, ctx.outletId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('ordering/hold/:id/recall')
  recallTicket(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const ctx = requireOutletContext(principal);
    return this.holdRecallService.recallTicket(ctx.tenantId, ctx.outletId, id);
  }
}
