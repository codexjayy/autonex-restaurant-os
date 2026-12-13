import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  SubscriptionBillingCycle,
  SubscriptionInvoiceStatus,
  SubscriptionPaymentMethod,
  SubscriptionPaymentSubmissionStatus,
} from '@autonex/shared';

export class SubmitUpiPaymentProofDto {
  @IsString()
  @MinLength(6)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'UTR / UPI reference must be 6-64 alphanumeric characters (hyphens allowed).',
  })
  utrReference!: string;

  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(100_000_000)
  submittedAmountPaise!: number;

  @IsDateString()
  paidAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  upiApp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  payerName?: string;
}

export class UpdatePlatformPaymentConfigDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/, {
    message: 'UPI ID must be a valid VPA (e.g. merchant@oksbi).',
  })
  upiId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  upiMerchantName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  upiPaymentInstructions?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  supportEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  supportPhone?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(SubscriptionPaymentMethod, { each: true })
  supportedPaymentMethods?: SubscriptionPaymentMethod[];

  @IsOptional()
  @IsBoolean()
  razorpaySubscriptionsEnabled?: boolean;
}

export class ListPaymentSubmissionsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(30)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class ApprovePaymentSubmissionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNotes?: string;
}

export class RejectPaymentSubmissionDto {
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNotes?: string;
}

export class MarkSubmissionUnderReviewDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  infoRequestMessage?: string;
}

export class AdminRevenueQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  planId?: string;

  @IsOptional()
  @IsEnum(SubscriptionBillingCycle)
  billingCycle?: SubscriptionBillingCycle;

  @IsOptional()
  @IsEnum(SubscriptionPaymentMethod)
  paymentMethod?: SubscriptionPaymentMethod;

  @IsOptional()
  @IsEnum(SubscriptionInvoiceStatus)
  status?: SubscriptionInvoiceStatus;
}

export type PaymentSubmissionStatusFilter = SubscriptionPaymentSubmissionStatus | 'ALL';
