import { Module } from '@nestjs/common';
import { ServiceRequestsService } from './service-requests.service';
import { ServiceRequestsController } from './service-requests.controller';
import { PublicServiceRequestsController } from './public-service-requests.controller';
import { TablesModule } from '../tables/tables.module';
import { KitchenModule } from '../kitchen/kitchen.module';

@Module({
  imports: [TablesModule, KitchenModule],
  controllers: [ServiceRequestsController, PublicServiceRequestsController],
  providers: [ServiceRequestsService],
  exports: [ServiceRequestsService],
})
export class ServiceRequestsModule {}

