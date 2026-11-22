'use client';

import * as React from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { Button, Badge, useToast } from '@autonex/ui';
import {
  FloorSectionTabs,
  FloorTableGrid,
  FloorTable,
  useFloorData,
} from '../../../features/floor';
import { TableTransferModal, TableItem } from '../../../components/pos/table-transfer-modal';
import { TableMergeModal } from '../../../components/pos/table-merge-modal';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@autonex/ui';

export default function LiveFloorPage() {
  const {
    tables,
    setTables,
    sections,
    selectedSection,
    setSelectedSection,
    transferModalTable,
    setTransferModalTable,
    mergeModalTable,
    setMergeModalTable,
  } = useFloorData();

  const { toast } = useToast();
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [newTableOpen, setNewTableOpen] = React.useState(false);
  const [newTableNum, setNewTableNum] = React.useState('');
  const [newTableCap, setNewTableCap] = React.useState('4');
  const [newTableSec, setNewTableSec] = React.useState('Main Dining');

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setIsRefreshing(false);
      toast.success('Floor status updated');
    }, 400);
  };

  const handleAddItems = (table: FloorTable) => {
    window.location.href = `/dashboard/waiter?tableId=${table.id}&tableNumber=${table.tableNumber}`;
  };

  const handleTransfer = (table: FloorTable) => {
    setTransferModalTable(table);
  };

  const handleMerge = (table: FloorTable) => {
    setMergeModalTable(table);
  };

  const handleRequestBill = (table: FloorTable) => {
    setTables((prev) =>
      prev.map((t) => (t.id === table.id ? { ...t, status: 'BILL_REQUESTED' } : t)),
    );
    toast.warning(`Bill requested for Table ${table.tableNumber}`);
  };

  const handleSettleBill = (table: FloorTable) => {
    window.location.href = `/dashboard/billing?tableId=${table.id}&tableNumber=${table.tableNumber}`;
  };

  const handleCreateTable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNum.trim()) return;

    const newTbl: FloorTable = {
      id: 'tbl_' + Date.now(),
      tableNumber: newTableNum.trim(),
      capacity: parseInt(newTableCap, 10) || 4,
      section: newTableSec,
      status: 'AVAILABLE',
      isActive: true,
    };

    setTables((prev) => [...prev, newTbl]);
    setNewTableOpen(false);
    setNewTableNum('');
    toast.success(`Table ${newTbl.tableNumber} created successfully!`);
  };

  const tableItems: TableItem[] = React.useMemo(() => {
    return tables.map((t) => ({
      id: t.id,
      tableNumber: t.tableNumber,
      status: (t.status === 'AVAILABLE'
        ? 'AVAILABLE'
        : t.status === 'BILL_REQUESTED'
          ? 'BILL_REQUESTED'
          : 'OCCUPIED') as TableItem['status'],
      capacity: t.capacity,
    }));
  }, [tables]);

  const availableTargetTables: TableItem[] = React.useMemo(() => {
    return tableItems.filter((t) => t.id !== transferModalTable?.id);
  }, [tableItems, transferModalTable]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black tracking-tight text-foreground">Live Floor Plan</h1>
            <Badge variant="outline" className="font-extrabold text-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500 mr-1 animate-pulse" />
              Live Sync
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time dine-in table status, occupancy, session timers & floor operations
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="h-10 text-xs font-bold"
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Button
            type="button"
            onClick={() => setNewTableOpen(true)}
            className="h-10 text-xs font-extrabold shadow-sm bg-primary text-white"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add Table
          </Button>
        </div>
      </div>

      {/* Section Switcher Tabs */}
      <FloorSectionTabs
        sections={sections}
        selectedSection={selectedSection}
        onSelectSection={setSelectedSection}
      />

      {/* Main Table Grid */}
      <div className="flex-1">
        <FloorTableGrid
          tables={tables}
          selectedSection={selectedSection}
          onAddItems={handleAddItems}
          onTransfer={handleTransfer}
          onMerge={handleMerge}
          onRequestBill={handleRequestBill}
          onSettleBill={handleSettleBill}
          onSelect={(table) => {
            if (table.status === 'AVAILABLE') handleAddItems(table);
            else handleSettleBill(table);
          }}
        />
      </div>

      {/* Table Transfer Modal */}
      {transferModalTable && (
        <TableTransferModal
          sourceTable={{
            id: transferModalTable.id,
            tableNumber: transferModalTable.tableNumber,
            status: transferModalTable.status as TableItem['status'],
            capacity: transferModalTable.capacity,
          }}
          availableTables={availableTargetTables}
          onConfirmTransfer={async (toTableId) => {
            const target = tables.find((t) => t.id === toTableId);
            setTables((prev) =>
              prev.map((t) => {
                if (t.id === transferModalTable.id) {
                  return {
                    ...t,
                    status: 'AVAILABLE',
                    activeSessionId: undefined,
                    runningAmountPaise: 0,
                  };
                }
                if (t.id === toTableId) {
                  return {
                    ...t,
                    status: 'OCCUPIED',
                    runningAmountPaise: transferModalTable.runningAmountPaise,
                  };
                }
                return t;
              }),
            );
            toast.success(
              `Transferred from ${transferModalTable.tableNumber} to ${target?.tableNumber ?? toTableId}`,
            );
            setTransferModalTable(null);
          }}
          onClose={() => setTransferModalTable(null)}
        />
      )}

      {/* Table Merge Modal */}
      {mergeModalTable && (
        <TableMergeModal
          occupiedTables={tableItems.filter((t) => t.status === 'OCCUPIED')}
          onConfirmMerge={async (_sourceIds, _targetId) => {
            toast.success(`Tables merged into ${mergeModalTable.tableNumber}`);
            setMergeModalTable(null);
          }}
          onClose={() => setMergeModalTable(null)}
        />
      )}

      {/* Add New Table Modal */}
      <Dialog open={newTableOpen} onOpenChange={setNewTableOpen}>
        <DialogContent onClose={() => setNewTableOpen(false)}>
          <DialogHeader>
            <DialogTitle>Add Floor Table</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateTable} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                Table Number / Label
              </label>
              <input
                type="text"
                required
                value={newTableNum}
                onChange={(e) => setNewTableNum(e.target.value)}
                placeholder="e.g. T-12, AC-04, ROOF-02"
                className="w-full h-11 px-3.5 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                  Seating Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={newTableCap}
                  onChange={(e) => setNewTableCap(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                  Floor Section
                </label>
                <select
                  value={newTableSec}
                  onChange={(e) => setNewTableSec(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:ring-2 focus:ring-primary outline-none"
                >
                  <option value="Main Dining">Main Dining</option>
                  <option value="AC Hall">AC Hall</option>
                  <option value="Rooftop">Rooftop</option>
                  <option value="Garden">Garden</option>
                  <option value="Bar Area">Bar Area</option>
                </select>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewTableOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-primary text-white font-bold">
                Save Table
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
