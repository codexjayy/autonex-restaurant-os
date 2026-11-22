'use client';

import { Bike, MapPin, Phone, User, X } from 'lucide-react';
import { useState } from 'react';

export interface DeliveryDetails {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  riderName?: string;
  riderPhone?: string;
  deliveryChargePaise: number;
}

interface DeliveryOrderDialogProps {
  initialDetails?: Partial<DeliveryDetails>;
  defaultDeliveryChargePaise?: number;
  onConfirm: (details: DeliveryDetails) => void;
  onCancel: () => void;
}

export function DeliveryOrderDialog({
  initialDetails,
  defaultDeliveryChargePaise = 4000, // ₹40 default
  onConfirm,
  onCancel,
}: DeliveryOrderDialogProps) {
  const [customerName, setCustomerName] = useState(initialDetails?.customerName ?? '');
  const [customerPhone, setCustomerPhone] = useState(initialDetails?.customerPhone ?? '');
  const [deliveryAddress, setDeliveryAddress] = useState(initialDetails?.deliveryAddress ?? '');
  const [riderName, setRiderName] = useState(initialDetails?.riderName ?? '');
  const [riderPhone, setRiderPhone] = useState(initialDetails?.riderPhone ?? '');
  const [chargeRupees, setChargeRupees] = useState<number>(
    (initialDetails?.deliveryChargePaise ?? defaultDeliveryChargePaise) / 100,
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setError('Customer name is required');
      return;
    }
    const cleanPhone = customerPhone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setError('Customer phone must be a valid 10-digit number');
      return;
    }
    if (!deliveryAddress.trim() || deliveryAddress.trim().length < 5) {
      setError('Complete delivery address is required (min 5 characters)');
      return;
    }

    setError(null);
    onConfirm({
      customerName: customerName.trim(),
      customerPhone: cleanPhone,
      deliveryAddress: deliveryAddress.trim(),
      riderName: riderName.trim() || undefined,
      riderPhone: riderPhone.trim() || undefined,
      deliveryChargePaise: Math.max(0, Math.round((chargeRupees || 0) * 100)),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/20 text-purple-400">
              <Bike className="h-5 w-5" />
            </div>
            <span className="font-bold text-white">Direct Delivery Details</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-950/60 border border-red-800/80 p-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Customer Name *
            </label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Ramesh Sharma"
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800/80 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Customer 10-Digit Mobile *
            </label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="tel"
                required
                maxLength={10}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="9876543210"
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800/80 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Delivery Address *
            </label>
            <div className="relative">
              <MapPin className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <textarea
                required
                rows={2}
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Flat / House no, Building, Street, Landmark"
                className="w-full rounded-xl border border-slate-700 bg-slate-800/80 pl-9 pr-3 pt-2 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Delivery Fee (₹)
              </label>
              <input
                type="number"
                min={0}
                value={chargeRupees}
                onChange={(e) => setChargeRupees(Number(e.target.value))}
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-sm text-white focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Rider (Optional)
              </label>
              <input
                type="text"
                value={riderName}
                onChange={(e) => setRiderName(e.target.value)}
                placeholder="Rider name"
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Rider Phone
              </label>
              <input
                type="tel"
                value={riderPhone}
                onChange={(e) => setRiderPhone(e.target.value)}
                placeholder="Rider phone"
                className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-slate-700 font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-purple-600 font-semibold text-white hover:bg-purple-500 active:scale-[0.99]"
            >
              Set Delivery Info
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
