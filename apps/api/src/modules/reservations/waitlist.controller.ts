import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantStatusGuard } from '../../common/guards/tenant-status.guard';
import {
  CreateWaitlistDto,
  QueryWaitlistDto,
  TransitionWaitlistStatusDto,
} from './dto/reservation.dto';
import { ReservationsService } from './reservations.service';

interface RequestPrincipal {
  userId: string;
  role: string;
  tenantId?: string;
  outletId?: string;
  membershipId?: string;
}

@Controller('waitlist')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard, TenantStatusGuard)
export class WaitlistController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post()
  @RequirePermissions(Permissions.WAITLIST_MANAGE)
  async addToWaitlist(
    @CurrentUser() principal: RequestPrincipal,
    @Body() dto: CreateWaitlistDto,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = outletId || principal.outletId!;
    return this.reservationsService.addToWaitlist(
      principal.tenantId!,
      targetOutletId,
      dto,
      principal.membershipId,
    );
  }

  @Get()
  @RequirePermissions(Permissions.WAITLIST_READ)
  async getWaitlist(@CurrentUser() principal: RequestPrincipal, @Query() query: QueryWaitlistDto) {
    const targetOutletId = query.outletId || principal.outletId!;
    return this.reservationsService.getWaitlist(principal.tenantId!, targetOutletId, query);
  }

  @Post(':id/status')
  @RequirePermissions(Permissions.WAITLIST_MANAGE)
  async transitionStatus(
    @CurrentUser() principal: RequestPrincipal,
    @Param('id') id: string,
    @Body() dto: TransitionWaitlistStatusDto,
  ) {
    return this.reservationsService.transitionWaitlistStatus(principal.tenantId!, id, dto);
  }
}
