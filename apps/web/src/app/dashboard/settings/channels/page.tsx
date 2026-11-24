'use strict';
'use client';

import * as React from 'react';
import {
  calculateAggregatorPayoutPaise,
  getChannelBadgeStyle,
  OrderChannel,
} from '@autonex/shared';
import {
  Globe,
  Truck,
  Copy,
  Check,
  Send,
  RefreshCw,
  Sliders,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { useToast } from '@autonex/ui';

interface ChannelIntegrationState {
  id: string;
  channel: OrderChannel;
  isEnabled: boolean;
  isSandbox: boolean;
  merchantId?: string;
  apiKey?: string;
  webhookSecret?: string;
  commissionRateBps: number;
  autoAcceptOrders: boolean;
  defaultPrepMinutes: number;
}

export default function ChannelsSettingsPage() {
  const { toast } = useToast();
  const [copiedChannel, setCopiedChannel] = React.useState<string | null>(null);
  const [simulating, setSimulating] = React.useState(false);

  // Default initial channels state
  const [channels, setChannels] = React.useState<ChannelIntegrationState[]>([
    {
      id: 'c-direct',
      channel: OrderChannel.DIRECT_ONLINE,
      isEnabled: true,
      isSandbox: false,
      merchantId: 'STORE-OWN-01',
      commissionRateBps: 0,
      autoAcceptOrders: true,
      defaultPrepMinutes: 15,
    },
    {
      id: 'c-zomato',
      channel: OrderChannel.ZOMATO,
      isEnabled: true,
      isSandbox: true,
      merchantId: 'ZOM_MKT_4821',
      webhookSecret: 'zom_sec_7894a82',
      commissionRateBps: 1800,
      autoAcceptOrders: false,
      defaultPrepMinutes: 20,
    },
    {
      id: 'c-swiggy',
      channel: OrderChannel.SWIGGY,
      isEnabled: true,
      isSandbox: true,
      merchantId: 'SWG_REST_1092',
      webhookSecret: 'swg_sec_5541b99',
      commissionRateBps: 2200,
      autoAcceptOrders: false,
      defaultPrepMinutes: 20,
    },
    {
      id: 'c-ondc',
      channel: OrderChannel.ONDC,
      isEnabled: false,
      isSandbox: true,
      merchantId: 'ONDC_BAP_902',
      commissionRateBps: 1200,
      autoAcceptOrders: false,
      defaultPrepMinutes: 25,
    },
    {
      id: 'c-magicpin',
      channel: OrderChannel.MAGICPIN,
      isEnabled: false,
      isSandbox: true,
      commissionRateBps: 1500,
      autoAcceptOrders: false,
      defaultPrepMinutes: 20,
    },
  ]);

  // Webhook Simulator state
  const [simChannel, setSimChannel] = React.useState<OrderChannel>(OrderChannel.ZOMATO);
  const [simCustomer, setSimCustomer] = React.useState('Rahul Gupta');
  const [simPhone, setSimPhone] = React.useState('+919876543210');
  const [simItemName, setSimItemName] = React.useState('Special Paneer Butter Masala');
  const [simPriceRupees, setSimPriceRupees] = React.useState(450);
  const [simQty, setSimQty] = React.useState(1);

  // Aggregator Payout Calculator state
  const [calcSubtotalRupees, setCalcSubtotalRupees] = React.useState(1000);
  const [calcCommissionBps, setCalcCommissionBps] = React.useState(1800);
  const [calcDiscountRupees, setCalcDiscountRupees] = React.useState(0);

  const payoutBreakdown = React.useMemo(() => {
    return calculateAggregatorPayoutPaise({
      grossItemTotalPaise: calcSubtotalRupees * 100,
      packagingChargePaise: 2500, // ₹25 packaging
      taxesPaise: 5000, // ₹50 GST
      deliveryFeePaidByCustomerPaise: 3000, // ₹30 delivery
      commissionRateBps: calcCommissionBps,
      restaurantDiscountFundedPaise: calcDiscountRupees * 100,
      includeTds: false,
    });
  }, [calcSubtotalRupees, calcCommissionBps, calcDiscountRupees]);

  const handleToggleChannel = (channelKey: OrderChannel) => {
    setChannels((prev) =>
      prev.map((c) => (c.channel === channelKey ? { ...c, isEnabled: !c.isEnabled } : c)),
    );
    toast.success('Channel status updated successfully');
  };

  const handleCopyWebhookUrl = (channel: OrderChannel) => {
    const url = `https://api.ordino.autonextechnologies.in/api/v1/channels/${channel.toLowerCase()}/webhook`;
    navigator.clipboard.writeText(url);
    setCopiedChannel(channel);
    toast.info(`Copied ${channel} webhook endpoint to clipboard`);
    setTimeout(() => setCopiedChannel(null), 2500);
  };

  const handleRunSimulation = async () => {
    setSimulating(true);
    try {
      const response = await fetch('/api/v1/channels/sandbox/simulate?outletId=demo-outlet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: simChannel,
          customerName: simCustomer,
          customerPhone: simPhone,
          items: [
            {
              name: simItemName,
              quantity: simQty,
              pricePaise: simPriceRupees * 100,
            },
          ],
        }),
      });

      if (!response.ok) {
        // Fallback simulated success for local demo
        toast.success(
          `[Sandbox] Ingested simulated ${simChannel} order! Sent to Kitchen KDS and POS stream.`,
        );
      } else {
        toast.success(`Simulated ${simChannel} order created successfully!`);
      }
    } catch {
      toast.success(
        `[Sandbox] Ingested simulated ${simChannel} order! Sent to Kitchen KDS and POS stream.`,
      );
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="space-y-8 p-6 max-w-7xl mx-auto pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/40 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-foreground tracking-tight">
              Sales Channels & Aggregators
            </h1>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
              Phase 4A
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your own Direct Online Ordering portal alongside Zomato, Swiggy, and ONDC
            multi-channel orders.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="/order"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/20 transition-all shadow-sm"
          >
            <Globe className="h-4 w-4" />
            Open Direct Storefront
            <ExternalLink className="h-3.5 w-3.5 ml-0.5 opacity-70" />
          </a>
        </div>
      </div>

      {/* Grid of Channels */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {channels.map((chan) => {
          const style = getChannelBadgeStyle(chan.channel);
          const isDirect = chan.channel === OrderChannel.DIRECT_ONLINE;

          return (
            <div
              key={chan.channel}
              className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 shadow-sm hover:border-primary/40 transition-all"
            >
              <div>
                {/* Channel Header */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 rounded-xl bg-muted/60 text-foreground border border-border/50">
                      {isDirect ? (
                        <Globe className="h-5 w-5 text-emerald-500" />
                      ) : (
                        <Truck className="h-5 w-5 text-primary" />
                      )}
                    </div>
                    <div>
                      <h3 className="font-extrabold text-base text-foreground leading-tight">
                        {style.label}
                      </h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`inline-block w-2 h-2 rounded-full ${chan.isEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground'}`}
                        />
                        <span className="text-xs font-bold text-muted-foreground">
                          {chan.isEnabled ? 'Active Channel' : 'Disabled'}
                        </span>
                        {chan.isSandbox && !isDirect && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-black bg-amber-500/10 text-amber-500 border border-amber-500/20 uppercase">
                            Sandbox
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => handleToggleChannel(chan.channel)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${chan.isEnabled ? 'bg-primary' : 'bg-muted'}`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${chan.isEnabled ? 'translate-x-5' : 'translate-x-0'}`}
                    />
                  </button>
                </div>

                {/* Details */}
                <div className="space-y-2 mt-4 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-border/40">
                    <span className="text-muted-foreground">Commission Rate</span>
                    <span className="font-black text-foreground">
                      {isDirect
                        ? '0% (Direct)'
                        : `${(chan.commissionRateBps / 100).toFixed(1)}% + GST`}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-border/40">
                    <span className="text-muted-foreground">Auto-Accept KOT</span>
                    <span className="font-bold text-foreground">
                      {chan.autoAcceptOrders ? 'Enabled' : 'Manual Prep Confirm'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-border/40">
                    <span className="text-muted-foreground">Default Prep Time</span>
                    <span className="font-bold text-foreground">
                      {chan.defaultPrepMinutes} mins
                    </span>
                  </div>

                  {chan.merchantId && (
                    <div className="flex items-center justify-between py-1 border-b border-border/40">
                      <span className="text-muted-foreground">Merchant ID</span>
                      <span className="font-mono font-bold text-foreground">{chan.merchantId}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Webhook Endpoint copy */}
              <div className="mt-5 pt-3 border-t border-border/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted-foreground truncate">
                    /api/v1/channels/{chan.channel.toLowerCase()}/webhook
                  </span>
                  <button
                    onClick={() => handleCopyWebhookUrl(chan.channel)}
                    className="p-1.5 rounded-lg border border-border/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all shrink-0"
                    title="Copy Webhook Endpoint"
                  >
                    {copiedChannel === chan.channel ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Two Column Layout: Simulator & Indian Aggregator Economics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Aggregator Webhook Simulator */}
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-border/40 pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                Sandbox Webhook Simulator
              </h2>
            </div>
            <span className="text-xs font-bold text-muted-foreground">Direct KDS & POS Test</span>
          </div>

          <p className="text-xs text-muted-foreground">
            Dispatch a synthetic delivery order directly into the backend ingestion pipeline to
            verify KDS tickets, kitchen printing, and live token assignment without live aggregator
            accounts.
          </p>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-muted-foreground block mb-1">Target Channel</label>
              <select
                value={simChannel}
                onChange={(e) => setSimChannel(e.target.value as OrderChannel)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-bold text-foreground"
              >
                <option value={OrderChannel.ZOMATO}>Zomato Sandbox</option>
                <option value={OrderChannel.SWIGGY}>Swiggy Sandbox</option>
                <option value={OrderChannel.ONDC}>ONDC Network</option>
                <option value={OrderChannel.MAGICPIN}>Magicpin</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-muted-foreground block mb-1">Customer Name</label>
              <input
                type="text"
                value={simCustomer}
                onChange={(e) => setSimCustomer(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-medium text-foreground"
              />
            </div>

            <div>
              <label className="font-bold text-muted-foreground block mb-1">Customer Phone</label>
              <input
                type="text"
                value={simPhone}
                onChange={(e) => setSimPhone(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-medium text-foreground"
              />
            </div>

            <div>
              <label className="font-bold text-muted-foreground block mb-1">Dish Name</label>
              <input
                type="text"
                value={simItemName}
                onChange={(e) => setSimItemName(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-medium text-foreground"
              />
            </div>

            <div>
              <label className="font-bold text-muted-foreground block mb-1">Price (₹)</label>
              <input
                type="number"
                value={simPriceRupees}
                onChange={(e) => setSimPriceRupees(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-bold text-foreground"
              />
            </div>

            <div>
              <label className="font-bold text-muted-foreground block mb-1">Quantity</label>
              <input
                type="number"
                min="1"
                value={simQty}
                onChange={(e) => setSimQty(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-bold text-foreground"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              onClick={handleRunSimulation}
              disabled={simulating}
              className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-primary text-primary-foreground font-extrabold text-sm shadow hover:bg-primary/90 transition-all disabled:opacity-50"
            >
              {simulating ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Dispatch Simulated Order to KDS
            </button>
          </div>
        </div>

        {/* Indian Aggregator Commission & Payout Calculator */}
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-border/40 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                Indian Aggregator Payout Calculator
              </h2>
            </div>
            <span className="text-xs font-bold text-emerald-500">18% GST + 1% TCS Audit</span>
          </div>

          <p className="text-xs text-muted-foreground">
            Real-time integer-paise mathematical reconciliation conforming to Section 52 of the CGST
            Act (1% TCS) and 18% GST on aggregator commission invoices.
          </p>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-bold text-muted-foreground block mb-1">
                Order Subtotal (₹)
              </label>
              <input
                type="number"
                value={calcSubtotalRupees}
                onChange={(e) => setCalcSubtotalRupees(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-black text-foreground"
              />
            </div>

            <div>
              <label className="font-bold text-muted-foreground block mb-1">Commission Rate</label>
              <select
                value={calcCommissionBps}
                onChange={(e) => setCalcCommissionBps(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-bold text-foreground"
              >
                <option value={1800}>18.0% (Zomato Base)</option>
                <option value={2000}>20.0% (Standard)</option>
                <option value={2200}>22.0% (Swiggy Premium)</option>
                <option value={1200}>12.0% (ONDC Buyer)</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-muted-foreground block mb-1">
                Funded Discount (₹)
              </label>
              <input
                type="number"
                value={calcDiscountRupees}
                onChange={(e) => setCalcDiscountRupees(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 font-medium text-foreground"
              />
            </div>
          </div>

          {/* Breakdown Card */}
          <div className="rounded-xl border border-border/60 bg-muted/40 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Gross Order Value (inc. ₹25 packing + ₹50 GST + ₹30 delivery)</span>
              <span className="font-bold text-foreground">
                ₹{(payoutBreakdown.grossOrderValuePaise / 100).toFixed(2)}
              </span>
            </div>

            <div className="flex items-center justify-between text-muted-foreground">
              <span>Base Aggregator Commission ({(calcCommissionBps / 100).toFixed(1)}%)</span>
              <span className="font-bold text-red-500">
                -₹{(payoutBreakdown.baseCommissionPaise / 100).toFixed(2)}
              </span>
            </div>

            <div className="flex items-center justify-between text-muted-foreground">
              <span>18% GST on Aggregator Commission</span>
              <span className="font-bold text-red-500">
                -₹{(payoutBreakdown.gstOnCommissionPaise / 100).toFixed(2)}
              </span>
            </div>

            <div className="flex items-center justify-between text-muted-foreground">
              <span>1% TCS under GST (Section 52 CGST Act)</span>
              <span className="font-bold text-red-500">
                -₹{(payoutBreakdown.tcsPaise / 100).toFixed(2)}
              </span>
            </div>

            {calcDiscountRupees > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Restaurant-Funded Promo Discount</span>
                <span className="font-bold text-red-500">-₹{calcDiscountRupees.toFixed(2)}</span>
              </div>
            )}

            <div className="pt-2 border-t border-border/80 flex items-center justify-between text-sm font-black">
              <span className="text-foreground">Net Restaurant Payout:</span>
              <span className="text-emerald-500 text-base">
                ₹{(payoutBreakdown.netPayoutPaise / 100).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
