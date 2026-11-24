import * as React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, Button, Money } from '@autonex/ui';
import { Printer, Share2, CheckCircle } from 'lucide-react';
import { generateThermalReceiptEscPos } from '@autonex/shared';
import { BillDetail } from '../types/billing.types';

export interface ReceiptModalProps {
  open: boolean;
  bill: BillDetail | null;
  onClose: () => void;
  restaurantName?: string;
  restaurantAddress?: string;
  gstin?: string;
}

export function ReceiptModal({
  open,
  bill,
  onClose,
  restaurantName = 'ORDINO RESTAURANT',
  restaurantAddress = 'Connaught Place, New Delhi',
  gstin = '07AAAAA0000A1Z5',
}: ReceiptModalProps) {
  if (!bill) return null;

  const handlePrint = () => {
    try {
      generateThermalReceiptEscPos({
        restaurantName,
        addressLines: [restaurantAddress],
        gstin,
        invoiceNumber: bill.billNumber,
        dateTime: bill.createdAt,
        tableNumber: bill.tableNumber,
        orderType: 'DINE_IN',
        lines: bill.lines.map((l) => ({
          name: l.name,
          quantity: l.quantity,
          ratePaise: l.unitPricePaise,
          amountPaise: l.totalPricePaise,
        })),
        subtotalPaise: bill.subtotalPaise,
        discountPaise: bill.discountPaise,
        cgstPaise: bill.cgstPaise,
        sgstPaise: bill.sgstPaise,
        totalPaise: bill.totalPaise,
        paymentMode: 'UPI',
        footerMessage: 'Thank you for dining with us!',
      });
    } catch (e) {
      console.warn('ESC/POS receipt generation:', e);
    }
    window.print();
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(
      `*${restaurantName}*\nBill #${bill.billNumber}\nTotal: Rs ${(bill.totalPaise / 100).toFixed(2)}\nThank you for dining with us!`,
    );
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent onClose={onClose} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <CheckCircle className="h-5 w-5 text-emerald-500" />
            Bill Settled — Receipt
          </DialogTitle>
        </DialogHeader>

        {/* 80mm Thermal Receipt Simulation */}
        <div className="receipt-print-area font-mono text-xs border border-dashed border-border bg-card p-4 rounded-xl space-y-2 select-text">
          <div className="text-center space-y-0.5">
            <div className="font-bold text-sm tracking-wider uppercase">{restaurantName}</div>
            <div className="text-[11px] text-muted-foreground">{restaurantAddress}</div>
            <div className="text-[11px] text-muted-foreground">GSTIN: {gstin}</div>
          </div>

          <div className="border-t border-dashed border-border pt-1.5 flex justify-between text-[11px]">
            <span>Bill: {bill.billNumber}</span>
            <span>{new Date(bill.createdAt).toLocaleDateString()}</span>
          </div>
          {bill.tableNumber && <div className="text-[11px]">Table: {bill.tableNumber}</div>}

          <div className="border-t border-dashed border-border pt-1.5 space-y-1">
            {bill.lines.map((l) => (
              <div key={l.id} className="flex justify-between">
                <span>
                  {l.name} x {l.quantity}
                </span>
                <Money amountPaise={l.totalPricePaise} />
              </div>
            ))}
          </div>

          <div className="border-t border-dashed border-border pt-1.5 space-y-0.5">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <Money amountPaise={bill.subtotalPaise} />
            </div>
            {bill.discountPaise > 0 && (
              <div className="flex justify-between">
                <span>Discount:</span>
                <Money amountPaise={-bill.discountPaise} />
              </div>
            )}
            <div className="flex justify-between">
              <span>CGST (2.5%):</span>
              <Money amountPaise={bill.cgstPaise} />
            </div>
            <div className="flex justify-between">
              <span>SGST (2.5%):</span>
              <Money amountPaise={bill.sgstPaise} />
            </div>
            <div className="flex justify-between font-bold text-sm border-t border-dashed border-border pt-1">
              <span>TOTAL PAID:</span>
              <Money amountPaise={bill.totalPaise} />
            </div>
          </div>

          <div className="text-center text-[10px] text-muted-foreground pt-2">
            *** Powered by AutoNex Technologies ***
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-3 gap-2 mt-4">
          <Button onClick={handlePrint} variant="outline" className="h-10 text-xs font-bold">
            <Printer className="h-4 w-4 mr-1" />
            Print
          </Button>
          <Button
            onClick={handleWhatsAppShare}
            variant="outline"
            className="h-10 text-xs font-bold text-emerald-600"
          >
            <Share2 className="h-4 w-4 mr-1" />
            WhatsApp
          </Button>
          <Button onClick={onClose} className="h-10 text-xs font-bold bg-primary text-white">
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
