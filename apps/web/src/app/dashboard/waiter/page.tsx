'use client';

import * as React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button, Badge, useToast } from '@autonex/ui';
import { PosThreePane, PosCategory, PosMenuItem } from '../../../features/pos';
import { FloorTableGrid, useFloorData, FloorTable } from '../../../features/floor';
import { useSearchParams } from 'next/navigation';
import { OrderType } from '@autonex/shared';

const DEFAULT_CATEGORIES: PosCategory[] = [
  { id: 'cat_starters', name: 'Starters', itemCount: 3 },
  { id: 'cat_mains', name: 'Main Course', itemCount: 4 },
  { id: 'cat_breads', name: 'Breads & Rice', itemCount: 3 },
  { id: 'cat_beverages', name: 'Beverages', itemCount: 2 },
];

const DEFAULT_MENU_ITEMS: PosMenuItem[] = [
  {
    id: 'w_dish_1',
    name: 'Paneer Tikka',
    pricePaise: 29000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Starters',
  },
  {
    id: 'w_dish_2',
    name: 'Chicken Tikka',
    pricePaise: 36000,
    dietaryType: 'NON_VEG',
    isAvailable: true,
    categoryName: 'Starters',
  },
  {
    id: 'w_dish_3',
    name: 'Paneer Butter Masala',
    pricePaise: 34000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Main Course',
  },
  {
    id: 'w_dish_4',
    name: 'Butter Chicken',
    pricePaise: 42000,
    dietaryType: 'NON_VEG',
    isAvailable: true,
    categoryName: 'Main Course',
  },
  {
    id: 'w_dish_5',
    name: 'Butter Naan',
    pricePaise: 6000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Breads & Rice',
  },
  {
    id: 'w_dish_6',
    name: 'Jeera Rice',
    pricePaise: 16000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Breads & Rice',
  },
  {
    id: 'w_dish_7',
    name: 'Fresh Lime Soda',
    pricePaise: 9000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Beverages',
  },
];

function WaiterFloorContent() {
  const searchParams = useSearchParams();
  const urlTableId = searchParams.get('tableId');
  const urlTableNumber = searchParams.get('tableNumber');

  const { tables, selectedSection } = useFloorData();
  const { toast } = useToast();

  const [activeOrderTable, setActiveOrderTable] = React.useState<{
    id: string;
    tableNumber: string;
  } | null>(urlTableId && urlTableNumber ? { id: urlTableId, tableNumber: urlTableNumber } : null);

  const handleSelectTableForOrder = (table: FloorTable) => {
    setActiveOrderTable({
      id: table.id,
      tableNumber: table.tableNumber,
    });
  };

  if (activeOrderTable) {
    return (
      <div className="flex flex-col h-full w-full">
        <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-card shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setActiveOrderTable(null)}
            className="h-9 font-bold text-xs"
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to Tables
          </Button>

          <Badge variant="outline" className="font-extrabold text-sm">
            Table {activeOrderTable.tableNumber}
          </Badge>
        </div>

        <div className="flex-1 overflow-hidden">
          <PosThreePane
            categories={DEFAULT_CATEGORIES}
            menuItems={DEFAULT_MENU_ITEMS}
            defaultOrderType={OrderType.DINE_IN}
            tableId={activeOrderTable.id}
            tableNumber={activeOrderTable.tableNumber}
            onSendKotSuccess={() => {
              toast.success(`KOT sent for Table ${activeOrderTable.tableNumber}!`);
              setActiveOrderTable(null);
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full">
      {/* Waiter Header */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            Waiter Table Service
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Select a table to punch order, view running bill or request KDS dispatch
          </p>
        </div>
        <Badge variant="outline" className="font-bold text-xs py-1">
          Touch Mode Active
        </Badge>
      </div>

      {/* Tables Grid */}
      <div className="flex-1">
        <FloorTableGrid
          tables={tables}
          selectedSection={selectedSection}
          onAddItems={handleSelectTableForOrder}
          onTransfer={() => toast.info('Transfer table via Floor Plan')}
          onMerge={() => toast.info('Merge table via Floor Plan')}
          onRequestBill={(t) => toast.warning(`Bill requested for ${t.tableNumber}`)}
          onSettleBill={(t) => {
            window.location.href = `/dashboard/billing?tableId=${t.id}&tableNumber=${t.tableNumber}`;
          }}
          onSelect={handleSelectTableForOrder}
        />
      </div>
    </div>
  );
}

export default function WaiterFloorPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center p-6 text-sm text-muted-foreground">
          Loading waiter floor...
        </div>
      }
    >
      <WaiterFloorContent />
    </React.Suspense>
  );
}
