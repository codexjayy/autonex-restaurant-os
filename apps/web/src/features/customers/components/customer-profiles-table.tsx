import * as React from 'react';
import { Money, Badge, cn } from '@autonex/ui';
import { CustomerProfileData } from '../types/customers.types';

export interface CustomerProfilesTableProps {
  customers: CustomerProfileData[];
  onSelectCustomer?: (customer: CustomerProfileData) => void;
  className?: string;
}

export function CustomerProfilesTable({
  customers,
  onSelectCustomer,
  className,
}: CustomerProfilesTableProps) {
  if (customers.length === 0) {
    return (
      <div className="p-12 text-center text-muted-foreground border border-dashed rounded-2xl bg-card">
        <p className="font-bold text-sm">No customer records found</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'overflow-x-auto rounded-xl border border-border bg-card shadow-xs select-none',
        className,
      )}
    >
      <table className="w-full text-left text-sm text-foreground">
        <thead className="bg-muted/70 text-xs uppercase font-bold text-muted-foreground border-b border-border">
          <tr>
            <th className="px-4 py-3">Customer</th>
            <th className="px-4 py-3">Phone</th>
            <th className="px-4 py-3">Total Visits</th>
            <th className="px-4 py-3">Total Spent</th>
            <th className="px-4 py-3">Loyalty Points</th>
            <th className="px-4 py-3 text-right">Last Visit</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {customers.map((c) => (
            <tr
              key={c.id}
              onClick={() => onSelectCustomer?.(c)}
              className="hover:bg-muted/40 transition-colors cursor-pointer"
            >
              <td className="px-4 py-3 font-bold text-foreground">{c.name}</td>
              <td className="px-4 py-3 text-xs font-mono text-muted-foreground">{c.phone}</td>
              <td className="px-4 py-3 tabular-nums font-semibold">{c.visitsCount} visits</td>
              <td className="px-4 py-3">
                <Money amountPaise={c.totalSpendPaise} className="font-bold text-sm" />
              </td>
              <td className="px-4 py-3">
                <Badge variant="outline" className="font-bold text-xs bg-primary/10 text-primary">
                  {c.loyaltyPoints} pts
                </Badge>
              </td>
              <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                {new Date(c.lastVisitedAt).toLocaleDateString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
