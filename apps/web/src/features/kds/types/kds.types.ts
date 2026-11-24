import {
  KitchenStation,
  KitchenStatus,
  OrderType,
  DietaryType,
  OrderChannel,
  ChannelOrderStatus,
} from '@autonex/shared';

export interface KdsTicketItem {
  id: string;
  name: string;
  quantity: number;
  dietaryType: DietaryType | 'VEG' | 'NON_VEG' | 'EGG';
  status: KitchenStatus;
  cookingInstructions?: string;
  station?: KitchenStation | string;
}

export interface KdsTicket {
  id: string;
  kotNumber: string;
  orderType: OrderType;
  tableNumber?: string;
  tokenNumber?: number;
  formattedToken?: string;
  status: KitchenStatus;
  channel?: OrderChannel;
  channelOrderId?: string;
  channelOrderStatus?: ChannelOrderStatus;
  prepTimeMinutes?: number;
  isExpedited?: boolean;
  createdAt: string;
  elapsedMinutes: number;
  items: KdsTicketItem[];
}

export type KdsAgingLevel = 'NORMAL' | 'WARNING' | 'CRITICAL';
