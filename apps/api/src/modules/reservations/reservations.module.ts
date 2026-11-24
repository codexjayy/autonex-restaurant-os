import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { ReservationsController } from './reservations.controller';
import { WaitlistController } from './waitlist.controller';
import { ReservationsService } from './reservations.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [ReservationsController, WaitlistController],
  providers: [ReservationsService],
  exports: [ReservationsService],
})
export class ReservationsModule {}
