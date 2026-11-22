import { KitchenStation } from '@autonex/shared';

export interface MenuCategoryItem {
  id: string;
  name: string;
  sortOrder: number;
  itemCount?: number;
}

export interface MenuItemData {
  id: string;
  categoryId: string;
  categoryName?: string;
  name: string;
  description?: string;
  pricePaise: number;
  dietaryType: 'VEG' | 'NON_VEG' | 'EGG';
  isAvailable: boolean;
  station: KitchenStation;
  hasVariants?: boolean;
  gstRateBps: number;
  taxMode: string;
}
