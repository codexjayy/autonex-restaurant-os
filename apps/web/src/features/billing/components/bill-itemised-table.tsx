'use client';

import * as React from 'react';
import { Badge, Money, cn } from '@autonex/ui';
import { BillLineType, BillStatus, TaxMode, formatTableDisplayName } from '@autonex/shared';
import { CheckCircle2, Receipt } from 'lucide-react';
import type { BillSummaryDto } from '../../../lib/api-client';
import { formatGstRateLabel } from '../lib/billing-helpers';

export interface BillItemisedTableProps {
  bill: BillSummaryDto;
  className?: string;
}

function getStatusBadgeVariant(
  status: BillStatus,
): 'success' | 'warning' | 'destructive' | 'outline' {
  if (status === BillStatus.PAID) return 'success';
  if (status === BillStatus.VOID) return 'destructive';
  if (status === BillStatus.PARTIALLY_PAID) return 'warning';
  return 'outline';
}

export function BillItemisedTable({ bill, className }: BillItemisedTableProps) {
  const itemLines = bill.lines.filter((line) => line.lineType === BillLineType.ITEM);
  const halfGstLabel = formatGstRateLabel(bill.gstRateBps, true);
  const hasTaxes = bill.taxMode !== TaxMode.NONE && (bill.cgstPaise > 0 || bill.sgstPaise > 0);
  const serviceChargePaise = bill.serviceChargePaise ?? 0;
  const deliveryChargePaise = bill.deliveryChargePaise ?? 0;
  const isPaid = bill.status === BillStatus.PAID && bill.duePaise <= 0;

  return (
    <div
      data-testid="bill-itemised-table"
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm',
        className,
      )}
    >
      {/* Invoice Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Receipt className="h-4 w-4 text-primary" />
            <h3 className="text-lg font-extrabold tracking-tight text-slate-900">
              {bill.billNumber}
            </h3>
            <Badge
              variant={getStatusBadgeVariant(bill.status)}
              data-testid="selected-bill-status-badge"
              className="text-[11px] font-bold uppercase"
            >
              {bill.status.replace('_', ' ')}
            </Badge>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-900">
              {formatTableDisplayName(bill.tableNumber)}
              {bill.tableLabel ? ` · ${bill.tableLabel}` : ''}
            </span>
            {bill.taxMode === TaxMode.INCLUSIVE && (
              <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                GST Inclusive
              </span>
            )}
          </div>
        </div>

        <div className="text-left text-xs text-slate-500 sm:text-right">
          <div>
            Finalized{' '}
            <span className="font-medium text-slate-700">
              {new Date(bill.finalizedAt).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>
          {bill.paidAt && (
            <div className="mt-0.5 font-semibold text-emerald-700">
              Paid{' '}
              {new Date(bill.paidAt).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </div>
          )}
        </div>
      </div>

      <div className="p-5">
        {bill.status === BillStatus.VOID && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <span className="font-bold">Voided Bill:</span>{' '}
            {bill.voidReason || 'No reason recorded.'}
          </div>
        )}

        {/* Itemised Table — Natural Flow (No Cramped Nested Scrollbar) */}
        <div className="mb-1 flex items-center justify-between border-b border-slate-200 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <span>Item &amp; Quantity</span>
          <span>Amount</span>
        </div>

        <div className="divide-y divide-slate-100">
          {itemLines.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              No item lines recorded on this bill.
            </div>
          ) : (
            itemLines.map((line) => (
              <div key={line.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-semibold text-slate-900">
                    {line.description}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    <span className="font-semibold tabular-nums">{line.quantity}</span> ×{' '}
                    <Money amountPaise={line.unitAmountPaise} />
                  </div>
                </div>
                <Money
                  amountPaise={line.lineAmountPaise}
                  className="shrink-0 text-sm font-bold text-slate-900 tabular-nums"
                />
              </div>
            ))
          )}
        </div>

        {/* Totals Breakdown */}
        <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-600">
          <div className="flex justify-between">
            <span>Item Subtotal</span>
            <Money
              amountPaise={bill.subtotalPaise}
              className="font-medium text-slate-900 tabular-nums"
            />
          </div>

          {bill.discountPaise > 0 && (
            <div className="flex justify-between gap-2 font-semibold text-emerald-700">
              <span className="truncate">
                Discount{bill.discountReason ? ` (${bill.discountReason})` : ''}
              </span>
              <Money amountPaise={-bill.discountPaise} className="shrink-0 tabular-nums" />
            </div>
          )}

          {(bill.couponDiscountPaise ?? 0) > 0 && (
            <div className="flex justify-between font-semibold text-emerald-700">
              <span>Coupon Discount</span>
              <Money amountPaise={-(bill.couponDiscountPaise ?? 0)} className="tabular-nums" />
            </div>
          )}

          {(bill.loyaltyDiscountPaise ?? 0) > 0 && (
            <div className="flex justify-between font-semibold text-emerald-700">
              <span>Loyalty Redemption</span>
              <Money amountPaise={-(bill.loyaltyDiscountPaise ?? 0)} className="tabular-nums" />
            </div>
          )}

          {hasTaxes && (
            <>
              <div className="flex justify-between">
                <span>CGST ({halfGstLabel})</span>
                <Money amountPaise={bill.cgstPaise} className="tabular-nums" />
              </div>
              <div className="flex justify-between">
                <span>SGST ({halfGstLabel})</span>
                <Money amountPaise={bill.sgstPaise} className="tabular-nums" />
              </div>
            </>
          )}

          {serviceChargePaise > 0 && !bill.serviceChargeOptOut && (
            <div className="flex justify-between">
              <span>Service Charge</span>
              <Money amountPaise={serviceChargePaise} className="tabular-nums" />
            </div>
          )}

          {deliveryChargePaise > 0 && (
            <div className="flex justify-between">
              <span>Delivery Charge</span>
              <Money amountPaise={deliveryChargePaise} className="tabular-nums" />
            </div>
          )}

          {bill.roundOffPaise !== 0 && (
            <div className="flex justify-between">
              <span>Round Off</span>
              <Money
                amountPaise={bill.roundOffPaise}
                signDisplay="always"
                className="tabular-nums"
              />
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-bold text-slate-900">
            <span>Final Bill Total</span>
            <Money
              amountPaise={bill.totalPaise}
              className="text-base font-extrabold tabular-nums"
            />
          </div>

          {(bill.paidPaise > 0 || bill.refundedPaise > 0) && (
            <>
              <div className="flex justify-between font-semibold text-emerald-700">
                <span>Total Collected</span>
                <Money amountPaise={bill.netPaidPaise} className="tabular-nums" />
              </div>
              {bill.refundedPaise > 0 && (
                <div className="flex justify-between font-semibold text-amber-700">
                  <span>Refunded</span>
                  <Money amountPaise={bill.refundedPaise} className="tabular-nums" />
                </div>
              )}
            </>
          )}

          {/* Prominent Balance Due or Fully Paid Callout */}
          {isPaid ? (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Fully Paid
              </span>
              <Money
                amountPaise={0}
                data-testid="selected-bill-due"
                className="text-lg font-extrabold text-emerald-700 tabular-nums"
              />
            </div>
          ) : (
            <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-900 px-4 py-3 text-white">
              <span className="text-sm font-bold">Balance Due</span>
              <Money
                amountPaise={bill.duePaise}
                data-testid="selected-bill-due"
                className={cn(
                  'text-xl font-black tabular-nums',
                  bill.duePaise > 0 ? 'text-primary' : 'text-emerald-400',
                )}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
