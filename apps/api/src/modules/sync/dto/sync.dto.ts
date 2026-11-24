import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { OfflineMutationType } from '@autonex/shared';

export class BootstrapQueryDto {
  @IsUUID()
  @IsNotEmpty()
  outletId!: string;
}

export class SyncMutationItemDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsEnum(OfflineMutationType)
  @IsNotEmpty()
  type!: OfflineMutationType;

  @IsObject()
  @IsNotEmpty()
  payload!: Record<string, unknown>;

  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;

  @IsString()
  @IsNotEmpty()
  clientTimestamp!: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  retryCount?: number;
}

export class SyncBatchDto {
  @IsUUID()
  @IsNotEmpty()
  outletId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncMutationItemDto)
  mutations!: SyncMutationItemDto[];
}
