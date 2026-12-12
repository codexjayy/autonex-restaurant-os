'use client';

import * as React from 'react';
import { Banknote, CheckCircle2, CreditCard, Lock, QrCode } from 'lucide-react';
import { Button, Input, Money, Numpad, SegmentedControl, cn } from '@autonex/ui';
import { BillStatus } from '@autonex/shared';
import type { BillSummaryDto, ManualPaymentMethod } from '../../../lib/api-client';
import {
  calculateCashChangePaise,
  formatPaiseToRupeesInput,
  parseRupeesInputToPaise,
  sanitizeRupeesInput,
  validateManualPaymentAmount,
} from '../lib/billing-helpers';

export interface TenderSettlementCardProps {
  bill: BillSummaryDto;
  canRecordPayment: boolean;
  submitting: boolean;
  errorMessage?: string | null;
  onRecordManualPayment: (payload: {
    method: ManualPaymentMethod;
    amountPaise: number;
    receiptRef?: string;
    idempotencyKey: string;
  }) => Promise<void>;
  className?: string;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pay_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function TenderSettlementCard({
  bill,
  canRecordPayment,
  submitting,
  errorMessage,
  onRecordManualPayment,
  className,
}: TenderSettlementCardProps) {
  const [method, setMethod] = React.useState<ManualPaymentMethod>('CASH');
  const [usePartialAmount, setUsePartialAmount] = React.useState(false);
  const [customAmountStr, setCustomAmountStr] = React.useState(
    formatPaiseToRupeesInput(bill.duePaise),
  );
  const [tenderStr, setTenderStr] = React.useState(formatPaiseToRupeesInput(bill.duePaise));
  const [receiptRef, setReceiptRef] = React.useState('');
  const [localError, setLocalError] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string>(createIdempotencyKey());
  const inFlightSubmitRef = React.useRef(false);

  // Reset form state cleanly whenever selected bill or balance due changes
  React.useEffect(() => {
    const formattedDue = formatPaiseToRupeesInput(bill.duePaise);
    setUsePartialAmount(false);
    setCustomAmountStr(formattedDue);
    setTenderStr(formattedDue);
    setReceiptRef('');
    setLocalError(null);
    idempotencyKeyRef.current = createIdempotencyKey();
  }, [bill.id, bill.duePaise]);

  // Regenerate idempotency key when user deliberately edits payment parameters
  const rotateIdempotencyKey = React.useCallback(() => {
    idempotencyKeyRef.current = createIdempotencyKey();
  }, []);

  if (bill.status === BillStatus.VOID) {
    return (
      <div
        className={cn(
          'rounded-2xl border border-destructive/30 bg-card p-5 text-sm text-muted-foreground',
          className,
        )}
      >
        <div className="font-bold text-destructive mb-1">Bill Voided</div>
        <p className="text-xs">Payments cannot be recorded against a voided bill.</p>
      </div>
    );
  }

  if (bill.status === BillStatus.PAID || bill.duePaise <= 0) {
    return (
      <div
        data-testid="bill-fully-settled-banner"
        className={cn(
          'rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 text-sm',
          className,
        )}
      >
        <div className="flex items-center gap-2 font-extrabold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-5 w-5" />
          Bill Fully Paid
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          All dues for {bill.billNumber} have been collected. Print or download the receipt, or
          issue a refund from Payment History if needed.
        </p>
      </div>
    );
  }

  if (!canRecordPayment) {
    return (
      <div
        className={cn(
          'rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground',
          className,
        )}
      >
        <div className="flex items-center gap-2 font-bold text-foreground">
          <Lock className="h-4 w-4 text-muted-foreground" />
          Read-Only Billing Access
        </div>
        <p className="mt-1 text-xs">
          Only Owner, Manager, or Cashier roles can record payments, apply discounts, split bills,
          or issue refunds.
        </p>
      </div>
    );
  }

  const shouldValidateCustomAmount = usePartialAmount || method !== 'CASH';
  const amountCheck = validateManualPaymentAmount(
    bill.duePaise,
    customAmountStr,
    shouldValidateCustomAmount,
  );
  const amountToCollectPaise = amountCheck.amountPaise ?? bill.duePaise;
  const tenderedPaise = parseRupeesInputToPaise(tenderStr) ?? 0;
  const cashCalc = calculateCashChangePaise(tenderedPaise, amountToCollectPaise);

  const handlePreventEnterSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
    }
  };

  const handleSubmit = async () => {
    if (submitting || inFlightSubmitRef.current) return;
    setLocalError(null);
    if (amountCheck.error || !amountCheck.amountPaise) {
      setLocalError(amountCheck.error ?? 'Invalid payment amount.');
      return;
    }

    if (method === 'CASH') {
      if (tenderedPaise <= 0) {
        setLocalError('Enter a valid payment amount greater than ₹0.');
        return;
      }
      if (!cashCalc.isSufficient) {
        setLocalError('Tendered cash cannot be less than the payment amount to collect.');
        return;
      }
    }

    inFlightSubmitRef.current = true;
    try {
      await onRecordManualPayment({
        method,
        amountPaise: amountCheck.amountPaise,
        receiptRef: method !== 'CASH' && receiptRef.trim() ? receiptRef.trim() : undefined,
        idempotencyKey: idempotencyKeyRef.current,
      });
      // Rotate key after successful confirmation so a future partial payment is distinct
      idempotencyKeyRef.current = createIdempotencyKey();
    } catch {
      // Error surfaced via parent errorMessage state; keep current inputs for correction
    } finally {
      inFlightSubmitRef.current = false;
    }
  };

  const displayError = localError || errorMessage;

  return (
    <div
      data-testid="tender-settlement-card"
      className={cn(
        'flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm',
        className,
      )}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-extrabold text-foreground">Record Payment</h3>
        <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={usePartialAmount}
            disabled={submitting}
            onChange={(e) => {
              const checked = e.target.checked;
              setUsePartialAmount(checked);
              const resetVal = formatPaiseToRupeesInput(bill.duePaise);
              setCustomAmountStr(resetVal);
              setTenderStr(resetVal);
              setLocalError(null);
              rotateIdempotencyKey();
            }}
            className="h-3.5 w-3.5 rounded border-border text-primary"
          />
          Partial / Split Tender
        </label>
      </div>

      {usePartialAmount && (
        <div className="mb-3 rounded-xl border border-border bg-muted/20 p-3">
          <label
            htmlFor="partial-payment-amount-input"
            className="block text-[11px] font-semibold text-muted-foreground mb-1"
          >
            Amount to Collect (₹ · max ₹{formatPaiseToRupeesInput(bill.duePaise)})
          </label>
          <div className="flex items-center rounded-lg border border-input bg-background px-2.5 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
            <span className="text-sm font-bold text-muted-foreground select-none mr-1">₹</span>
            <input
              id="partial-payment-amount-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              placeholder="0.00"
              value={customAmountStr}
              disabled={submitting}
              onKeyDown={handlePreventEnterSubmit}
              onChange={(e) => {
                const next = sanitizeRupeesInput(e.target.value);
                setCustomAmountStr(next);
                if (method === 'CASH') setTenderStr(next);
                setLocalError(null);
                rotateIdempotencyKey();
              }}
              data-testid="partial-payment-amount-input"
              className="h-9 w-full bg-transparent text-sm font-bold tabular-nums text-foreground focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
        </div>
      )}

      <div className="mb-4">
        <SegmentedControl
          size="sm"
          fullWidth
          options={[
            {
              value: 'CASH' as ManualPaymentMethod,
              label: 'Cash',
              icon: <Banknote className="h-3.5 w-3.5" />,
            },
            {
              value: 'UPI_MANUAL' as ManualPaymentMethod,
              label: 'UPI',
              icon: <QrCode className="h-3.5 w-3.5" />,
            },
            {
              value: 'CARD' as ManualPaymentMethod,
              label: 'Card',
              icon: <CreditCard className="h-3.5 w-3.5" />,
            },
          ]}
          value={method}
          onChange={(v) => {
            setMethod(v);
            setLocalError(null);
            rotateIdempotencyKey();
          }}
        />
      </div>

      {displayError && (
        <div
          role="alert"
          data-testid="payment-error-banner"
          className="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
        >
          {displayError}
        </div>
      )}

      {method === 'CASH' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-background transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="cash-received-amount-input"
                className="text-xs text-muted-foreground block font-medium mb-0.5"
              >
                Cash Received (Due <Money amountPaise={amountToCollectPaise} />)
              </label>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-black text-muted-foreground select-none">₹</span>
                <input
                  id="cash-received-amount-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="0.00"
                  aria-label="Cash received amount"
                  value={tenderStr}
                  disabled={submitting}
                  onKeyDown={handlePreventEnterSubmit}
                  onChange={(e) => {
                    setTenderStr(sanitizeRupeesInput(e.target.value));
                    setLocalError(null);
                  }}
                  data-testid="cash-amount-input"
                  className="w-full min-w-0 bg-transparent text-2xl font-black tabular-nums text-foreground focus:outline-none placeholder:text-muted-foreground/40 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </div>
            {cashCalc.changePaise > 0 && (
              <div className="shrink-0 text-right">
                <span className="text-xs text-emerald-600 block font-bold">Change Due</span>
                <Money
                  amountPaise={cashCalc.changePaise}
                  className="text-2xl font-black text-emerald-600 tabular-nums"
                />
              </div>
            )}
          </div>

          <Numpad
            value={tenderStr}
            maxLength={11}
            onChange={(val) => {
              setTenderStr(sanitizeRupeesInput(val));
              setLocalError(null);
            }}
            quickCashChips={[100, 200, 500, 2000]}
            exactAmount={amountToCollectPaise / 100}
            onQuickCashSelect={(amt) => {
              setTenderStr(formatPaiseToRupeesInput(Math.round(amt * 100)));
              setLocalError(null);
            }}
          />

          <Button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            data-testid="confirm-payment-cash-btn"
            className="w-full h-11 font-bold bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
            {submitting ? 'Recording Payment...' : 'Confirm Cash Payment'}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col space-y-3 p-4 bg-muted/25 border border-border rounded-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-bold text-foreground text-sm">
                {method === 'UPI_MANUAL' ? 'Counter UPI Settlement' : 'Card EDC Settlement'}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {method === 'UPI_MANUAL'
                  ? 'Confirm customer UPI transfer at counter'
                  : 'Confirm swipe/tap settlement on EDC terminal'}
              </p>
            </div>
            {usePartialAmount && (
              <Money
                amountPaise={amountToCollectPaise}
                className="text-lg font-black text-primary tabular-nums shrink-0"
              />
            )}
          </div>

          {!usePartialAmount && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="noncash-payment-amount-input"
                  className="text-[11px] font-semibold text-muted-foreground"
                >
                  {method === 'UPI_MANUAL' ? 'UPI Amount' : 'Card Amount'} (Due{' '}
                  <Money amountPaise={bill.duePaise} />)
                </label>
                {customAmountStr !== formatPaiseToRupeesInput(bill.duePaise) && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setCustomAmountStr(formatPaiseToRupeesInput(bill.duePaise));
                      setLocalError(null);
                      rotateIdempotencyKey();
                    }}
                    className="text-[11px] font-bold text-primary hover:underline"
                  >
                    Exact
                  </button>
                )}
              </div>
              <div className="flex items-center rounded-xl border border-input bg-background px-3 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                <span className="text-xl font-black text-muted-foreground select-none mr-1">₹</span>
                <input
                  id="noncash-payment-amount-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="0.00"
                  aria-label={
                    method === 'UPI_MANUAL' ? 'UPI payment amount' : 'Card payment amount'
                  }
                  value={customAmountStr}
                  disabled={submitting}
                  onKeyDown={handlePreventEnterSubmit}
                  onChange={(e) => {
                    const next = sanitizeRupeesInput(e.target.value);
                    setCustomAmountStr(next);
                    setLocalError(null);
                    rotateIdempotencyKey();
                  }}
                  data-testid="noncash-payment-amount-input"
                  className="h-11 w-full bg-transparent text-xl font-black tabular-nums text-foreground focus:outline-none placeholder:text-muted-foreground/40 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
              {method === 'UPI_MANUAL'
                ? 'UTR / UPI Reference (Optional)'
                : 'Auth Code / RRN Reference (Optional)'}
            </label>
            <Input
              type="text"
              maxLength={120}
              placeholder={method === 'UPI_MANUAL' ? 'e.g. UTR412098765432' : 'e.g. RRN-884210'}
              value={receiptRef}
              disabled={submitting}
              onChange={(e) => {
                setReceiptRef(e.target.value);
                rotateIdempotencyKey();
              }}
              data-testid="payment-receipt-ref-input"
              className="h-9 text-xs"
            />
          </div>

          <Button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            data-testid={`confirm-payment-${method.toLowerCase()}-btn`}
            className="w-full h-11 font-bold bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
            {submitting
              ? 'Recording Payment...'
              : method === 'UPI_MANUAL'
                ? 'Confirm UPI Payment'
                : 'Confirm Card Payment'}
          </Button>
        </div>
      )}
    </div>
  );
}
