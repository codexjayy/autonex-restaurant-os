import * as React from 'react';
import {
  Users,
  Clock,
  Receipt,
  MoreVertical,
  Plus,
  ArrowRightLeft,
  Merge,
  CreditCard,
} from 'lucide-react';
import { Badge, Money, cn } from '@autonex/ui';
import { FloorTable } from '../types/floor.types';

export interface FloorTableCardProps {
  table: FloorTable;
  onAddItems: (table: FloorTable) => void;
  onTransfer: (table: FloorTable) => void;
  onMerge: (table: FloorTable) => void;
  onRequestBill: (table: FloorTable) => void;
  onSettleBill: (table: FloorTable) => void;
  onSelect: (table: FloorTable) => void;
}

export function FloorTableCard({
  table,
  onAddItems,
  onTransfer,
  onMerge,
  onRequestBill,
  onSettleBill,
  onSelect,
}: FloorTableCardProps) {
  const [showMenu, setShowMenu] = React.useState(false);

  // Compute elapsed time string
  const elapsedTime = React.useMemo(() => {
    if (!table.sessionStartedAt) return null;
    const diffMs = Date.now() - new Date(table.sessionStartedAt).getTime();
    const mins = Math.max(0, Math.floor(diffMs / 60000));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }, [table.sessionStartedAt]);

  const isOccupied = table.status === 'OCCUPIED';
  const isBillRequested = table.status === 'BILL_REQUESTED';
  const isAvailable = table.status === 'AVAILABLE';

  return (
    <div
      onClick={() => onSelect(table)}
      className={cn(
        'relative flex flex-col justify-between p-4 rounded-2xl border transition-all duration-150 shadow-sm min-h-[140px] select-none cursor-pointer',
        isAvailable && 'bg-card border-border hover:border-emerald-500/70 hover:shadow-md',
        isOccupied &&
          'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700 hover:shadow-md',
        isBillRequested &&
          'bg-amber-100/70 dark:bg-amber-900/40 border-amber-500 animate-bill-pulse',
        !table.isActive && 'opacity-40 grayscale pointer-events-none',
      )}
    >
      {/* Header: Table # and Capacity */}
      <div className="flex items-start justify-between">
        <div>
          <span className="text-xl font-black tracking-tight text-foreground">
            {table.tableNumber}
          </span>
          <span className="text-xs text-muted-foreground block font-medium">{table.section}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <Badge
            variant={
              isAvailable
                ? 'success'
                : isBillRequested
                  ? 'warning'
                  : isOccupied
                    ? 'secondary'
                    : 'outline'
            }
            className="text-[10px] font-bold"
          >
            {isBillRequested ? 'Bill Requested' : table.status}
          </Badge>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
            className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
            aria-label="Table actions menu"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Center Details: Running time, Guests, Waiter */}
      <div className="my-2 space-y-1">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            <span>{table.capacity} Seats</span>
          </span>

          {elapsedTime && (
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
              <Clock className="h-3.5 w-3.5" />
              <span>{elapsedTime}</span>
            </span>
          )}
        </div>

        {table.assignedWaiter && (
          <div className="text-[11px] text-muted-foreground truncate">
            Waiter: <span className="font-semibold text-foreground">{table.assignedWaiter}</span>
          </div>
        )}
      </div>

      {/* Footer: Running Bill Amount & Quick Actions */}
      <div className="flex items-center justify-between pt-2 border-t border-border/40">
        <div>
          {table.runningAmountPaise !== undefined && table.runningAmountPaise > 0 ? (
            <Money
              amountPaise={table.runningAmountPaise}
              className="text-base font-black text-foreground"
            />
          ) : (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Available
            </span>
          )}
        </div>

        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {isAvailable ? (
            <button
              type="button"
              onClick={() => onAddItems(table)}
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              New Order
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onAddItems(table)}
                className="p-1.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground"
                title="Add Items"
              >
                <Plus className="h-4 w-4" />
              </button>
              {isBillRequested ? (
                <button
                  type="button"
                  onClick={() => onSettleBill(table)}
                  className="flex items-center gap-1 px-2 py-1 text-xs font-bold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Settle
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onRequestBill(table)}
                  className="p-1.5 rounded-lg border border-border bg-card hover:bg-muted text-amber-600"
                  title="Request Bill"
                >
                  <Receipt className="h-4 w-4" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Context Menu Dropdown */}
      {showMenu && (
        <div
          className="absolute right-3 top-10 z-20 w-48 rounded-xl border border-border bg-card p-1 shadow-xl animate-in zoom-in-95 duration-100 text-sm"
          onClick={(e) => {
            e.stopPropagation();
            setShowMenu(false);
          }}
        >
          <button
            type="button"
            onClick={() => onAddItems(table)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-foreground hover:bg-muted"
          >
            <Plus className="h-4 w-4" />
            Add Items
          </button>
          {isOccupied && (
            <>
              <button
                type="button"
                onClick={() => onTransfer(table)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-foreground hover:bg-muted"
              >
                <ArrowRightLeft className="h-4 w-4" />
                Transfer Table
              </button>
              <button
                type="button"
                onClick={() => onMerge(table)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-foreground hover:bg-muted"
              >
                <Merge className="h-4 w-4" />
                Merge Tables
              </button>
              <button
                type="button"
                onClick={() => onRequestBill(table)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-amber-600 hover:bg-muted"
              >
                <Receipt className="h-4 w-4" />
                Print / Bill Request
              </button>
              <button
                type="button"
                onClick={() => onSettleBill(table)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-emerald-600 hover:bg-muted"
              >
                <CreditCard className="h-4 w-4" />
                Settle Payment
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
