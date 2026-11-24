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
import { CentralKitchenService } from './central-kitchen.service';
import {
  CreateIndentDto,
  CreateProductionBatchDto,
  QueryIndentsDto,
  UpdateIndentStatusDto,
  UpdateProductionBatchDto,
} from './dto/multistore.dto';

@Controller('central-kitchen')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard, TenantStatusGuard)
export class CentralKitchenController {
  constructor(private readonly centralKitchenService: CentralKitchenService) {}

  // ==========================================================================
  // INDENTS
  // ==========================================================================

  @Post('indents')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.CENTRAL_KITCHEN_MANAGE)
  createIndent(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: CreateIndentDto) {
    return this.centralKitchenService.createIndent(principal, dto);
  }

  @Get('indents')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.CENTRAL_KITCHEN_READ)
  listIndents(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: QueryIndentsDto) {
    return this.centralKitchenService.listIndents(principal, query);
  }

  @Get('indents/:id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.CENTRAL_KITCHEN_READ)
  getIndentById(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.centralKitchenService.getIndentById(principal, id);
  }

  @Patch('indents/:id/status')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.CENTRAL_KITCHEN_MANAGE)
  updateIndentStatus(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateIndentStatusDto,
  ) {
    return this.centralKitchenService.updateIndentStatus(principal, id, dto);
  }

  // ==========================================================================
  // COMMISSARY PRODUCTION BATCHES
  // ==========================================================================

  @Post('batches')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.CENTRAL_KITCHEN_MANAGE)
  createProductionBatch(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CreateProductionBatchDto,
  ) {
    return this.centralKitchenService.createProductionBatch(principal, dto);
  }

  @Get('batches')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.CENTRAL_KITCHEN_READ)
  listProductionBatches(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query('outletId') outletId?: string,
  ) {
    return this.centralKitchenService.listProductionBatches(principal, outletId);
  }

  @Patch('batches/:id')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.CENTRAL_KITCHEN_MANAGE)
  updateProductionBatch(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductionBatchDto,
  ) {
    return this.centralKitchenService.updateProductionBatch(principal, id, dto);
  }
}
