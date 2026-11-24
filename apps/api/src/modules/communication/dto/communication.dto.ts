import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  CommunicationChannel,
  CommunicationProviderType,
  CommunicationStatus,
  CommunicationType,
} from '@autonex/shared';

export class UpdateCommunicationConfigDto {
  @IsEnum(CommunicationProviderType)
  @IsOptional()
  provider?: CommunicationProviderType;

  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;

  @IsBoolean()
  @IsOptional()
  isSandbox?: boolean;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  whatsappProvider?: string;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  smsProvider?: string;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  emailProvider?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  apiKey?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  apiEndpoint?: string;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  senderNumber?: string;

  @IsObject()
  @IsOptional()
  templatesConfig?: Record<string, unknown>;

  @IsBoolean()
  @IsOptional()
  autoSendDigitalBill?: boolean;

  @IsBoolean()
  @IsOptional()
  autoSendOrderReady?: boolean;

  @IsBoolean()
  @IsOptional()
  autoSendFeedback?: boolean;
}

export class SendDirectMessageDto {
  @IsEnum(CommunicationChannel)
  @IsNotEmpty()
  channel: CommunicationChannel;

  @IsEnum(CommunicationType)
  @IsNotEmpty()
  type: CommunicationType;

  @IsString()
  @IsOptional()
  recipientPhone?: string;

  @IsString()
  @IsOptional()
  recipientEmail?: string;

  @IsString()
  @IsOptional()
  customMessage?: string;

  @IsObject()
  @IsOptional()
  variables?: Record<string, string | number>;
}

export class SendBillReceiptDto {
  @IsString()
  @IsNotEmpty()
  billId: string;

  @IsString()
  @IsNotEmpty()
  recipientPhone: string;

  @IsString()
  @IsOptional()
  recipientEmail?: string;
}

export class SendOrderReadyDto {
  @IsString()
  @IsNotEmpty()
  orderId: string;

  @IsString()
  @IsNotEmpty()
  recipientPhone: string;
}

export class CustomerConsentDto {
  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsBoolean()
  @IsOptional()
  whatsappOptIn?: boolean;

  @IsBoolean()
  @IsOptional()
  smsOptIn?: boolean;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  optInSource?: string;
}

export class QueryCommunicationLogsDto {
  @IsEnum(CommunicationChannel)
  @IsOptional()
  channel?: CommunicationChannel;

  @IsEnum(CommunicationType)
  @IsOptional()
  type?: CommunicationType;

  @IsEnum(CommunicationStatus)
  @IsOptional()
  status?: CommunicationStatus;

  @IsString()
  @IsOptional()
  phone?: string;
}
