'use client';

import * as React from 'react';
import { Receipt, Split } from 'lucide-react';
import { Button, Badge, useToast } from '@autonex/ui';
import {
  BillItemisedTable,
  TenderSettlementCard,
  ReceiptModal,
  BillDetail,
} from '../../../features/billing';
import { SplitBillDialog } from '../../../components/pos/split-bill-dialog';
import { PaymentMethod, BillStatus } from '@autonex/shared';

export default function BillingAndPaymentsPage() {
  const { toast } = useToast();

  // Active bill state
  const [selectedBill, setSelectedBill] = React.useState<BillDetail>({
    id: 'bill_2026112201',
    billNumber: 'BILL-0042',
    tableNumber: 'T-04',
    orderType: 'DINE_IN',
    customerName: 'Vikram Mehta',
    customerPhone: '+91 98765 43210',
    subtotalPaise: 185000,
    discountPaise: 0,
    discountPercent: 0,
    serviceChargePaise: 9250, // 5%
    serviceChargeOptOut: false,
    deliveryChargePaise: 0,
    cgstPaise: 4625, // 2.5%
    sgstPaise: 4625, // 2.5%
    roundOffPaise: 0,
    totalPaise: 203500, // Rs 2035.00
    status: BillStatus.OPEN,
    createdAt: new Date().toISOString(),
    lines: [
      {
        id: 'line_1',
        name: 'Paneer Butter Masala',
        quantity: 2,
        unitPricePaise: 38000,
        totalPricePaise: 76000,
        gstRateBps: 500,
        isVegetarian: true,
      },
      {
        id: 'line_2',
        name: 'Butter Naan',
        quantity: 4,
        unitPricePaise: 6000,
        totalPricePaise: 24000,
        gstRateBps: 500,
        isVegetarian: true,
      },
      {
        id: 'line_3',
        name: 'Dal Makhani',
        quantity: 1,
        unitPricePaise: 35000,
        totalPricePaise: 35000,
        gstRateBps: 500,
        isVegetarian: true,
      },
      {
        id: 'line_4',
        name: 'Chicken Dum Biryani',
        quantity: 1,
        unitPricePaise: 50000,
        totalPricePaise: 50000,
        gstRateBps: 500,
        isVegetarian: false,
      },
    ],
  });

  const [isSplitModalOpen, setIsSplitModalOpen] = React.useState(false);
  const [isReceiptOpen, setIsReceiptOpen] = React.useState(false);

  const handleServiceChargeOptOut = (optOut: boolean) => {
    setSelectedBill((prev) => {
      const activeService = optOut ? 0 : prev.serviceChargePaise;
      const netTotal =
        prev.subtotalPaise -
        prev.discountPaise +
        prev.cgstPaise +
        prev.sgstPaise +
        activeService +
        prev.deliveryChargePaise;

      return {
        ...prev,
        serviceChargeOptOut: optOut,
        totalPaise: netTotal,
      };
    });
    toast.info(optOut ? 'Service charge waived' : 'Service charge applied');
  };

  const handleSettlePayment = ({
    method,
  }: {
    method: PaymentMethod;
    tenderedPaise: number;
    changePaise: number;
  }) => {
    setSelectedBill((prev) => ({
      ...prev,
      status: BillStatus.PAID,
    }));
    toast.success(`Bill #${selectedBill.billNumber} successfully settled via ${method}!`);
    setIsReceiptOpen(true);
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black tracking-tight text-foreground">
              Billing & Settlement
            </h1>
            <Badge variant="outline" className="font-extrabold text-xs">
              Phase 1 & 2 Engine
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Itemised GST billing, CCPA service charge, split bills, and cash/UPI/card settlement
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsSplitModalOpen(true)}
            className="h-10 text-xs font-bold"
          >
            <Split className="h-4 w-4 mr-1.5" />
            Split Bill
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsReceiptOpen(true)}
            className="h-10 text-xs font-bold"
          >
            <Receipt className="h-4 w-4 mr-1.5" />
            Print Receipt
          </Button>
        </div>
      </div>

      {/* Main Split Grid: Left = Itemised Bill, Right = Tender & Settlement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 items-start">
        {/* Left Column: Bill details */}
        <div className="lg:col-span-7 space-y-4">
          <BillItemisedTable
            bill={selectedBill}
            onServiceChargeOptOutChange={handleServiceChargeOptOut}
          />
        </div>

        {/* Right Column: Tender & Settlement */}
        <div className="lg:col-span-5 space-y-4">
          <TenderSettlementCard
            totalPaise={selectedBill.totalPaise}
            onSettlePayment={handleSettlePayment}
          />
        </div>
      </div>

      {/* Split Bill Dialog */}
      {isSplitModalOpen && (
        <SplitBillDialog
          billNumber={selectedBill.billNumber}
          totalPaise={selectedBill.totalPaise}
          items={selectedBill.lines.map((l) => ({
            id: l.id,
            name: l.name,
            quantity: l.quantity,
            unitPricePaise: l.unitPricePaise,
            lineTotalPaise: l.totalPricePaise,
          }))}
          onEqualSplit={async (splitCount: number) => {
            toast.success(`Bill split equally into ${splitCount} shares!`);
            setIsSplitModalOpen(false);
          }}
          onItemSplit={async (splitCount: number) => {
            toast.success(`Bill split into ${splitCount} custom item shares!`);
            setIsSplitModalOpen(false);
          }}
          onClose={() => setIsSplitModalOpen(false)}
        />
      )}

      {/* Receipt Modal */}
      <ReceiptModal
        open={isReceiptOpen}
        bill={selectedBill}
        onClose={() => setIsReceiptOpen(false)}
      />
    </div>
  );
}
