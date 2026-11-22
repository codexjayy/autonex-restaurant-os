import { OrderType } from '@autonex/shared';

export interface PosModifier {
  id: string;
  name: string;
  pricePaise: number;
}

export interface PosCartItem {
  cartItemId: string; // unique client id
  menuItemId: string;
  variantId?: string;
  name: string;
  variantName?: string;
  pricePaise: number;
  quantity: number;
  dietaryType: 'VEG' | 'NON_VEG' | 'EGG';
  modifiers: PosModifier[];
  cookingInstructions?: string;
  course?: 'STARTERS' | 'MAINS' | 'DESSERTS' | 'BEVERAGES';
}

export interface PosOrderState {
  orderType: OrderType;
  tableId?: string;
  tableNumber?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryChargePaise: number;
  items: PosCartItem[];
  discountPercent: number;
  discountPaise: number;
  notes?: string;
  selectedCategoryId?: string;
  searchQuery: string;
  dietaryFilter: 'ALL' | 'VEG' | 'NON_VEG' | 'EGG';
  activeModifierItem: PosCartItem | null;
  isNumpadOpen: boolean;
  numpadTarget: 'QUANTITY' | 'DISCOUNT' | 'TENDER' | null;
  numpadItemIndex?: number;
  tenderCashPaise: number;
  paymentMethod: 'CASH' | 'UPI' | 'CARD';
  isTenderModalOpen: boolean;
  isHeld: boolean;
  lastCompletedOrder?: PosCartItem[];
}

export type PosOrderAction =
  | { type: 'SET_ORDER_TYPE'; payload: OrderType }
  | { type: 'SET_TABLE'; payload: { tableId?: string; tableNumber?: string } }
  | { type: 'SET_CUSTOMER_INFO'; payload: { name?: string; phone?: string; address?: string } }
  | { type: 'SET_DELIVERY_CHARGE'; payload: number }
  | { type: 'SELECT_CATEGORY'; payload: string | undefined }
  | { type: 'SET_SEARCH_QUERY'; payload: string }
  | { type: 'SET_DIETARY_FILTER'; payload: 'ALL' | 'VEG' | 'NON_VEG' | 'EGG' }
  | { type: 'ADD_ITEM'; payload: Omit<PosCartItem, 'cartItemId'> }
  | { type: 'UPDATE_QUANTITY'; payload: { cartItemId: string; delta: number } }
  | { type: 'SET_QUANTITY'; payload: { cartItemId: string; quantity: number } }
  | { type: 'REMOVE_ITEM'; payload: string }
  | { type: 'OPEN_MODIFIERS'; payload: PosCartItem }
  | { type: 'CLOSE_MODIFIERS' }
  | {
      type: 'UPDATE_ITEM_MODIFIERS';
      payload: { cartItemId: string; modifiers: PosModifier[]; instructions?: string };
    }
  | { type: 'SET_DISCOUNT_PERCENT'; payload: number }
  | { type: 'SET_DISCOUNT_PAISE'; payload: number }
  | { type: 'SET_NOTES'; payload: string }
  | {
      type: 'OPEN_NUMPAD';
      payload: { target: 'QUANTITY' | 'DISCOUNT' | 'TENDER'; itemIndex?: number };
    }
  | { type: 'CLOSE_NUMPAD' }
  | { type: 'OPEN_TENDER_MODAL' }
  | { type: 'CLOSE_TENDER_MODAL' }
  | { type: 'SET_TENDER_CASH_PAISE'; payload: number }
  | { type: 'SET_PAYMENT_METHOD'; payload: 'CASH' | 'UPI' | 'CARD' }
  | { type: 'CLEAR_CART' }
  | { type: 'REPEAT_LAST_ORDER' }
  | { type: 'ORDER_COMPLETED' };
