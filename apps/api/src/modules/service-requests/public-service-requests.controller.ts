import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { ServiceRequestsService } from './service-requests.service';
import { CreateServiceRequestDto } from './dto/service-request.dto';

@Public()
@Controller('public/qr')
export class PublicServiceRequestsController {
  constructor(private readonly serviceRequestsService: ServiceRequestsService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':token/service-requests')
  createRequest(
    @Param('token') rawToken: string,
    @Headers('x-guest-token') guestToken: string | undefined,
    @Body() dto: CreateServiceRequestDto,
  ) {
    return this.serviceRequestsService.createPublicRequest(rawToken, dto, guestToken);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get(':token/service-requests')
  getTableRequests(@Param('token') rawToken: string) {
    return this.serviceRequestsService.getPublicTableRequests(rawToken);
  }
}

