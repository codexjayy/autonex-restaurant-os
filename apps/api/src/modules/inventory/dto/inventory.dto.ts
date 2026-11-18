import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { InventoryUnit } from '@autonex/shared';

export class CreateInventoryCategoryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateInventoryCategoryDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class CreateInventoryItemDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  barcode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsEnum(InventoryUnit)
  unit!: InventoryUnit;

  @IsOptional()
  @IsEnum(InventoryUnit)
  storageUnit?: InventoryUnit;

  @IsOptional()
  @IsNumber()
  @Min(0.0001)
  @Max(100000)
  conversionFactor?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  defaultCostPaise?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minStockLevel?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  reorderQuantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  initialStock?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateInventoryItemDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsUUID('4')
  categoryId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  barcode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsOptional()
  @IsEnum(InventoryUnit)
  unit?: InventoryUnit;

  @IsOptional()
  @IsEnum(InventoryUnit)
  storageUnit?: InventoryUnit | null;

  @IsOptional()
  @IsNumber()
  @Min(0.0001)
  @Max(100000)
  conversionFactor?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  defaultCostPaise?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minStockLevel?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  reorderQuantity?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ReceiveStockDto {
  @IsUUID('4')
  inventoryItemId!: string;

  @IsNumber()
  @Min(0.001)
  quantity!: number;

  @IsEnum(InventoryUnit)
  unit!: InventoryUnit;

  @IsInt()
  @Min(0)
  totalCostPaise!: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  batchNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class AdjustStockDto {
  @IsUUID('4')
  inventoryItemId!: string;

  @IsNumber()
  @Min(0)
  newPhysicalQuantity!: number;

  @IsEnum(InventoryUnit)
  unit!: InventoryUnit;

  @IsString()
  @MinLength(3)
  @MaxLength(255)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string;
}

export class RecordWastageDto {
  @IsUUID('4')
  inventoryItemId!: string;

  @IsNumber()
  @Min(0.001)
  wasteQuantity!: number;

  @IsEnum(InventoryUnit)
  unit!: InventoryUnit;

  @IsString()
  @MinLength(3)
  @MaxLength(255)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string;
}

export class StockTransferItemInputDto {
  @IsUUID('4')
  inventoryItemId!: string;

  @IsNumber()
  @Min(0.001)
  quantity!: number;

  @IsEnum(InventoryUnit)
  unit!: InventoryUnit;
}

export class CreateStockTransferDto {
  @IsUUID('4')
  targetOutletId!: string;

  @ValidateNested({ each: true })
  @Type(() => StockTransferItemInputDto)
  items!: StockTransferItemInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string;
}

export class CompleteStockTransferDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string;
}

export class InventoryQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @IsOptional()
  @IsString()
  filter?: 'all' | 'low_stock' | 'out_of_stock';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  @Type(() => Number)
  limit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  offset?: number;
}

