import { TableStatus } from '@autonex/shared';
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
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateTableDto {
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  tableNumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  floorSection?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  capacity?: number;

  @IsOptional()
  @IsEnum(TableStatus)
  status?: TableStatus;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTableDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  tableNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  floorSection?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  capacity?: number;

  @IsOptional()
  @IsEnum(TableStatus)
  status?: TableStatus;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsUUID()
  assignedWaiterId?: string | null;
}

export class AssignWaiterDto {
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsUUID()
  waiterMembershipId?: string | null;
}

export class TransferTableDto {
  @IsUUID()
  fromTableId!: string;

  @IsUUID()
  toTableId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/)
  managerPin?: string;
}

export class MergeTablesDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  sourceTableIds!: string[];

  @IsUUID()
  targetTableId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/)
  managerPin?: string;
}
