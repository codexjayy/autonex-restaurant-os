import * as React from 'react';
import { Badge, Button, Money, cn } from '@autonex/ui';
import { Edit2, Image as ImageIcon, Trash2 } from 'lucide-react';
import type { MenuItemView } from '../types/menu.types';

export interface MenuItemTableProps {
  items: MenuItemView[];
  canManageMenu: boolean;
  canToggleStock: boolean;
  togglingItemId?: string | null;
  onToggleStock: (item: MenuItemView) => void;
  onToggleModifierStock?: (optionId: string, nextInStock: boolean, optionName: string) => void;
  onEditItem: (item: MenuItemView) => void;
  onDeleteItem: (item: MenuItemView) => void;
  className?: string;
}

export function MenuItemTable({
  items,
  canManageMenu,
  canToggleStock,
  togglingItemId,
  onToggleStock,
  onToggleModifierStock,
  onEditItem,
  onDeleteItem,
  className,
}: MenuItemTableProps) {
  if (items.length === 0) {
    return (
      <div
        data-testid="menu-empty-state"
        className="p-12 text-center text-muted-foreground border border-dashed border-border rounded-2xl bg-card"
      >
        <p className="font-bold text-sm text-foreground">No dishes match your current filter</p>
        <p className="text-xs mt-1">
          {canManageMenu
            ? 'Add a dish or adjust your category/search filters above.'
            : 'No active menu items found in this outlet.'}
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn('overflow-x-auto rounded-xl border border-border bg-card shadow-sm', className)}
    >
      <table className="w-full text-left text-sm text-foreground">
        <thead className="bg-muted/70 text-xs uppercase font-bold text-muted-foreground border-b border-border">
          <tr>
            <th className="px-4 py-3">Dish & Variants</th>
            <th className="px-4 py-3">Category</th>
            <th className="px-4 py-3">Station</th>
            <th className="px-4 py-3">Base Price</th>
            <th className="px-4 py-3">Stock State</th>
            {canManageMenu && <th className="px-4 py-3 text-right">Actions</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {items.map((item) => (
            <tr
              key={item.id}
              data-testid={`menu-item-row-${item.id}`}
              className={cn('hover:bg-muted/40 transition-colors', !item.isActive && 'opacity-65')}
            >
              <td className="px-4 py-3">
                <div className="flex items-start gap-3">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/50 text-muted-foreground">
                      <ImageIcon className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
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
                      <span className="font-bold text-foreground text-sm">{item.name}</span>
                      {!item.isActive && (
                        <Badge variant="secondary" className="text-[10px]">
                          HIDDEN
                        </Badge>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-xs text-muted-foreground line-clamp-1 max-w-md">
                        {item.description}
                      </p>
                    )}
                    {item.modifierGroups && item.modifierGroups.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {item.modifierGroups.map((group) =>
                          group.options.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!canToggleStock || !onToggleModifierStock}
                              onClick={() =>
                                onToggleModifierStock?.(
                                  opt.id,
                                  !opt.inStock,
                                  `${group.name}: ${opt.name}`,
                                )
                              }
                              title={
                                canToggleStock
                                  ? `Click to mark ${opt.name} ${opt.inStock ? 'Out of Stock' : 'In Stock'}`
                                  : opt.name
                              }
                              className={cn(
                                'rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition',
                                opt.inStock
                                  ? 'border-border bg-secondary/50 text-foreground'
                                  : 'border-rose-300 bg-rose-50 text-rose-700 line-through dark:border-rose-800 dark:bg-rose-950/40',
                                canToggleStock && 'cursor-pointer hover:border-primary',
                              )}
                            >
                              {opt.name}
                              {opt.priceDeltaPaise !== 0
                                ? ` (${opt.priceDeltaPaise > 0 ? '+' : ''}₹${opt.priceDeltaPaise / 100})`
                                : ''}
                            </button>
                          )),
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                {item.categoryName}
              </td>
              <td className="px-4 py-3">
                <Badge variant="outline" className="text-[10px] font-bold">
                  {item.kitchenStation ?? 'MAIN_KITCHEN'}
                </Badge>
              </td>
              <td className="px-4 py-3 tabular-nums">
                <Money amountPaise={item.basePricePaise} className="font-bold text-sm" />
              </td>
              <td className="px-4 py-3">
                <button
                  type="button"
                  disabled={!canToggleStock || togglingItemId === item.id}
                  data-testid={`stock-toggle-${item.id}`}
                  onClick={() => onToggleStock(item)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-colors',
                    canToggleStock ? 'cursor-pointer' : 'cursor-default opacity-80',
                    item.inStock
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800'
                      : 'bg-rose-50 text-rose-700 border border-rose-300 dark:bg-rose-950/40 dark:border-rose-800',
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      item.inStock ? 'bg-emerald-600' : 'bg-rose-600',
                    )}
                  />
                  {item.inStock ? 'Available' : 'Out of Stock'}
                </button>
              </td>
              {canManageMenu && (
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      data-testid={`edit-dish-${item.id}`}
                      onClick={() => onEditItem(item)}
                      className="h-8 w-8 p-0"
                      title="Edit dish"
                    >
                      <Edit2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      data-testid={`delete-dish-${item.id}`}
                      onClick={() => onDeleteItem(item)}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                      title="Delete dish"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
