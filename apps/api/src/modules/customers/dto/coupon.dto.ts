import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import { CouponApplicableType, CouponDiscountType } from '@autonex/shared';

export class CreateCouponDto {
  @IsString()
  @Length(3, 30)
  code!: string;

  @IsString()
  @Length(2, 100)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsEnum(CouponDiscountType)
  discountType!: CouponDiscountType;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  discountValue!: number; // paise if FLAT_AMOUNT, bps if PERCENTAGE (e.g. 1000 = 10%)

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minBillAmountPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxDiscountPaise?: number;

  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @IsDateString()
  validUntil!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimitTotal?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimitPerCustomer?: number;

  @IsOptional()
  @IsUUID()
  targetCustomerId?: string;

  @IsOptional()
  @IsEnum(CouponApplicableType)
  applicableType?: CouponApplicableType;

  @IsOptional()
  @IsUUID()
  outletId?: string;
}

export class UpdateCouponDto {
  @IsOptional()
  @IsString()
  @Length(2, 100)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimitTotal?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimitPerCustomer?: number;
}

export class ValidateCouponDto {
  @IsString()
  code!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  subtotalPaise!: number;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  outletId?: string;
}

