'use client';

import { OrderType } from '@autonex/types';
import { Bike, ShoppingBag, Store, UtensilsCrossed } from 'lucide-react';

interface OrderTypeSelectorProps {
  currentType: OrderType;
  onChange: (type: OrderType) => void;
  disabled?: boolean;
}

const ORDER_TYPES: Array<{
  type: OrderType;
  label: string;
  sublabel: string;
  icon: typeof UtensilsCrossed;
  colorClass: string;
}> = [
  {
    type: OrderType.DINE_IN,
    label: 'Dine-In',
    sublabel: 'Table Service',
    icon: UtensilsCrossed,
    colorClass: 'from-amber-600/30 to-amber-700/20 border-amber-500/40 text-amber-200',
  },
  {
    type: OrderType.TAKEAWAY,
    label: 'Takeaway',
    sublabel: 'Self Pickup',
    icon: ShoppingBag,
    colorClass: 'from-emerald-600/30 to-emerald-700/20 border-emerald-500/40 text-emerald-200',
  },
  {
    type: OrderType.COUNTER,
    label: 'Counter',
    sublabel: 'Fast Service / QSR',
    icon: Store,
    colorClass: 'from-blue-600/30 to-blue-700/20 border-blue-500/40 text-blue-200',
  },
  {
    type: OrderType.DELIVERY,
    label: 'Direct Delivery',
    sublabel: 'In-House Rider',
    icon: Bike,
    colorClass: 'from-purple-600/30 to-purple-700/20 border-purple-500/40 text-purple-200',
  },
];

export function OrderTypeSelector({
  currentType,
  onChange,
  disabled = false,
}: OrderTypeSelectorProps) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {ORDER_TYPES.map(({ type, label, sublabel, icon: Icon, colorClass }) => {
        const isSelected = currentType === type;
        return (
          <button
            key={type}
            type="button"
            disabled={disabled}
            onClick={() => onChange(type)}
            className={`flex min-h-[52px] items-center gap-3 rounded-xl border p-2.5 text-left transition-all active:scale-[0.98] ${
              isSelected
                ? `bg-gradient-to-r ${colorClass} shadow-md ring-2 ring-brand-500/60`
                : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:bg-slate-800/80 hover:text-slate-200'
            } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                isSelected ? 'bg-white/10 text-white' : 'bg-slate-800 text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div
                className={`truncate text-sm font-bold ${isSelected ? 'text-white' : 'text-slate-200'}`}
              >
                {label}
              </div>
              <div className="truncate text-[11px] text-slate-400">{sublabel}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
