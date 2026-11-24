import * as React from 'react';
import { CreditCard, Banknote, QrCode, Wallet, CheckCircle } from 'lucide-react';
import { Button, Money, Numpad, SegmentedControl, cn } from '@autonex/ui';
import { PaymentMethod } from '@autonex/shared';

export interface TenderSettlementCardProps {
  totalPaise: number;
  onSettlePayment: (payload: {
    method: PaymentMethod;
    tenderedPaise: number;
    changePaise: number;
  }) => void;
  className?: string;
}

export function TenderSettlementCard({
  totalPaise,
  onSettlePayment,
  className,
}: TenderSettlementCardProps) {
  const [method, setMethod] = React.useState<PaymentMethod>(PaymentMethod.CASH);
  const [tenderStr, setTenderStr] = React.useState((totalPaise / 100).toString());

  const totalRupees = totalPaise / 100;
  const tenderedRupees = parseFloat(tenderStr || '0') || 0;
  const tenderedPaise = Math.round(tenderedRupees * 100);
  const changePaise = Math.max(0, tenderedPaise - totalPaise);

  const handleSettle = () => {
    if (method === PaymentMethod.CASH && tenderedPaise < totalPaise) return;
    if (method === PaymentMethod.CASH) {
      fetch('/api/v1/printers/kick-drawer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(typeof window !== 'undefined' && localStorage.getItem('token')
            ? { Authorization: `Bearer ${localStorage.getItem('token')}` }
            : {}),
        },
        body: JSON.stringify({ reason: 'Cash bill settlement kick pulse' }),
      }).catch(() => {});
    }
    onSettlePayment({
      method,
      tenderedPaise: method === PaymentMethod.CASH ? tenderedPaise : totalPaise,
      changePaise: method === PaymentMethod.CASH ? changePaise : 0,
    });
  };

  return (
    <div
      className={cn(
        'flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm select-none',
        className,
      )}
    >
      <h3 className="text-base font-extrabold text-foreground mb-3">Tender & Settlement</h3>

      <div className="mb-4">
        <SegmentedControl
          size="sm"
          fullWidth
          options={[
            {
              value: PaymentMethod.CASH,
              label: 'Cash',
              icon: <Banknote className="h-3.5 w-3.5" />,
            },
            {
              value: PaymentMethod.UPI_GATEWAY,
              label: 'UPI QR',
              icon: <QrCode className="h-3.5 w-3.5" />,
            },
            {
              value: PaymentMethod.CARD,
              label: 'Card',
              icon: <CreditCard className="h-3.5 w-3.5" />,
            },
            {
              value: PaymentMethod.WALLET,
              label: 'Wallet',
              icon: <Wallet className="h-3.5 w-3.5" />,
            },
          ]}
          value={method}
          onChange={(v) => setMethod(v)}
        />
      </div>

      {method === PaymentMethod.CASH ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-background">
            <div>
              <span className="text-xs text-muted-foreground block font-medium">Tendered Cash</span>
              <span className="text-2xl font-black tabular-nums text-foreground">
                ₹{tenderStr || '0'}
              </span>
            </div>
            {changePaise > 0 && (
              <div className="text-right">
                <span className="text-xs text-emerald-600 block font-bold">Change to Return</span>
                <Money amountPaise={changePaise} className="text-2xl font-black text-emerald-600" />
              </div>
            )}
          </div>

          <Numpad
            value={tenderStr}
            onChange={setTenderStr}
            quickCashChips={[100, 200, 500, 2000]}
            exactAmount={totalRupees}
            onQuickCashSelect={(amt) => setTenderStr(amt.toString())}
            onSubmit={handleSettle}
          />
        </div>
      ) : method === PaymentMethod.UPI_GATEWAY ? (
        <div className="flex flex-col items-center justify-center p-6 text-center space-y-3 bg-muted/30 border border-border rounded-xl">
          <QrCode className="h-32 w-32 text-foreground p-2 bg-card rounded-2xl shadow-sm" />
          <div className="font-extrabold text-foreground text-sm">Scan with Any UPI App</div>
          <p className="text-xs text-muted-foreground">
            Displaying live QR for <Money amountPaise={totalPaise} />
          </p>
          <Button
            onClick={handleSettle}
            className="w-full h-12 font-bold bg-emerald-600 hover:bg-emerald-700 text-white mt-2"
          >
            <CheckCircle className="h-5 w-5 mr-1.5" />
            Confirm Payment Received
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center p-6 text-center space-y-3 bg-muted/30 border border-border rounded-xl">
          <CreditCard className="h-20 w-20 text-primary p-3 bg-primary/10 rounded-2xl" />
          <div className="font-extrabold text-foreground text-sm">Card Terminal Transaction</div>
          <p className="text-xs text-muted-foreground">
            Swipe or insert card for <Money amountPaise={totalPaise} />
          </p>
          <Button
            onClick={handleSettle}
            className="w-full h-12 font-bold bg-primary text-white mt-2"
          >
            <CheckCircle className="h-5 w-5 mr-1.5" />
            Complete Card Settlement
          </Button>
        </div>
      )}
    </div>
  );
}
