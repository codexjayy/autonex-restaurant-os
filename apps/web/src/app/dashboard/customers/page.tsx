'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  formatInrFromPaise,
  LoyaltyTransactionType,
  CouponDiscountType,
  CouponApplicableType,
  type CustomerProfileDto,
  type CustomerLoyaltyLedgerDto,
  type CouponDto,
  type CustomerFeedbackDto,
  type CustomerDashboardMetricsDto,
  type CustomerOrderRowDto,
  listCustomers,
  getCustomerProfile,
  findOrCreateCustomer,
  updateCustomerConsent,
  getCustomerOrderHistory,
  getCustomerRepeatOrderItems,
  getLoyaltyConfig,
  updateLoyaltyConfig,
  getLoyaltyLedger,
  adjustLoyaltyPoints,
  listCoupons,
  createCoupon,
  updateCoupon,
  listFeedback,
  getFeedbackSummary,
  getCustomerDashboardMetrics,
  ensureFreshAccessToken,
} from '@/lib/api-client';
import { Alert, AlertDescription, Badge, Button, Card, Input, Label } from '@autonex/ui';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Eye,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Star,
  Tag,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';

type TabType = 'directory' | 'loyalty' | 'coupons' | 'feedback';

export default function CustomersDashboardPage() {
  const [activeTab, setActiveTab] = useState<TabType>('directory');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Metrics
  const [metrics, setMetrics] = useState<CustomerDashboardMetricsDto | null>(null);

  // Tab 1: Directory
  const [customers, setCustomers] = useState<CustomerProfileDto[]>([]);
  const [customerTotal, setCustomerTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerProfileDto | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'profile' | 'orders' | 'ledger'>('profile');
  const [customerOrders, setCustomerOrders] = useState<CustomerOrderRowDto[]>([]);
  const [customerLedger, setCustomerLedger] = useState<CustomerLoyaltyLedgerDto[]>([]);
  const [repeatCheckResult, setRepeatCheckResult] = useState<{
    billId: string;
    billNumber: string;
    items: Array<{
      itemName: string;
      previousQuantity: number;
      previousPricePaise: number;
      currentPricePaise: number;
      isAvailable: boolean;
      menuItemId: string | null;
    }>;
    allAvailable: boolean;
  } | null>(null);

  // Modals
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    phone: '',
    email: '',
    notes: '',
    marketingConsent: true,
  });

  const [adjustPointsOpen, setAdjustPointsOpen] = useState(false);
  const [adjustForm, setAdjustForm] = useState({ points: '', reason: '' });

  // Tab 2: Loyalty Settings
  const [loyaltyForm, setLoyaltyForm] = useState({
    isEnabled: true,
    pointsPerHundredRupees: 5,
    minOrderValuePaise: 10000,
    redemptionValuePaisePerPoint: 100,
    maxRedemptionPercent: 50,
    minPointsToRedeem: 20,
  });

  // Tab 3: Coupons
  const [coupons, setCoupons] = useState<CouponDto[]>([]);
  const [createCouponOpen, setCreateCouponOpen] = useState(false);
  const [couponForm, setCouponForm] = useState<{
    code: string;
    title: string;
    description: string;
    discountType: CouponDiscountType;
    discountValue: number;
    minOrderValuePaise: number;
    maxDiscountPaise: number | null;
    usageLimitPerCustomer: number;
    applicableType: CouponApplicableType;
  }>({
    code: '',
    title: '',
    description: '',
    discountType: CouponDiscountType.PERCENTAGE,
    discountValue: 2000, // 20% in bps
    minOrderValuePaise: 10000,
    maxDiscountPaise: 10000,
    usageLimitPerCustomer: 1,
    applicableType: CouponApplicableType.ALL,
  });

  // Tab 4: Feedback
  const [feedbackList, setFeedbackList] = useState<CustomerFeedbackDto[]>([]);
  const [feedbackSummary, setFeedbackSummary] = useState<{
    totalReviews: number;
    averageOverall: number;
    averageFood: number;
    averageService: number;
    averageAmbience: number;
    distribution: Record<number, number>;
  } | null>(null);

  const clearMessages = () => {
    setActionError(null);
    setActionSuccess(null);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    clearMessages();
    try {
      await ensureFreshAccessToken();
      const [
        metricsData,
        customersData,
        loyaltyData,
        couponsData,
        feedbackSummaryData,
        feedbackListData,
      ] = await Promise.all([
        getCustomerDashboardMetrics().catch(() => null),
        listCustomers({ search: searchQuery }).catch(() => ({ total: 0, items: [] })),
        getLoyaltyConfig().catch(() => null),
        listCoupons().catch(() => []),
        getFeedbackSummary().catch(() => null),
        listFeedback().catch(() => ({ total: 0, items: [] })),
      ]);

      if (metricsData) setMetrics(metricsData);
      setCustomers(customersData.items || []);
      setCustomerTotal(customersData.total || 0);

      if (loyaltyData) {
        setLoyaltyForm({
          isEnabled: loyaltyData.isEnabled,
          pointsPerHundredRupees: loyaltyData.pointsPerHundredRupees,
          minOrderValuePaise: loyaltyData.minOrderValuePaise,
          redemptionValuePaisePerPoint: loyaltyData.redemptionValuePaisePerPoint,
          maxRedemptionPercent: loyaltyData.maxRedemptionPercent,
          minPointsToRedeem: loyaltyData.minPointsToRedeem,
        });
      }

      setCoupons(couponsData || []);
      setFeedbackSummary(feedbackSummaryData);
      setFeedbackList(feedbackListData.items || []);
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to load customer & loyalty data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadData();
  };

  // Open customer drawer
  const openCustomerDrawer = async (cust: CustomerProfileDto) => {
    setSelectedCustomer(cust);
    setDrawerOpen(true);
    setDrawerTab('profile');
    setRepeatCheckResult(null);
    try {
      const [orders, ledger] = await Promise.all([
        getCustomerOrderHistory(cust.id).catch(() => []),
        getLoyaltyLedger(cust.id).catch(() => []),
      ]);
      setCustomerOrders(orders);
      setCustomerLedger(ledger);
    } catch {
      // Non-fatal
    }
  };

  // Check repeat order items
  const handleCheckRepeatOrder = async (billId: string) => {
    if (!selectedCustomer) return;
    try {
      const res = await getCustomerRepeatOrderItems(selectedCustomer.id, billId);
      setRepeatCheckResult(res);
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to check repeat order items');
    }
  };

  // Toggle consent
  const handleToggleConsent = async () => {
    if (!selectedCustomer) return;
    try {
      const nextConsent = !selectedCustomer.marketingConsent;
      await updateCustomerConsent(selectedCustomer.id, { marketingConsent: nextConsent });
      setSelectedCustomer({ ...selectedCustomer, marketingConsent: nextConsent });
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === selectedCustomer.id ? { ...c, marketingConsent: nextConsent } : c,
        ),
      );
      setActionSuccess(`Marketing consent ${nextConsent ? 'enabled' : 'disabled'}`);
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to update consent');
    }
  };

  // Adjust points
  const handleAdjustPointsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const pts = parseInt(adjustForm.points, 10);
    if (isNaN(pts) || pts === 0) {
      setActionError('Please enter a valid points quantity (positive or negative)');
      return;
    }
    if (!adjustForm.reason.trim()) {
      setActionError('Please provide a reason for the adjustment');
      return;
    }

    try {
      await adjustLoyaltyPoints(selectedCustomer.id, {
        points: pts,
        reason: adjustForm.reason.trim(),
      });
      setActionSuccess(`Adjusted ${pts > 0 ? `+${pts}` : pts} points successfully`);
      setAdjustPointsOpen(false);
      setAdjustForm({ points: '', reason: '' });
      // Reload customer data
      const updatedProfile = await getCustomerProfile(selectedCustomer.id);
      setSelectedCustomer(updatedProfile);
      setCustomers((prev) => prev.map((c) => (c.id === selectedCustomer.id ? updatedProfile : c)));
      const ledger = await getLoyaltyLedger(selectedCustomer.id).catch(() => []);
      setCustomerLedger(ledger);
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to adjust points');
    }
  };

  // Create new customer
  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerForm.phone.trim() || !newCustomerForm.name.trim()) {
      setActionError('Customer name and phone number are required');
      return;
    }
    try {
      const res = await findOrCreateCustomer({
        name: newCustomerForm.name.trim(),
        phone: newCustomerForm.phone.trim(),
        email: newCustomerForm.email.trim() || undefined,
        notes: newCustomerForm.notes.trim() || undefined,
        marketingConsent: newCustomerForm.marketingConsent,
      });
      setActionSuccess(`Customer ${res.name} added successfully`);
      setAddCustomerOpen(false);
      setNewCustomerForm({ name: '', phone: '', email: '', notes: '', marketingConsent: true });
      loadData();
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to add customer');
    }
  };

  // Save Loyalty Program Config
  const handleSaveLoyaltyConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateLoyaltyConfig(loyaltyForm);
      setActionSuccess('Loyalty Program configuration updated successfully');
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to update loyalty settings');
    }
  };

  // Create Coupon
  const handleCreateCouponSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponForm.code.trim() || !couponForm.title.trim()) {
      setActionError('Coupon code and title are required');
      return;
    }
    try {
      await createCoupon({
        code: couponForm.code.trim().toUpperCase(),
        title: couponForm.title.trim(),
        description: couponForm.description.trim() || undefined,
        discountType: couponForm.discountType,
        discountValue: Number(couponForm.discountValue),
        minOrderValuePaise: Number(couponForm.minOrderValuePaise),
        maxDiscountPaise: couponForm.maxDiscountPaise ? Number(couponForm.maxDiscountPaise) : null,
        usageLimitPerCustomer: Number(couponForm.usageLimitPerCustomer),
        applicableType: couponForm.applicableType,
      });
      setActionSuccess(`Coupon ${couponForm.code.toUpperCase()} created successfully`);
      setCreateCouponOpen(false);
      setCouponForm({
        code: '',
        title: '',
        description: '',
        discountType: CouponDiscountType.PERCENTAGE,
        discountValue: 2000,
        minOrderValuePaise: 10000,
        maxDiscountPaise: 10000,
        usageLimitPerCustomer: 1,
        applicableType: CouponApplicableType.ALL,
      });
      const list = await listCoupons();
      setCoupons(list);
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to create coupon');
    }
  };

  // Toggle Coupon Active Status
  const handleToggleCouponActive = async (c: CouponDto) => {
    try {
      await updateCoupon(c.id, { isActive: !c.isActive });
      setCoupons((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, isActive: !item.isActive } : item)),
      );
      setActionSuccess(`Coupon ${c.code} ${!c.isActive ? 'activated' : 'deactivated'}`);
    } catch (err: unknown) {
      setActionError((err as Error).message || 'Failed to update coupon status');
    }
  };

  return (
    <DashboardShell title="Customers & Loyalty">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Customer Management & Loyalty
              </h1>
              <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary">
                Smart Restaurant OS
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Making Small Cities Digital — Build customer retention, loyalty rewards, and branded
              dining feedback.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={() => setAddCustomerOpen(true)}
              className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <UserPlus className="h-4 w-4" />
              Add Customer
            </Button>
          </div>
        </div>

        {/* Global Notifications */}
        {actionError && (
          <Alert variant="destructive" className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{actionError}</AlertDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setActionError(null)}>
              <X className="h-4 w-4" />
            </Button>
          </Alert>
        )}

        {actionSuccess && (
          <Alert className="border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              <AlertDescription>{actionSuccess}</AlertDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setActionSuccess(null)}>
              <X className="h-4 w-4" />
            </Button>
          </Alert>
        )}

        {/* Metrics Banner */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Card className="p-4 bg-card/60 backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Total Customers</span>
              <Users className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-2 text-2xl font-bold">
              {metrics?.totalRegisteredCustomers ?? customerTotal}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">Registered in CRM</p>
          </Card>

          <Card className="p-4 bg-card/60 backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">New (30 Days)</span>
              <UserCheck className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {metrics?.newCustomersLast30Days ?? 0}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">Recently joined</p>
          </Card>

          <Card className="p-4 bg-card/60 backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Repeat Rate</span>
              <Repeat className="h-4 w-4 text-blue-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-blue-600 dark:text-blue-400">
              {metrics?.repeatCustomerPercentage ?? 0}%
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {metrics?.repeatCustomersCount ?? 0} repeat guests
            </p>
          </Card>

          <Card className="p-4 bg-card/60 backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Active Points</span>
              <Award className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {metrics?.activeLoyaltyPointsBalance ?? 0}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">Points balance in system</p>
          </Card>

          <Card className="p-4 bg-card/60 backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Active Coupons</span>
              <Tag className="h-4 w-4 text-purple-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-purple-600 dark:text-purple-400">
              {metrics?.activeCouponsCount ?? coupons.filter((c) => c.isActive).length}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">Promotions active</p>
          </Card>

          <Card className="p-4 bg-card/60 backdrop-blur">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Avg Feedback</span>
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-bold">
              {feedbackSummary?.averageOverall ? feedbackSummary.averageOverall.toFixed(1) : '—'}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {feedbackSummary?.totalReviews ?? 0} verified reviews
            </p>
          </Card>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-border">
          <button
            onClick={() => setActiveTab('directory')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'directory'
                ? 'border-primary text-primary font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="h-4 w-4" />
            Customer Directory
          </button>
          <button
            onClick={() => setActiveTab('loyalty')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'loyalty'
                ? 'border-primary text-primary font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Award className="h-4 w-4" />
            Loyalty Program Rules
          </button>
          <button
            onClick={() => setActiveTab('coupons')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'coupons'
                ? 'border-primary text-primary font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Tag className="h-4 w-4" />
            Coupons & Offers
          </button>
          <button
            onClick={() => setActiveTab('feedback')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'feedback'
                ? 'border-primary text-primary font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            Guest Feedback
          </button>
        </div>

        {/* ==================================================================== */}
        {/* TAB 1: CUSTOMER DIRECTORY */}
        {/* ==================================================================== */}
        {activeTab === 'directory' && (
          <div className="space-y-4">
            {/* Search and Filters */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search customer by name or phone..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 bg-background"
                />
              </div>
              <div className="text-xs text-muted-foreground">
                Showing {customers.length} of {customerTotal} customers
              </div>
            </div>

            {/* Customers Table */}
            <Card className="overflow-hidden border border-border">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/50 text-xs font-semibold text-muted-foreground uppercase border-b border-border">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Mobile (Masked)</th>
                      <th className="px-4 py-3 text-center">Visits</th>
                      <th className="px-4 py-3 text-right">Total Spent</th>
                      <th className="px-4 py-3 text-center">Loyalty Points</th>
                      <th className="px-4 py-3 text-center">Consent</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {customers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                          {searchQuery
                            ? `No customers found matching "${searchQuery}"`
                            : 'No customers recorded yet. Add customer profiles or settle bills with customer mobile numbers.'}
                        </td>
                      </tr>
                    ) : (
                      customers.map((c) => (
                        <tr
                          key={c.id}
                          className="hover:bg-muted/30 transition-colors cursor-pointer"
                          onClick={() => openCustomerDrawer(c)}
                        >
                          <td className="px-4 py-3 font-medium">
                            <div className="flex items-center gap-2">
                              <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs uppercase">
                                {c.name.slice(0, 2)}
                              </div>
                              <div>
                                <div className="font-semibold">{c.name}</div>
                                {c.email && (
                                  <div className="text-xs text-muted-foreground">{c.email}</div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                            {c.maskedPhone || c.phone}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <Badge
                              variant="outline"
                              className={
                                c.totalVisits > 1
                                  ? 'border-blue-500/30 text-blue-600 bg-blue-500/10'
                                  : 'border-muted-foreground/30 text-muted-foreground'
                              }
                            >
                              {c.totalVisits} {c.totalVisits === 1 ? 'visit' : 'visits'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            {formatInrFromPaise(Number(c.totalSpentPaise))}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <Badge
                              variant="outline"
                              className="border-amber-500/30 text-amber-600 bg-amber-500/10 font-bold"
                            >
                              ★ {c.loyaltyPointsBalance} pts
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {c.marketingConsent ? (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px]">
                                Opted In
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-muted-foreground text-[10px]"
                              >
                                Opted Out
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openCustomerDrawer(c)}
                              className="h-8 gap-1 text-xs"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View Details
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 2: LOYALTY PROGRAM RULES */}
        {/* ==================================================================== */}
        {activeTab === 'loyalty' && (
          <div className="max-w-3xl space-y-6">
            <Card className="p-6 border border-border">
              <div className="flex items-center justify-between border-b border-border pb-4 mb-6">
                <div>
                  <h2 className="text-lg font-bold text-foreground">
                    Loyalty Rewards Configuration
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Define point earning rules, minimum order values, and redemption limits for
                    customers.
                  </p>
                </div>
                <Badge
                  className={
                    loyaltyForm.isEnabled
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-muted text-muted-foreground'
                  }
                >
                  {loyaltyForm.isEnabled ? 'Program Active' : 'Program Paused'}
                </Badge>
              </div>

              <form onSubmit={handleSaveLoyaltyConfig} className="space-y-5">
                <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20">
                  <div>
                    <Label className="font-semibold text-foreground">Enable Loyalty Rewards</Label>
                    <p className="text-xs text-muted-foreground">
                      When enabled, customers earn points automatically upon bill settlement.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={loyaltyForm.isEnabled}
                    onChange={(e) =>
                      setLoyaltyForm({ ...loyaltyForm, isEnabled: e.target.checked })
                    }
                    className="h-5 w-5 rounded border-border text-primary focus:ring-primary"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs font-semibold">Points Earned per ₹100 Spent</Label>
                    <Input
                      type="number"
                      min="1"
                      max="100"
                      value={loyaltyForm.pointsPerHundredRupees}
                      onChange={(e) =>
                        setLoyaltyForm({
                          ...loyaltyForm,
                          pointsPerHundredRupees: parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="mt-1"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Example: 5 points per ₹100 bill = 50 points on a ₹1,000 order.
                    </p>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Minimum Bill Amount (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={Math.round(loyaltyForm.minOrderValuePaise / 100)}
                      onChange={(e) =>
                        setLoyaltyForm({
                          ...loyaltyForm,
                          minOrderValuePaise: (parseInt(e.target.value, 10) || 0) * 100,
                        })
                      }
                      className="mt-1"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Orders below this threshold will not earn loyalty points.
                    </p>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Redemption Value per Point (₹)</Label>
                    <Input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={loyaltyForm.redemptionValuePaisePerPoint / 100}
                      onChange={(e) =>
                        setLoyaltyForm({
                          ...loyaltyForm,
                          redemptionValuePaisePerPoint: Math.round(
                            (parseFloat(e.target.value) || 0) * 100,
                          ),
                        })
                      }
                      className="mt-1"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      1 point = ₹{loyaltyForm.redemptionValuePaisePerPoint / 100} discount at
                      billing.
                    </p>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Max Redemption Percentage (%)</Label>
                    <Input
                      type="number"
                      min="1"
                      max="100"
                      value={loyaltyForm.maxRedemptionPercent}
                      onChange={(e) =>
                        setLoyaltyForm({
                          ...loyaltyForm,
                          maxRedemptionPercent: parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="mt-1"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Points cannot discount more than this percentage of the bill subtotal.
                    </p>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Minimum Points to Redeem</Label>
                    <Input
                      type="number"
                      min="0"
                      value={loyaltyForm.minPointsToRedeem}
                      onChange={(e) =>
                        setLoyaltyForm({
                          ...loyaltyForm,
                          minPointsToRedeem: parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="mt-1"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Customer must hold at least this balance before points can be used.
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-border flex justify-end">
                  <Button type="submit" className="bg-primary text-primary-foreground">
                    Save Loyalty Program Settings
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 3: COUPONS & OFFERS */}
        {/* ==================================================================== */}
        {activeTab === 'coupons' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">Discount Coupons & Vouchers</h2>
                <p className="text-sm text-muted-foreground">
                  Create flat amount or percentage discounts with usage rules and customer
                  targeting.
                </p>
              </div>
              <Button onClick={() => setCreateCouponOpen(true)} className="gap-2">
                <Plus className="h-4 w-4" />
                Create Coupon
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {coupons.length === 0 ? (
                <Card className="col-span-full p-8 text-center text-muted-foreground">
                  No coupons created yet. Click &quot;Create Coupon&quot; to offer instant discounts
                  to your guests.
                </Card>
              ) : (
                coupons.map((c) => (
                  <Card
                    key={c.id}
                    className="p-4 border border-border flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <Badge
                          variant="outline"
                          className="font-mono font-bold tracking-wider text-sm px-2.5 py-0.5 bg-primary/10 text-primary border-primary/30"
                        >
                          {c.code}
                        </Badge>
                        <Badge
                          className={
                            c.isActive
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }
                        >
                          {c.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>

                      <h3 className="mt-3 font-semibold text-base">{c.title}</h3>
                      {c.description && (
                        <p className="text-xs text-muted-foreground mt-0.5">{c.description}</p>
                      )}

                      <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                        <div className="flex justify-between">
                          <span>Discount:</span>
                          <span className="font-semibold text-foreground">
                            {c.discountType === CouponDiscountType.PERCENTAGE
                              ? `${c.discountValue / 100}% off${
                                  c.maxDiscountPaise
                                    ? ` (up to ${formatInrFromPaise(c.maxDiscountPaise)})`
                                    : ''
                                }`
                              : `${formatInrFromPaise(c.discountValue)} flat discount`}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Min Bill:</span>
                          <span className="font-medium text-foreground">
                            {c.minBillAmountPaise > 0
                              ? formatInrFromPaise(c.minBillAmountPaise)
                              : 'No minimum'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Audience:</span>
                          <span className="font-medium text-foreground">
                            {c.applicableType === CouponApplicableType.FIRST_ORDER_ONLY
                              ? 'First-Time Guests Only'
                              : c.applicableType === CouponApplicableType.REPEAT_CUSTOMER_ONLY
                                ? 'Repeat Guests Only'
                                : 'All Customers'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Times Redeemed:</span>
                          <span className="font-semibold text-foreground">{c.timesUsed}x</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-border flex justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleToggleCouponActive(c)}
                        className="text-xs"
                      >
                        {c.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </Card>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 4: GUEST FEEDBACK */}
        {/* ==================================================================== */}
        {activeTab === 'feedback' && (
          <div className="space-y-6">
            {/* Feedback Summary Cards */}
            {feedbackSummary && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Card className="p-4 bg-card/60 backdrop-blur">
                  <div className="text-xs font-medium text-muted-foreground">Overall Rating</div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-foreground">
                      {feedbackSummary.averageOverall.toFixed(1)}
                    </span>
                    <span className="text-sm text-muted-foreground">/ 5.0</span>
                  </div>
                  <div className="mt-1 flex gap-0.5 text-amber-400">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-4 w-4 ${
                          s <= Math.round(feedbackSummary.averageOverall)
                            ? 'fill-current'
                            : 'opacity-30'
                        }`}
                      />
                    ))}
                  </div>
                </Card>

                <Card className="p-4 bg-card/60 backdrop-blur">
                  <div className="text-xs font-medium text-muted-foreground">Food & Taste</div>
                  <div className="mt-2 text-2xl font-bold">
                    {feedbackSummary.averageFood.toFixed(1)}{' '}
                    <span className="text-sm font-normal text-muted-foreground">/ 5</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Quality & culinary delight
                  </p>
                </Card>

                <Card className="p-4 bg-card/60 backdrop-blur">
                  <div className="text-xs font-medium text-muted-foreground">Service & Staff</div>
                  <div className="mt-2 text-2xl font-bold">
                    {feedbackSummary.averageService.toFixed(1)}{' '}
                    <span className="text-sm font-normal text-muted-foreground">/ 5</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">Promptness & courtesy</p>
                </Card>

                <Card className="p-4 bg-card/60 backdrop-blur">
                  <div className="text-xs font-medium text-muted-foreground">Dining Ambience</div>
                  <div className="mt-2 text-2xl font-bold">
                    {feedbackSummary.averageAmbience
                      ? feedbackSummary.averageAmbience.toFixed(1)
                      : '—'}{' '}
                    <span className="text-sm font-normal text-muted-foreground">/ 5</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">Cleanliness & atmosphere</p>
                </Card>
              </div>
            )}

            {/* Feedback List */}
            <Card className="border border-border">
              <div className="p-4 border-b border-border font-semibold text-sm">
                Recent Dining Feedback & Reviews ({feedbackList.length})
              </div>
              <div className="divide-y divide-border">
                {feedbackList.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground text-sm">
                    No customer feedback received yet. Guests can submit reviews via their digital
                    QR menu after dining.
                  </div>
                ) : (
                  feedbackList.map((f) => (
                    <div key={f.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">
                            {f.customerName || 'Anonymous Guest'}
                          </span>
                          {f.customerPhone && (
                            <span className="text-xs text-muted-foreground font-mono">
                              ({f.customerPhone})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-amber-400">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`h-3.5 w-3.5 ${
                                s <= f.overallRating ? 'fill-current' : 'opacity-20'
                              }`}
                            />
                          ))}
                          <span className="ml-1 text-xs font-bold text-foreground">
                            {f.overallRating}.0
                          </span>
                        </div>
                      </div>

                      {f.comments && (
                        <p className="text-sm text-foreground/90 bg-muted/30 p-2.5 rounded-md border border-border/50">
                          &ldquo;{f.comments}&rdquo;
                        </p>
                      )}

                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span>
                          Food: <strong>{f.foodRating}★</strong>
                        </span>
                        <span>
                          Service: <strong>{f.serviceRating}★</strong>
                        </span>
                        {f.ambienceRating && (
                          <span>
                            Ambience: <strong>{f.ambienceRating}★</strong>
                          </span>
                        )}
                        <span className="ml-auto">
                          {new Date(f.submittedAt).toLocaleDateString('en-IN', {
                            dateStyle: 'medium',
                          })}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        )}

        {/* ==================================================================== */}
        {/* CUSTOMER PROFILE & ORDER HISTORY DRAWER */}
        {/* ==================================================================== */}
        {drawerOpen && selectedCustomer && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full max-w-xl bg-background border-l border-border h-full flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-right duration-200">
              {/* Drawer Header */}
              <div className="p-4 border-b border-border flex items-center justify-between bg-muted/30">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm uppercase">
                    {selectedCustomer.name.slice(0, 2)}
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-foreground">{selectedCustomer.name}</h3>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Phone className="h-3 w-3" />
                      <span>{selectedCustomer.maskedPhone || selectedCustomer.phone}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAdjustPointsOpen(true)}
                    className="h-8 gap-1 text-xs border-amber-500/40 text-amber-600 bg-amber-500/10"
                  >
                    <Award className="h-3.5 w-3.5" />
                    Adjust Points
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setDrawerOpen(false)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Drawer Subnavigation */}
              <div className="flex border-b border-border bg-background px-4">
                <button
                  onClick={() => setDrawerTab('profile')}
                  className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors ${
                    drawerTab === 'profile'
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Profile & Notes
                </button>
                <button
                  onClick={() => setDrawerTab('orders')}
                  className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors ${
                    drawerTab === 'orders'
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Past Orders ({customerOrders.length})
                </button>
                <button
                  onClick={() => setDrawerTab('ledger')}
                  className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors ${
                    drawerTab === 'ledger'
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Loyalty Ledger ({customerLedger.length})
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {drawerTab === 'profile' && (
                  <div className="space-y-4">
                    {/* Quick Stats Grid */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-3 bg-muted/30 rounded-lg border border-border">
                        <div className="text-xs text-muted-foreground">Total Visits</div>
                        <div className="text-lg font-bold">{selectedCustomer.totalVisits}</div>
                      </div>
                      <div className="p-3 bg-muted/30 rounded-lg border border-border">
                        <div className="text-xs text-muted-foreground">Total Spend</div>
                        <div className="text-lg font-bold text-foreground">
                          {formatInrFromPaise(Number(selectedCustomer.totalSpentPaise))}
                        </div>
                      </div>
                      <div className="p-3 bg-muted/30 rounded-lg border border-border">
                        <div className="text-xs text-muted-foreground">Points Balance</div>
                        <div className="text-lg font-bold text-amber-600">
                          {selectedCustomer.loyaltyPointsBalance} pts
                        </div>
                      </div>
                    </div>

                    {/* Marketing Consent Box */}
                    <div className="p-3 rounded-lg border border-border bg-card flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          Marketing & Promotion Consent
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Allow SMS/WhatsApp updates for birthday offers and discounts
                        </div>
                      </div>
                      <Button
                        variant={selectedCustomer.marketingConsent ? 'default' : 'outline'}
                        size="sm"
                        onClick={handleToggleConsent}
                        className="text-xs h-7"
                      >
                        {selectedCustomer.marketingConsent ? 'Opted In' : 'Opted Out'}
                      </Button>
                    </div>

                    {/* Customer Notes */}
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Special Notes & Preferences</Label>
                      <div className="p-3 bg-muted/20 border border-border rounded-lg text-sm text-foreground">
                        {selectedCustomer.notes || 'No special notes entered for this customer.'}
                      </div>
                    </div>

                    {/* Dates */}
                    <div className="grid grid-cols-2 gap-3 text-xs text-muted-foreground">
                      <div>
                        <span>First Visit: </span>
                        <strong className="text-foreground">
                          {new Date(selectedCustomer.firstVisitAt).toLocaleDateString('en-IN')}
                        </strong>
                      </div>
                      <div>
                        <span>Last Visit: </span>
                        <strong className="text-foreground">
                          {new Date(selectedCustomer.lastVisitAt).toLocaleDateString('en-IN')}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                {drawerTab === 'orders' && (
                  <div className="space-y-3">
                    {customerOrders.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground text-sm">
                        No settled orders found for this customer profile yet.
                      </div>
                    ) : (
                      customerOrders.map((ord: CustomerOrderRowDto) => (
                        <Card key={ord.id} className="p-3 border border-border space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-semibold text-primary">
                              #{ord.billNumber}
                            </span>
                            <span className="font-bold text-sm">
                              {formatInrFromPaise(ord.finalAmountPaise || ord.totalPaise)}
                            </span>
                          </div>

                          <div className="text-xs text-muted-foreground flex justify-between">
                            <span>
                              {new Date(ord.createdAt).toLocaleDateString('en-IN', {
                                dateStyle: 'medium',
                              })}
                            </span>
                            <span>{ord.lines?.length || 0} items</span>
                          </div>

                          {/* 1-Click Repeat Order Availability Check */}
                          <div className="pt-2 border-t border-border/50 flex justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCheckRepeatOrder(ord.id)}
                              className="h-7 text-xs gap-1.5"
                            >
                              <Repeat className="h-3 w-3" />
                              Check Repeat Items
                            </Button>
                          </div>

                          {repeatCheckResult && repeatCheckResult.billId === ord.id && (
                            <div className="mt-2 p-2 bg-muted/40 rounded-md border border-border text-xs space-y-1">
                              <div className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground">
                                Items Availability
                              </div>
                              {repeatCheckResult.items.map((item, idx) => (
                                <div key={idx} className="flex items-center justify-between">
                                  <span>{item.itemName}</span>
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold">
                                      {formatInrFromPaise(item.currentPricePaise)}
                                    </span>
                                    {item.isAvailable ? (
                                      <Badge className="bg-emerald-500/15 text-emerald-700 text-[10px] px-1.5">
                                        Available
                                      </Badge>
                                    ) : (
                                      <Badge variant="destructive" className="text-[10px] px-1.5">
                                        Sold Out
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </Card>
                      ))
                    )}
                  </div>
                )}

                {drawerTab === 'ledger' && (
                  <div className="space-y-2">
                    {customerLedger.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground text-sm">
                        No points ledger transactions recorded.
                      </div>
                    ) : (
                      customerLedger.map((tx) => (
                        <div
                          key={tx.id}
                          className="p-3 bg-muted/20 border border-border rounded-lg flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-foreground flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className={`text-[10px] ${
                                  tx.transactionType === LoyaltyTransactionType.EARN
                                    ? 'border-emerald-500/40 text-emerald-600 bg-emerald-500/10'
                                    : tx.transactionType === LoyaltyTransactionType.REDEEM
                                      ? 'border-blue-500/40 text-blue-600 bg-blue-500/10'
                                      : 'border-amber-500/40 text-amber-600 bg-amber-500/10'
                                }`}
                              >
                                {tx.transactionType}
                              </Badge>
                              <span>{tx.reason || 'Loyalty Transaction'}</span>
                            </div>
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              {new Date(tx.createdAt).toLocaleString('en-IN', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </div>
                          </div>
                          <div className="text-right">
                            <div
                              className={`font-bold text-sm ${
                                tx.points > 0 ? 'text-emerald-600' : 'text-red-500'
                              }`}
                            >
                              {tx.points > 0 ? `+${tx.points}` : tx.points} pts
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              Bal: {tx.balanceAfter} pts
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* ADD CUSTOMER MODAL */}
        {/* ==================================================================== */}
        {addCustomerOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <Card className="w-full max-w-md p-6 bg-background border border-border shadow-2xl">
              <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
                <h3 className="font-bold text-lg">Add New Customer</h3>
                <Button variant="ghost" size="sm" onClick={() => setAddCustomerOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <form onSubmit={handleCreateCustomer} className="space-y-4">
                <div>
                  <Label className="text-xs font-semibold">Customer Full Name *</Label>
                  <Input
                    required
                    placeholder="e.g. Ramesh Patel"
                    value={newCustomerForm.name}
                    onChange={(e) =>
                      setNewCustomerForm({ ...newCustomerForm, name: e.target.value })
                    }
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Mobile Number *</Label>
                  <Input
                    required
                    placeholder="e.g. 9876543210 or +91 98765 43210"
                    value={newCustomerForm.phone}
                    onChange={(e) =>
                      setNewCustomerForm({ ...newCustomerForm, phone: e.target.value })
                    }
                    className="mt-1"
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Indian 10-digit mobile number starting with 6, 7, 8, or 9.
                  </p>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Email Address (Optional)</Label>
                  <Input
                    type="email"
                    placeholder="e.g. ramesh@example.com"
                    value={newCustomerForm.email}
                    onChange={(e) =>
                      setNewCustomerForm({ ...newCustomerForm, email: e.target.value })
                    }
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Customer Notes (Optional)</Label>
                  <Input
                    placeholder="e.g. Vegetarian, prefers less spicy, table near window"
                    value={newCustomerForm.notes}
                    onChange={(e) =>
                      setNewCustomerForm({ ...newCustomerForm, notes: e.target.value })
                    }
                    className="mt-1"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="consent"
                    checked={newCustomerForm.marketingConsent}
                    onChange={(e) =>
                      setNewCustomerForm({ ...newCustomerForm, marketingConsent: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-border text-primary"
                  />
                  <label htmlFor="consent" className="text-xs text-foreground cursor-pointer">
                    Customer consented to marketing updates (SMS/WhatsApp)
                  </label>
                </div>

                <div className="pt-3 border-t border-border flex justify-end gap-2">
                  <Button variant="outline" type="button" onClick={() => setAddCustomerOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" className="bg-primary text-primary-foreground">
                    Save Customer
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {/* ==================================================================== */}
        {/* ADJUST POINTS MODAL */}
        {/* ==================================================================== */}
        {adjustPointsOpen && selectedCustomer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <Card className="w-full max-w-sm p-6 bg-background border border-border shadow-2xl">
              <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
                <h3 className="font-bold text-base">Adjust Loyalty Points</h3>
                <Button variant="ghost" size="sm" onClick={() => setAdjustPointsOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <form onSubmit={handleAdjustPointsSubmit} className="space-y-4">
                <div className="text-xs text-muted-foreground">
                  Customer: <strong className="text-foreground">{selectedCustomer.name}</strong>
                  <br />
                  Current Balance:{' '}
                  <strong className="text-amber-600">
                    {selectedCustomer.loyaltyPointsBalance} pts
                  </strong>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Points Adjustment (+ or -)</Label>
                  <Input
                    type="number"
                    required
                    placeholder="e.g. 50 to add, or -20 to deduct"
                    value={adjustForm.points}
                    onChange={(e) => setAdjustForm({ ...adjustForm, points: e.target.value })}
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Reason for Adjustment *</Label>
                  <Input
                    required
                    placeholder="e.g. Goodwill bonus, billing correction"
                    value={adjustForm.reason}
                    onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                    className="mt-1"
                  />
                </div>

                <div className="pt-3 border-t border-border flex justify-end gap-2">
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => setAdjustPointsOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="bg-primary text-primary-foreground">
                    Apply Adjustment
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {/* ==================================================================== */}
        {/* CREATE COUPON MODAL */}
        {/* ==================================================================== */}
        {createCouponOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <Card className="w-full max-w-md p-6 bg-background border border-border shadow-2xl">
              <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
                <h3 className="font-bold text-lg">Create Discount Coupon</h3>
                <Button variant="ghost" size="sm" onClick={() => setCreateCouponOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <form onSubmit={handleCreateCouponSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">Coupon Code *</Label>
                    <Input
                      required
                      placeholder="e.g. WELCOME50"
                      value={couponForm.code}
                      onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value })}
                      className="mt-1 uppercase font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Discount Type</Label>
                    <select
                      value={couponForm.discountType}
                      onChange={(e) =>
                        setCouponForm({
                          ...couponForm,
                          discountType: e.target.value as CouponDiscountType,
                        })
                      }
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value={CouponDiscountType.PERCENTAGE}>Percentage (%)</option>
                      <option value={CouponDiscountType.FLAT_AMOUNT}>Flat Amount (₹)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Coupon Title *</Label>
                  <Input
                    required
                    placeholder="e.g. 20% Off Weekend Special"
                    value={couponForm.title}
                    onChange={(e) => setCouponForm({ ...couponForm, title: e.target.value })}
                    className="mt-1"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">
                      {couponForm.discountType === CouponDiscountType.PERCENTAGE
                        ? 'Discount %'
                        : 'Flat Discount (₹)'}
                    </Label>
                    <Input
                      type="number"
                      required
                      min="1"
                      value={
                        couponForm.discountType === CouponDiscountType.PERCENTAGE
                          ? couponForm.discountValue / 100
                          : couponForm.discountValue / 100
                      }
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setCouponForm({
                          ...couponForm,
                          discountValue:
                            couponForm.discountType === CouponDiscountType.PERCENTAGE
                              ? Math.round(val * 100) // bps
                              : Math.round(val * 100), // paise
                        });
                      }}
                      className="mt-1"
                    />
                  </div>

                  {couponForm.discountType === CouponDiscountType.PERCENTAGE && (
                    <div>
                      <Label className="text-xs font-semibold">Max Discount Cap (₹)</Label>
                      <Input
                        type="number"
                        placeholder="Optional"
                        value={couponForm.maxDiscountPaise ? couponForm.maxDiscountPaise / 100 : ''}
                        onChange={(e) =>
                          setCouponForm({
                            ...couponForm,
                            maxDiscountPaise: e.target.value
                              ? (parseFloat(e.target.value) || 0) * 100
                              : null,
                          })
                        }
                        className="mt-1"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">Min Bill Amount (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={couponForm.minOrderValuePaise / 100}
                      onChange={(e) =>
                        setCouponForm({
                          ...couponForm,
                          minOrderValuePaise: (parseFloat(e.target.value) || 0) * 100,
                        })
                      }
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Usage Limit per Guest</Label>
                    <Input
                      type="number"
                      min="1"
                      value={couponForm.usageLimitPerCustomer}
                      onChange={(e) =>
                        setCouponForm({
                          ...couponForm,
                          usageLimitPerCustomer: parseInt(e.target.value, 10) || 1,
                        })
                      }
                      className="mt-1"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Eligible Audience</Label>
                  <select
                    value={couponForm.applicableType}
                    onChange={(e) =>
                      setCouponForm({
                        ...couponForm,
                        applicableType: e.target.value as CouponApplicableType,
                      })
                    }
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value={CouponApplicableType.ALL}>All Customers</option>
                    <option value={CouponApplicableType.FIRST_ORDER_ONLY}>
                      First-Time Customers Only
                    </option>
                    <option value={CouponApplicableType.REPEAT_CUSTOMER_ONLY}>
                      Repeat Customers Only
                    </option>
                  </select>
                </div>

                <div className="pt-3 border-t border-border flex justify-end gap-2">
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => setCreateCouponOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="bg-primary text-primary-foreground">
                    Create Coupon
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
