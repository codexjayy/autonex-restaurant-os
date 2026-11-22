import * as React from 'react';
import {
  Trash2,
  PauseCircle,
  Send,
  CreditCard,
  RotateCcw,
  MessageSquare,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Button, Money, Stepper, Badge, cn } from '@autonex/ui';
import { PosCartItem } from '../types/pos.types';

export interface PosCartProps {
  items: PosCartItem[];
  orderType: string;
  tableNumber?: string;
  customerName?: string;
  deliveryChargePaise: number;
  discountPercent: number;
  discountPaise: number;
  onUpdateQuantity: (cartItemId: string, delta: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onOpenModifiers: (item: PosCartItem) => void;
  onOpenNumpad: (target: 'QUANTITY' | 'DISCOUNT' | 'TENDER', itemIndex?: number) => void;
  onSendKot: () => void;
  onFastPay: () => void;
  onHoldTicket: () => void;
  onClearCart: () => void;
  onRepeatLastOrder?: () => void;
  canRepeatLastOrder?: boolean;
  className?: string;
}

export function PosCart({
  items,
  orderType,
  tableNumber,
  customerName,
  deliveryChargePaise,
  discountPercent,
  discountPaise,
  onUpdateQuantity,
  onRemoveItem,
  onOpenModifiers,
  onOpenNumpad,
  onSendKot,
  onFastPay,
  onHoldTicket,
  onClearCart,
  onRepeatLastOrder,
  canRepeatLastOrder,
  className,
}: PosCartProps) {
  const subtotalPaise = React.useMemo(() => {
    return items.reduce((acc, it) => {
      const modTotal = it.modifiers.reduce((mAcc, m) => mAcc + m.pricePaise, 0);
      return acc + (it.pricePaise + modTotal) * it.quantity;
    }, 0);
  }, [items]);

  const discountAmountPaise = React.useMemo(() => {
    if (discountPaise > 0) return discountPaise;
    if (discountPercent > 0) return Math.round((subtotalPaise * discountPercent) / 100);
    return 0;
  }, [subtotalPaise, discountPercent, discountPaise]);

  // Indicative 5% GST on food
  const gstPaise = Math.round(Math.max(0, subtotalPaise - discountAmountPaise) * 0.05);
  const totalPaise = Math.max(
    0,
    subtotalPaise - discountAmountPaise + gstPaise + deliveryChargePaise,
  );

  const itemCount = items.reduce((acc, it) => acc + it.quantity, 0);

  return (
    <div
      className={cn(
        'flex flex-col h-full bg-card border-l border-border w-full md:w-80 lg:w-96 select-none shadow-sm',
        className,
      )}
      aria-label="Order Cart"
    >
      {/* Cart Header */}
      <div className="flex items-center justify-between p-3.5 border-b border-border bg-muted/40">
        <div className="flex items-center gap-2 min-w-0">
          <Badge variant="outline" className="font-extrabold uppercase tracking-wider text-xs">
            {orderType.replace('_', ' ')}
          </Badge>
          {tableNumber && (
            <span className="font-bold text-foreground text-sm truncate">Table {tableNumber}</span>
          )}
          {customerName && !tableNumber && (
            <span className="font-bold text-foreground text-sm truncate">{customerName}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {canRepeatLastOrder && onRepeatLastOrder && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRepeatLastOrder}
              className="h-8 px-2 text-xs text-primary font-bold hover:bg-primary/10"
              title="Repeat last completed order"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Repeat
            </Button>
          )}
          {items.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearCart}
              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
              title="Clear cart"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Cart Items List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground p-6">
            <p className="font-semibold text-sm">Cart is empty</p>
            <p className="text-xs mt-1">Tap dishes on the menu to add items</p>
          </div>
        ) : (
          items.map((item, idx) => {
            const itemTotalPaise =
              (item.pricePaise + item.modifiers.reduce((a, m) => a + m.pricePaise, 0)) *
              item.quantity;

            return (
              <div
                key={item.cartItemId}
                className="flex flex-col gap-1.5 p-2.5 rounded-xl border border-border bg-background shadow-xs hover:border-primary/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-foreground tracking-tight truncate">
                      {item.name}
                    </div>
                    {item.variantName && (
                      <div className="text-xs text-muted-foreground font-medium">
                        Variant: {item.variantName}
                      </div>
                    )}
                    {item.modifiers.length > 0 && (
                      <div className="text-xs text-muted-foreground">
                        {item.modifiers.map((m) => m.name).join(', ')}
                      </div>
                    )}
                    {item.cookingInstructions && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold italic flex items-center gap-1 mt-0.5">
                        <MessageSquare className="h-3 w-3 shrink-0" />
                        {item.cookingInstructions}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Money amountPaise={itemTotalPaise} className="text-sm font-bold" />
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.cartItemId)}
                      className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-muted"
                      title="Remove item"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-border/30">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpenModifiers(item)}
                      className="h-7 px-1.5 text-xs text-muted-foreground hover:text-foreground"
                      title="Add note / modifier"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 mr-1" />
                      Note
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpenNumpad('QUANTITY', idx)}
                      className="h-7 px-1.5 text-xs text-muted-foreground hover:text-foreground"
                      title="Keypad quantity"
                    >
                      Qty Pad
                    </Button>
                  </div>

                  <Stepper
                    size="sm"
                    value={item.quantity}
                    onChange={(val) => {
                      const delta = val - item.quantity;
                      if (delta !== 0) onUpdateQuantity(item.cartItemId, delta);
                    }}
                    min={1}
                    max={99}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Cart Summary & Action Buttons */}
      <div className="p-3.5 border-t border-border bg-muted/30 space-y-2 shrink-0">
        <div className="space-y-1 text-xs text-muted-foreground">
          <div className="flex justify-between">
            <span>Subtotal ({itemCount} items)</span>
            <Money amountPaise={subtotalPaise} />
          </div>
          {discountAmountPaise > 0 && (
            <div className="flex justify-between text-emerald-600 font-semibold">
              <span>Discount</span>
              <Money amountPaise={-discountAmountPaise} />
            </div>
          )}
          {deliveryChargePaise > 0 && (
            <div className="flex justify-between">
              <span>Delivery Charge</span>
              <Money amountPaise={deliveryChargePaise} />
            </div>
          )}
          <div className="flex justify-between">
            <span>GST (5% approx)</span>
            <Money amountPaise={gstPaise} />
          </div>
          <div className="flex justify-between text-sm font-extrabold text-foreground pt-1 border-t border-border">
            <span>Total Payable</span>
            <Money amountPaise={totalPaise} className="text-base text-primary" />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            disabled={items.length === 0}
            onClick={onHoldTicket}
            className="h-11 font-bold text-xs"
          >
            <PauseCircle className="h-4 w-4 mr-1.5" />
            Hold Ticket
          </Button>
          <Button
            type="button"
            variant="default"
            disabled={items.length === 0}
            onClick={onSendKot}
            className="h-11 font-extrabold text-sm shadow-md bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Send className="h-4 w-4 mr-1.5" />
            Send KOT (F4)
          </Button>
        </div>

        <Button
          type="button"
          disabled={items.length === 0}
          onClick={onFastPay}
          className="w-full h-12 font-extrabold text-base shadow-md bg-primary hover:bg-primary/95 text-white"
        >
          <CreditCard className="h-5 w-5 mr-2" />
          Fast Pay (F8)
        </Button>
      </div>
    </div>
  );
}
