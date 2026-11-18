import { Module } from '@nestjs/common';
import { TablesModule } from '../tables/tables.module';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { PublicFeedbackController } from './public-feedback.controller';

@Module({
  imports: [TablesModule],
  controllers: [CustomersController, PublicFeedbackController],
  providers: [CustomersService, NotificationDispatcherService],
  exports: [CustomersService, NotificationDispatcherService],
})
export class CustomersModule {}
