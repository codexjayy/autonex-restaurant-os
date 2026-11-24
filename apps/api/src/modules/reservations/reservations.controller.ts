import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantStatusGuard } from '../../common/guards/tenant-status.guard';
import {
  CreateReservationDto,
  QueryReservationsDto,
  TransitionReservationStatusDto,
  UpdateReservationDto,
} from './dto/reservation.dto';
import { ReservationsService } from './reservations.service';

interface RequestPrincipal {
  userId: string;
  role: string;
  tenantId?: string;
  outletId?: string;
  membershipId?: string;
}

@Controller('reservations')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard, TenantStatusGuard)
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post()
  @RequirePermissions(Permissions.RESERVATION_MANAGE)
  async createReservation(
    @CurrentUser() principal: RequestPrincipal,
    @Body() dto: CreateReservationDto,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId!;
    return this.reservationsService.createReservation(
      principal.tenantId!,
      targetOutletId,
      dto,
      principal.membershipId,
    );
  }

  @Get()
  @RequirePermissions(Permissions.RESERVATION_READ)
  async getReservations(
    @CurrentUser() principal: RequestPrincipal,
    @Query() query: QueryReservationsDto,
  ) {
    const targetOutletId = query.outletId || principal.outletId!;
    return this.reservationsService.getReservations(principal.tenantId!, targetOutletId, query);
  }

  @Get(':id')
  @RequirePermissions(Permissions.RESERVATION_READ)
  async getReservationById(@CurrentUser() principal: RequestPrincipal, @Param('id') id: string) {
    return this.reservationsService.getReservationById(principal.tenantId!, id);
  }

  @Patch(':id')
  @RequirePermissions(Permissions.RESERVATION_MANAGE)
  async updateReservation(
    @CurrentUser() principal: RequestPrincipal,
    @Param('id') id: string,
    @Body() dto: UpdateReservationDto,
  ) {
    return this.reservationsService.updateReservation(principal.tenantId!, id, dto);
  }

  @Post(':id/status')
  @RequirePermissions(Permissions.RESERVATION_MANAGE)
  async transitionStatus(
    @CurrentUser() principal: RequestPrincipal,
    @Param('id') id: string,
    @Body() dto: TransitionReservationStatusDto,
  ) {
    return this.reservationsService.transitionReservationStatus(principal.tenantId!, id, dto);
  }
}
