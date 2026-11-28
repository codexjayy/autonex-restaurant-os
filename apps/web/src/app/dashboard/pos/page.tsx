'use client';

import * as React from 'react';
import { PosThreePane, PosCategory, PosMenuItem } from '../../../features/pos';
import { useSearchParams } from 'next/navigation';
import { OrderType } from '@autonex/shared';

const DEFAULT_CATEGORIES: PosCategory[] = [
  { id: 'cat_starters', name: 'Starters', itemCount: 6 },
  { id: 'cat_mains', name: 'Main Course', itemCount: 8 },
  { id: 'cat_breads', name: 'Breads & Rice', itemCount: 5 },
  { id: 'cat_desserts', name: 'Desserts', itemCount: 4 },
  { id: 'cat_beverages', name: 'Beverages', itemCount: 4 },
];

const DEFAULT_MENU_ITEMS: PosMenuItem[] = [
  {
    id: 'dish_1',
    name: 'Paneer Tikka',
    pricePaise: 29000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Starters',
  },
  {
    id: 'dish_2',
    name: 'Hara Bhara Kebab',
    pricePaise: 24000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Starters',
  },
  {
    id: 'dish_3',
    name: 'Chicken Malai Tikka',
    pricePaise: 38000,
    dietaryType: 'NON_VEG',
    isAvailable: true,
    categoryName: 'Starters',
  },
  {
    id: 'dish_4',
    name: 'Paneer Butter Masala',
    pricePaise: 34000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Main Course',
  },
  {
    id: 'dish_5',
    name: 'Dal Makhani',
    pricePaise: 28000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Main Course',
  },
  {
    id: 'dish_6',
    name: 'Butter Chicken',
    pricePaise: 42000,
    dietaryType: 'NON_VEG',
    isAvailable: true,
    categoryName: 'Main Course',
  },
  {
    id: 'dish_7',
    name: 'Egg Curry Homestyle',
    pricePaise: 26000,
    dietaryType: 'EGG',
    isAvailable: true,
    categoryName: 'Main Course',
  },
  {
    id: 'dish_8',
    name: 'Butter Naan',
    pricePaise: 6000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Breads & Rice',
  },
  {
    id: 'dish_9',
    name: 'Garlic Roti',
    pricePaise: 5000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Breads & Rice',
  },
  {
    id: 'dish_10',
    name: 'Jeera Rice',
    pricePaise: 16000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Breads & Rice',
  },
  {
    id: 'dish_11',
    name: 'Gulab Jamun (2 pcs)',
    pricePaise: 12000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Desserts',
  },
  {
    id: 'dish_12',
    name: 'Rasmalai (2 pcs)',
    pricePaise: 16000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Desserts',
  },
  {
    id: 'dish_13',
    name: 'Fresh Lime Soda',
    pricePaise: 9000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Beverages',
  },
  {
    id: 'dish_14',
    name: 'Masala Chaas',
    pricePaise: 7000,
    dietaryType: 'VEG',
    isAvailable: true,
    categoryName: 'Beverages',
  },
];

function PosContent() {
  const searchParams = useSearchParams();
  const tableId = searchParams.get('tableId') ?? undefined;
  const tableNumber = searchParams.get('tableNumber') ?? undefined;

  return (
    <PosThreePane
      categories={DEFAULT_CATEGORIES}
      menuItems={DEFAULT_MENU_ITEMS}
      defaultOrderType={tableNumber ? OrderType.DINE_IN : OrderType.COUNTER}
      tableId={tableId}
      tableNumber={tableNumber}
    />
  );
}

export default function PosPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground">
          Loading POS terminal...
        </div>
      }
    >
      <PosContent />
    </React.Suspense>
  );
}
