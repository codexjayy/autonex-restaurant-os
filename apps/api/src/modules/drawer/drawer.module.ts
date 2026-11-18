import { Module } from '@nestjs/common';
import { DrawerController } from './drawer.controller';
import { DrawerService } from './drawer.service';
import { ZReportPdfService } from './z-report-pdf.service';

@Module({
  controllers: [DrawerController],
  providers: [DrawerService, ZReportPdfService],
  exports: [DrawerService, ZReportPdfService],
})
export class DrawerModule {}
