import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ServiceRequestStatus, ServiceRequestType } from '@autonex/shared';

export class CreateServiceRequestDto {
  @IsEnum(ServiceRequestType, {
    message: `type must be one of: ${Object.values(ServiceRequestType).join(', ')}`,
  })
  type!: ServiceRequestType;

  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'customMessage cannot exceed 255 characters' })
  customMessage?: string;
}

export class UpdateServiceRequestStatusDto {
  @IsEnum(ServiceRequestStatus, {
    message: `status must be one of: ${Object.values(ServiceRequestStatus).join(', ')}`,
  })
  status!: ServiceRequestStatus;
}

export class QueryServiceRequestsDto {
  @IsOptional()
  @IsEnum(ServiceRequestStatus)
  status?: ServiceRequestStatus;

  @IsOptional()
  @IsUUID()
  tableId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}

