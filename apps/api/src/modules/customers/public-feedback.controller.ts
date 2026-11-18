import { Body, Controller, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { TablesService } from '../tables/tables.service';
import { CustomersService } from './customers.service';
import { CreateFeedbackDto } from './dto/feedback.dto';

@Public()
@Controller('public/qr')
export class PublicFeedbackController {
  constructor(
    private readonly customersService: CustomersService,
    private readonly tablesService: TablesService,
  ) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':token/feedback')
  async submitPublicFeedback(
    @Param('token') rawToken: string,
    @Body() dto: CreateFeedbackDto,
  ) {
    const resolved = await this.tablesService.verifyQrTokenAndGetTable(rawToken);
    return this.customersService.submitFeedback(
      resolved.tenant_id,
      resolved.outlet_id,
      dto,
    );
  }
}

