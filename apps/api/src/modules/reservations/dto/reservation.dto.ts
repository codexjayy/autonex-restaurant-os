import {
  IsDateString,
  IsEmail,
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
import { ReservationSource, ReservationStatus, WaitlistStatus } from '@autonex/shared';

export class CreateReservationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  guestName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  guestPhone!: string;

  @IsEmail()
  @IsOptional()
  guestEmail?: string;

  @IsInt()
  @Min(1)
  @Max(50)
  partySize!: number;

  @IsDateString()
  @IsNotEmpty()
  reservationDate!: string; // YYYY-MM-DD

  @IsString()
  @IsNotEmpty()
  startTime!: string; // ISO 8601 string or HH:mm

  @IsString()
  @IsOptional()
  endTime?: string;

  @IsUUID()
  @IsOptional()
  tableId?: string;

  @IsEnum(ReservationSource)
  @IsOptional()
  source?: ReservationSource;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  specialRequests?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  internalNotes?: string;
}

export class UpdateReservationDto {
  @IsString()
  @IsOptional()
  @MaxLength(100)
  guestName?: string;

  @IsString()
  @IsOptional()
  @MaxLength(30)
  guestPhone?: string;

  @IsEmail()
  @IsOptional()
  guestEmail?: string;

  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  partySize?: number;

  @IsUUID()
  @IsOptional()
  tableId?: string;

  @IsDateString()
  @IsOptional()
  reservationDate?: string;

  @IsString()
  @IsOptional()
  startTime?: string;

  @IsString()
  @IsOptional()
  endTime?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  specialRequests?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  internalNotes?: string;
}

export class TransitionReservationStatusDto {
  @IsEnum(ReservationStatus)
  status!: ReservationStatus;

  @IsString()
  @IsOptional()
  @MaxLength(300)
  reason?: string;

  @IsUUID()
  @IsOptional()
  tableId?: string;
}

export class QueryReservationsDto {
  @IsUUID()
  @IsOptional()
  outletId?: string;

  @IsDateString()
  @IsOptional()
  date?: string;

  @IsEnum(ReservationStatus)
  @IsOptional()
  status?: ReservationStatus;

  @IsString()
  @IsOptional()
  search?: string;
}

export class CreateWaitlistDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  guestName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  guestPhone!: string;

  @IsInt()
  @Min(1)
  @Max(50)
  partySize!: number;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  preferredSection?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  specialRequests?: string;
}

export class TransitionWaitlistStatusDto {
  @IsEnum(WaitlistStatus)
  status!: WaitlistStatus;

  @IsUUID()
  @IsOptional()
  tableId?: string;
}

export class QueryWaitlistDto {
  @IsUUID()
  @IsOptional()
  outletId?: string;

  @IsEnum(WaitlistStatus)
  @IsOptional()
  status?: WaitlistStatus;
}
