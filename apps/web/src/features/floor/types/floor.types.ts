export type FloorTableStatus =
  'AVAILABLE' | 'OCCUPIED' | 'BILL_REQUESTED' | 'RESERVED' | 'INACTIVE';

export interface FloorTable {
  id: string;
  tableNumber: string;
  capacity: number;
  section: string;
  status: FloorTableStatus;
  isActive: boolean;
  activeSessionId?: string;
  runningAmountPaise?: number;
  sessionStartedAt?: string;
  assignedWaiter?: string;
  itemCount?: number;
  qrToken?: string;
}

export interface FloorSection {
  id: string;
  name: string;
  tableCount: number;
  occupiedCount: number;
}
