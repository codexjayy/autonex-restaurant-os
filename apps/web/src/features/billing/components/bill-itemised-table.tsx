import * as React from 'react';
import { Money, Badge, cn } from '@autonex/ui';
import { BillStatus } from '@autonex/shared';
import { BillDetail } from '../types/billing.types';

export interface BillItemisedTableProps {
  bill: BillDetail;
  onServiceChargeOptOutChange?: (optOut: boolean) => void;
  className?: string;
}

export function BillItemisedTable({
  bill,
  onServiceChargeOptOutChange,
  className,
}: BillItemisedTableProps) {
  const isPaid = bill.status === BillStatus.PAID;

  return (
    <div
      className={cn(
        'flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm select-none',
        className,
      )}
    >
      {/* Bill Header Info */}
      <div className="flex items-center justify-between border-b border-border pb-3 mb-3">
        <div>
          <span className="text-base font-extrabold text-foreground">{bill.billNumber}</span>
          <div className="flex items-center gap-2 mt-0.5">
            {bill.tableNumber && (
              <Badge variant="outline" className="font-bold text-xs">
                Table {bill.tableNumber}
              </Badge>
            )}
            <Badge variant="secondary" className="font-bold text-xs">
              {bill.orderType.replace('_', ' ')}
            </Badge>
          </div>
        </div>

        <div className="text-right">
          <Badge
            variant={isPaid ? 'success' : 'warning'}
            className="font-extrabold uppercase text-xs"
          >
            {isPaid ? 'PAID' : bill.status}
          </Badge>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {new Date(bill.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>
      </div>

      {/* Itemised Lines */}
      <div className="divide-y divide-border/40 max-h-72 overflow-y-auto pr-1">
        {bill.lines.map((line) => (
          <div key={line.id} className="py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-foreground truncate">{line.name}</div>
              <div className="text-xs text-muted-foreground">
                <span className="tabular-nums font-semibold">{line.quantity}</span> x{' '}
                <Money amountPaise={line.unitPricePaise} />
              </div>
            </div>
            <Money
              amountPaise={line.totalPricePaise}
              className="text-sm font-bold text-foreground shrink-0"
            />
          </div>
        ))}
      </div>

      {/* Breakdown and Taxes */}
      <div className="border-t border-border mt-3 pt-3 space-y-1.5 text-xs text-muted-foreground">
        <div className="flex justify-between">
          <span>Item Subtotal</span>
          <Money amountPaise={bill.subtotalPaise} />
        </div>

        {bill.discountPaise > 0 && (
          <div className="flex justify-between text-emerald-600 font-bold">
            <span>Discount</span>
            <Money amountPaise={-bill.discountPaise} />
          </div>
        )}

        <div className="flex justify-between">
          <span>CGST (2.5%)</span>
          <Money amountPaise={bill.cgstPaise} />
        </div>

        <div className="flex justify-between">
          <span>SGST (2.5%)</span>
          <Money amountPaise={bill.sgstPaise} />
        </div>

        {bill.serviceChargePaise > 0 && (
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={!bill.serviceChargeOptOut}
                onChange={(e) => onServiceChargeOptOutChange?.(!e.target.checked)}
                className="h-3.5 w-3.5 rounded text-primary border-border focus:ring-primary"
              />
              <span>Service Charge (CCPA Optional)</span>
            </label>
            <Money
              amountPaise={bill.serviceChargeOptOut ? 0 : bill.serviceChargePaise}
              className={bill.serviceChargeOptOut ? 'line-through opacity-50' : ''}
            />
          </div>
        )}

        {bill.deliveryChargePaise > 0 && (
          <div className="flex justify-between">
            <span>Delivery Fee</span>
            <Money amountPaise={bill.deliveryChargePaise} />
          </div>
        )}

        {bill.roundOffPaise !== 0 && (
          <div className="flex justify-between">
            <span>Round Off</span>
            <Money amountPaise={bill.roundOffPaise} signDisplay="always" />
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-2 text-base font-black text-foreground">
          <span>Total Net Payable</span>
          <Money amountPaise={bill.totalPaise} className="text-xl text-primary" />
        </div>
      </div>
    </div>
  );
}
