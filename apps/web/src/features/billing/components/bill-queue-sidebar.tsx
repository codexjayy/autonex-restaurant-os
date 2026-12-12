'use client';

import * as React from 'react';
import { Badge, Button, Input, Money, cn } from '@autonex/ui';
import { BillStatus, DiningSessionStatus, formatTableDisplayName } from '@autonex/shared';
import {
  BellRing,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Receipt,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { BillSummaryDto } from '../../../lib/api-client';
import type { BillableFloorSessionRow } from '../lib/billing-helpers';

export interface BillQueueSidebarProps {
  bills: BillSummaryDto[];
  billableSessions: BillableFloorSessionRow[];
  selectedBillId: string | null;
  statusFilter: BillStatus | 'ALL';
  searchQuery: string;
  loading: boolean;
  generatingSessionId: string | null;
  onStatusFilterChange: (next: BillStatus | 'ALL') => void;
  onSearchQueryChange: (next: string) => void;
  onSelectBill: (billId: string) => void;
  onGenerateSessionBill: (sessionId: string) => void;
}

const STATUS_FILTERS: Array<{ label: string; value: BillStatus | 'ALL' }> = [
  { label: 'All', value: 'ALL' },
  { label: 'Open', value: BillStatus.OPEN },
  { label: 'Partial', value: BillStatus.PARTIALLY_PAID },
  { label: 'Paid', value: BillStatus.PAID },
  { label: 'Void', value: BillStatus.VOID },
];

const BILLS_PER_PAGE = 8;

export function BillQueueSidebar({
  bills,
  billableSessions,
  selectedBillId,
  statusFilter,
  searchQuery,
  loading,
  generatingSessionId,
  onStatusFilterChange,
  onSearchQueryChange,
  onSelectBill,
  onGenerateSessionBill,
}: BillQueueSidebarProps) {
  const [page, setPage] = React.useState(1);

  const totalPages = Math.max(1, Math.ceil(bills.length / BILLS_PER_PAGE));

  // Reset to page 1 when filter/search changes; keep page within bounds
  React.useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQuery]);

  React.useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  // Sort bill-requested sessions first so staff immediately see tables needing checkout attention
  const sortedSessions = React.useMemo(() => {
    return [...billableSessions].sort((a, b) => {
      const aReq = a.sessionStatus === DiningSessionStatus.BILL_REQUESTED ? 0 : 1;
      const bReq = b.sessionStatus === DiningSessionStatus.BILL_REQUESTED ? 0 : 1;
      if (aReq !== bReq) return aReq - bReq;
      return a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true });
    });
  }, [billableSessions]);

  const billRequestedCount = sortedSessions.filter(
    (s) => s.sessionStatus === DiningSessionStatus.BILL_REQUESTED,
  ).length;

  const paginatedBills = React.useMemo(() => {
    const start = (page - 1) * BILLS_PER_PAGE;
    return bills.slice(start, start + BILLS_PER_PAGE);
  }, [bills, page]);

  return (
    <aside className="space-y-4">
      {/* Active Dining Sessions */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Active Sessions ({sortedSessions.length})
            </h2>
            <p className="text-[11px] text-slate-500">Tables with open orders ready for billing</p>
          </div>
          {billRequestedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
              <BellRing className="h-3 w-3 text-amber-700" />
              {billRequestedCount} Bill Req.
            </span>
          )}
        </div>

        {loading && sortedSessions.length === 0 ? (
          <div className="space-y-2 py-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : sortedSessions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-5 text-center text-xs text-slate-500">
            No active dining tables with unbilled orders right now.
          </div>
        ) : (
          <div className="space-y-2.5">
            {sortedSessions.map((row) => {
              const isBillRequested = row.sessionStatus === DiningSessionStatus.BILL_REQUESTED;
              const hasActiveBill = Boolean(row.activeBillId);
              const isGenerating = generatingSessionId === row.sessionId;
              const isSelected = Boolean(row.activeBillId && selectedBillId === row.activeBillId);

              return (
                <div
                  key={row.sessionId}
                  data-testid={`billable-session-${row.tableNumber}`}
                  className={cn(
                    'rounded-xl border p-3 text-xs transition-all',
                    isSelected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/40'
                      : isBillRequested
                        ? 'border-amber-300 bg-amber-50/50'
                        : 'border-slate-200 bg-slate-50/50',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {formatTableDisplayName(row.tableNumber)}
                        {row.tableLabel ? ` · ${row.tableLabel}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {row.activeOrdersCount} order round{row.activeOrdersCount === 1 ? '' : 's'}
                      </p>
                    </div>
                    <Badge
                      variant={isBillRequested ? 'warning' : 'outline'}
                      className={cn(
                        'shrink-0 text-[10px] font-bold',
                        isBillRequested && 'border-amber-300 bg-amber-100 text-amber-900',
                      )}
                    >
                      {isBillRequested ? 'Bill Requested' : 'Dining'}
                    </Badge>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                    <div>
                      <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">
                        Running Bill
                      </span>
                      <Money
                        amountPaise={row.runningTotalPaise}
                        className="text-sm font-bold text-slate-900 tabular-nums"
                      />
                    </div>

                    {hasActiveBill && row.activeBillId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? 'default' : 'outline'}
                        onClick={() => onSelectBill(row.activeBillId!)}
                        className="h-8 px-3 text-xs font-bold"
                      >
                        <Receipt className="mr-1.5 h-3.5 w-3.5" />
                        View Bill
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isGenerating}
                        onClick={() => onGenerateSessionBill(row.sessionId)}
                        data-testid={`generate-bill-btn-${row.tableNumber}`}
                        className="h-8 px-3 text-xs font-bold"
                      >
                        {isGenerating ? (
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FilePlus2 className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        {isGenerating ? 'Generating...' : 'Generate Bill'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Searchable, Paginated Outlet Bills */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Outlet Bills ({bills.length})</h2>
            <p className="text-[11px] text-slate-500">Search invoices by bill number or table</p>
          </div>
        </div>

        <div className="relative mb-2.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search invoice # or table..."
            data-testid="bills-search-input"
            className="h-9 pl-8 pr-8 text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear bill search"
              onClick={() => onSearchQueryChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => onStatusFilterChange(f.value)}
              className={cn(
                'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                statusFilter === f.value
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading && bills.length === 0 ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : bills.length === 0 ? (
          <div
            data-testid="bills-empty-state"
            className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center text-xs text-slate-500"
          >
            No bills match the current search or status filter.
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {paginatedBills.map((bill) => {
                const isSelected = bill.id === selectedBillId;
                const isUnpaid = bill.duePaise > 0 && bill.status !== BillStatus.VOID;
                return (
                  <button
                    key={bill.id}
                    type="button"
                    data-testid={`bill-row-${bill.billNumber}`}
                    onClick={() => onSelectBill(bill.id)}
                    className={cn(
                      'w-full rounded-xl border p-3 text-left transition-all',
                      isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-slate-900">
                        {bill.billNumber}
                      </span>
                      <Badge
                        variant={
                          bill.status === BillStatus.PAID
                            ? 'success'
                            : bill.status === BillStatus.VOID
                              ? 'destructive'
                              : bill.status === BillStatus.PARTIALLY_PAID
                                ? 'warning'
                                : 'outline'
                        }
                        className="shrink-0 text-[10px] font-bold"
                      >
                        {bill.status.replace('_', ' ')}
                      </Badge>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-slate-600">
                        {formatTableDisplayName(bill.tableNumber)}
                      </span>
                      <Money
                        amountPaise={isUnpaid ? bill.duePaise : bill.totalPaise}
                        className={cn(
                          'font-bold tabular-nums',
                          isUnpaid ? 'text-primary' : 'text-slate-900',
                        )}
                      />
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{isUnpaid ? 'Balance Due' : 'Total Paid'}</span>
                      <span>
                        {new Date(bill.finalizedAt || bill.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5 text-xs font-semibold"
                >
                  <ChevronLeft className="mr-1 h-3.5 w-3.5" />
                  Prev
                </Button>
                <span className="font-medium text-slate-600 tabular-nums">
                  Page {page} of {totalPages}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5 text-xs font-semibold"
                >
                  Next
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </aside>
  );
}
