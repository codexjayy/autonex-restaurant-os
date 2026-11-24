import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { RealtimeEventsModule } from '../../common/realtime/realtime-events.module';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';
import { ZomatoChannelAdapter } from './adapters/zomato.adapter';
import { SwiggyChannelAdapter } from './adapters/swiggy.adapter';
import { OndcChannelAdapter } from './adapters/ondc.adapter';
import { DirectOnlineAdapter } from './adapters/direct-online.adapter';

@Module({
  imports: [PrismaModule, RealtimeEventsModule],
  controllers: [ChannelsController],
  providers: [
    ChannelsService,
    ZomatoChannelAdapter,
    SwiggyChannelAdapter,
    OndcChannelAdapter,
    DirectOnlineAdapter,
  ],
  exports: [ChannelsService],
})
export class ChannelsModule {}
