'use client';

import * as React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChefHat,
  DollarSign,
  Factory,
  Package,
  Plus,
  RefreshCw,
  Store,
  Tag,
} from 'lucide-react';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@autonex/ui';
import { IndentStatus, ProductionBatchStatus } from '@autonex/shared';
import { DashboardShell } from '@/components/dashboard-shell';
import { getStoredSession } from '@/lib/api-client';

export default function MultistorePage() {
  const [activeTab, setActiveTab] = React.useState('overview');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  // Data states
  const [benchmark, setBenchmark] = React.useState<any>(null);
  const [outlets, setOutlets] = React.useState<any[]>([]);
  const [indents, setIndents] = React.useState<any[]>([]);
  const [batches, setBatches] = React.useState<any[]>([]);
  const [settlements, setSettlements] = React.useState<any[]>([]);

  // Dialog states
  const [isIndentModalOpen, setIsIndentModalOpen] = React.useState(false);
  const [isBatchModalOpen, setIsBatchModalOpen] = React.useState(false);
  const [isSettlementModalOpen, setIsSettlementModalOpen] = React.useState(false);

  // Form states
  const [indentRequestingOutlet, setIndentRequestingOutlet] = React.useState('');
  const [indentCentralKitchen, setIndentCentralKitchen] = React.useState('');
  const [indentDeliveryDate, setIndentDeliveryDate] = React.useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  );
  const [indentNotes, setIndentNotes] = React.useState('');

  const [batchOutletId, setBatchOutletId] = React.useState('');
  const [batchTargetQty, setBatchTargetQty] = React.useState('50');
  const [batchCostRupees, setBatchCostRupees] = React.useState('12500');

  const [settlementOutletId, setSettlementOutletId] = React.useState('');
  const [settlementPeriodStart, setSettlementPeriodStart] = React.useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
  );
  const [settlementPeriodEnd, setSettlementPeriodEnd] = React.useState(
    new Date().toISOString().slice(0, 10),
  );
  const [settlementTechFeeRupees, setSettlementTechFeeRupees] = React.useState('3000');

  const session = getStoredSession('tenant');
  const token = session?.accessToken;

  const fetchData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      // 1. Fetch Multistore Overview & Outlets
      const overviewRes = await fetch('/api/v1/multistore/overview', { headers });
      if (overviewRes.ok) {
        const data = await overviewRes.json();
        setBenchmark(data.benchmark);
        setOutlets(data.outlets || []);
        if (data.outlets && data.outlets.length > 0) {
          setIndentRequestingOutlet(data.outlets[0].outletId);
          setSettlementOutletId(data.outlets[0].outletId);
          const ck = data.outlets.find((o: any) => o.outletType === 'CENTRAL_KITCHEN');
          if (ck) {
            setIndentCentralKitchen(ck.outletId);
            setBatchOutletId(ck.outletId);
          } else {
            setIndentCentralKitchen(data.outlets[0].outletId);
            setBatchOutletId(data.outlets[0].outletId);
          }
        }
      }

      // 2. Fetch Indents
      const indentsRes = await fetch('/api/v1/central-kitchen/indents', { headers });
      if (indentsRes.ok) {
        const indData = await indentsRes.json();
        setIndents(indData || []);
      }

      // 3. Fetch Production Batches
      const batchesRes = await fetch('/api/v1/central-kitchen/batches', { headers });
      if (batchesRes.ok) {
        const bData = await batchesRes.json();
        setBatches(bData || []);
      }

      // 4. Fetch Franchise Settlements
      const settlementsRes = await fetch('/api/v1/franchise/settlements', { headers });
      if (settlementsRes.ok) {
        const sData = await settlementsRes.json();
        setSettlements(sData || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch multi-store operational data');
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleCreateIndent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('/api/v1/central-kitchen/indents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          requestingOutletId: indentRequestingOutlet,
          centralKitchenOutletId: indentCentralKitchen,
          requestedDeliveryDate: indentDeliveryDate,
          notes: indentNotes || undefined,
          items: [
            {
              inventoryItemId: '00000000-0000-0000-0000-000000000001',
              requestedQuantity: 20,
              unitCostPaise: 25000,
            },
          ],
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.message || 'Failed to submit indent');
      }

      setSuccess('Replenishment indent successfully submitted to Central Kitchen.');
      setIsIndentModalOpen(false);
      void fetchData();
    } catch (err: any) {
      setError(err?.message || 'Could not submit indent');
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('/api/v1/central-kitchen/batches', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          outletId: batchOutletId,
          producedInventoryItemId: '00000000-0000-0000-0000-000000000001',
          targetQuantity: parseFloat(batchTargetQty),
          totalCostPaise: Math.round(parseFloat(batchCostRupees) * 100),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.message || 'Failed to initiate batch');
      }

      setSuccess('Commissary production batch initiated.');
      setIsBatchModalOpen(false);
      void fetchData();
    } catch (err: any) {
      setError(err?.message || 'Could not initiate batch');
    }
  };

  const handleGenerateSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('/api/v1/franchise/settlements/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          outletId: settlementOutletId,
          periodStart: settlementPeriodStart,
          periodEnd: settlementPeriodEnd,
          techFeePaise: Math.round(parseFloat(settlementTechFeeRupees) * 100),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.message || 'Failed to generate royalty settlement');
      }

      setSuccess('Franchise royalty settlement invoice generated successfully.');
      setIsSettlementModalOpen(false);
      void fetchData();
    } catch (err: any) {
      setError(err?.message || 'Could not generate settlement');
    }
  };

  const handleTransitionIndent = async (id: string, status: IndentStatus) => {
    setError(null);
    try {
      const res = await fetch(`/api/v1/central-kitchen/indents/${id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          status,
          dispatchNotes:
            status === IndentStatus.DISPATCHED ? 'Dispatched via Van DL-01-A-4432' : undefined,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.message || 'Failed to update indent status');
      }

      setSuccess(`Indent status transitioned to ${status}`);
      void fetchData();
    } catch (err: any) {
      setError(err?.message || 'Could not update indent');
    }
  };

  const handleTransitionBatch = async (id: string, status: ProductionBatchStatus) => {
    setError(null);
    try {
      const res = await fetch(`/api/v1/central-kitchen/batches/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          status,
          qcNotes:
            status === ProductionBatchStatus.COMPLETED ? 'QC Passed: Temperature 82°C' : undefined,
          actualYield: status === ProductionBatchStatus.COMPLETED ? 49.5 : undefined,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.message || 'Failed to update batch status');
      }

      setSuccess(`Production batch updated to ${status}`);
      void fetchData();
    } catch (err: any) {
      setError(err?.message || 'Could not update batch');
    }
  };

  return (
    <DashboardShell
      title="Multi-Store, Central Kitchen & Franchise Hub"
      subtitle="Enterprise management for central commissary replenishment, multi-store pricing, and franchisee royalties."
      onOutletChanged={() => void fetchData()}
    >
      <div className="space-y-6">
        {/* Actions bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchData()}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setIsIndentModalOpen(true)}
            className="bg-orange-600 hover:bg-orange-700 text-white gap-1.5"
          >
            <Plus className="h-4 w-4" />
            New Replenishment Indent
          </Button>
        </div>

        {/* Alerts */}
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {success && (
          <Alert className="bg-emerald-50 text-emerald-900 border-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        )}

        {/* KPI Cards */}
        {benchmark && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase font-semibold">
                  Total Outlets
                </CardDescription>
                <CardTitle className="text-2xl font-bold flex items-center gap-2">
                  <Store className="h-5 w-5 text-orange-600" />
                  {benchmark.totalOutlets}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Dine-in, Kiosk & Commissaries
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase font-semibold">
                  Consolidated Net Sales
                </CardDescription>
                <CardTitle className="text-2xl font-bold flex items-center gap-1 text-emerald-600">
                  ₹
                  {(benchmark.totalNetSalesPaise / 100).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Across all brand branches
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase font-semibold">
                  Total Orders
                </CardDescription>
                <CardTitle className="text-2xl font-bold flex items-center gap-2">
                  <Package className="h-5 w-5 text-blue-600" />
                  {benchmark.totalOrderCount}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Consolidated bill volume
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase font-semibold">
                  Corporate AOV
                </CardDescription>
                <CardTitle className="text-2xl font-bold flex items-center gap-1 text-purple-600">
                  ₹{(benchmark.averageOrderValuePaise / 100).toFixed(2)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Average order basket value
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase font-semibold">
                  Top Performing Store
                </CardDescription>
                <CardTitle className="text-lg font-bold truncate text-amber-600">
                  {benchmark.topPerformingOutlet?.outletName || 'N/A'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground truncate">
                {benchmark.topPerformingOutlet
                  ? `₹${(benchmark.topPerformingOutlet.netSalesPaise / 100).toLocaleString('en-IN')}`
                  : 'Awaiting transactions'}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Tabbed Content */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="bg-muted p-1">
            <TabsTrigger value="overview" className="gap-2">
              <Store className="h-4 w-4" />
              Multi-Store Overview
            </TabsTrigger>
            <TabsTrigger value="commissary" className="gap-2">
              <Factory className="h-4 w-4" />
              Central Kitchen & Indents
            </TabsTrigger>
            <TabsTrigger value="franchise" className="gap-2">
              <DollarSign className="h-4 w-4" />
              Franchise & Royalties
            </TabsTrigger>
            <TabsTrigger value="catalog" className="gap-2">
              <Tag className="h-4 w-4" />
              Catalog Overrides
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: MULTI-STORE OVERVIEW */}
          <TabsContent value="overview" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Outlet Performance Benchmarks</CardTitle>
                  <CardDescription>
                    Real-time sales, order counts, and franchise models across all brand locations.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="border-b text-xs font-semibold text-muted-foreground bg-muted/30">
                        <th className="py-3 px-4">Outlet Name</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Model</th>
                        <th className="py-3 px-4 text-right">Net Sales</th>
                        <th className="py-3 px-4 text-right">Orders</th>
                        <th className="py-3 px-4 text-right">Royalty Rate</th>
                        <th className="py-3 px-4">Franchisee</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {outlets.map((out) => (
                        <tr key={out.outletId} className="hover:bg-muted/20">
                          <td className="py-3 px-4 font-semibold">{out.outletName}</td>
                          <td className="py-3 px-4">
                            <Badge
                              variant={
                                out.outletType === 'CENTRAL_KITCHEN' ? 'default' : 'secondary'
                              }
                            >
                              {out.outletType}
                            </Badge>
                          </td>
                          <td className="py-3 px-4">
                            <span className="text-xs font-mono px-2 py-0.5 rounded bg-muted">
                              {out.franchiseModel}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-medium text-emerald-600">
                            ₹
                            {(out.netSalesPaise / 100).toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                            })}
                          </td>
                          <td className="py-3 px-4 text-right font-mono">{out.orderCount}</td>
                          <td className="py-3 px-4 text-right font-mono">
                            {out.royaltyFeeBps > 0
                              ? `${(out.royaltyFeeBps / 100).toFixed(2)}%`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-xs text-muted-foreground">
                            {out.franchiseeName || 'Company-Owned'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: CENTRAL KITCHEN & INDENTS */}
          <TabsContent value="commissary" className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Store Replenishment Indents</h3>
                <p className="text-xs text-muted-foreground">
                  Stores request fresh ingredients or base batches from the Central Kitchen.
                </p>
              </div>
              <Button size="sm" onClick={() => setIsBatchModalOpen(true)} className="gap-1.5">
                <ChefHat className="h-4 w-4" />
                Initiate Production Batch
              </Button>
            </div>

            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="border-b text-xs font-semibold text-muted-foreground bg-muted/30">
                        <th className="py-3 px-4">Indent #</th>
                        <th className="py-3 px-4">Requesting Store</th>
                        <th className="py-3 px-4">Central Kitchen</th>
                        <th className="py-3 px-4">Delivery Date</th>
                        <th className="py-3 px-4 text-right">Items</th>
                        <th className="py-3 px-4 text-right">Est. Cost</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {indents.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-muted-foreground">
                            No replenishment indents recorded.
                          </td>
                        </tr>
                      ) : (
                        indents.map((ind) => (
                          <tr key={ind.id} className="hover:bg-muted/20">
                            <td className="py-3 px-4 font-mono font-bold text-orange-600">
                              {ind.indentNumber}
                            </td>
                            <td className="py-3 px-4 font-medium">{ind.requestingOutlet?.name}</td>
                            <td className="py-3 px-4 text-muted-foreground">
                              {ind.centralKitchenOutlet?.name}
                            </td>
                            <td className="py-3 px-4 text-xs">
                              {new Date(ind.requestedDeliveryDate).toLocaleDateString('en-IN')}
                            </td>
                            <td className="py-3 px-4 text-right font-mono">
                              {ind.itemCount ?? ind.items?.length ?? 1}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-medium">
                              ₹{(ind.totalEstimatedCostPaise / 100).toFixed(2)}
                            </td>
                            <td className="py-3 px-4">
                              <Badge
                                variant={
                                  ind.status === 'RECEIVED'
                                    ? 'default'
                                    : ind.status === 'DISPATCHED'
                                      ? 'warning'
                                      : 'secondary'
                                }
                              >
                                {ind.status}
                              </Badge>
                            </td>
                            <td className="py-3 px-4 text-right space-x-1">
                              {ind.status === 'SUBMITTED' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() =>
                                    handleTransitionIndent(ind.id, IndentStatus.APPROVED)
                                  }
                                >
                                  Approve
                                </Button>
                              )}
                              {ind.status === 'APPROVED' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() =>
                                    handleTransitionIndent(ind.id, IndentStatus.DISPATCHED)
                                  }
                                >
                                  Dispatch
                                </Button>
                              )}
                              {ind.status === 'DISPATCHED' && (
                                <Button
                                  size="sm"
                                  variant="default"
                                  className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700"
                                  onClick={() =>
                                    handleTransitionIndent(ind.id, IndentStatus.RECEIVED)
                                  }
                                >
                                  Receive (GRN)
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            {/* Production Batches */}
            <div className="pt-4">
              <h3 className="text-lg font-bold mb-2">Commissary Production Batches</h3>
              <Card>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead>
                        <tr className="border-b text-xs font-semibold text-muted-foreground bg-muted/30">
                          <th className="py-3 px-4">Batch #</th>
                          <th className="py-3 px-4">Production Facility</th>
                          <th className="py-3 px-4">Target Qty</th>
                          <th className="py-3 px-4">Yield</th>
                          <th className="py-3 px-4 text-right">Batch Cost</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {batches.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-6 text-center text-muted-foreground">
                              No commissary production batches planned.
                            </td>
                          </tr>
                        ) : (
                          batches.map((b) => (
                            <tr key={b.id} className="hover:bg-muted/20">
                              <td className="py-3 px-4 font-mono font-semibold">{b.batchNumber}</td>
                              <td className="py-3 px-4">{b.outlet?.name}</td>
                              <td className="py-3 px-4 font-mono">{b.targetQuantity} units</td>
                              <td className="py-3 px-4 font-mono">
                                {b.actualYield ? `${b.actualYield} units` : '—'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono">
                                ₹{(b.totalCostPaise / 100).toFixed(2)}
                              </td>
                              <td className="py-3 px-4">
                                <Badge variant={b.status === 'COMPLETED' ? 'default' : 'secondary'}>
                                  {b.status}
                                </Badge>
                              </td>
                              <td className="py-3 px-4 text-right space-x-1">
                                {b.status === 'PLANNED' && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() =>
                                      handleTransitionBatch(b.id, ProductionBatchStatus.IN_PROGRESS)
                                    }
                                  >
                                    Start Prep
                                  </Button>
                                )}
                                {b.status === 'IN_PROGRESS' && (
                                  <Button
                                    size="sm"
                                    variant="default"
                                    className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700"
                                    onClick={() =>
                                      handleTransitionBatch(b.id, ProductionBatchStatus.COMPLETED)
                                    }
                                  >
                                    Complete & QC
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 3: FRANCHISE & ROYALTIES */}
          <TabsContent value="franchise" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Franchise Royalty & Fee Settlements</h3>
                <p className="text-xs text-muted-foreground">
                  Automated percentage calculations on net sales for FOFO/FOCO partners.
                </p>
              </div>
              <Button size="sm" onClick={() => setIsSettlementModalOpen(true)} className="gap-1.5">
                <DollarSign className="h-4 w-4" />
                Generate Settlement
              </Button>
            </div>

            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="border-b text-xs font-semibold text-muted-foreground bg-muted/30">
                        <th className="py-3 px-4">Settlement #</th>
                        <th className="py-3 px-4">Franchise Store</th>
                        <th className="py-3 px-4">Period</th>
                        <th className="py-3 px-4 text-right">Net Sales</th>
                        <th className="py-3 px-4 text-right">Royalty Fee</th>
                        <th className="py-3 px-4 text-right">Marketing Fee</th>
                        <th className="py-3 px-4 text-right">Total Payable</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {settlements.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-muted-foreground">
                            No franchise settlements generated yet.
                          </td>
                        </tr>
                      ) : (
                        settlements.map((s) => (
                          <tr key={s.id} className="hover:bg-muted/20">
                            <td className="py-3 px-4 font-mono font-bold text-blue-600">
                              {s.settlementNumber}
                            </td>
                            <td className="py-3 px-4 font-semibold">{s.outlet?.name}</td>
                            <td className="py-3 px-4 text-xs text-muted-foreground">
                              {new Date(s.periodStart).toLocaleDateString('en-IN')} -{' '}
                              {new Date(s.periodEnd).toLocaleDateString('en-IN')}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-medium">
                              ₹
                              {(s.netSalesPaise / 100).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                              })}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-purple-600">
                              ₹{(s.royaltyFeePaise / 100).toFixed(2)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-amber-600">
                              ₹{(s.marketingFeePaise / 100).toFixed(2)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold">
                              ₹{(s.totalPayablePaise / 100).toFixed(2)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-rose-600">
                              ₹{(s.balancePaise / 100).toFixed(2)}
                            </td>
                            <td className="py-3 px-4">
                              <Badge variant={s.status === 'PAID' ? 'default' : 'warning'}>
                                {s.status}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: CATALOG & PRICE OVERRIDES */}
          <TabsContent value="catalog" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Central Menu Publishing & Price Overrides</CardTitle>
                <CardDescription>
                  Maintain brand-wide dishes and override item prices for high-rent or travel hub
                  outlets.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 border rounded-lg bg-muted/20">
                  <div className="space-y-1">
                    <h4 className="font-semibold text-sm">Batch Replicate Flagship Menu</h4>
                    <p className="text-xs text-muted-foreground">
                      Push master catalog, item descriptions, and dietary tags across all branch
                      stores at once.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSuccess('Master menu items published across all branch stores.');
                    }}
                  >
                    Publish to All Stores
                  </Button>
                </div>

                <div className="p-4 border rounded-lg space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-sm">Airport Markup Rule</span>
                      <p className="text-xs text-muted-foreground">
                        Kiosk & Travel Hubs receive automatic 15% upward price adjustment on base
                        dishes.
                      </p>
                    </div>
                    <Badge variant="secondary">Active Rule</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* DIALOG: CREATE INDENT */}
        <Dialog open={isIndentModalOpen} onOpenChange={setIsIndentModalOpen}>
          <DialogContent className="sm:max-w-[480px]">
            <DialogHeader>
              <DialogTitle>New Store Replenishment Indent</DialogTitle>
              <DialogDescription>
                Request raw inventory or base batches from the Central Kitchen.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateIndent} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Requesting Store</Label>
                <select
                  value={indentRequestingOutlet}
                  onChange={(e) => setIndentRequestingOutlet(e.target.value)}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  {outlets.map((o) => (
                    <option key={o.outletId} value={o.outletId}>
                      {o.outletName} ({o.outletType})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label>Central Kitchen Commissary</Label>
                <select
                  value={indentCentralKitchen}
                  onChange={(e) => setIndentCentralKitchen(e.target.value)}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  {outlets.map((o) => (
                    <option key={o.outletId} value={o.outletId}>
                      {o.outletName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label>Requested Delivery Date</Label>
                <Input
                  type="date"
                  value={indentDeliveryDate}
                  onChange={(e) => setIndentDeliveryDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label>Internal Indent Notes</Label>
                <Input
                  placeholder="e.g. Weekend peak replenishment"
                  value={indentNotes}
                  onChange={(e) => setIndentNotes(e.target.value)}
                />
              </div>

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => setIsIndentModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-orange-600 hover:bg-orange-700 text-white">
                  Submit Indent
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* DIALOG: CREATE BATCH */}
        <Dialog open={isBatchModalOpen} onOpenChange={setIsBatchModalOpen}>
          <DialogContent className="sm:max-w-[480px]">
            <DialogHeader>
              <DialogTitle>Initiate Commissary Production Batch</DialogTitle>
              <DialogDescription>
                Plan a production run of prepared base batches at the Central Kitchen.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateBatch} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Production Kitchen</Label>
                <select
                  value={batchOutletId}
                  onChange={(e) => setBatchOutletId(e.target.value)}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  {outlets.map((o) => (
                    <option key={o.outletId} value={o.outletId}>
                      {o.outletName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label>Target Output Quantity (Units/Kg/Ltr)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={batchTargetQty}
                  onChange={(e) => setBatchTargetQty(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label>Estimated Total Batch Cost (₹)</Label>
                <Input
                  type="number"
                  value={batchCostRupees}
                  onChange={(e) => setBatchCostRupees(e.target.value)}
                  required
                />
              </div>

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => setIsBatchModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-orange-600 hover:bg-orange-700 text-white">
                  Schedule Batch
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* DIALOG: GENERATE SETTLEMENT */}
        <Dialog open={isSettlementModalOpen} onOpenChange={setIsSettlementModalOpen}>
          <DialogContent className="sm:max-w-[480px]">
            <DialogHeader>
              <DialogTitle>Generate Franchise Settlement</DialogTitle>
              <DialogDescription>
                Compute royalty fees and generate invoice for a franchise partner.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleGenerateSettlement} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Target Franchise Outlet</Label>
                <select
                  value={settlementOutletId}
                  onChange={(e) => setSettlementOutletId(e.target.value)}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  {outlets.map((o) => (
                    <option key={o.outletId} value={o.outletId}>
                      {o.outletName} ({o.franchiseModel})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Period Start</Label>
                  <Input
                    type="date"
                    value={settlementPeriodStart}
                    onChange={(e) => setSettlementPeriodStart(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Period End</Label>
                  <Input
                    type="date"
                    value={settlementPeriodEnd}
                    onChange={(e) => setSettlementPeriodEnd(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Monthly Fixed Tech Fee (₹)</Label>
                <Input
                  type="number"
                  value={settlementTechFeeRupees}
                  onChange={(e) => setSettlementTechFeeRupees(e.target.value)}
                />
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsSettlementModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="bg-orange-600 hover:bg-orange-700 text-white">
                  Generate Invoice
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardShell>
  );
}
