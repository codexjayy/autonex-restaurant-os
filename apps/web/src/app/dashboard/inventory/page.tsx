'use client';

import * as React from 'react';
import { Package, AlertTriangle, IndianRupee, Plus, Search } from 'lucide-react';
import { Button, Money, useToast } from '@autonex/ui';
import { InventoryItemTable, InventoryItemData } from '../../../features/inventory';

const INITIAL_INVENTORY: InventoryItemData[] = [
  {
    id: 'inv_1',
    name: 'Fresh Malai Paneer',
    category: 'Dairy',
    unit: 'KG',
    currentStock: 18.5,
    minThreshold: 10,
    unitCostPaise: 32000,
    supplierName: 'Amul Dairy Vendor',
    lastUpdated: new Date().toISOString(),
  },
  {
    id: 'inv_2',
    name: 'Basmati Rice Premium',
    category: 'Grains',
    unit: 'KG',
    currentStock: 45,
    minThreshold: 20,
    unitCostPaise: 11000,
    supplierName: 'Delhi Wholesale Grain',
    lastUpdated: new Date().toISOString(),
  },
  {
    id: 'inv_3',
    name: 'Fresh Chicken Curry Cut',
    category: 'Meat',
    unit: 'KG',
    currentStock: 4.2,
    minThreshold: 8,
    unitCostPaise: 22000,
    supplierName: 'Fresh Farms Supplier',
    lastUpdated: new Date().toISOString(),
  },
  {
    id: 'inv_4',
    name: 'Amul Salted Butter 500g',
    category: 'Dairy',
    unit: 'PACK',
    currentStock: 30,
    minThreshold: 15,
    unitCostPaise: 26500,
    supplierName: 'Amul Dairy Vendor',
    lastUpdated: new Date().toISOString(),
  },
];

export default function InventoryPage() {
  const { toast } = useToast();
  const [items] = React.useState<InventoryItemData[]>(INITIAL_INVENTORY);
  const [searchQuery, setSearchQuery] = React.useState('');

  const totalValuationPaise = React.useMemo(() => {
    return items.reduce((acc, it) => acc + it.currentStock * it.unitCostPaise, 0);
  }, [items]);

  const lowStockCount = React.useMemo(() => {
    return items.filter((it) => it.currentStock <= it.minThreshold).length;
  }, [items]);

  const filteredItems = React.useMemo(() => {
    if (!searchQuery.trim()) return items;
    const q = searchQuery.toLowerCase();
    return items.filter(
      (it) => it.name.toLowerCase().includes(q) || it.category.toLowerCase().includes(q),
    );
  }, [items, searchQuery]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            Inventory & Stock Control
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time raw ingredient tracking, automated reorder alerts & stock valuation
          </p>
        </div>

        <Button
          type="button"
          onClick={() => toast.info('New ingredient intake logged')}
          className="h-10 text-xs font-bold shadow-sm bg-primary text-white"
        >
          <Plus className="h-4 w-4 mr-1.5" />
          Log Purchase / Intake
        </Button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>Total Tracked Items</span>
            <Package className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-black text-foreground mt-2">{items.length} SKUs</div>
        </div>

        <div className="p-4 rounded-2xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>Low Stock Alerts</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-600 mt-2">
            {lowStockCount} {lowStockCount === 1 ? 'Item' : 'Items'}
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>Total Stock Valuation</span>
            <IndianRupee className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2">
            <Money
              amountPaise={totalValuationPaise}
              className="text-2xl font-black text-foreground"
            />
          </div>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter ingredients by name or category..."
          className="w-full h-10 pl-9 pr-3 rounded-xl border border-border bg-card text-xs font-medium focus:ring-2 focus:ring-primary outline-none"
        />
      </div>

      {/* Inventory Table */}
      <div className="flex-1">
        <InventoryItemTable
          items={filteredItems}
          onAdjustStock={(it) => toast.info(`Stock adjustment opened for ${it.name}`)}
        />
      </div>
    </div>
  );
}
