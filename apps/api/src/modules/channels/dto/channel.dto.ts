/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { OrderChannel } from '@autonex/shared';

export class UpdateChannelIntegrationDto {
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  isSandbox?: boolean;

  @IsOptional()
  @IsString()
  merchantId?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  webhookSecret?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5000) // max 50.00%
  commissionRateBps?: number;

  @IsOptional()
  @IsBoolean()
  autoAcceptOrders?: boolean;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  defaultPrepMinutes?: number;

  @IsOptional()
  metadataJson?: Record<string, any>;
}

export class AcceptChannelOrderDto {
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  prepTimeMinutes?: number;
}

export class RejectChannelOrderDto {
  @IsNotEmpty()
  @IsString()
  reason!: string;
}

export class UpdateRiderStatusDto {
  @IsNotEmpty()
  @IsString()
  riderName!: string;

  @IsNotEmpty()
  @IsString()
  riderPhone!: string;

  @IsNotEmpty()
  @IsString()
  status!: string; // 'ASSIGNED' | 'ARRIVED_AT_STORE' | 'DISPATCHED' | 'DELIVERED'
}

export class SimulateWebhookItemDto {
  @IsNotEmpty()
  @IsString()
  name!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsInt()
  @Min(0)
  pricePaise!: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class SimulateWebhookDto {
  @IsEnum(OrderChannel)
  channel!: OrderChannel;

  @IsOptional()
  @IsString()
  channelOrderId?: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  deliveryAddress?: string;

  @IsOptional()
  @IsString()
  orderType?: 'DELIVERY' | 'TAKEAWAY' | 'DINE_IN';

  @ValidateNested({ each: true })
  @Type(() => SimulateWebhookItemDto)
  items!: SimulateWebhookItemDto[];

  @IsOptional()
  @IsInt()
  packagingChargePaise?: number;

  @IsOptional()
  @IsInt()
  taxesPaise?: number;

  @IsOptional()
  @IsInt()
  deliveryChargePaise?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class DirectOnlineCheckoutItemDto {
  @IsNotEmpty()
  @IsString()
  menuItemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  selectedModifierOptionIds?: string[];
}

export class DirectOnlineCheckoutDto {
  @IsNotEmpty()
  @IsString()
  outletId!: string;

  @IsNotEmpty()
  @IsString()
  customerName!: string;

  @IsNotEmpty()
  @IsString()
  customerPhone!: string;

  @IsOptional()
  @IsString()
  deliveryAddress?: string;

  @IsOptional()
  @IsString()
  orderType?: 'DELIVERY' | 'TAKEAWAY';

  @ValidateNested({ each: true })
  @Type(() => DirectOnlineCheckoutItemDto)
  items!: DirectOnlineCheckoutItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;
}
