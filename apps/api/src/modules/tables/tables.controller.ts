import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import type { Response } from 'express';
import { AllowPendingTenant } from '../../common/decorators/allow-pending-tenant.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
  requireOutletContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AssignWaiterDto,
  CreateTableDto,
  MergeTablesDto,
  TransferTableDto,
  UpdateTableDto,
} from './dto/table.dto';
import { TableOperationsService } from './table-operations.service';
import { TablesService } from './tables.service';

@Controller('tables')
export class TablesController {
  constructor(
    private readonly tablesService: TablesService,
    private readonly tableOperationsService: TableOperationsService,
  ) {}

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.TABLE_READ)
  @Get()
  listTables(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.tablesService.listTables(principal);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Post('initialize-defaults')
  initializeDefaultTables(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.tablesService.initializeDefaultTables(principal);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Post()
  createTable(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: CreateTableDto) {
    return this.tablesService.createTable(principal, dto);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Get('qr-pdf/bulk')
  async downloadBulkQrPdf(@CurrentUser() principal: AuthenticatedPrincipal, @Res() res: Response) {
    const { filename, buffer } = await this.tablesService.getBulkTableQrPdf(principal);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Patch(':id')
  updateTable(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTableDto,
  ) {
    return this.tablesService.updateTable(principal, id, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.WAITER)
  @RequirePermissions(Permissions.TABLE_OPERATIONS)
  @Patch(':id/assign-waiter')
  assignWaiter(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignWaiterDto,
  ) {
    return this.tablesService.assignWaiter(principal, id, dto.waiterMembershipId);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Post(':id/rotate-qr')
  rotateQrToken(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tablesService.rotateQrToken(principal, id);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Post(':id/revoke-qr')
  revokeQrToken(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tablesService.revokeQrToken(principal, id);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Get(':id/qr-pdf')
  async downloadSingleQrPdf(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { filename, buffer } = await this.tablesService.getSingleTableQrPdf(principal, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }

  @AllowPendingTenant()
  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.TABLE_WRITE)
  @Delete(':id')
  deleteTable(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tablesService.deleteTable(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.TABLE_OPERATIONS)
  @Post('transfer')
  transferTable(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: TransferTableDto) {
    const ctx = requireOutletContext(principal);
    return this.tableOperationsService.transferTable({
      tenantId: ctx.tenantId,
      outletId: ctx.outletId,
      fromTableId: dto.fromTableId,
      toTableId: dto.toTableId,
      staffMembershipId: principal.membershipId ?? ctx.userId,
      staffUserId: ctx.userId,
      reason: dto.reason,
      managerPin: dto.managerPin,
    });
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER)
  @RequirePermissions(Permissions.TABLE_OPERATIONS)
  @Post('merge')
  mergeTables(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: MergeTablesDto) {
    const ctx = requireOutletContext(principal);
    return this.tableOperationsService.mergeTables({
      tenantId: ctx.tenantId,
      outletId: ctx.outletId,
      sourceTableIds: dto.sourceTableIds,
      targetTableId: dto.targetTableId,
      staffMembershipId: principal.membershipId ?? ctx.userId,
      staffUserId: ctx.userId,
      reason: dto.reason,
      managerPin: dto.managerPin,
    });
  }
}
