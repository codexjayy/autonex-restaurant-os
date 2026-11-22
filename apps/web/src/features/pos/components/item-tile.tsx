import * as React from 'react';
import { Badge, Money, cn } from '@autonex/ui';
import { Plus } from 'lucide-react';

export interface PosMenuItem {
  id: string;
  name: string;
  description?: string;
  pricePaise: number;
  dietaryType: 'VEG' | 'NON_VEG' | 'EGG';
  isAvailable: boolean;
  categoryName?: string;
  hasVariants?: boolean;
}

export interface ItemTileProps {
  item: PosMenuItem;
  onSelect: (item: PosMenuItem) => void;
  className?: string;
}

export function ItemTile({ item, onSelect, className }: ItemTileProps) {
  const isOutOfStock = !item.isAvailable;

  return (
    <button
      type="button"
      disabled={isOutOfStock}
      onClick={() => onSelect(item)}
      className={cn(
        'group relative flex flex-col justify-between p-3.5 rounded-2xl border border-border bg-card text-left transition-all duration-150 shadow-sm min-h-[100px] touch-target select-none',
        !isOutOfStock && 'hover:border-primary/60 hover:shadow-md active:scale-[0.98]',
        isOutOfStock && 'opacity-50 grayscale cursor-not-allowed',
        className,
      )}
      aria-label={`Add ${item.name} for ${item.pricePaise / 100} Rupees`}
    >
      <div className="flex items-start justify-between gap-1.5 w-full">
        <Badge
          vegIndicator={
            item.dietaryType === 'VEG' ? 'veg' : item.dietaryType === 'NON_VEG' ? 'nonveg' : 'egg'
          }
          className="text-[10px] px-1.5 py-0 shrink-0 font-bold"
        >
          {item.dietaryType === 'VEG' ? 'VEG' : item.dietaryType === 'NON_VEG' ? 'NON-VEG' : 'EGG'}
        </Badge>
        {isOutOfStock ? (
          <span className="text-[10px] font-bold text-destructive bg-destructive/10 px-1.5 py-0.5 rounded">
            Out of Stock
          </span>
        ) : item.hasVariants ? (
          <span className="text-[10px] font-bold text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
            Options
          </span>
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
            <Plus className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      <div className="my-1.5">
        <div className="font-bold text-foreground text-sm tracking-tight line-clamp-2 leading-tight">
          {item.name}
        </div>
      </div>

      <div className="flex items-center justify-between w-full pt-1 border-t border-border/40">
        <Money amountPaise={item.pricePaise} className="text-sm font-extrabold text-foreground" />
      </div>
    </button>
  );
}
