import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { GuestJoinStatus, StaffRole } from '@autonex/shared';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CounterTakeawayService } from './counter-takeaway.service';
import { DirectDeliveryService } from './direct-delivery.service';
import { OpenTableSessionDto } from './dto/join-session.dto';
import { PlaceStaffOrderDto } from './dto/place-order.dto';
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

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Get('sessions')
  listFloorSessions(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.orderingService.listFloorSessions(principal);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Post('sessions/open')
  openTableSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: OpenTableSessionDto,
  ) {
    return this.orderingService.openTableSession(principal, dto.tableId);
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Post('sessions/:id/rotate-join-code')
  rotateJoinCode(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) sessionId: string,
  ) {
    return this.orderingService.rotateSessionJoinCode(principal, sessionId);
  }

  @AllowDuringLockOrSettlement()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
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
  @Get('orders/sessions/:sessionId')
  getSessionOrders(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.orderingService.getSessionOrders(principal, sessionId);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Post('orders/staff')
  placeStaffOrder(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: PlaceStaffOrderDto,
  ) {
    return this.orderingService.placeStaffOrder(principal, dto, idempotencyKey);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Post('ordering/counter')
  createCounterOrder(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: any) {
    return this.counterTakeawayService.createCounterOrder({
      tenantId: principal.tenantId!,
      staffMembershipId: principal.membershipId!,
      dto: { ...dto, outletId: principal.outletId ?? dto.outletId },
      orderType: dto.orderType,
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Post('ordering/delivery')
  createDeliveryOrder(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: any) {
    return this.directDeliveryService.createDeliveryOrder({
      tenantId: principal.tenantId!,
      staffMembershipId: principal.membershipId!,
      dto: { ...dto, outletId: principal.outletId ?? dto.outletId },
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Get('ordering/delivery')
  listDeliveryOrders(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.directDeliveryService.listDeliveryOrders(principal.tenantId!, principal.outletId!);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Patch('ordering/delivery/:id/status')
  updateDeliveryStatus(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: any,
  ) {
    return this.directDeliveryService.updateDeliveryStatus({
      tenantId: principal.tenantId!,
      outletId: principal.outletId!,
      orderId: id,
      staffMembershipId: principal.membershipId!,
      dto,
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Post('ordering/hold')
  holdTicket(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: any) {
    return this.holdRecallService.holdTicket({
      tenantId: principal.tenantId!,
      staffMembershipId: principal.membershipId!,
      dto: { ...dto, outletId: principal.outletId ?? dto.outletId },
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Get('ordering/hold')
  listHeldTickets(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.holdRecallService.listHeldTickets(principal.tenantId!, principal.outletId!);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Post('ordering/hold/:id/recall')
  recallTicket(@CurrentUser() principal: AuthenticatedPrincipal, @Param('id') id: string) {
    return this.holdRecallService.recallTicket(principal.tenantId!, principal.outletId!, id);
  }
}
