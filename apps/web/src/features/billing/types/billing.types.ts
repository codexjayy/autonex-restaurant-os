import { BillStatus, PaymentMethod } from '@autonex/shared';

export interface BillItemLine {
  id: string;
  name: string;
  variantName?: string;
  quantity: number;
  unitPricePaise: number;
  totalPricePaise: number;
  gstRateBps: number;
  isVegetarian?: boolean;
}

export interface BillDetail {
  id: string;
  billNumber: string;
  tableNumber?: string;
  orderType: string;
  customerName?: string;
  customerPhone?: string;
  subtotalPaise: number;
  discountPaise: number;
  discountPercent?: number;
  serviceChargePaise: number;
  serviceChargeOptOut?: boolean;
  deliveryChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  status: BillStatus;
  lines: BillItemLine[];
  createdAt: string;
}

export interface TenderState {
  method: PaymentMethod;
  tenderedPaise: number;
  changeDuePaise: number;
  referenceNumber?: string;
}
