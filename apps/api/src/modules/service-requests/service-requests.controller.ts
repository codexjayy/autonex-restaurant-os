import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { StaffRole } from '@autonex/shared';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ServiceRequestsService } from './service-requests.service';
import {
  QueryServiceRequestsDto,
  UpdateServiceRequestStatusDto,
} from './dto/service-request.dto';

@Controller('service-requests')
export class ServiceRequestsController {
  constructor(private readonly serviceRequestsService: ServiceRequestsService) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Get()
  listRequests(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: QueryServiceRequestsDto,
  ) {
    return this.serviceRequestsService.listStaffRequests(
      principal.tenantId!,
      principal.outletId!,
      query,
    );
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Post(':id/accept')
  acceptRequest(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.serviceRequestsService.acceptRequest(
      principal.tenantId!,
      principal.outletId!,
      id,
      principal.membershipId!,
    );
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @Patch(':id/status')
  updateStatus(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceRequestStatusDto,
  ) {
    return this.serviceRequestsService.updateRequestStatus(
      principal.tenantId!,
      principal.outletId!,
      id,
      dto.status,
      principal.membershipId!,
    );
  }
}

