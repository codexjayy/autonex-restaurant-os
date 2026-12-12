import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PublicQrController } from './public-qr.controller';
import { QrPdfService } from './qr-pdf.service';
import { TableOperationsService } from './table-operations.service';
import { TablesController } from './tables.controller';
import { TablesService } from './tables.service';

@Module({
  imports: [forwardRef(() => AuthModule)],
  controllers: [TablesController, PublicQrController],
  providers: [TablesService, QrPdfService, TableOperationsService],
  exports: [TablesService, QrPdfService, TableOperationsService],
})
export class TablesModule {}
