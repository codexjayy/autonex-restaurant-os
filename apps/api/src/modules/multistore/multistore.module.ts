import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { CentralKitchenController } from './central-kitchen.controller';
import { CentralKitchenService } from './central-kitchen.service';
import { FranchiseController } from './franchise.controller';
import { FranchiseService } from './franchise.service';
import { MultistoreCatalogController } from './multistore-catalog.controller';
import { MultistoreCatalogService } from './multistore-catalog.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [CentralKitchenController, FranchiseController, MultistoreCatalogController],
  providers: [CentralKitchenService, FranchiseService, MultistoreCatalogService],
  exports: [CentralKitchenService, FranchiseService, MultistoreCatalogService],
})
export class MultistoreModule {}
