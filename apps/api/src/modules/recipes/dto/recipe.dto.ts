import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { InventoryUnit } from '@autonex/shared';

export class RecipeItemInputDto {
  @IsOptional()
  @IsUUID()
  inventoryItemId?: string;

  @IsOptional()
  @IsUUID()
  subRecipeId?: string;

  @IsNumber()
  @Min(0.0001, { message: 'Quantity must be greater than zero' })
  quantity!: number;

  @IsEnum(InventoryUnit, { message: 'Valid inventory unit is required' })
  unit!: InventoryUnit;

  @IsOptional()
  @IsNumber()
  @Min(0)
  wastePercentage?: number;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class CreateRecipeDto {
  @IsOptional()
  @IsUUID()
  menuItemId?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  servingSize?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.1, { message: 'Yield servings must be at least 0.1' })
  yieldServings?: number;

  @IsOptional()
  @IsString()
  prepInstructions?: string;

  @IsOptional()
  @IsBoolean()
  isSubRecipe?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeItemInputDto)
  items!: RecipeItemInputDto[];
}

export class UpdateRecipeDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  servingSize?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.1, { message: 'Yield servings must be at least 0.1' })
  yieldServings?: number;

  @IsOptional()
  @IsString()
  prepInstructions?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  changeReason?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeItemInputDto)
  items?: RecipeItemInputDto[];
}

export class RecipeQueryDto {
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isSubRecipe?: boolean;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isActive?: boolean;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  filter?: string; // 'all' | 'low_margin' | 'high_cost'

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  limit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  offset?: number;
}

export class DeductOrderStockDto {
  @IsUUID()
  orderId!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReverseOrderStockDto {
  @IsUUID()
  orderId!: string;

  @IsString()
  reason!: string;
}

