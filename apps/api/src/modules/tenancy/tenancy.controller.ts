import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import { AllowPendingTenant } from '../../common/decorators/allow-pending-tenant.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpdateOutletDto } from './dto/update-outlet.dto';
import { TenancyService } from './tenancy.service';

@Controller('outlet')
export class TenancyController {
  constructor(private readonly tenancyService: TenancyService) {}

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.OUTLET_READ)
  @Get('profile')
  getProfile(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.tenancyService.getOutletProfile(principal);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER)
  @RequirePermissions(Permissions.OUTLET_UPDATE)
  @Patch('profile')
  updateProfile(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: UpdateOutletDto) {
    return this.tenancyService.updateOutletProfile(principal, dto);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TENANT_READ)
  @Get(['onboarding', 'checklist'])
  getOnboarding(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.tenancyService.getOnboardingChecklist(principal);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.ORDER_READ)
  @Get('overview')
  getWorkspaceOverview(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.tenancyService.getWorkspaceOverview(principal);
  }
}
