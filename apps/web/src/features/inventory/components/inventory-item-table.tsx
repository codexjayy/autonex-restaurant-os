import * as React from 'react';
import { Badge, Money, Button, cn } from '@autonex/ui';
import { AlertTriangle, ArrowRightLeft } from 'lucide-react';
import { InventoryItemData } from '../types/inventory.types';

export interface InventoryItemTableProps {
  items: InventoryItemData[];
  onAdjustStock: (item: InventoryItemData) => void;
  className?: string;
}

export function InventoryItemTable({ items, onAdjustStock, className }: InventoryItemTableProps) {
  if (items.length === 0) {
    return (
      <div className="p-12 text-center text-muted-foreground border border-dashed rounded-2xl bg-card">
        <p className="font-bold text-sm">No raw inventory items tracked</p>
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
            <th className="px-4 py-3">Item Name</th>
            <th className="px-4 py-3">Category</th>
            <th className="px-4 py-3">Current Stock</th>
            <th className="px-4 py-3">Alert Threshold</th>
            <th className="px-4 py-3">Unit Cost</th>
            <th className="px-4 py-3">Stock Valuation</th>
            <th className="px-4 py-3 text-right">Adjust</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {items.map((it) => {
            const isLowStock = it.currentStock <= it.minThreshold;
            const valuationPaise = it.currentStock * it.unitCostPaise;

            return (
              <tr key={it.id} className="hover:bg-muted/40 transition-colors">
                <td className="px-4 py-3">
                  <div className="font-bold text-foreground">{it.name}</div>
                  <div className="text-xs text-muted-foreground">
                    Supplier: {it.supplierName ?? 'Local'}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                  {it.category}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5 font-black tabular-nums">
                    <span>
                      {it.currentStock} {it.unit}
                    </span>
                    {isLowStock && (
                      <Badge variant="destructive" className="text-[10px] py-0 px-1.5 font-bold">
                        <AlertTriangle className="h-3 w-3 mr-0.5" />
                        LOW
                      </Badge>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground font-semibold tabular-nums">
                  {it.minThreshold} {it.unit}
                </td>
                <td className="px-4 py-3">
                  <Money amountPaise={it.unitCostPaise} className="text-sm font-semibold" />
                </td>
                <td className="px-4 py-3">
                  <Money
                    amountPaise={valuationPaise}
                    className="text-sm font-bold text-foreground"
                  />
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onAdjustStock(it)}
                    className="h-8 text-xs font-bold"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5 mr-1" />
                    Adjust
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
