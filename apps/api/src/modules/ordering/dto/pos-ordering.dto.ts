import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { DeliveryStatus, OrderType, PaymentMethod } from '@autonex/shared';

const PHONE_REGEX = /^\+?[1-9]\d{9,14}$/;

export class CounterDeliveryItemDto {
  @IsUUID()
  menuItemId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  prepNotes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('4', { each: true })
  selectedModifierOptionIds?: string[];
}

export class InstantPaymentDto {
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  amountPaise!: number;
}

export class CreateCounterOrderDto {
  @IsOptional()
  @IsUUID()
  outletId?: string;

  @IsOptional()
  @IsIn([OrderType.COUNTER, OrderType.TAKEAWAY])
  orderType?: OrderType.COUNTER | OrderType.TAKEAWAY;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CounterDeliveryItemDto)
  items!: CounterDeliveryItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerName?: string;

  @IsOptional()
  @IsString()
  @Matches(PHONE_REGEX, { message: 'Enter a valid 10-15 digit phone number' })
  customerPhone?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InstantPaymentDto)
  instantPayment?: InstantPaymentDto;
}

export class CreateDirectDeliveryOrderDto {
  @IsOptional()
  @IsUUID()
  outletId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  customerName!: string;

  @IsString()
  @Matches(PHONE_REGEX, { message: 'Enter a valid 10-15 digit phone number' })
  customerPhone!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(400)
  deliveryAddress!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(500_000)
  deliveryChargePaise?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  riderName?: string;

  @IsOptional()
  @IsString()
  @Matches(PHONE_REGEX, { message: 'Enter a valid 10-15 digit rider phone number' })
  riderPhone?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CounterDeliveryItemDto)
  items!: CounterDeliveryItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}

export class UpdateDeliveryStatusDto {
  @IsEnum(DeliveryStatus)
  deliveryStatus!: DeliveryStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  riderName?: string;

  @IsOptional()
  @IsString()
  @Matches(PHONE_REGEX, { message: 'Enter a valid 10-15 digit rider phone number' })
  riderPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  deliveryNotes?: string;
}

export class HoldTicketDto {
  @IsOptional()
  @IsUUID()
  outletId?: string;

  @IsOptional()
  @IsEnum(OrderType)
  orderType?: OrderType;

  @IsOptional()
  @IsUUID()
  tableId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerName?: string;

  @IsOptional()
  @IsString()
  @Matches(PHONE_REGEX, { message: 'Enter a valid 10-15 digit phone number' })
  customerPhone?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  holdReason!: string;

  @IsObject()
  ticketSnapshot!: Record<string, unknown>;
}
