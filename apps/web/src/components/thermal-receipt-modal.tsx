'use client';

import React, { useState } from 'react';
import { HelpCircle, Printer, X } from 'lucide-react';
import {
  BillLineType,
  BillSummaryDto,
  formatInrFromPaise,
  PaymentStatus,
  TaxMode,
} from '@autonex/shared';

export interface ThermalReceiptModalProps {
  bill: BillSummaryDto;
  onClose: () => void;
  defaultPaperWidth?: '58mm' | '80mm';
}

export function ThermalReceiptModal({
  bill,
  onClose,
  defaultPaperWidth = '80mm',
}: ThermalReceiptModalProps) {
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>(defaultPaperWidth);
  const [showGuide, setShowGuide] = useState(false);

  const isTaxInvoice = bill.taxMode !== TaxMode.NONE && bill.gstRateBps > 0;
  const is58mm = paperWidth === '58mm';
  const widthPx = is58mm ? '220px' : '302px';

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 print:static print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #autonex-receipt-print-sheet,
          #autonex-receipt-print-sheet * {
            visibility: visible;
          }
          #autonex-receipt-print-sheet {
            position: absolute;
            left: 0;
            top: 0;
            margin: 0;
            box-shadow: none !important;
            border: none !important;
            width: ${is58mm ? '58mm' : '80mm'} !important;
            padding: 2mm !important;
          }
        }
      `}</style>

      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl print:max-w-none print:border-0 print:bg-white print:shadow-none">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 print:hidden">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold text-white">Thermal Receipt Preview</span>
            <div className="flex rounded-lg bg-slate-800 p-0.5 text-xs">
              {(['58mm', '80mm'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setPaperWidth(w)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    paperWidth === w
                      ? 'bg-orange-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              aria-label="Printer setup guide"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <HelpCircle className="h-4 w-4" />
              <span>Guide</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt preview"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Hardware Connection Guide Card */}
        {showGuide && (
          <div className="border-b border-slate-800 bg-slate-800/80 p-4 text-xs text-slate-200 print:hidden">
            <div className="font-semibold text-orange-400 mb-1">Thermal Printer Setup Tips:</div>
            <ul className="list-disc pl-4 space-y-1 text-slate-300">
              <li>
                <strong>Margins:</strong> In the browser print dialog, set Margins to{' '}
                <em>&ldquo;None&rdquo;</em> or <em>&ldquo;Minimum&rdquo;</em>.
              </li>
              <li>
                <strong>Headers & Footers:</strong> Uncheck{' '}
                <em>&ldquo;Headers and footers&rdquo;</em> to remove browser URL and date stamp.
              </li>
              <li>
                <strong>Paper Size:</strong> Choose <em>58mm / 2-inch roll</em> or{' '}
                <em>80mm / 3-inch roll</em> according to your printer.
              </li>
              <li>
                <strong>Connectivity:</strong> Supports USB, Bluetooth, Wi-Fi thermal receipt
                printers via standard Windows or Android print spooler.
              </li>
            </ul>
          </div>
        )}

        {/* Receipt Container */}
        <div className="max-h-[70vh] overflow-y-auto flex justify-center bg-slate-950/60 p-5 print:max-h-none print:overflow-visible print:bg-white print:p-0">
          <div
            id="autonex-receipt-print-sheet"
            style={{ width: widthPx }}
            className="rounded-lg bg-white p-4 font-mono text-[11px] leading-tight text-slate-950 shadow-md print:rounded-none print:p-1 print:shadow-none"
          >
            {/* Restaurant Branding */}
            <div className="text-center border-b border-dashed border-slate-400 pb-2">
              <div className="text-base font-extrabold uppercase tracking-wide">
                {bill.outletNameSnapshot || 'AutoNex Restaurant'}
              </div>
              {bill.outletAddressSnapshot && (
                <div className="mt-0.5 text-[10px] text-slate-700">
                  {bill.outletAddressSnapshot}
                </div>
              )}
              {bill.gstinSnapshot && (
                <div className="mt-0.5 text-[10px] font-semibold text-slate-800">
                  GSTIN: {bill.gstinSnapshot}
                </div>
              )}
              <div className="mt-1 font-bold uppercase tracking-wider text-xs">
                {isTaxInvoice ? 'TAX INVOICE' : 'BILL OF SUPPLY'}
              </div>
            </div>

            {/* Bill Meta */}
            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
              <div className="flex justify-between">
                <span>Invoice: #{bill.billNumber}</span>
                <span>
                  Table: {bill.tableNumber}
                  {bill.tableLabel ? ` (${bill.tableLabel})` : ''}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>
                  Date:{' '}
                  {new Date(bill.createdAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <span>
                  Time:{' '}
                  {new Date(bill.createdAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Status: {bill.status}</span>
                {bill.customerId && <span>Customer ID: {bill.customerId.slice(-6)}</span>}
              </div>
            </div>

            {/* Items Table */}
            <div className="py-2 border-b border-dashed border-slate-400">
              <div className="flex justify-between font-bold text-[10px] pb-1 border-b border-slate-200">
                <span>ITEM</span>
                <span>QTY x RATE</span>
                <span className="text-right">AMOUNT</span>
              </div>
              <div className="divide-y divide-slate-100 pt-1">
                {bill.lines
                  .filter((line) => line.lineType === BillLineType.ITEM)
                  .map((item) => (
                    <div key={item.id} className="py-1">
                      <div className="flex justify-between font-bold">
                        <span className="truncate pr-1">{item.description}</span>
                        <span className="text-right shrink-0">
                          {formatInrFromPaise(item.lineAmountPaise)}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-600">
                        {item.quantity} x {formatInrFromPaise(item.unitAmountPaise)}
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* Calculations Breakdown */}
            <div className="py-2 border-b border-dashed border-slate-400 space-y-1 text-[10px]">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="font-semibold">{formatInrFromPaise(bill.subtotalPaise)}</span>
              </div>

              {bill.discountPaise > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Discount {bill.discountReason ? `(${bill.discountReason})` : ''}:</span>
                  <span>-{formatInrFromPaise(bill.discountPaise)}</span>
                </div>
              )}

              {bill.couponDiscountPaise && bill.couponDiscountPaise > 0 ? (
                <div className="flex justify-between text-emerald-700">
                  <span>Coupon Discount:</span>
                  <span>-{formatInrFromPaise(bill.couponDiscountPaise)}</span>
                </div>
              ) : null}

              {bill.loyaltyDiscountPaise && bill.loyaltyDiscountPaise > 0 ? (
                <div className="flex justify-between text-emerald-700">
                  <span>Loyalty Discount:</span>
                  <span>-{formatInrFromPaise(bill.loyaltyDiscountPaise)}</span>
                </div>
              ) : null}

              {isTaxInvoice && (
                <>
                  <div className="flex justify-between text-slate-700">
                    <span>CGST ({(bill.gstRateBps / 200).toFixed(2).replace(/\.00$/, '')}%):</span>
                    <span>{formatInrFromPaise(bill.cgstPaise)}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>SGST ({(bill.gstRateBps / 200).toFixed(2).replace(/\.00$/, '')}%):</span>
                    <span>{formatInrFromPaise(bill.sgstPaise)}</span>
                  </div>
                </>
              )}

              {bill.roundOffPaise !== 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Round Off:</span>
                  <span>
                    {bill.roundOffPaise > 0 ? '+' : ''}
                    {formatInrFromPaise(bill.roundOffPaise)}
                  </span>
                </div>
              )}
            </div>

            {/* Grand Total */}
            <div className="py-2 border-b border-dashed border-slate-400">
              <div className="flex justify-between items-center text-sm font-extrabold">
                <span>GRAND TOTAL:</span>
                <span className="text-base">{formatInrFromPaise(bill.totalPaise)}</span>
              </div>
            </div>

            {/* Payments Record */}
            <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
              <div className="flex justify-between font-semibold">
                <span>Total Paid:</span>
                <span>{formatInrFromPaise(bill.paidPaise)}</span>
              </div>
              {bill.duePaise > 0 && (
                <div className="flex justify-between font-bold text-rose-700">
                  <span>Balance Due:</span>
                  <span>{formatInrFromPaise(bill.duePaise)}</span>
                </div>
              )}
              {bill.paymentAttempts && bill.paymentAttempts.length > 0 && (
                <div className="pt-1 text-[9px] text-slate-500">
                  {bill.paymentAttempts
                    .filter((p) => p.status === PaymentStatus.SUCCEEDED)
                    .map((p, idx) => (
                      <div key={p.id ?? idx} className="flex justify-between">
                        <span>Paid via {p.method}</span>
                        <span>{formatInrFromPaise(p.amountPaise)}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Loyalty points banner if earned */}
            {bill.loyaltyPointsEarned && bill.loyaltyPointsEarned > 0 ? (
              <div className="py-1 text-center text-[10px] font-semibold text-emerald-800">
                ★ You earned {bill.loyaltyPointsEarned} Loyalty Points! ★
              </div>
            ) : null}

            {/* Footer */}
            <div className="pt-3 text-center text-[10px] text-slate-600 space-y-1">
              <div>{bill.receiptFooter || 'Thank you for dining with us! Please visit again.'}</div>
              <div className="text-[9px] text-slate-400">
                AutoNex Restaurant OS · Simple. Smart. Reliable.
              </div>
            </div>
          </div>
        </div>

        {/* Modal Action Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 px-5 py-3.5 print:hidden">
          <div className="text-xs text-slate-400">
            Selected Paper: <span className="font-semibold text-slate-200">{paperWidth}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              data-testid="print-receipt-trigger"
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-orange-700"
            >
              <Printer className="h-4 w-4" />
              Print Thermal Receipt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
