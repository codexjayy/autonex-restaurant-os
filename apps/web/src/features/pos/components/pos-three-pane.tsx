'use client';

import * as React from 'react';
import { OrderType } from '@autonex/shared';
import { useToast } from '@autonex/ui';
import { CategoryRail, PosCategory } from './category-rail';
import { ItemGrid } from './item-grid';
import { PosCart } from './pos-cart';
import { ModifierSheet } from './modifier-sheet';
import { NumpadTenderModal } from './numpad-tender-modal';
import { PosMenuItem } from './item-tile';
import { posOrderReducer, initialPosOrderState } from '../state/pos-order-reducer';
import { OrderTypeSelector } from '../../../components/pos/order-type-selector';
import { HoldRecallDrawer } from '../../../components/pos/hold-recall-drawer';
import { SyncStatusBadge } from '../../offline';

export interface PosThreePaneProps {
  categories: PosCategory[];
  menuItems: PosMenuItem[];
  defaultOrderType?: OrderType;
  tableId?: string;
  tableNumber?: string;
  onSendKotSuccess?: (orderId: string) => void;
  onPaymentSuccess?: (billId: string) => void;
}

export function PosThreePane({
  categories,
  menuItems,
  defaultOrderType = OrderType.DINE_IN,
  tableId,
  tableNumber,
  onSendKotSuccess,
  onPaymentSuccess,
}: PosThreePaneProps) {
  const [state, dispatch] = React.useReducer(posOrderReducer, {
    ...initialPosOrderState,
    orderType: defaultOrderType,
    tableId,
    tableNumber,
  });

  const { toast } = useToast();
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const [isHoldDrawerOpen, setIsHoldDrawerOpen] = React.useState(false);

  // Global Keyboard Shortcuts (F1, F2, F4, F8, Esc)
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        dispatch({ type: 'CLEAR_CART' });
        toast.info('New POS ticket initialized');
      } else if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (state.items.length > 0) handleSendKot();
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (state.items.length > 0) dispatch({ type: 'OPEN_TENDER_MODAL' });
      } else if (e.key === 'Escape') {
        if (state.isTenderModalOpen) dispatch({ type: 'CLOSE_TENDER_MODAL' });
        if (state.activeModifierItem) dispatch({ type: 'CLOSE_MODIFIERS' });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleSelectItem = (item: PosMenuItem) => {
    dispatch({
      type: 'ADD_ITEM',
      payload: {
        menuItemId: item.id,
        name: item.name,
        pricePaise: item.pricePaise,
        quantity: 1,
        dietaryType: item.dietaryType,
        modifiers: [],
      },
    });
  };

  const handleSendKot = () => {
    if (state.items.length === 0) return;
    toast.success(`KOT dispatched to kitchen for ${state.orderType}!`);
    onSendKotSuccess?.('mock_order_' + Date.now());
    dispatch({ type: 'ORDER_COMPLETED' });
  };

  const handlePaymentComplete = ({
    method,
  }: {
    method: 'CASH' | 'UPI' | 'CARD';
    tenderedPaise: number;
    changePaise: number;
  }) => {
    toast.success(`Payment settled via ${method}!`);
    onPaymentSuccess?.('mock_bill_' + Date.now());
    dispatch({ type: 'ORDER_COMPLETED' });
  };

  // Filter items by category if selected
  const visibleItems = React.useMemo(() => {
    if (!state.selectedCategoryId) return menuItems;
    const cat = categories.find((c) => c.id === state.selectedCategoryId);
    if (!cat) return menuItems;
    return menuItems.filter((i) => i.categoryName === cat.name);
  }, [menuItems, categories, state.selectedCategoryId]);

  const totalPaise = React.useMemo(() => {
    const sub = state.items.reduce((acc, it) => acc + it.pricePaise * it.quantity, 0);
    const gst = Math.round(sub * 0.05);
    return sub + gst + state.deliveryChargePaise;
  }, [state.items, state.deliveryChargePaise]);

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] w-full overflow-hidden bg-background">
      {/* Top Bar: Order Type Selector & Hold Recall Button */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-card shrink-0">
        <OrderTypeSelector
          currentType={state.orderType}
          onChange={(type) => dispatch({ type: 'SET_ORDER_TYPE', payload: type })}
        />
        <div className="flex items-center gap-2">
          <SyncStatusBadge />
          <button
            type="button"
            onClick={() => setIsHoldDrawerOpen(true)}
            className="text-xs font-bold px-3 py-1.5 rounded-lg border border-border bg-muted hover:bg-muted/80 text-foreground"
          >
            Held Tickets
          </button>
        </div>
      </div>

      {/* Main 3-Pane Body */}
      <div className="flex flex-1 overflow-hidden flex-col md:flex-row">
        {/* Left Pane: Categories */}
        <CategoryRail
          categories={categories}
          selectedCategoryId={state.selectedCategoryId}
          onSelectCategory={(id) => dispatch({ type: 'SELECT_CATEGORY', payload: id })}
        />

        {/* Center Pane: Item Grid */}
        <ItemGrid
          items={visibleItems}
          searchQuery={state.searchQuery}
          onSearchChange={(q) => dispatch({ type: 'SET_SEARCH_QUERY', payload: q })}
          dietaryFilter={state.dietaryFilter}
          onDietaryFilterChange={(f) => dispatch({ type: 'SET_DIETARY_FILTER', payload: f })}
          onSelectItem={handleSelectItem}
          searchInputRef={searchInputRef}
        />

        {/* Right Pane: Live Cart */}
        <PosCart
          items={state.items}
          orderType={state.orderType}
          tableNumber={state.tableNumber}
          customerName={state.customerName}
          deliveryChargePaise={state.deliveryChargePaise}
          discountPercent={state.discountPercent}
          discountPaise={state.discountPaise}
          onUpdateQuantity={(cartItemId, delta) =>
            dispatch({ type: 'UPDATE_QUANTITY', payload: { cartItemId, delta } })
          }
          onRemoveItem={(cartItemId) => dispatch({ type: 'REMOVE_ITEM', payload: cartItemId })}
          onOpenModifiers={(item) => dispatch({ type: 'OPEN_MODIFIERS', payload: item })}
          onOpenNumpad={(target, itemIndex) =>
            dispatch({ type: 'OPEN_NUMPAD', payload: { target, itemIndex } })
          }
          onSendKot={handleSendKot}
          onFastPay={() => dispatch({ type: 'OPEN_TENDER_MODAL' })}
          onHoldTicket={() => {
            toast.info('Ticket placed on hold');
            dispatch({ type: 'CLEAR_CART' });
          }}
          onClearCart={() => dispatch({ type: 'CLEAR_CART' })}
          onRepeatLastOrder={() => dispatch({ type: 'REPEAT_LAST_ORDER' })}
          canRepeatLastOrder={Boolean(state.lastCompletedOrder?.length)}
        />
      </div>

      {/* Modifier Bottom Sheet */}
      <ModifierSheet
        item={state.activeModifierItem}
        onClose={() => dispatch({ type: 'CLOSE_MODIFIERS' })}
        onSave={(cartItemId, modifiers, instructions) =>
          dispatch({
            type: 'UPDATE_ITEM_MODIFIERS',
            payload: { cartItemId, modifiers, instructions },
          })
        }
      />

      {/* Tender Modal */}
      <NumpadTenderModal
        open={state.isTenderModalOpen}
        totalPaise={totalPaise}
        onClose={() => dispatch({ type: 'CLOSE_TENDER_MODAL' })}
        onCompletePayment={handlePaymentComplete}
      />

      {/* Hold / Recall Drawer */}
      <HoldRecallDrawer
        isOpen={isHoldDrawerOpen}
        onClose={() => setIsHoldDrawerOpen(false)}
        heldTickets={[]}
        onHoldCurrent={async () => {
          toast.info('Current order held');
        }}
        onRecallTicket={async () => {
          setIsHoldDrawerOpen(false);
        }}
      />
    </div>
  );
}
