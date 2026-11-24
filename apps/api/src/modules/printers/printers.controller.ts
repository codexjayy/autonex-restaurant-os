import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreatePrinterDto,
  KickCashDrawerDto,
  ListPrintersQueryDto,
  UpdatePrinterDto,
} from './dto/printer.dto';
import { PrintersService } from './printers.service';

@AllowDuringLockOrSettlement()
@Controller('printers')
export class PrintersController {
  constructor(private readonly printersService: PrintersService) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.PRINTER_READ)
  @Get()
  listPrinters(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListPrintersQueryDto,
  ) {
    return this.printersService.listPrinters(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.PRINTER_READ)
  @Get(':id')
  getPrinter(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.printersService.getPrinter(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.PRINTER_MANAGE)
  @Post()
  createPrinter(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: CreatePrinterDto) {
    return this.printersService.createPrinter(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.PRINTER_MANAGE)
  @Patch(':id')
  updatePrinter(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePrinterDto,
  ) {
    return this.printersService.updatePrinter(principal, id, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.PRINTER_MANAGE)
  @Delete(':id')
  deletePrinter(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.printersService.deletePrinter(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.PRINTER_READ)
  @Post(':id/test-print')
  generateTestPrint(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.printersService.generateTestPrint(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.DRAWER_KICK)
  @Post('kick-drawer')
  kickCashDrawer(@CurrentUser() principal: AuthenticatedPrincipal, @Body() dto: KickCashDrawerDto) {
    return this.printersService.kickCashDrawer(principal, dto);
  }
}
