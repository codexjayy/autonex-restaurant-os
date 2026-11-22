import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FoodWasteService } from './food-waste.service';
import { KitchenController } from './kitchen.controller';
import { KitchenGateway } from './kitchen.gateway';
import { KitchenService } from './kitchen.service';
import { OutboxRelayService } from './outbox-relay.service';

@Module({
  imports: [AuthModule],
  controllers: [KitchenController],
  providers: [KitchenService, KitchenGateway, OutboxRelayService, FoodWasteService],
  exports: [KitchenService, KitchenGateway, OutboxRelayService, FoodWasteService],
})
export class KitchenModule {}
