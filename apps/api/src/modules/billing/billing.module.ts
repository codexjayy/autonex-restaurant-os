import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TablesModule } from '../tables/tables.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PublicBillingController } from './public-billing.controller';
import { ReceiptPdfService } from './receipt-pdf.service';
import { SplitBillService } from './split-bill.service';

@Module({
  imports: [AuthModule, TablesModule],
  controllers: [BillingController, PublicBillingController],
  providers: [BillingService, ReceiptPdfService, SplitBillService],
  exports: [BillingService, ReceiptPdfService, SplitBillService],
})
export class BillingModule {}
