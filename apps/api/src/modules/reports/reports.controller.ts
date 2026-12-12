import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ReportsService } from './reports.service';
import { ReportQueryDto } from './dto/reports.dto';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.REPORTS_READ)
  @Get('overview')
  getOwnerOverview(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.getOwnerOverview(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.REPORTS_READ)
  @Get('sales')
  getSalesReport(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ReportQueryDto) {
    return this.reportsService.getSalesReport(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.REPORTS_READ)
  @Get('items')
  getItemPerformanceReport(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.getItemPerformanceReport(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.REPORTS_READ)
  @Get('hourly')
  getHourlyReport(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.getHourlyReport(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.REPORTS_READ)
  @Get('tax')
  getGstTaxReport(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.getGstTaxReport(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.REPORTS_READ)
  @Get('discounts-refunds')
  getDiscountsRefundsReport(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.getDiscountsRefundsReport(principal, query);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER)
  @RequirePermissions(Permissions.REPORTS_EXPORT)
  @Get('export')
  async exportReport(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ReportQueryDto,
    @Res() res: Response,
  ) {
    const result = await this.reportsService.exportReport(principal, query);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.buffer);
  }
}
