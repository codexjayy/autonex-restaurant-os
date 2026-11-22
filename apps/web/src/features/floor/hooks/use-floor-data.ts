'use client';

import * as React from 'react';
import { FloorTable, FloorSection } from '../types/floor.types';

export function useFloorData() {
  const [selectedSection, setSelectedSection] = React.useState('ALL');
  const [activeTable, setActiveTable] = React.useState<FloorTable | null>(null);
  const [transferModalTable, setTransferModalTable] = React.useState<FloorTable | null>(null);
  const [mergeModalTable, setMergeModalTable] = React.useState<FloorTable | null>(null);
  const [isNewTableModalOpen, setIsNewTableModalOpen] = React.useState(false);

  // Mock initial tables for immediate responsiveness if API hasn't loaded yet
  const [tables, setTables] = React.useState<FloorTable[]>([
    {
      id: 'tbl_t1',
      tableNumber: 'T-01',
      capacity: 4,
      section: 'Main Dining',
      status: 'OCCUPIED',
      isActive: true,
      runningAmountPaise: 125000,
      sessionStartedAt: new Date(Date.now() - 25 * 60000).toISOString(),
      assignedWaiter: 'Rahul S.',
    },
    {
      id: 'tbl_t2',
      tableNumber: 'T-02',
      capacity: 2,
      section: 'Main Dining',
      status: 'AVAILABLE',
      isActive: true,
    },
    {
      id: 'tbl_t3',
      tableNumber: 'T-03',
      capacity: 6,
      section: 'Main Dining',
      status: 'BILL_REQUESTED',
      isActive: true,
      runningAmountPaise: 384000,
      sessionStartedAt: new Date(Date.now() - 48 * 60000).toISOString(),
      assignedWaiter: 'Pooja V.',
    },
    {
      id: 'tbl_a1',
      tableNumber: 'AC-01',
      capacity: 4,
      section: 'AC Hall',
      status: 'AVAILABLE',
      isActive: true,
    },
    {
      id: 'tbl_a2',
      tableNumber: 'AC-02',
      capacity: 8,
      section: 'AC Hall',
      status: 'OCCUPIED',
      isActive: true,
      runningAmountPaise: 540000,
      sessionStartedAt: new Date(Date.now() - 15 * 60000).toISOString(),
      assignedWaiter: 'Rahul S.',
    },
    {
      id: 'tbl_r1',
      tableNumber: 'ROOF-01',
      capacity: 4,
      section: 'Rooftop',
      status: 'AVAILABLE',
      isActive: true,
    },
  ]);

  const sections = React.useMemo<FloorSection[]>(() => {
    const map = new Map<string, { total: number; occupied: number }>();
    tables.forEach((t) => {
      const cur = map.get(t.section) ?? { total: 0, occupied: 0 };
      cur.total += 1;
      if (t.status === 'OCCUPIED' || t.status === 'BILL_REQUESTED') {
        cur.occupied += 1;
      }
      map.set(t.section, cur);
    });

    return Array.from(map.entries()).map(([name, counts]) => ({
      id: 'sec_' + name.toLowerCase().replace(/\s+/g, '_'),
      name,
      tableCount: counts.total,
      occupiedCount: counts.occupied,
    }));
  }, [tables]);

  return {
    tables,
    setTables,
    sections,
    selectedSection,
    setSelectedSection,
    activeTable,
    setActiveTable,
    transferModalTable,
    setTransferModalTable,
    mergeModalTable,
    setMergeModalTable,
    isNewTableModalOpen,
    setIsNewTableModalOpen,
  };
}
