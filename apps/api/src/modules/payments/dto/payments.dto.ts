import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, MaxLength, Min } from 'class-validator';
import { PaymentMethod } from '@autonex/shared';

export const MANUAL_PAYMENT_METHODS = [
  PaymentMethod.CASH,
  PaymentMethod.UPI_MANUAL,
  PaymentMethod.CARD,
] as const;

export type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHODS)[number];

export class RecordManualPaymentDto {
  @IsIn(MANUAL_PAYMENT_METHODS)
  method!: ManualPaymentMethod;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPaise?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  receiptRef?: string;
}

export class CreateRefundDto {
  @IsUUID()
  paymentAttemptId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPaise?: number;

  @IsString()
  @Length(3, 200)
  reason!: string;

  @IsOptional()
  @IsString()
  @Length(4, 12)
  managerPin?: string;
}
