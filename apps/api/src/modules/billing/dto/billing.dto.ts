import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BillStatus } from '@autonex/shared';

export class GenerateBillDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  discountPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  discountPercentBps?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  discountReason?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  redeemLoyaltyPoints?: number;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  refresh?: boolean;

  @IsOptional()
  @IsString()
  @Length(4, 12)
  managerPin?: string;
}

export class ApplyDiscountDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  discountPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  discountPercentBps?: number;

  @IsString()
  @Length(3, 200)
  reason!: string;

  @IsOptional()
  @IsString()
  @Length(4, 12)
  managerPin?: string;
}

export class VoidBillDto {
  @IsString()
  @Length(3, 200)
  reason!: string;

  @IsOptional()
  @IsString()
  @Length(4, 12)
  managerPin?: string;
}

export class EqualSplitBillDto {
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(20)
  splitCount!: number;
}

export class ItemSplitAssignmentInputDto {
  @IsUUID()
  orderItemId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(19)
  billIndex!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class ItemSplitBillDto {
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(20)
  splitCount!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ItemSplitAssignmentInputDto)
  assignments!: ItemSplitAssignmentInputDto[];
}

export class ListBillsQueryDto {
  @IsOptional()
  @IsEnum(BillStatus)
  status?: BillStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
