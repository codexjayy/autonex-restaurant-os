import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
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
import { BatchPublishMenuDto, UpsertMenuOverrideDto } from './dto/multistore.dto';
import { MultistoreCatalogService } from './multistore-catalog.service';

@Controller('multistore')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard, TenantStatusGuard)
export class MultistoreCatalogController {
  constructor(private readonly multistoreCatalogService: MultistoreCatalogService) {}

  @Get('overview')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TENANT_READ)
  getMultiStoreOverview(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.multistoreCatalogService.getMultiStoreOverview(principal);
  }

  @Post('overrides')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.MULTISTORE_CATALOG_MANAGE)
  upsertMenuOverride(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: UpsertMenuOverrideDto,
  ) {
    return this.multistoreCatalogService.upsertMenuOverride(principal, dto);
  }

  @Get('overrides/:outletId')
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.MENU_READ)
  listMenuOverrides(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('outletId', ParseUUIDPipe) outletId: string,
  ) {
    return this.multistoreCatalogService.listMenuOverrides(principal, outletId);
  }

  @Post('batch-publish')
  @Roles(StaffRole.OWNER)
  @RequirePermissions(Permissions.MULTISTORE_CATALOG_MANAGE)
  batchPublishMenu(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: BatchPublishMenuDto,
  ) {
    return this.multistoreCatalogService.batchPublishMenu(principal, dto);
  }
}
