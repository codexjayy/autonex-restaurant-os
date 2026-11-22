'use client';

import * as React from 'react';
import { Users, Star, Ticket, TrendingUp, Search } from 'lucide-react';
import { Button, useToast } from '@autonex/ui';
import { CustomerProfilesTable, CustomerProfileData } from '../../../features/customers';

const INITIAL_CUSTOMERS: CustomerProfileData[] = [
  {
    id: 'cust_1',
    name: 'Vikram Mehta',
    phone: '+91 98765 43210',
    visitsCount: 14,
    totalSpendPaise: 2840000,
    loyaltyPoints: 284,
    lastVisitedAt: new Date().toISOString(),
  },
  {
    id: 'cust_2',
    name: 'Ananya Sharma',
    phone: '+91 98111 22334',
    visitsCount: 8,
    totalSpendPaise: 1420000,
    loyaltyPoints: 142,
    lastVisitedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    id: 'cust_3',
    name: 'Rohit Verma',
    phone: '+91 99887 76655',
    visitsCount: 3,
    totalSpendPaise: 540000,
    loyaltyPoints: 54,
    lastVisitedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
  },
];

export default function CustomersDashboardPage() {
  const { toast } = useToast();
  const [customers] = React.useState<CustomerProfileData[]>(INITIAL_CUSTOMERS);
  const [searchQuery, setSearchQuery] = React.useState('');

  const filteredCustomers = React.useMemo(() => {
    if (!searchQuery.trim()) return customers;
    const q = searchQuery.toLowerCase();
    return customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  }, [customers, searchQuery]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            Customer CRM & Loyalty
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Dine-in guest profiles, visit frequency, loyalty rewards points and ratings
          </p>
        </div>

        <Button
          type="button"
          onClick={() => toast.info('New coupon campaign creator opened')}
          className="h-10 text-xs font-bold shadow-sm bg-primary text-white"
        >
          <Ticket className="h-4 w-4 mr-1.5" />
          Create Promo Coupon
        </Button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>Total Guests</span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-black text-foreground mt-2">{customers.length} Guests</div>
        </div>

        <div className="p-4 rounded-2xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>Repeat Dine-In Rate</span>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 mt-2">66.7%</div>
        </div>

        <div className="p-4 rounded-2xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>Average Guest Rating</span>
            <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
          </div>
          <div className="text-2xl font-black text-foreground mt-2">4.8 / 5.0</div>
        </div>

        <div className="p-4 rounded-2xl border border-border bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>Active Loyalty Points</span>
            <Ticket className="h-4 w-4 text-sky-500" />
          </div>
          <div className="text-2xl font-black text-sky-600 mt-2">480 pts</div>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search guests by name or phone..."
          className="w-full h-10 pl-9 pr-3 rounded-xl border border-border bg-card text-xs font-medium focus:ring-2 focus:ring-primary outline-none"
        />
      </div>

      {/* Customer Profiles Table */}
      <div className="flex-1">
        <CustomerProfilesTable
          customers={filteredCustomers}
          onSelectCustomer={(c) => toast.info(`Viewing profile for ${c.name}`)}
        />
      </div>
    </div>
  );
}
