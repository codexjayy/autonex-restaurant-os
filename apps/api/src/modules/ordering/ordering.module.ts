import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TablesModule } from '../tables/tables.module';
import { CounterTakeawayService } from './counter-takeaway.service';
import { DailyTokenService } from './daily-token.service';
import { DirectDeliveryService } from './direct-delivery.service';
import { HoldRecallService } from './hold-recall.service';
import { OrderingController } from './ordering.controller';
import { OrderingService } from './ordering.service';
import { PublicOrderingController } from './public-ordering.controller';

@Module({
  imports: [TablesModule, AuthModule],
  controllers: [OrderingController, PublicOrderingController],
  providers: [
    OrderingService,
    DailyTokenService,
    CounterTakeawayService,
    DirectDeliveryService,
    HoldRecallService,
  ],
  exports: [
    OrderingService,
    DailyTokenService,
    CounterTakeawayService,
    DirectDeliveryService,
    HoldRecallService,
  ],
})
export class OrderingModule {}
