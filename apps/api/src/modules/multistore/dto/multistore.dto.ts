import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  FranchiseModel,
  FranchiseSettlementStatus,
  IndentStatus,
  OutletType,
  ProductionBatchStatus,
} from '@autonex/shared';

// ============================================================================
// CENTRAL KITCHEN INDENTS
// ============================================================================

export class IndentItemInputDto {
  @IsUUID()
  inventoryItemId!: string;

  @IsNumber()
  @Min(0.001)
  requestedQuantity!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  unitCostPaise?: number;
}

export class CreateIndentDto {
  @IsUUID()
  requestingOutletId!: string;

  @IsUUID()
  centralKitchenOutletId!: string;

  @IsDateString()
  requestedDeliveryDate!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IndentItemInputDto)
  items!: IndentItemInputDto[];
}

export class UpdateIndentItemQuantityDto {
  @IsUUID()
  itemId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  approvedQuantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  dispatchedQuantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  receivedQuantity?: number;

  @IsOptional()
  @IsString()
  discrepancyReason?: string;
}

export class UpdateIndentStatusDto {
  @IsEnum(IndentStatus)
  status!: IndentStatus;

  @IsOptional()
  @IsString()
  dispatchNotes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateIndentItemQuantityDto)
  itemUpdates?: UpdateIndentItemQuantityDto[];
}

export class QueryIndentsDto {
  @IsOptional()
  @IsUUID()
  requestingOutletId?: string;

  @IsOptional()
  @IsUUID()
  centralKitchenOutletId?: string;

  @IsOptional()
  @IsEnum(IndentStatus)
  status?: IndentStatus;
}

// ============================================================================
// COMMISSARY PRODUCTION BATCHES
// ============================================================================

export class CreateProductionBatchDto {
  @IsUUID()
  outletId!: string; // Central Kitchen outlet

  @IsOptional()
  @IsUUID()
  recipeId?: string;

  @IsUUID()
  producedInventoryItemId!: string;

  @IsNumber()
  @Min(0.001)
  targetQuantity!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalCostPaise?: number;
}

export class UpdateProductionBatchDto {
  @IsOptional()
  @IsEnum(ProductionBatchStatus)
  status?: ProductionBatchStatus;

  @IsOptional()
  @IsNumber()
  @Min(0)
  actualYield?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalCostPaise?: number;

  @IsOptional()
  @IsString()
  qcNotes?: string;
}

// ============================================================================
// OUTLET MENU OVERRIDES & MULTI-STORE CATALOG
// ============================================================================

export class UpsertMenuOverrideDto {
  @IsUUID()
  outletId!: string;

  @IsUUID()
  menuItemId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  pricePaise?: number;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
}

export class BatchPublishMenuDto {
  @IsUUID()
  sourceOutletId!: string;

  @IsArray()
  @IsUUID('4', { each: true })
  targetOutletIds!: string[];

  @IsOptional()
  @IsBoolean()
  overwriteExistingPrices?: boolean;
}

// ============================================================================
// FRANCHISE SETTLEMENTS & ROYALTIES
// ============================================================================

export class UpdateOutletFranchiseConfigDto {
  @IsEnum(OutletType)
  outletType!: OutletType;

  @IsEnum(FranchiseModel)
  franchiseModel!: FranchiseModel;

  @IsInt()
  @Min(0)
  @Max(10000)
  royaltyFeeBps!: number;

  @IsInt()
  @Min(0)
  @Max(10000)
  marketingFeeBps!: number;

  @IsOptional()
  @IsString()
  franchiseeName?: string;

  @IsOptional()
  @IsString()
  franchiseePhone?: string;

  @IsOptional()
  @IsString()
  franchiseeEmail?: string;
}

export class GenerateFranchiseSettlementDto {
  @IsUUID()
  outletId!: string;

  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  techFeePaise?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class RecordFranchisePaymentDto {
  @IsInt()
  @Min(1)
  amountPaidPaise!: number;

  @IsOptional()
  @IsString()
  paymentReference?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class QueryFranchiseSettlementDto {
  @IsOptional()
  @IsUUID()
  outletId?: string;

  @IsOptional()
  @IsEnum(FranchiseSettlementStatus)
  status?: FranchiseSettlementStatus;
}
