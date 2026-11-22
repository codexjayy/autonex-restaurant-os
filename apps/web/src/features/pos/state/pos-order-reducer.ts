import { OrderType } from '@autonex/shared';
import { PosOrderState, PosOrderAction, PosCartItem } from '../types/pos.types';

export const initialPosOrderState: PosOrderState = {
  orderType: OrderType.DINE_IN,
  items: [],
  deliveryChargePaise: 0,
  discountPercent: 0,
  discountPaise: 0,
  searchQuery: '',
  dietaryFilter: 'ALL',
  activeModifierItem: null,
  isNumpadOpen: false,
  numpadTarget: null,
  tenderCashPaise: 0,
  paymentMethod: 'CASH',
  isTenderModalOpen: false,
  isHeld: false,
};

export function posOrderReducer(state: PosOrderState, action: PosOrderAction): PosOrderState {
  switch (action.type) {
    case 'SET_ORDER_TYPE':
      return {
        ...state,
        orderType: action.payload,
        tableId: action.payload === OrderType.DINE_IN ? state.tableId : undefined,
        tableNumber: action.payload === OrderType.DINE_IN ? state.tableNumber : undefined,
      };

    case 'SET_TABLE':
      return {
        ...state,
        tableId: action.payload.tableId,
        tableNumber: action.payload.tableNumber,
      };

    case 'SET_CUSTOMER_INFO':
      return {
        ...state,
        customerName: action.payload.name ?? state.customerName,
        customerPhone: action.payload.phone ?? state.customerPhone,
        deliveryAddress: action.payload.address ?? state.deliveryAddress,
      };

    case 'SET_DELIVERY_CHARGE':
      return {
        ...state,
        deliveryChargePaise: action.payload,
      };

    case 'SELECT_CATEGORY':
      return {
        ...state,
        selectedCategoryId: action.payload,
      };

    case 'SET_SEARCH_QUERY':
      return {
        ...state,
        searchQuery: action.payload,
      };

    case 'SET_DIETARY_FILTER':
      return {
        ...state,
        dietaryFilter: action.payload,
      };

    case 'ADD_ITEM': {
      const existingIdx = state.items.findIndex(
        (it) =>
          it.menuItemId === action.payload.menuItemId &&
          it.variantId === action.payload.variantId &&
          (!it.modifiers || it.modifiers.length === 0) &&
          (!action.payload.modifiers || action.payload.modifiers.length === 0),
      );

      if (existingIdx >= 0) {
        const current = state.items[existingIdx];
        if (current) {
          const nextItems = [...state.items];
          nextItems[existingIdx] = {
            ...current,
            quantity: current.quantity + action.payload.quantity,
          };
          return { ...state, items: nextItems };
        }
      }

      const newItem: PosCartItem = {
        cartItemId: 'item_' + Math.random().toString(36).substring(2, 9),
        menuItemId: action.payload.menuItemId,
        variantId: action.payload.variantId,
        name: action.payload.name,
        variantName: action.payload.variantName,
        pricePaise: action.payload.pricePaise,
        quantity: action.payload.quantity,
        dietaryType: action.payload.dietaryType,
        modifiers: action.payload.modifiers ?? [],
        cookingInstructions: action.payload.cookingInstructions,
        course: action.payload.course,
      };
      return { ...state, items: [...state.items, newItem] };
    }

    case 'UPDATE_QUANTITY': {
      const nextItems = state.items
        .map((it) => {
          if (it.cartItemId === action.payload.cartItemId) {
            const newQty = it.quantity + action.payload.delta;
            return newQty > 0 ? { ...it, quantity: newQty } : null;
          }
          return it;
        })
        .filter((it): it is PosCartItem => it !== null);

      return { ...state, items: nextItems };
    }

    case 'SET_QUANTITY': {
      const nextItems = state.items
        .map((it) => {
          if (it.cartItemId === action.payload.cartItemId) {
            return action.payload.quantity > 0
              ? { ...it, quantity: action.payload.quantity }
              : null;
          }
          return it;
        })
        .filter((it): it is PosCartItem => it !== null);

      return { ...state, items: nextItems };
    }

    case 'REMOVE_ITEM':
      return {
        ...state,
        items: state.items.filter((it) => it.cartItemId !== action.payload),
      };

    case 'OPEN_MODIFIERS':
      return {
        ...state,
        activeModifierItem: action.payload,
      };

    case 'CLOSE_MODIFIERS':
      return {
        ...state,
        activeModifierItem: null,
      };

    case 'UPDATE_ITEM_MODIFIERS': {
      const nextItems = state.items.map((it) => {
        if (it.cartItemId === action.payload.cartItemId) {
          return {
            ...it,
            modifiers: action.payload.modifiers,
            cookingInstructions: action.payload.instructions,
          };
        }
        return it;
      });
      return { ...state, items: nextItems, activeModifierItem: null };
    }

    case 'SET_DISCOUNT_PERCENT':
      return { ...state, discountPercent: action.payload, discountPaise: 0 };

    case 'SET_DISCOUNT_PAISE':
      return { ...state, discountPaise: action.payload, discountPercent: 0 };

    case 'SET_NOTES':
      return { ...state, notes: action.payload };

    case 'OPEN_NUMPAD':
      return {
        ...state,
        isNumpadOpen: true,
        numpadTarget: action.payload.target,
        numpadItemIndex: action.payload.itemIndex,
      };

    case 'CLOSE_NUMPAD':
      return {
        ...state,
        isNumpadOpen: false,
        numpadTarget: null,
      };

    case 'OPEN_TENDER_MODAL':
      return { ...state, isTenderModalOpen: true };

    case 'CLOSE_TENDER_MODAL':
      return { ...state, isTenderModalOpen: false };

    case 'SET_TENDER_CASH_PAISE':
      return { ...state, tenderCashPaise: action.payload };

    case 'SET_PAYMENT_METHOD':
      return { ...state, paymentMethod: action.payload };

    case 'CLEAR_CART':
      return {
        ...state,
        items: [],
        discountPercent: 0,
        discountPaise: 0,
        notes: undefined,
        isHeld: false,
      };

    case 'REPEAT_LAST_ORDER':
      if (!state.lastCompletedOrder || state.lastCompletedOrder.length === 0) {
        return state;
      }
      return {
        ...state,
        items: state.lastCompletedOrder.map((it) => ({
          ...it,
          cartItemId: 'item_' + Math.random().toString(36).substring(2, 9),
        })),
      };

    case 'ORDER_COMPLETED':
      return {
        ...state,
        lastCompletedOrder: [...state.items],
        items: [],
        discountPercent: 0,
        discountPaise: 0,
        notes: undefined,
        isTenderModalOpen: false,
      };

    default:
      return state;
  }
}
