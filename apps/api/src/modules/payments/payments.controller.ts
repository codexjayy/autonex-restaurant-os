import { Body, Controller, Headers, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Permissions } from '@autonex/permissions';
import { StaffRole } from '@autonex/shared';
import { AllowDuringLockOrSettlement } from '../../common/decorators/allow-during-lock.decorator';
import {
  AuthenticatedPrincipal,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateRefundDto, RecordManualPaymentDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@AllowDuringLockOrSettlement()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.PAYMENT_MANAGE)
  @Post('bills/:billId/manual')
  recordManualPayment(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('billId', ParseUUIDPipe) billId: string,
    @Body() dto: RecordManualPaymentDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.paymentsService.recordManualPayment(principal, billId, dto, idempotencyKey);
  }

  @Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER)
  @RequirePermissions(Permissions.PAYMENT_MANAGE)
  @Post('bills/:billId/refunds')
  issueRefund(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('billId', ParseUUIDPipe) billId: string,
    @Body() dto: CreateRefundDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.paymentsService.issueRefund(principal, billId, dto, idempotencyKey);
  }
}
