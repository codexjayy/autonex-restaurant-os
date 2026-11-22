import * as React from 'react';
import { Badge, Money, Button, cn } from '@autonex/ui';
import { Edit2, Trash2 } from 'lucide-react';
import { MenuItemData } from '../types/menu.types';

export interface MenuItemTableProps {
  items: MenuItemData[];
  onToggleStock: (item: MenuItemData) => void;
  onEditItem: (item: MenuItemData) => void;
  onDeleteItem: (item: MenuItemData) => void;
  className?: string;
}

export function MenuItemTable({
  items,
  onToggleStock,
  onEditItem,
  onDeleteItem,
  className,
}: MenuItemTableProps) {
  if (items.length === 0) {
    return (
      <div className="p-12 text-center text-muted-foreground border border-dashed rounded-2xl bg-card">
        <p className="font-bold text-sm">No dishes found</p>
        <p className="text-xs mt-1">Add items using the button above.</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'overflow-x-auto rounded-xl border border-border bg-card shadow-xs select-none',
        className,
      )}
    >
      <table className="w-full text-left text-sm text-foreground">
        <thead className="bg-muted/70 text-xs uppercase font-bold text-muted-foreground border-b border-border">
          <tr>
            <th className="px-4 py-3">Dish</th>
            <th className="px-4 py-3">Category</th>
            <th className="px-4 py-3">Station</th>
            <th className="px-4 py-3">Price</th>
            <th className="px-4 py-3">Stock State</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {items.map((item) => (
            <tr key={item.id} className="hover:bg-muted/40 transition-colors">
              <td className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <Badge
                    vegIndicator={
                      item.dietaryType === 'VEG'
                        ? 'veg'
                        : item.dietaryType === 'NON_VEG'
                          ? 'nonveg'
                          : 'egg'
                    }
                    className="text-[10px] px-1.5 py-0"
                  >
                    {item.dietaryType}
                  </Badge>
                  <div>
                    <div className="font-bold text-foreground text-sm">{item.name}</div>
                    {item.description && (
                      <div className="text-xs text-muted-foreground truncate max-w-xs">
                        {item.description}
                      </div>
                    )}
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                {item.categoryName ?? '—'}
              </td>
              <td className="px-4 py-3">
                <Badge variant="outline" className="text-[10px] font-bold">
                  {item.station}
                </Badge>
              </td>
              <td className="px-4 py-3">
                <Money amountPaise={item.pricePaise} className="font-bold text-sm" />
              </td>
              <td className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => onToggleStock(item)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer',
                    item.isAvailable
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800'
                      : 'bg-rose-50 text-rose-700 border border-rose-300 dark:bg-rose-950/40 dark:border-rose-800',
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      item.isAvailable ? 'bg-emerald-600' : 'bg-rose-600',
                    )}
                  />
                  {item.isAvailable ? 'In Stock' : 'Out of Stock'}
                </button>
              </td>
              <td className="px-4 py-3 text-right">
                <div className="flex items-center justify-end gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onEditItem(item)}
                    className="h-8 w-8 p-0"
                    title="Edit item"
                  >
                    <Edit2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDeleteItem(item)}
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    title="Delete item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
