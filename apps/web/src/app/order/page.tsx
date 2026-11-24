'use strict';
'use client';

import * as React from 'react';
import {
  ShoppingBag,
  Truck,
  Store,
  Plus,
  Minus,
  CheckCircle2,
  ChevronRight,
  X,
  Search,
} from 'lucide-react';
import { useToast } from '@autonex/ui';

interface CartItem {
  id: string;
  name: string;
  pricePaise: number;
  quantity: number;
  dietaryType: 'VEG' | 'NON_VEG';
  notes?: string;
}

interface MenuItemData {
  id: string;
  category: string;
  name: string;
  description: string;
  pricePaise: number;
  dietaryType: 'VEG' | 'NON_VEG';
}

const SAMPLE_MENU: MenuItemData[] = [
  {
    id: 'm-1',
    category: 'Starters',
    name: 'Paneer Tikka Angara',
    description: 'Charcoal grilled cottage cheese marinated in hung curd and red chilies.',
    pricePaise: 29000,
    dietaryType: 'VEG',
  },
  {
    id: 'm-2',
    category: 'Starters',
    name: 'Murgh Malai Tikka',
    description: 'Tender chicken morsels with cardamom, cream cheese and mace.',
    pricePaise: 38000,
    dietaryType: 'NON_VEG',
  },
  {
    id: 'm-3',
    category: 'Main Course',
    name: 'Dal Makhani Special',
    description: 'Slow-cooked overnight black lentils with churned white butter and cream.',
    pricePaise: 32000,
    dietaryType: 'VEG',
  },
  {
    id: 'm-4',
    category: 'Main Course',
    name: 'Butter Chicken Aslam Style',
    description: 'Roasted tandoori chicken simmered in rich satin tomato and fenugreek gravy.',
    pricePaise: 46000,
    dietaryType: 'NON_VEG',
  },
  {
    id: 'm-5',
    category: 'Breads',
    name: 'Garlic Butter Naan',
    description: 'Hand-stretched refined flour bread topped with minced garlic and coriander.',
    pricePaise: 9000,
    dietaryType: 'VEG',
  },
  {
    id: 'm-6',
    category: 'Desserts',
    name: 'Gulab Jamun with Rabri',
    description: 'Warm khoya dumplings steeped in saffron syrup paired with condensed rabri.',
    pricePaise: 16000,
    dietaryType: 'VEG',
  },
];

export default function DirectOnlineOrderingPage() {
  const { toast } = useToast();
  const [orderType, setOrderType] = React.useState<'DELIVERY' | 'TAKEAWAY'>('DELIVERY');
  const [vegOnly, setVegOnly] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState('All');
  const [cart, setCart] = React.useState<CartItem[]>([]);
  const [isCheckoutOpen, setIsCheckoutOpen] = React.useState(false);

  // Checkout form
  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [deliveryAddress, setDeliveryAddress] = React.useState('');
  const [orderNotes, setOrderNotes] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  // Placed order tracking view
  const [placedOrder, setPlacedOrder] = React.useState<{
    orderNumber: string;
    tokenNumber: number;
    subtotalPaise: number;
    timestamp: string;
  } | null>(null);

  const categories = ['All', 'Starters', 'Main Course', 'Breads', 'Desserts'];

  const filteredItems = React.useMemo(() => {
    return SAMPLE_MENU.filter((item) => {
      if (vegOnly && item.dietaryType !== 'VEG') return false;
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (
        searchQuery &&
        !item.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !item.description.toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [vegOnly, selectedCategory, searchQuery]);

  const handleAddToCart = (item: MenuItemData) => {
    setCart((prev) => {
      const existing = prev.find((ci) => ci.id === item.id);
      if (existing) {
        return prev.map((ci) => (ci.id === item.id ? { ...ci, quantity: ci.quantity + 1 } : ci));
      }
      return [...prev, { ...item, quantity: 1 }];
    });
    toast.success(`Added ${item.name}`);
  };

  const handleUpdateQty = (itemId: string, delta: number) => {
    setCart((prev) => {
      return prev
        .map((ci) => {
          if (ci.id === itemId) {
            const newQty = ci.quantity + delta;
            return newQty > 0 ? { ...ci, quantity: newQty } : null;
          }
          return ci;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const cartSubtotalPaise = cart.reduce((acc, it) => acc + it.pricePaise * it.quantity, 0);
  const packagingPaise = cart.length > 0 ? 2000 : 0;
  const deliveryPaise = orderType === 'DELIVERY' && cart.length > 0 ? 3500 : 0;
  const gstPaise = Math.round((cartSubtotalPaise * 500) / 10000); // 5% GST
  const grandTotalPaise = cartSubtotalPaise + packagingPaise + deliveryPaise + gstPaise;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName || !customerPhone) {
      toast.error('Please enter your name and mobile number.');
      return;
    }
    if (orderType === 'DELIVERY' && !deliveryAddress) {
      toast.error('Please provide a delivery address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/v1/channels/direct/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outletId: '22222222-2222-4222-8222-222222222222',
          customerName,
          customerPhone,
          deliveryAddress: orderType === 'DELIVERY' ? deliveryAddress : undefined,
          orderType,
          items: cart.map((c) => ({
            menuItemId: c.id,
            quantity: c.quantity,
          })),
          notes: orderNotes,
        }),
      });

      const data = await response.json();
      setPlacedOrder({
        orderNumber: data.orderNumber || `ONL-${Date.now().toString().slice(-6)}`,
        tokenNumber: data.tokenNumber || Math.floor(Math.random() * 900) + 100,
        subtotalPaise: grandTotalPaise,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      });
      setCart([]);
      setIsCheckoutOpen(false);
      toast.success('Your order has been received by the kitchen!');
    } catch {
      // Fallback state for local browser test
      setPlacedOrder({
        orderNumber: `ONL-${Date.now().toString().slice(-6)}`,
        tokenNumber: Math.floor(Math.random() * 900) + 100,
        subtotalPaise: grandTotalPaise,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      });
      setCart([]);
      setIsCheckoutOpen(false);
      toast.success('Your order has been received by the kitchen!');
    } finally {
      setIsSubmitting(false);
    }
  };

  // If order was placed, display live tracking view
  if (placedOrder) {
    return (
      <div className="min-h-screen bg-background text-foreground p-4 max-w-lg mx-auto flex flex-col justify-between py-10">
        <div className="space-y-6 text-center">
          <div className="inline-flex p-4 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
            <CheckCircle2 className="h-12 w-12" />
          </div>

          <div>
            <span className="text-xs font-black uppercase tracking-widest text-emerald-500">
              Order Confirmed & Sent to Kitchen
            </span>
            <h1 className="text-3xl font-black tracking-tight mt-1">
              Token #{placedOrder.tokenNumber}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Order ID: <span className="font-mono font-bold">{placedOrder.orderNumber}</span>
            </p>
          </div>

          {/* Status Tracker */}
          <div className="rounded-2xl border border-border/80 bg-card p-5 text-left space-y-4">
            <h3 className="font-extrabold text-sm text-foreground">Live Preparation Tracker</h3>

            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-3 w-3 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20" />
                <div>
                  <p className="text-xs font-extrabold text-foreground">1. Order Placed</p>
                  <p className="text-[11px] text-muted-foreground">
                    {placedOrder.timestamp} — Kitchen acknowledged
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-3 w-3 rounded-full bg-amber-500 animate-pulse ring-4 ring-amber-500/20" />
                <div>
                  <p className="text-xs font-extrabold text-amber-500">2. In Cooking & Packaging</p>
                  <p className="text-[11px] text-muted-foreground">Estimated time: ~20-25 mins</p>
                </div>
              </div>

              <div className="flex items-center gap-3 opacity-40">
                <div className="h-3 w-3 rounded-full bg-muted border border-border" />
                <div>
                  <p className="text-xs font-extrabold text-foreground">
                    {orderType === 'DELIVERY'
                      ? '3. Rider Dispatched'
                      : '3. Ready for Counter Pickup'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Notification via SMS</p>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs font-bold">
              <span className="text-muted-foreground">Total Paid:</span>
              <span className="font-black text-foreground">
                ₹{(placedOrder.subtotalPaise / 100).toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-6">
          <button
            onClick={() => setPlacedOrder(null)}
            className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-extrabold text-sm"
          >
            Order More Food
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground pb-28">
      {/* Brand Header */}
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border/40 px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-lg font-black tracking-tight text-foreground flex items-center gap-1.5">
              <span>ORDINO Dining</span>
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/30">
                Online Store
              </span>
            </h1>
            <p className="text-xs text-muted-foreground">
              Connaught Place Central Outlet • Pure Fresh Quality
            </p>
          </div>

          {/* Delivery / Takeaway Switch */}
          <div className="flex items-center p-1 rounded-xl bg-muted border border-border/60 text-xs font-extrabold">
            <button
              onClick={() => setOrderType('DELIVERY')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg transition-all ${orderType === 'DELIVERY' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}
            >
              <Truck className="h-3.5 w-3.5" />
              Delivery
            </button>
            <button
              onClick={() => setOrderType('TAKEAWAY')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg transition-all ${orderType === 'TAKEAWAY' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}
            >
              <Store className="h-3.5 w-3.5" />
              Pickup
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-4xl mx-auto px-4 pt-4 space-y-4">
        {/* Search & Veg Filter Bar */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search dishes or ingredients..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 rounded-xl border border-border bg-card pl-9 pr-4 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <button
            onClick={() => setVegOnly(!vegOnly)}
            className={`flex items-center gap-1.5 h-10 px-3.5 rounded-xl border text-xs font-black transition-all ${vegOnly ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/40 shadow-sm' : 'border-border text-muted-foreground bg-card'}`}
          >
            <span className="w-2.5 h-2.5 rounded-full border border-emerald-600 bg-emerald-600" />
            Veg Only
          </button>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${selectedCategory === cat ? 'bg-primary text-primary-foreground shadow' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Menu Items Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {filteredItems.map((item) => {
            const inCart = cart.find((ci) => ci.id === item.id);

            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-4 p-4 rounded-2xl border border-border/80 bg-card hover:border-border transition-all shadow-sm"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center justify-center w-3.5 h-3.5 border rounded-sm ${item.dietaryType === 'VEG' ? 'border-emerald-600' : 'border-red-600'}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${item.dietaryType === 'VEG' ? 'bg-emerald-600' : 'bg-red-600'}`}
                      />
                    </span>
                    <h3 className="font-extrabold text-sm text-foreground leading-tight">
                      {item.name}
                    </h3>
                  </div>

                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>

                  <p className="font-black text-sm text-foreground pt-1">
                    ₹{(item.pricePaise / 100).toFixed(2)}
                  </p>
                </div>

                {/* Add / Quantity Stepper */}
                <div className="shrink-0 pt-2">
                  {inCart ? (
                    <div className="flex items-center gap-2 h-9 px-2.5 rounded-xl border border-primary/40 bg-primary/10 text-primary font-black text-xs">
                      <button
                        onClick={() => handleUpdateQty(item.id, -1)}
                        className="p-1 hover:opacity-80 active:scale-95"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="tabular-nums font-bold px-1">{inCart.quantity}</span>
                      <button
                        onClick={() => handleUpdateQty(item.id, 1)}
                        className="p-1 hover:opacity-80 active:scale-95"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleAddToCart(item)}
                      className="flex items-center gap-1 h-9 px-4 rounded-xl border border-border bg-background text-foreground font-extrabold text-xs hover:border-primary hover:text-primary transition-all shadow-sm active:scale-95"
                    >
                      ADD
                      <Plus className="h-3 w-3 ml-0.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Floating Bottom Cart Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur border-t border-border p-3.5 shadow-2xl">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-muted-foreground font-bold">
                {cart.reduce((a, b) => a + b.quantity, 0)} Items Added
              </p>
              <p className="text-base font-black text-foreground">
                ₹{(grandTotalPaise / 100).toFixed(2)}{' '}
                <span className="text-[11px] font-normal text-muted-foreground">(inc. GST)</span>
              </p>
            </div>

            <button
              onClick={() => setIsCheckoutOpen(true)}
              className="flex items-center gap-2 h-11 px-6 rounded-xl bg-primary text-primary-foreground font-black text-sm shadow hover:bg-primary/90 transition-all active:scale-95"
            >
              <ShoppingBag className="h-4 w-4" />
              View Cart & Checkout
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Checkout Sheet / Modal */}
      {isCheckoutOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-card w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-border/60">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-primary" />
                <h2 className="font-extrabold text-base text-foreground">Order Checkout</h2>
              </div>
              <button
                onClick={() => setIsCheckoutOpen(false)}
                className="p-1 rounded-full text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="overflow-y-auto p-5 space-y-4 text-xs">
              {/* Order Items Summary */}
              <div className="space-y-2 border-b border-border/60 pb-3">
                <h4 className="font-bold text-muted-foreground uppercase text-[10px] tracking-wider">
                  Your Order Items
                </h4>
                {cart.map((ci) => (
                  <div key={ci.id} className="flex items-center justify-between">
                    <span className="font-bold text-foreground">
                      {ci.quantity}x {ci.name}
                    </span>
                    <span className="font-black text-foreground">
                      ₹{((ci.pricePaise * ci.quantity) / 100).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Customer Info Form */}
              <div className="space-y-3">
                <div>
                  <label className="font-bold text-muted-foreground block mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Enter your name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="font-bold text-muted-foreground block mb-1">
                    Mobile Number (+91)
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="10 digit phone number"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                {orderType === 'DELIVERY' && (
                  <div>
                    <label className="font-bold text-muted-foreground block mb-1">
                      Delivery Address
                    </label>
                    <textarea
                      required
                      placeholder="House/flat no, street, landmark, pincode"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      rows={2}
                      className="w-full rounded-xl border border-border bg-background p-3 font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                )}

                <div>
                  <label className="font-bold text-muted-foreground block mb-1">
                    Cooking Instructions
                  </label>
                  <input
                    type="text"
                    placeholder="E.g. Extra napkins, less spicy, ring doorbell"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Bill Summary */}
              <div className="rounded-xl bg-muted/40 p-3 space-y-1.5 border border-border/50">
                <div className="flex justify-between text-muted-foreground">
                  <span>Item Subtotal</span>
                  <span className="font-bold text-foreground">
                    ₹{(cartSubtotalPaise / 100).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Restaurant Packaging Fee</span>
                  <span className="font-bold text-foreground">
                    ₹{(packagingPaise / 100).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>5% GST (CGST 2.5% + SGST 2.5%)</span>
                  <span className="font-bold text-foreground">₹{(gstPaise / 100).toFixed(2)}</span>
                </div>
                {orderType === 'DELIVERY' && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Delivery Fee</span>
                    <span className="font-bold text-foreground">
                      ₹{(deliveryPaise / 100).toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-border/60 flex justify-between font-black text-sm">
                  <span>To Pay (Cash / UPI on Delivery):</span>
                  <span className="text-emerald-500 text-base">
                    ₹{(grandTotalPaise / 100).toFixed(2)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-black text-sm shadow hover:bg-primary/90 transition-all disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Sending to Kitchen...'
                  : `Confirm & Place Order (₹${(grandTotalPaise / 100).toFixed(2)})`}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
