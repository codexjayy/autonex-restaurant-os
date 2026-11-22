import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Button,
  Numpad,
  Money,
  SegmentedControl,
} from '@autonex/ui';
import { CreditCard, Banknote, QrCode } from 'lucide-react';

export interface NumpadTenderModalProps {
  open: boolean;
  totalPaise: number;
  onClose: () => void;
  onCompletePayment: (payload: {
    method: 'CASH' | 'UPI' | 'CARD';
    tenderedPaise: number;
    changePaise: number;
  }) => void;
}

export function NumpadTenderModal({
  open,
  totalPaise,
  onClose,
  onCompletePayment,
}: NumpadTenderModalProps) {
  const [method, setMethod] = React.useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [tenderStr, setTenderStr] = React.useState('');

  const totalRupees = totalPaise / 100;
  const tenderedRupees = parseFloat(tenderStr || '0') || 0;
  const tenderedPaise = Math.round(tenderedRupees * 100);
  const changePaise = Math.max(0, tenderedPaise - totalPaise);

  React.useEffect(() => {
    if (open) {
      setTenderStr(totalRupees.toString());
      setMethod('CASH');
    }
  }, [open, totalRupees]);

  const handleQuickCash = (amount: number) => {
    setTenderStr(amount.toString());
  };

  const handleSubmit = () => {
    if (method === 'CASH' && tenderedPaise < totalPaise) {
      return; // Insufficient cash
    }
    onCompletePayment({
      method,
      tenderedPaise: method === 'CASH' ? tenderedPaise : totalPaise,
      changePaise: method === 'CASH' ? changePaise : 0,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent onClose={onClose} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">Fast POS Checkout</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Bill Total & Method Selector */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-muted/60 border border-border">
            <div>
              <div className="text-xs text-muted-foreground font-semibold">Total Amount Due</div>
              <Money amountPaise={totalPaise} className="text-2xl font-black text-primary" />
            </div>
            <SegmentedControl
              size="sm"
              options={[
                { value: 'CASH', label: 'Cash', icon: <Banknote className="h-3.5 w-3.5" /> },
                { value: 'UPI', label: 'UPI QR', icon: <QrCode className="h-3.5 w-3.5" /> },
                { value: 'CARD', label: 'Card', icon: <CreditCard className="h-3.5 w-3.5" /> },
              ]}
              value={method}
              onChange={(val) => setMethod(val as 'CASH' | 'UPI' | 'CARD')}
            />
          </div>

          {method === 'CASH' ? (
            <>
              {/* Cash Display */}
              <div className="flex items-center justify-between px-3 py-2 rounded-xl border border-border bg-card">
                <div>
                  <span className="text-xs text-muted-foreground block font-medium">
                    Tendered Cash
                  </span>
                  <span className="text-xl font-black tabular-nums text-foreground">
                    ₹{tenderStr || '0'}
                  </span>
                </div>
                {changePaise > 0 && (
                  <div className="text-right">
                    <span className="text-xs text-emerald-600 block font-bold">Change Due</span>
                    <Money
                      amountPaise={changePaise}
                      className="text-xl font-black text-emerald-600"
                    />
                  </div>
                )}
              </div>

              {/* Numpad */}
              <Numpad
                value={tenderStr}
                onChange={setTenderStr}
                quickCashChips={[100, 200, 500, 2000]}
                exactAmount={totalRupees}
                onQuickCashSelect={handleQuickCash}
                onSubmit={handleSubmit}
              />
            </>
          ) : method === 'UPI' ? (
            <div className="flex flex-col items-center justify-center p-6 text-center space-y-3 bg-card border border-border rounded-xl">
              <QrCode className="h-28 w-28 text-foreground p-2 bg-muted rounded-xl shadow-inner" />
              <div className="text-sm font-bold text-foreground">Scan Dynamic UPI QR</div>
              <p className="text-xs text-muted-foreground max-w-xs">
                Scan with PhonePe, Google Pay, or Paytm to pay exactly ₹{totalRupees.toFixed(2)}
              </p>
              <Button
                onClick={handleSubmit}
                className="w-full h-12 font-bold bg-emerald-600 hover:bg-emerald-700 text-white mt-2"
              >
                Confirm UPI Payment Received
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center p-6 text-center space-y-3 bg-card border border-border rounded-xl">
              <CreditCard className="h-16 w-16 text-primary p-2 bg-primary/10 rounded-xl" />
              <div className="text-sm font-bold text-foreground">Swipe or Tap Card on Terminal</div>
              <p className="text-xs text-muted-foreground max-w-xs">
                Collect ₹{totalRupees.toFixed(2)} via POS card swipe machine
              </p>
              <Button
                onClick={handleSubmit}
                className="w-full h-12 font-bold bg-primary text-white mt-2"
              >
                Confirm Card Transaction Approved
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
