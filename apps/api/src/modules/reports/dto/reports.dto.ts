import { IsEnum, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { ReportDatePreset } from '@autonex/types';

export class ReportQueryDto {
  @IsOptional()
  @IsEnum(['today', 'yesterday', 'last_7_days', 'this_month', 'custom'], {
    message: 'preset must be one of: today, yesterday, last_7_days, this_month, custom',
  })
  preset?: ReportDatePreset;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be in YYYY-MM-DD format' })
  from?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be in YYYY-MM-DD format' })
  to?: string;

  @IsOptional()
  @IsUUID('4')
  outletId?: string;

  @IsOptional()
  @IsEnum(['csv', 'pdf', 'excel'])
  format?: 'csv' | 'pdf' | 'excel';
}

