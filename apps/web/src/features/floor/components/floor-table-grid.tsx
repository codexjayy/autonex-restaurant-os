import * as React from 'react';
import { FloorTable } from '../types/floor.types';
import { FloorTableCard } from './floor-table-card';

export interface FloorTableGridProps {
  tables: FloorTable[];
  selectedSection: string;
  onAddItems: (table: FloorTable) => void;
  onTransfer: (table: FloorTable) => void;
  onMerge: (table: FloorTable) => void;
  onRequestBill: (table: FloorTable) => void;
  onSettleBill: (table: FloorTable) => void;
  onSelect: (table: FloorTable) => void;
}

export function FloorTableGrid({
  tables,
  selectedSection,
  onAddItems,
  onTransfer,
  onMerge,
  onRequestBill,
  onSettleBill,
  onSelect,
}: FloorTableGridProps) {
  const visibleTables = React.useMemo(() => {
    if (selectedSection === 'ALL') return tables;
    return tables.filter((t) => t.section === selectedSection);
  }, [tables, selectedSection]);

  if (visibleTables.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground border border-dashed rounded-2xl bg-card/40">
        <p className="font-bold text-base">No tables found in this section</p>
        <p className="text-xs mt-1">
          Select another section or add a new table from the setup wizard.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
      {visibleTables.map((table) => (
        <FloorTableCard
          key={table.id}
          table={table}
          onAddItems={onAddItems}
          onTransfer={onTransfer}
          onMerge={onMerge}
          onRequestBill={onRequestBill}
          onSettleBill={onSettleBill}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
