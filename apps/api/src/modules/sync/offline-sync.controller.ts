import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { BootstrapQueryDto, SyncBatchDto } from './dto/sync.dto';
import { OfflineSyncService } from './offline-sync.service';

@AllowDuringLockOrSettlement()
@Controller('sync')
export class OfflineSyncController {
  constructor(private readonly offlineSyncService: OfflineSyncService) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER, StaffRole.KITCHEN)
  @RequirePermissions(Permissions.MENU_READ, Permissions.ORDER_READ)
  @Get('bootstrap')
  getBootstrapSnapshot(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: BootstrapQueryDto,
  ) {
    return this.offlineSyncService.getBootstrapSnapshot(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.ORDER_CREATE)
  @Post('batch')
  processBatchReplay(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: SyncBatchDto) {
    return this.offlineSyncService.processBatchReplay(principal, dto);
  }
}
