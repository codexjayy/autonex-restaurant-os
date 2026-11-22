import { InventoryUnit } from '@autonex/shared';

export interface InventoryItemData {
  id: string;
  name: string;
  category: string;
  unit: InventoryUnit | string;
  currentStock: number;
  minThreshold: number;
  unitCostPaise: number;
  supplierName?: string;
  lastUpdated: string;
}

export interface InventoryOverviewStats {
  totalItems: number;
  lowStockCount: number;
  totalValuationPaise: number;
}
