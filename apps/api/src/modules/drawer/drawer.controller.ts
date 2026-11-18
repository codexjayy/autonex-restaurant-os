import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { StaffRole } from '@autonex/shared';
import type { Response } from 'express';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { DrawerService } from './drawer.service';
import {
  CloseDrawerDto,
  ListDrawerSessionsQueryDto,
  ListZReportsQueryDto,
  OpenDrawerDto,
  RecordCashMovementDto,
} from './dto/drawer.dto';

@AllowDuringLockOrSettlement()
@Controller('drawer')
export class DrawerController {
  constructor(private readonly drawerService: DrawerService) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Get('current')
  getCurrentSession(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.drawerService.getCurrentSession(principal);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Post('open')
  openSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: OpenDrawerDto,
  ) {
    return this.drawerService.openSession(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Post('movement')
  recordMovement(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: RecordCashMovementDto,
  ) {
    return this.drawerService.recordMovement(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Post('close')
  closeSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CloseDrawerDto,
  ) {
    return this.drawerService.closeSession(principal, dto);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Get('sessions')
  listSessions(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListDrawerSessionsQueryDto,
  ) {
    return this.drawerService.listSessions(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Get('z-reports')
  listZReports(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListZReportsQueryDto,
  ) {
    return this.drawerService.listZReports(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Get('z-reports/:id')
  getZReport(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drawerService.getZReport(principal, id);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @Get('z-reports/:id/pdf')
  async getZReportPdf(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.drawerService.getZReportPdfBuffer(principal, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="z-report-${id.slice(0, 8)}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.end(pdfBuffer);
  }
}

