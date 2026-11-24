'use client';

import * as React from 'react';
import { Money } from '@autonex/ui';
import { CfdState } from '@/features/hardware/lib/customer-display';
import QRCode from 'qrcode';

export default function CustomerFacingDisplayPage() {
  const [state, setState] = React.useState<CfdState>({
    restaurantName: 'ORDINO RESTAURANT',
    items: [],
    subtotalPaise: 0,
    cgstPaise: 0,
    sgstPaise: 0,
    totalPaise: 0,
    status: 'IDLE',
  });
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    // 1. Initial local storage check
    const saved = localStorage.getItem('ordino_cfd_live_state');
    if (saved) {
      try {
        setState(JSON.parse(saved));
      } catch {
        // ignore parse error on corrupted state
      }
    }

    // 2. BroadcastChannel subscription
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel('ordino_cfd_channel');
      channel.onmessage = (event) => {
        if (event.data?.type === 'UPDATE_CFD_STATE') {
          setState(event.data.payload);
        }
      };
      return () => channel.close();
    }
  }, []);

  React.useEffect(() => {
    if (state.upiQrString) {
      QRCode.toDataURL(state.upiQrString, { width: 280, margin: 2 })
        .then((url) => setQrDataUrl(url))
        .catch(() => setQrDataUrl(null));
    } else {
      setQrDataUrl(null);
    }
  }, [state.upiQrString]);

  return (
    <div className="flex h-screen w-screen bg-black text-white select-none overflow-hidden font-sans">
      {/* Left Pane: Items List */}
      <div className="flex-1 flex flex-col border-r border-zinc-800 p-8">
        <div className="pb-4 border-b border-zinc-800">
          <div className="text-xs uppercase tracking-widest text-orange-500 font-bold">
            Customer Checkout
          </div>
          <h1 className="text-2xl font-black tracking-tight">{state.restaurantName}</h1>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-3">
          {state.items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-600 space-y-2">
              <div className="text-xl font-bold">Welcome to {state.restaurantName}</div>
              <div className="text-sm">Your order items will appear here as they are added.</div>
            </div>
          ) : (
            state.items.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-4 rounded-xl bg-zinc-900 border border-zinc-800"
              >
                <div>
                  <div className="text-lg font-bold text-zinc-100">{item.name}</div>
                  <div className="text-sm text-zinc-400">Qty: {item.quantity}</div>
                </div>
                <div className="text-xl font-black text-orange-400">
                  <Money amountPaise={item.totalPaise} />
                </div>
              </div>
            ))
          )}
        </div>

        <div className="pt-4 border-t border-zinc-800 text-xs text-zinc-500 text-center">
          Powered by AutoNex Technologies — ORDINO Restaurant OS
        </div>
      </div>

      {/* Right Pane: Totals & UPI QR */}
      <div className="w-[420px] flex flex-col justify-between p-8 bg-zinc-950">
        <div className="space-y-4">
          <div className="text-xs uppercase tracking-widest text-zinc-400 font-bold">
            Bill Summary
          </div>

          <div className="space-y-2 text-sm text-zinc-300">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <Money amountPaise={state.subtotalPaise} />
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>CGST (2.5%):</span>
              <Money amountPaise={state.cgstPaise} />
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>SGST (2.5%):</span>
              <Money amountPaise={state.sgstPaise} />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-orange-950/40 border border-orange-500/30 flex justify-between items-baseline">
            <span className="text-base font-bold text-orange-200">TOTAL PAYABLE</span>
            <span className="text-3xl font-black text-orange-400 tracking-tight">
              <Money amountPaise={state.totalPaise} />
            </span>
          </div>
        </div>

        {/* UPI QR Display */}
        <div className="flex flex-col items-center justify-center p-6 rounded-2xl bg-zinc-900 border border-zinc-800 text-center">
          {qrDataUrl ? (
            <>
              <div className="text-xs font-bold text-orange-400 tracking-wider uppercase mb-3">
                Scan with any UPI App
              </div>
              <img
                src={qrDataUrl}
                alt="UPI Payment QR"
                className="rounded-xl border border-white/10"
              />
              <div className="text-[11px] text-zinc-400 mt-3">GPay · PhonePe · Paytm · BHIM</div>
            </>
          ) : (
            <div className="py-8 text-zinc-600 text-sm">Ready for Payment</div>
          )}
        </div>
      </div>
    </div>
  );
}
