'use client';

import React, { useState } from 'react';
import { formatInrFromPaise } from '@autonex/shared';
import type { CategorySalesRowDto, DailySalesRowDto, HourlyBucketDto } from '@/lib/api-client';

function formatShortDate(isoDate: string): string {
  const dt = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

/**
 * Horizontal stacked payment mix bar driven strictly by real payment breakdown totals.
 */
export function PaymentMixBar({
  cashPaise,
  upiPaise,
  cardPaise,
  otherPaise,
}: {
  cashPaise: number;
  upiPaise: number;
  cardPaise: number;
  otherPaise: number;
}) {
  const total = cashPaise + upiPaise + cardPaise + otherPaise;
  if (total <= 0) {
    return (
      <div
        className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
        aria-label="No payments collected"
      />
    );
  }

  const segments = [
    { key: 'cash', label: 'Cash', value: cashPaise, color: 'bg-emerald-500' },
    { key: 'upi', label: 'UPI', value: upiPaise, color: 'bg-blue-500' },
    { key: 'card', label: 'Card', value: cardPaise, color: 'bg-indigo-500' },
    { key: 'other', label: 'Other', value: otherPaise, color: 'bg-slate-400' },
  ].filter((s) => s.value > 0);

  return (
    <div
      className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
      role="img"
      aria-label="Payment method collection share"
    >
      {segments.map((seg) => {
        const pct = (seg.value / total) * 100;
        return (
          <div
            key={seg.key}
            style={{ width: `${Math.max(pct, 2)}%` }}
            className={`${seg.color} transition-all`}
            title={`${seg.label}: ${formatInrFromPaise(seg.value)} (${pct.toFixed(1)}%)`}
          />
        );
      })}
    </div>
  );
}

/**
 * Interactive Daily Net Sales bar chart driven strictly by SalesReportDto.dailySales.
 */
export function DailySalesChart({ rows }: { rows: DailySalesRowDto[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!rows || rows.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
        No settled sales recorded for this date range.
      </div>
    );
  }

  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const maxSales = Math.max(...ordered.map((r) => r.netSalesPaise), 1);
  const activeRow = hoveredIdx !== null ? ordered[hoveredIdx] : ordered[ordered.length - 1];

  return (
    <div className="space-y-3" data-testid="reports-daily-sales-chart">
      {/* Live tooltip header */}
      {activeRow && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-orange-500" />
            <span className="font-bold text-slate-900">{formatShortDate(activeRow.date)}</span>
            <span className="text-slate-500">· {activeRow.ordersCount} orders</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span className="text-slate-600">
              Gross:{' '}
              <strong className="text-slate-900">
                {formatInrFromPaise(activeRow.grossSalesPaise)}
              </strong>
            </span>
            <span className="text-slate-600">
              Net:{' '}
              <strong className="text-emerald-700">
                {formatInrFromPaise(activeRow.netSalesPaise)}
              </strong>
            </span>
            <span className="text-slate-600">
              GST:{' '}
              <strong className="text-slate-800">{formatInrFromPaise(activeRow.taxPaise)}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Bars */}
      <div className="flex h-44 items-end gap-1.5 sm:gap-2 rounded-xl border border-slate-100 bg-white px-3 pt-4 pb-2">
        {ordered.map((row, idx) => {
          const heightPct =
            row.netSalesPaise > 0 ? Math.max((row.netSalesPaise / maxSales) * 100, 6) : 2;
          const isHovered = hoveredIdx === idx;
          return (
            <button
              key={row.date}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onFocus={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="group flex flex-1 min-w-[24px] flex-col items-center justify-end h-full focus:outline-none"
              aria-label={`${formatShortDate(row.date)}: ${formatInrFromPaise(row.netSalesPaise)}, ${row.ordersCount} orders`}
            >
              <div className="flex w-full max-w-[44px] flex-1 items-end">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-md transition-all ${
                    isHovered
                      ? 'bg-orange-500'
                      : row.netSalesPaise > 0
                        ? 'bg-slate-900/85 group-hover:bg-orange-500'
                        : 'bg-slate-200'
                  }`}
                />
              </div>
              <span className="mt-1.5 truncate max-w-full text-[10px] font-medium text-slate-500">
                {formatShortDate(row.date)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Interactive 24-hour activity bar chart driven strictly by HourlyReportDto.hourlyBuckets.
 */
export function HourlyActivityChart({
  buckets,
  peakHours,
}: {
  buckets: HourlyBucketDto[];
  peakHours: Array<{ hour: number }>;
}) {
  const peakSet = new Set(peakHours.map((p) => p.hour));
  const activeBuckets = buckets.filter((b) => b.orderCount > 0);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  if (activeBuckets.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
        No hourly order activity recorded for this period.
      </div>
    );
  }

  const maxOrders = Math.max(...buckets.map((b) => b.orderCount), 1);
  const defaultBucket = activeBuckets.reduce(
    (best, cur) => (cur.orderCount > best.orderCount ? cur : best),
    activeBuckets[0]!,
  );
  const currentBucket =
    hoveredHour !== null
      ? (buckets.find((b) => b.hour === hoveredHour) ?? defaultBucket)
      : defaultBucket;

  return (
    <div className="space-y-3" data-testid="reports-hourly-chart">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              peakSet.has(currentBucket.hour) ? 'bg-orange-500' : 'bg-slate-900'
            }`}
          />
          <span className="font-bold text-slate-900">{currentBucket.label}</span>
          {peakSet.has(currentBucket.hour) && (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-700">
              Peak Hour
            </span>
          )}
        </div>
        <div className="flex items-center gap-4 tabular-nums">
          <span className="text-slate-600">
            Orders: <strong className="text-slate-900">{currentBucket.orderCount}</strong>
          </span>
          <span className="text-slate-600">
            Sales:{' '}
            <strong className="text-emerald-700">
              {formatInrFromPaise(currentBucket.salesPaise)}
            </strong>
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="flex h-44 min-w-[540px] items-end gap-1 rounded-xl border border-slate-100 bg-white px-2 pt-4 pb-2">
          {buckets.map((b) => {
            const pct = b.orderCount > 0 ? Math.max((b.orderCount / maxOrders) * 100, 8) : 3;
            const isPeak = peakSet.has(b.hour);
            const isHovered = hoveredHour === b.hour;
            return (
              <button
                key={b.hour}
                type="button"
                onMouseEnter={() => setHoveredHour(b.hour)}
                onFocus={() => setHoveredHour(b.hour)}
                onMouseLeave={() => setHoveredHour(null)}
                className="group flex flex-1 flex-col items-center justify-end h-full focus:outline-none"
                aria-label={`${b.label}: ${b.orderCount} orders, ${formatInrFromPaise(b.salesPaise)}`}
              >
                <div className="flex w-full flex-1 items-end px-0.5">
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t transition-all ${
                      isHovered
                        ? 'bg-orange-500'
                        : isPeak
                          ? 'bg-orange-500/85'
                          : b.orderCount > 0
                            ? 'bg-slate-800/85 group-hover:bg-orange-500'
                            : 'bg-slate-200/80'
                    }`}
                  />
                </div>
                <span className="mt-1.5 text-[9px] font-medium text-slate-400">
                  {b.hour % 3 === 0 ? `${String(b.hour).padStart(2, '0')}h` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Category revenue share horizontal progress bars.
 */
export function CategoryShareBars({ categories }: { categories: CategorySalesRowDto[] }) {
  if (!categories || categories.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
        No category sales recorded in this period.
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="reports-category-bars">
      {categories.map((cat, idx) => {
        const pct = Math.min(100, Math.max(0, cat.percentageBps / 100));
        return (
          <div key={`${cat.categoryId ?? cat.categoryName}-${idx}`} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-slate-900 truncate">{cat.categoryName}</span>
                <span className="text-[11px] text-slate-500 shrink-0">
                  {cat.quantitySold} items
                </span>
              </div>
              <div className="flex items-center gap-2 tabular-nums shrink-0">
                <span className="font-bold text-slate-900">
                  {formatInrFromPaise(cat.totalSalesPaise)}
                </span>
                <span className="w-11 text-right text-[11px] font-semibold text-orange-600">
                  {pct.toFixed(1)}%
                </span>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                style={{ width: `${Math.max(pct, 1.5)}%` }}
                className="h-full rounded-full bg-slate-900 transition-all"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
