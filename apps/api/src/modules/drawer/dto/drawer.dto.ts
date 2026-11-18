import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class OpenDrawerDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  openingFloatPaise!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export enum ManualCashMovementType {
  ADDITION = 'ADDITION',
  EXPENSE = 'EXPENSE',
  VENDOR_PAYOUT = 'VENDOR_PAYOUT',
  WITHDRAWAL = 'WITHDRAWAL',
}

export class RecordCashMovementDto {
  @IsEnum(ManualCashMovementType, {
    message: 'Movement type must be one of: ADDITION, EXPENSE, VENDOR_PAYOUT, WITHDRAWAL',
  })
  movementType!: ManualCashMovementType;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Amount in paise must be at least 1' })
  amountPaise!: number;

  @IsString()
  @MaxLength(250)
  reason!: string;
}

export class CloseDrawerDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  closingActualPaise!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ListZReportsQueryDto {
  @IsOptional()
  @IsString()
  businessDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}

export class ListDrawerSessionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}
