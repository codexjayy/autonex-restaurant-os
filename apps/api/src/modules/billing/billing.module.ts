import { Module } from '@nestjs/common';
import { TablesModule } from '../tables/tables.module';
import { CustomersModule } from '../customers/customers.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PublicBillingController } from './public-billing.controller';
import { ReceiptPdfService } from './receipt-pdf.service';
import { SplitBillService } from './split-bill.service';

@Module({
  imports: [TablesModule, CustomersModule],
  controllers: [BillingController, PublicBillingController],
  providers: [BillingService, ReceiptPdfService, SplitBillService],
  exports: [BillingService, ReceiptPdfService, SplitBillService],
})
export class BillingModule {}
