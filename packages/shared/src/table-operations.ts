import { TableStatus } from './enums';

export interface TableTransferValidationInput {
  fromTable: {
    id: string;
    tableNumber: string;
    status: TableStatus;
    isActive: boolean;
  };
  toTable: {
    id: string;
    tableNumber: string;
    status: TableStatus;
    isActive: boolean;
  };
}

export function validateTableTransferEligibility(input: TableTransferValidationInput): {
  eligible: boolean;
  error?: string;
} {
  const { fromTable, toTable } = input;

  if (fromTable.id === toTable.id) {
    return { eligible: false, error: 'Cannot transfer session to the same table.' };
  }

  if (!toTable.isActive) {
    return { eligible: false, error: `Destination table ${toTable.tableNumber} is inactive.` };
  }

  if (toTable.status === TableStatus.OCCUPIED || toTable.status === TableStatus.BILL_REQUESTED) {
    return {
      eligible: false,
      error: `Destination table ${toTable.tableNumber} is currently occupied or has a pending bill.`,
    };
  }

  return { eligible: true };
}

export interface TableMergeValidationInput {
  sourceTables: Array<{
    id: string;
    tableNumber: string;
    status: TableStatus;
    isActive: boolean;
  }>;
  targetTable: {
    id: string;
    tableNumber: string;
    status: TableStatus;
    isActive: boolean;
  };
}

export function validateTableMergeEligibility(input: TableMergeValidationInput): {
  eligible: boolean;
  error?: string;
} {
  const { sourceTables, targetTable } = input;

  if (!sourceTables || sourceTables.length === 0) {
    return { eligible: false, error: 'At least one source table must be selected for merge.' };
  }

  if (sourceTables.some((t) => t.id === targetTable.id)) {
    return { eligible: false, error: 'Target table cannot be one of the source tables to merge.' };
  }

  const tableIds = new Set(sourceTables.map((t) => t.id));
  if (tableIds.size !== sourceTables.length) {
    return { eligible: false, error: 'Duplicate source tables selected for merge.' };
  }

  if (!targetTable.isActive) {
    return { eligible: false, error: `Target table ${targetTable.tableNumber} is inactive.` };
  }

  return { eligible: true };
}

export function formatDailyToken(tokenNumber: number): string {
  if (!Number.isInteger(tokenNumber) || tokenNumber < 1) {
    return '#000';
  }
  return `#${String(tokenNumber).padStart(3, '0')}`;
}

export function formatTableDisplayName(tableNumber: string): string {
  const trimmed = tableNumber.trim();
  if (!trimmed) {
    return 'Table';
  }
  return /^table\b/i.test(trimmed) ? trimmed : `Table ${trimmed}`;
}
