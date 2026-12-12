import {
  IsBooleanString,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { KitchenStation, KitchenStatus } from '@autonex/shared';

export class KdsOrdersQueryDto {
  @IsOptional()
  @IsISO8601()
  since?: string;

  @IsOptional()
  @IsBooleanString()
  includeServed?: string;

  @IsOptional()
  @IsEnum(KitchenStation)
  station?: KitchenStation;
}

export class UpdateKdsStatusDto {
  @IsEnum(KitchenStatus)
  status!: KitchenStatus;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class LogFoodWasteDto {
  @IsOptional()
  @IsUUID()
  menuItemId?: string;

  @IsOptional()
  @IsUUID()
  orderItemId?: string;

  @IsInt()
  @Min(1)
  @Max(10_000)
  quantity!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(250)
  reason!: string;

  @IsInt()
  @Min(0)
  @Max(100_000_000)
  wasteCostPaise!: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'managerPin must be 4 to 6 digits' })
  managerPin?: string;
}
