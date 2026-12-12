'use client';

import * as React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, Button, Money } from '@autonex/ui';
import { BillLineType, BillStatus, generateThermalReceiptEscPos } from '@autonex/shared';
import { CheckCircle2, FileDown, Printer } from 'lucide-react';
import type { BillSummaryDto } from '../../../lib/api-client';
import {
  formatGstRateLabel,
  getEscPosPaymentMode,
  getPrimaryPaymentModeLabel,
} from '../lib/billing-helpers';

export interface ReceiptModalProps {
  open: boolean;
  bill: BillSummaryDto | null;
  receiptFooter?: string | null;
  downloadingPdf?: boolean;
  onDownloadPdf?: () => void;
  onClose: () => void;
}

export function ReceiptModal({
  open,
  bill,
  receiptFooter,
  downloadingPdf = false,
  onDownloadPdf,
  onClose,
}: ReceiptModalProps) {
  if (!bill) return null;

  const outletName = bill.outletNameSnapshot;
  const outletAddress = bill.outletAddressSnapshot;
  const gstin = bill.gstinSnapshot;
  const footerText = receiptFooter || bill.receiptFooter || 'Thank you for dining with us!';
  const halfGstLabel = formatGstRateLabel(bill.gstRateBps, true);
  const paymentModeLabel = getPrimaryPaymentModeLabel(bill);
  const itemLines = bill.lines.filter((l) => l.lineType === BillLineType.ITEM);

  const handlePrint = () => {
    try {
      generateThermalReceiptEscPos({
        restaurantName: outletName,
        addressLines: outletAddress ? [outletAddress] : [],
        gstin: gstin || '',
        invoiceNumber: bill.billNumber,
        dateTime: bill.paidAt || bill.finalizedAt || bill.createdAt,
        tableNumber: bill.tableNumber,
        orderType: bill.orderType ?? 'DINE_IN',
        lines: itemLines.map((l) => ({
          name: l.description,
          quantity: l.quantity,
          ratePaise: l.unitAmountPaise,
          amountPaise: l.lineAmountPaise,
        })),
        subtotalPaise: bill.subtotalPaise,
        discountPaise: bill.discountPaise,
        cgstPaise: bill.cgstPaise,
        sgstPaise: bill.sgstPaise,
        totalPaise: bill.totalPaise,
        paymentMode: getEscPosPaymentMode(bill),
        footerMessage: footerText,
      });
    } catch {
      // Browser print fallback remains active even if ESC/POS string fails on sparse fields
    }
    window.print();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent onClose={onClose} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            {bill.status === BillStatus.PAID ? 'Paid Tax Receipt' : 'Bill Receipt Preview'}
          </DialogTitle>
        </DialogHeader>

        {/* 80mm Thermal Receipt Preview */}
        <div
          data-testid="receipt-modal-preview"
          className="receipt-print-area font-mono text-xs border border-dashed border-border bg-card p-4 rounded-xl space-y-2 select-text"
        >
          <div className="text-center space-y-0.5">
            <div className="font-bold text-sm tracking-wider uppercase">{outletName}</div>
            {outletAddress && (
              <div className="text-[11px] text-muted-foreground">{outletAddress}</div>
            )}
            {gstin && <div className="text-[11px] text-muted-foreground">GSTIN: {gstin}</div>}
          </div>

          <div className="border-t border-dashed border-border pt-1.5 flex justify-between text-[11px]">
            <span>Bill: {bill.billNumber}</span>
            <span>{new Date(bill.finalizedAt || bill.createdAt).toLocaleDateString('en-IN')}</span>
          </div>
          <div className="flex justify-between text-[11px]">
            <span>Table: {bill.tableNumber}</span>
            <span>Mode: {paymentModeLabel}</span>
          </div>

          <div className="border-t border-dashed border-border pt-1.5 space-y-1">
            {itemLines.map((l) => (
              <div key={l.id} className="flex justify-between gap-2">
                <span className="truncate">
                  {l.description} × {l.quantity}
                </span>
                <Money amountPaise={l.lineAmountPaise} className="shrink-0 tabular-nums" />
              </div>
            ))}
          </div>

          <div className="border-t border-dashed border-border pt-1.5 space-y-0.5">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <Money amountPaise={bill.subtotalPaise} />
            </div>
            {bill.discountPaise > 0 && (
              <div className="flex justify-between">
                <span>Discount</span>
                <Money amountPaise={-bill.discountPaise} />
              </div>
            )}
            {(bill.cgstPaise > 0 || bill.sgstPaise > 0) && (
              <>
                <div className="flex justify-between">
                  <span>CGST ({halfGstLabel})</span>
                  <Money amountPaise={bill.cgstPaise} />
                </div>
                <div className="flex justify-between">
                  <span>SGST ({halfGstLabel})</span>
                  <Money amountPaise={bill.sgstPaise} />
                </div>
              </>
            )}
            {bill.roundOffPaise !== 0 && (
              <div className="flex justify-between">
                <span>Round Off</span>
                <Money amountPaise={bill.roundOffPaise} signDisplay="always" />
              </div>
            )}
            <div className="flex justify-between font-bold text-sm border-t border-dashed border-border pt-1">
              <span>TOTAL</span>
              <Money amountPaise={bill.totalPaise} />
            </div>
            {bill.netPaidPaise > 0 && (
              <div className="flex justify-between text-[11px]">
                <span>Collected</span>
                <Money amountPaise={bill.netPaidPaise} />
              </div>
            )}
            {bill.duePaise > 0 && (
              <div className="flex justify-between text-[11px] font-bold">
                <span>Balance Due</span>
                <Money amountPaise={bill.duePaise} />
              </div>
            )}
          </div>

          <div className="text-center text-[10px] text-muted-foreground pt-2">{footerText}</div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2 mt-4">
          <Button onClick={handlePrint} variant="outline" className="flex-1 h-10 text-xs font-bold">
            <Printer className="h-4 w-4 mr-1.5" />
            Print
          </Button>
          {onDownloadPdf && (
            <Button
              onClick={onDownloadPdf}
              disabled={downloadingPdf}
              variant="outline"
              className="flex-1 h-10 text-xs font-bold"
            >
              <FileDown className="h-4 w-4 mr-1.5" />
              {downloadingPdf ? 'Downloading...' : 'PDF Receipt'}
            </Button>
          )}
          <Button onClick={onClose} className="h-10 px-5 text-xs font-bold">
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
