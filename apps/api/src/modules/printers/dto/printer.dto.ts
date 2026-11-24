import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaperWidth, PrinterConnectionType, PrinterStation } from '@prisma/client';

export class CreatePrinterDto {
  @IsUUID()
  @IsNotEmpty()
  outletId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsEnum(PrinterConnectionType)
  @IsOptional()
  connectionType?: PrinterConnectionType;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  ipAddress?: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  @IsOptional()
  port?: number;

  @IsEnum(PaperWidth)
  @IsOptional()
  paperWidth?: PaperWidth;

  @IsEnum(PrinterStation)
  @IsOptional()
  station?: PrinterStation;

  @IsBoolean()
  @IsOptional()
  isDefaultReceipt?: boolean;

  @IsBoolean()
  @IsOptional()
  isDefaultKot?: boolean;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsOptional()
  metadataJson?: Record<string, unknown>;
}

export class UpdatePrinterDto {
  @IsString()
  @IsOptional()
  @MaxLength(80)
  name?: string;

  @IsEnum(PrinterConnectionType)
  @IsOptional()
  connectionType?: PrinterConnectionType;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  ipAddress?: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  @IsOptional()
  port?: number;

  @IsEnum(PaperWidth)
  @IsOptional()
  paperWidth?: PaperWidth;

  @IsEnum(PrinterStation)
  @IsOptional()
  station?: PrinterStation;

  @IsBoolean()
  @IsOptional()
  isDefaultReceipt?: boolean;

  @IsBoolean()
  @IsOptional()
  isDefaultKot?: boolean;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsOptional()
  metadataJson?: Record<string, unknown>;
}

export class KickCashDrawerDto {
  @IsUUID()
  @IsNotEmpty()
  outletId!: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  reason?: string;
}

export class ListPrintersQueryDto {
  @IsUUID()
  @IsNotEmpty()
  outletId!: string;
}
