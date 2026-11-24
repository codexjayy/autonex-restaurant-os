import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { CommunicationController } from './communication.controller';
import { CommunicationService } from './communication.service';
import { MockSandboxCommunicationAdapter } from './adapters/mock-sandbox.adapter';
import { WatiWhatsAppAdapter } from './adapters/wati-whatsapp.adapter';
import { TwilioCommunicationAdapter } from './adapters/twilio.adapter';
import { Msg91SmsAdapter } from './adapters/msg91-sms.adapter';
import { MetaCloudWhatsAppAdapter } from './adapters/meta-cloud.adapter';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [CommunicationController],
  providers: [
    CommunicationService,
    MockSandboxCommunicationAdapter,
    WatiWhatsAppAdapter,
    TwilioCommunicationAdapter,
    Msg91SmsAdapter,
    MetaCloudWhatsAppAdapter,
  ],
  exports: [CommunicationService],
})
export class CommunicationModule {}
