import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantStatusGuard } from '../../common/guards/tenant-status.guard';
import {
  GenerateFranchiseSettlementDto,
  QueryFranchiseSettlementDto,
  RecordFranchisePaymentDto,
  UpdateOutletFranchiseConfigDto,
} from './dto/multistore.dto';
import { FranchiseService } from './franchise.service';

@Controller('franchise')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard, TenantStatusGuard)
export class FranchiseController {
  constructor(private readonly franchiseService: FranchiseService) {}

  @Patch('outlets/:id/config')
  @Roles(StaffRole.OWNER)
  @RequirePermissions(Permissions.FRANCHISE_MANAGE)
  updateOutletFranchiseConfig(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOutletFranchiseConfigDto,
  ) {
    return this.franchiseService.updateOutletFranchiseConfig(principal, id, dto);
  }

  @Post('settlements/generate')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.FRANCHISE_MANAGE)
  generateSettlement(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: GenerateFranchiseSettlementDto,
  ) {
    return this.franchiseService.generateSettlement(principal, dto);
  }

  @Get('settlements')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.FRANCHISE_READ)
  listSettlements(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: QueryFranchiseSettlementDto,
  ) {
    return this.franchiseService.listSettlements(principal, query);
  }

  @Post('settlements/:id/pay')
  @Roles(StaffRole.OWNER)
  @RequirePermissions(Permissions.FRANCHISE_MANAGE)
  recordPayment(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordFranchisePaymentDto,
  ) {
    return this.franchiseService.recordPayment(principal, id, dto);
  }
}
