'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatInrFromPaise,
  InventoryUnit,
  StockMovementType,
  StockTransferStatus,
  type InventoryCategoryDto,
  type InventoryDashboardOverviewDto,
  type InventoryItemDto,
  type OutletRecordDto,
  type StockMovementSummaryDto,
  type StockTransferSummaryDto,
} from '@/lib/api-client';
import { Alert, AlertDescription, Badge, Button, Card, Input, Label } from '@autonex/ui';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Clock,
  Layers,
  Package,
  PackageMinus,
  PackagePlus,
  PackageX,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tag,
  TrendingDown,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  adjustStock,
  cancelStockTransfer,
  completeStockTransfer,
  createInventoryCategory,
  createInventoryItem,
  createStockTransfer,
  ensureFreshAccessToken,
  getInventoryDashboard,
  getStoredSession,
  listInventoryCategories,
  listInventoryItems,
  listOutlets,
  listStockMovements,
  listStockTransfers,
  receiveStock,
  recordWastage,
} from '@/lib/api-client';

type TabView = 'items' | 'movements' | 'transfers' | 'categories';

const UNIT_LABELS: Record<InventoryUnit, string> = {
  [InventoryUnit.KG]: 'kg (Kilogram)',
  [InventoryUnit.GRAM]: 'g (Gram)',
  [InventoryUnit.LITRE]: 'L (Litre)',
  [InventoryUnit.ML]: 'mL (Millilitre)',
  [InventoryUnit.PIECES]: 'pcs (Pieces)',
  [InventoryUnit.PACKETS]: 'pkts (Packets)',
};

const MOVEMENT_TYPE_BADGES: Record<
  StockMovementType,
  { label: string; color: string; icon: React.ComponentType<{ className?: string }> }
> = {
  [StockMovementType.OPENING]: {
    label: 'Opening Stock',
    color: 'bg-purple-100 text-purple-800 border-purple-200',
    icon: PackagePlus,
  },
  [StockMovementType.ADDITION]: {
    label: 'Stock Received',
    color: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    icon: ArrowDownRight,
  },
  [StockMovementType.ADJUSTMENT]: {
    label: 'Physical Count Adj.',
    color: 'bg-blue-100 text-blue-800 border-blue-200',
    icon: SlidersHorizontal,
  },
  [StockMovementType.WASTAGE]: {
    label: 'Wastage / Spoilage',
    color: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: ArrowUpRight,
  },
  [StockMovementType.CONSUMPTION]: {
    label: 'Kitchen Consumption',
    color: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    icon: PackageMinus,
  },
  [StockMovementType.TRANSFER_OUT]: {
    label: 'Branch Transfer Out',
    color: 'bg-amber-100 text-amber-800 border-amber-200',
    icon: ArrowRightLeft,
  },
  [StockMovementType.TRANSFER_IN]: {
    label: 'Branch Transfer In',
    color: 'bg-teal-100 text-teal-800 border-teal-200',
    icon: ArrowRightLeft,
  },
};

export default function InventoryPage() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabView>('items');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Core Data States
  const [dashboard, setDashboard] = useState<InventoryDashboardOverviewDto | null>(null);
  const [items, setItems] = useState<InventoryItemDto[]>([]);
  const [categories, setCategories] = useState<InventoryCategoryDto[]>([]);
  const [movements, setMovements] = useState<StockMovementSummaryDto[]>([]);
  const [transfers, setTransfers] = useState<StockTransferSummaryDto[]>([]);
  const [outlets, setOutlets] = useState<OutletRecordDto[]>([]);

  // Filtering States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');
  const [stockStatusFilter, setStockStatusFilter] = useState<
    'ALL' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'IN_STOCK'
  >('ALL');
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('ALL');

  // Modal Visibility States
  const [createItemModalOpen, setCreateItemModalOpen] = useState(false);
  const [receiveStockModalOpen, setReceiveStockModalOpen] = useState(false);
  const [adjustStockModalOpen, setAdjustStockModalOpen] = useState(false);
  const [recordWastageModalOpen, setRecordWastageModalOpen] = useState(false);
  const [createTransferModalOpen, setCreateTransferModalOpen] = useState(false);
  const [createCategoryModalOpen, setCreateCategoryModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form Fields - New Item
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('');
  const [newItemSku, setNewItemSku] = useState('');
  const [newItemBarcode, setNewItemBarcode] = useState('');
  const [newItemUnit, setNewItemUnit] = useState<InventoryUnit>(InventoryUnit.GRAM);
  const [newItemStorageUnit, setNewItemStorageUnit] = useState<InventoryUnit>(InventoryUnit.KG);
  const [newItemConversionFactor, setNewItemConversionFactor] = useState('1000');
  const [newItemDefaultCostRupees] = useState('0');
  const [newItemMinStock, setNewItemMinStock] = useState('500');
  const [newItemReorderQty, setNewItemReorderQty] = useState('2000');
  const [newItemInitialStock, setNewItemInitialStock] = useState('0');
  const [newItemInitialCostRupees, setNewItemInitialCostRupees] = useState('0');

  // Form Fields - Receive Stock
  const [receiveItemId, setReceiveItemId] = useState('');
  const [receiveQuantity, setReceiveQuantity] = useState('');
  const [receiveUnit, setReceiveUnit] = useState<InventoryUnit>(InventoryUnit.KG);
  const [receiveTotalCostRupees, setReceiveTotalCostRupees] = useState('');
  const [receiveInvoiceNo, setReceiveInvoiceNo] = useState('');
  const [receiveBatchNo, setReceiveBatchNo] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');

  // Form Fields - Adjust Stock
  const [adjustItemId, setAdjustItemId] = useState('');
  const [adjustActualQuantity, setAdjustActualQuantity] = useState('');
  const [adjustReason, setAdjustReason] = useState('PHYSICAL_COUNT');
  const [adjustNotes, setAdjustNotes] = useState('');

  // Form Fields - Wastage
  const [wasteItemId, setWasteItemId] = useState('');
  const [wasteQuantity, setWasteQuantity] = useState('');
  const [wasteUnit, setWasteUnit] = useState<InventoryUnit>(InventoryUnit.GRAM);
  const [wasteReason, setWasteReason] = useState('SPOILED');
  const [wasteNotes, setWasteNotes] = useState('');

  // Form Fields - Transfer
  const [transferTargetOutletId, setTransferTargetOutletId] = useState('');
  const [transferItemId, setTransferItemId] = useState('');
  const [transferQuantity, setTransferQuantity] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  // Form Fields - Category
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDesc, setNewCategoryDesc] = useState('');

  const currentSession = getStoredSession();
  const currentOutletId = currentSession?.user?.outletId;

  // Load all inventory data
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await ensureFreshAccessToken();

      const [dashRes, itemsRes, catsRes, movsRes, transRes, outletsRes] = await Promise.all([
        getInventoryDashboard().catch(() => null),
        listInventoryItems().catch(() => []),
        listInventoryCategories().catch(() => []),
        listStockMovements({ limit: 100 }).catch(() => ({ items: [], total: 0 })),
        listStockTransfers().catch(() => []),
        listOutlets().catch(() => []),
      ]);

      setDashboard(dashRes);
      setItems(itemsRes);
      setCategories(catsRes);
      setMovements(movsRes.items);
      setTransfers(transRes);
      setOutlets(outletsRes);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load inventory data';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Filtered Items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesSearch =
        searchQuery === '' ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.sku && item.sku.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesCat =
        selectedCategoryFilter === 'ALL' || item.categoryId === selectedCategoryFilter;

      const matchesStatus = stockStatusFilter === 'ALL' || item.stockStatus === stockStatusFilter;

      return matchesSearch && matchesCat && matchesStatus;
    });
  }, [items, searchQuery, selectedCategoryFilter, stockStatusFilter]);

  // Filtered Movements
  const filteredMovements = useMemo(() => {
    if (movementTypeFilter === 'ALL') return movements;
    return movements.filter((m) => m.movementType === movementTypeFilter);
  }, [movements, movementTypeFilter]);

  // Handlers for Modals
  const handleOpenReceiveModal = (item?: InventoryItemDto) => {
    const targetItem = item || items[0];
    if (targetItem) {
      setReceiveItemId(targetItem.id);
      setReceiveUnit(targetItem.storageUnit || targetItem.unit);
      setReceiveQuantity('10');
      setReceiveTotalCostRupees(
        targetItem.defaultCostPaise ? (targetItem.defaultCostPaise / 100).toFixed(2) : '100',
      );
    }
    setReceiveInvoiceNo('');
    setReceiveBatchNo('');
    setReceiveNotes('');
    setReceiveStockModalOpen(true);
  };

  const handleOpenAdjustModal = (item?: InventoryItemDto) => {
    const targetItem = item || items[0];
    if (targetItem) {
      setAdjustItemId(targetItem.id);
      setAdjustActualQuantity(String(targetItem.currentStock ?? 0));
    }
    setAdjustReason('PHYSICAL_AUDIT');
    setAdjustNotes('');
    setAdjustStockModalOpen(true);
  };

  const handleOpenWastageModal = (item?: InventoryItemDto) => {
    const targetItem = item || items[0];
    if (targetItem) {
      setWasteItemId(targetItem.id);
      setWasteUnit(targetItem.unit);
      setWasteQuantity('1');
    }
    setWasteReason('SPOILED');
    setWasteNotes('');
    setRecordWastageModalOpen(true);
  };

  // Submit Actions
  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) {
      setErrorMsg('Item name is required');
      return;
    }
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await createInventoryItem({
        name: newItemName.trim(),
        categoryId: newItemCategory || undefined,
        sku: newItemSku.trim() || undefined,
        barcode: newItemBarcode.trim() || undefined,
        unit: newItemUnit,
        storageUnit: newItemStorageUnit || undefined,
        conversionFactor: parseFloat(newItemConversionFactor) || 1,
        defaultCostPaise: Math.round((parseFloat(newItemDefaultCostRupees) || 0) * 100),
        minStockLevel: parseFloat(newItemMinStock) || 0,
        reorderQuantity: parseFloat(newItemReorderQty) || 0,
        initialStock: parseFloat(newItemInitialStock) || 0,
        initialCostPaise: Math.round((parseFloat(newItemInitialCostRupees) || 0) * 100),
      });

      setSuccessMsg(`Inventory item "${newItemName}" added successfully.`);
      setCreateItemModalOpen(false);
      setNewItemName('');
      setNewItemSku('');
      setNewItemBarcode('');
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create inventory item');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceiveStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(receiveQuantity);
    const totalCost = parseFloat(receiveTotalCostRupees);
    if (!receiveItemId || isNaN(qty) || qty <= 0) {
      setErrorMsg('Valid item and quantity are required');
      return;
    }
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await receiveStock({
        inventoryItemId: receiveItemId,
        quantity: qty,
        unit: receiveUnit,
        totalCostPaise: Math.round(totalCost * 100),
        supplierInvoiceNumber: receiveInvoiceNo.trim() || undefined,
        batchNumber: receiveBatchNo.trim() || undefined,
        notes: receiveNotes.trim() || undefined,
      });

      setSuccessMsg(`Successfully received stock into inventory.`);
      setReceiveStockModalOpen(false);
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to receive stock');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const actualQty = parseFloat(adjustActualQuantity);
    if (!adjustItemId || isNaN(actualQty) || actualQty < 0) {
      setErrorMsg('Valid item and non-negative physical count required');
      return;
    }
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await adjustStock({
        inventoryItemId: adjustItemId,
        actualQuantity: actualQty,
        reason: adjustReason,
        notes: adjustNotes.trim() || undefined,
      });

      setSuccessMsg('Inventory physical count adjusted successfully.');
      setAdjustStockModalOpen(false);
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to adjust stock');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordWastageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(wasteQuantity);
    if (!wasteItemId || isNaN(qty) || qty <= 0) {
      setErrorMsg('Valid item and wastage quantity required');
      return;
    }
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await recordWastage({
        inventoryItemId: wasteItemId,
        quantity: qty,
        unit: wasteUnit,
        reason: wasteReason,
        notes: wasteNotes.trim() || undefined,
      });

      setSuccessMsg('Wastage logged and stock deducted successfully.');
      setRecordWastageModalOpen(false);
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record wastage');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(transferQuantity);
    if (!transferTargetOutletId || !transferItemId || isNaN(qty) || qty <= 0) {
      setErrorMsg('Destination branch, item, and quantity are required');
      return;
    }
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await createStockTransfer({
        targetOutletId: transferTargetOutletId,
        notes: transferNotes.trim() || undefined,
        items: [
          {
            inventoryItemId: transferItemId,
            quantity: qty,
          },
        ],
      });

      setSuccessMsg('Inter-branch stock transfer initiated.');
      setCreateTransferModalOpen(false);
      setTransferTargetOutletId('');
      setTransferItemId('');
      setTransferQuantity('');
      setTransferNotes('');
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initiate transfer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteTransfer = async (transferId: string) => {
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await completeStockTransfer(transferId);
      setSuccessMsg('Stock transfer confirmed and inventory received.');
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to complete transfer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelTransfer = async (transferId: string) => {
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await cancelStockTransfer(transferId, { reason: 'Cancelled by user' });
      setSuccessMsg('Transfer cancelled and stock refunded to source branch.');
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to cancel transfer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) {
      setErrorMsg('Category name is required');
      return;
    }
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await createInventoryCategory({
        name: newCategoryName.trim(),
        description: newCategoryDesc.trim() || undefined,
      });

      setSuccessMsg(`Category "${newCategoryName}" created.`);
      setCreateCategoryModalOpen(false);
      setNewCategoryName('');
      setNewCategoryDesc('');
      await fetchData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create category');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardShell title="Inventory & Stock Management">
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Boxes className="w-7 h-7 text-emerald-600" />
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Inventory & Stock Management
              </h1>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Real-time ingredient tracking, weighted average food costing, inter-branch transfers &
              audit trails.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={fetchData}
              disabled={loading}
              className="gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenReceiveModal()}
              className="gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <PackagePlus className="w-4 h-4 text-emerald-600" />
              Receive Stock
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenAdjustModal()}
              className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50"
            >
              <SlidersHorizontal className="w-4 h-4 text-blue-600" />
              Adjust Stock
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenWastageModal()}
              className="gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50"
            >
              <PackageX className="w-4 h-4 text-rose-600" />
              Wastage
            </Button>

            <Button
              size="sm"
              onClick={() => setCreateItemModalOpen(true)}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Plus className="w-4 h-4" />
              New Item
            </Button>
          </div>
        </div>

        {/* Global Notifications */}
        {errorMsg && (
          <Alert className="border-red-200 bg-red-50 text-red-900 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <AlertDescription className="text-red-800 font-medium">{errorMsg}</AlertDescription>
            </div>
            <button onClick={() => setErrorMsg(null)} className="text-red-500 hover:text-red-700">
              <X className="w-4 h-4" />
            </button>
          </Alert>
        )}

        {successMsg && (
          <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <AlertDescription className="text-emerald-800 font-medium">
                {successMsg}
              </AlertDescription>
            </div>
            <button
              onClick={() => setSuccessMsg(null)}
              className="text-emerald-500 hover:text-emerald-700"
            >
              <X className="w-4 h-4" />
            </button>
          </Alert>
        )}

        {/* KPI Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <Card className="p-4 bg-white border border-slate-200 shadow-sm rounded-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Items
              </span>
              <Package className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2">
              {dashboard?.totalItems ?? items.length}
            </div>
            <span className="text-xs text-slate-500 mt-0.5 block">Catalogued ingredients</span>
          </Card>

          <Card className="p-4 bg-white border border-amber-200 shadow-sm rounded-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-600 uppercase tracking-wider">
                Low Stock
              </span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-2">
              {dashboard?.lowStockItemsCount ?? 0}
            </div>
            <span className="text-xs text-amber-600 mt-0.5 block">Below alert threshold</span>
          </Card>

          <Card className="p-4 bg-white border border-rose-200 shadow-sm rounded-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-600 uppercase tracking-wider">
                Out of Stock
              </span>
              <AlertCircle className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-bold text-rose-700 mt-2">
              {dashboard?.outOfStockItemsCount ?? 0}
            </div>
            <span className="text-xs text-rose-600 mt-0.5 block">Zero quantity available</span>
          </Card>

          <Card className="p-4 bg-white border border-emerald-200 shadow-sm rounded-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">
                Stock Valuation
              </span>
              <Tag className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-bold text-emerald-700 mt-2">
              {formatInrFromPaise(dashboard?.totalValuationPaise ?? 0)}
            </div>
            <span className="text-xs text-emerald-600 mt-0.5 block">At weighted average cost</span>
          </Card>

          <Card className="p-4 bg-white border border-slate-200 shadow-sm rounded-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Wastage (MTD)
              </span>
              <TrendingDown className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-bold text-slate-800 mt-2">
              {formatInrFromPaise(dashboard?.wastageThisMonthPaise ?? 0)}
            </div>
            <span className="text-xs text-slate-500 mt-0.5 block">Logged losses this month</span>
          </Card>
        </div>

        {/* Tab Navigation */}
        <div className="border-b border-slate-200">
          <nav className="flex space-x-6">
            <button
              onClick={() => setActiveTab('items')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'items'
                  ? 'border-emerald-600 text-emerald-600 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Boxes className="w-4 h-4" />
              Stock Catalog ({items.length})
            </button>

            <button
              onClick={() => setActiveTab('movements')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'movements'
                  ? 'border-emerald-600 text-emerald-600 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Clock className="w-4 h-4" />
              Stock Movements Ledger
            </button>

            <button
              onClick={() => setActiveTab('transfers')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'transfers'
                  ? 'border-emerald-600 text-emerald-600 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <ArrowRightLeft className="w-4 h-4" />
              Inter-Branch Transfers ({transfers.length})
            </button>

            <button
              onClick={() => setActiveTab('categories')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'categories'
                  ? 'border-emerald-600 text-emerald-600 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Layers className="w-4 h-4" />
              Categories ({categories.length})
            </button>
          </nav>
        </div>

        {/* TAB 1: STOCK CATALOG */}
        {activeTab === 'items' && (
          <div className="space-y-4">
            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <Input
                  placeholder="Search item name or SKU..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <select
                  value={selectedCategoryFilter}
                  onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                  className="h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={stockStatusFilter}
                  onChange={(e) =>
                    setStockStatusFilter(
                      e.target.value as 'ALL' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'IN_STOCK',
                    )
                  }
                  className="h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="ALL">All Stock Levels</option>
                  <option value="IN_STOCK">Normal Stock</option>
                  <option value="LOW_STOCK">Low Stock Alert</option>
                  <option value="OUT_OF_STOCK">Out of Stock</option>
                </select>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategoryFilter('ALL');
                    setStockStatusFilter('ALL');
                  }}
                  className="text-xs h-9"
                >
                  Reset
                </Button>
              </div>
            </div>

            {/* Items Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Item Name & SKU</th>
                      <th className="px-4 py-3.5">Category</th>
                      <th className="px-4 py-3.5 text-right">Available Stock</th>
                      <th className="px-4 py-3.5">Alert Level</th>
                      <th className="px-4 py-3.5 text-right">Avg Unit Cost</th>
                      <th className="px-4 py-3.5 text-right">Total Valuation</th>
                      <th className="px-4 py-3.5 text-center">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredItems.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-12 text-center text-slate-400">
                          <Package className="w-8 h-8 mx-auto mb-2 opacity-50" />
                          <p className="font-medium text-slate-600">No inventory items found</p>
                          <p className="text-xs mt-1">
                            {searchQuery || selectedCategoryFilter !== 'ALL'
                              ? 'Try adjusting your search or filters.'
                              : 'Add your first ingredient to start tracking real-time stock.'}
                          </p>
                          {!searchQuery && selectedCategoryFilter === 'ALL' && (
                            <Button
                              size="sm"
                              onClick={() => setCreateItemModalOpen(true)}
                              className="mt-4 bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              <Plus className="w-4 h-4 mr-1.5" />
                              Add Stock Item
                            </Button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredItems.map((item) => {
                        const isOutOfStock = (item.currentStock ?? 0) <= 0;
                        const isLowStock =
                          !isOutOfStock && (item.currentStock ?? 0) <= item.minStockLevel;

                        return (
                          <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-5 py-3.5">
                              <div className="font-semibold text-slate-900">{item.name}</div>
                              <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                                {item.sku ? <span>SKU: {item.sku}</span> : <span>No SKU</span>}
                                {item.barcode && <span>• Barcode: {item.barcode}</span>}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge
                                variant="outline"
                                className="text-xs bg-slate-50 border-slate-200 text-slate-700"
                              >
                                {item.categoryName || 'Unassigned'}
                              </Badge>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <span
                                className={`font-bold ${
                                  isOutOfStock
                                    ? 'text-rose-600'
                                    : isLowStock
                                      ? 'text-amber-600'
                                      : 'text-slate-900'
                                }`}
                              >
                                {item.currentStock ?? 0}
                              </span>{' '}
                              <span className="text-xs text-slate-500">
                                {item.unit.toLowerCase()}
                              </span>
                              {item.storageUnit && item.conversionFactor > 1 && (
                                <div className="text-[11px] text-slate-400">
                                  ≈ {((item.currentStock ?? 0) / item.conversionFactor).toFixed(2)}{' '}
                                  {item.storageUnit.toLowerCase()}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="text-xs text-slate-600">
                                Min: {item.minStockLevel} {item.unit.toLowerCase()}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-800">
                              {formatInrFromPaise(item.avgCostPaise ?? item.defaultCostPaise)}
                              <span className="text-[11px] text-slate-400 block">
                                per {item.unit.toLowerCase()}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold text-emerald-700">
                              {formatInrFromPaise(item.totalValuePaise ?? 0)}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              {isOutOfStock ? (
                                <Badge className="bg-rose-100 text-rose-800 border border-rose-200 text-xs">
                                  Out of Stock
                                </Badge>
                              ) : isLowStock ? (
                                <Badge className="bg-amber-100 text-amber-800 border border-amber-200 text-xs">
                                  Low Stock
                                </Badge>
                              ) : (
                                <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs">
                                  Normal
                                </Badge>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenReceiveModal(item)}
                                  className="h-8 px-2 text-xs text-emerald-700 hover:bg-emerald-50"
                                  title="Receive Stock"
                                >
                                  <PackagePlus className="w-3.5 h-3.5 mr-1" />
                                  Receive
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenAdjustModal(item)}
                                  className="h-8 px-2 text-xs text-blue-700 hover:bg-blue-50"
                                  title="Physical Count Adjustment"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5 mr-1" />
                                  Adjust
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenWastageModal(item)}
                                  className="h-8 px-2 text-xs text-rose-700 hover:bg-rose-50"
                                  title="Log Wastage"
                                >
                                  <PackageX className="w-3.5 h-3.5 mr-1" />
                                  Waste
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MOVEMENTS LEDGER */}
        {activeTab === 'movements' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-white p-3.5 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase text-slate-500">
                  Filter by Type:
                </span>
                <select
                  value={movementTypeFilter}
                  onChange={(e) => setMovementTypeFilter(e.target.value)}
                  className="h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-700"
                >
                  <option value="ALL">All Movements</option>
                  {Object.keys(MOVEMENT_TYPE_BADGES).map((type) => (
                    <option key={type} value={type}>
                      {MOVEMENT_TYPE_BADGES[type as StockMovementType].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="text-xs text-slate-500">
                Showing {filteredMovements.length} audit movements
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Date & Time</th>
                      <th className="px-4 py-3.5">Item Name</th>
                      <th className="px-4 py-3.5">Movement Type</th>
                      <th className="px-4 py-3.5 text-right">Change</th>
                      <th className="px-4 py-3.5 text-right">Balance After</th>
                      <th className="px-4 py-3.5 text-right">Unit Cost</th>
                      <th className="px-4 py-3.5 text-right">Total Cost</th>
                      <th className="px-5 py-3.5">Reason & Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMovements.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-12 text-center text-slate-400">
                          <Clock className="w-8 h-8 mx-auto mb-2 opacity-50" />
                          <p className="font-medium text-slate-600">
                            No stock movements recorded yet
                          </p>
                          <p className="text-xs mt-1">
                            Movements are automatically logged whenever stock is received, adjusted,
                            or transferred.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredMovements.map((mov) => {
                        const meta = MOVEMENT_TYPE_BADGES[
                          mov.movementType as StockMovementType
                        ] || {
                          label: mov.movementType,
                          color: 'bg-gray-100 text-gray-800 border-gray-200',
                        };
                        const isPositive = mov.quantityDelta > 0;

                        return (
                          <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                              {new Date(mov.createdAt).toLocaleString('en-IN', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-slate-900">
                              {mov.itemName}
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge className={`text-xs border ${meta.color}`}>{meta.label}</Badge>
                            </td>
                            <td className="px-4 py-3.5 text-right font-bold whitespace-nowrap">
                              <span
                                className={
                                  isPositive
                                    ? 'text-emerald-600'
                                    : mov.quantityDelta < 0
                                      ? 'text-rose-600'
                                      : 'text-slate-600'
                                }
                              >
                                {isPositive ? `+${mov.quantityDelta}` : mov.quantityDelta}{' '}
                                {mov.unit.toLowerCase()}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right text-xs font-semibold text-slate-800">
                              {mov.quantityAfter} {mov.unit.toLowerCase()}
                            </td>
                            <td className="px-4 py-3.5 text-right text-xs text-slate-600">
                              {formatInrFromPaise(mov.unitCostPaise)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-900">
                              {formatInrFromPaise(mov.totalCostPaise)}
                            </td>
                            <td className="px-5 py-3.5 text-xs text-slate-500">
                              <div>{mov.reason || '—'}</div>
                              {mov.referenceNumber && (
                                <div className="text-[11px] text-slate-400">
                                  Ref: {mov.referenceNumber}
                                </div>
                              )}
                              {mov.recordedByName && (
                                <div className="text-[11px] text-slate-400">
                                  By: {mov.recordedByName}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: INTER-BRANCH TRANSFERS */}
        {activeTab === 'transfers' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Inter-Branch Stock Transfers
                </h3>
                <p className="text-xs text-slate-500">
                  Transfer stock between outlets with two-party authorization and immutable audit
                  logs.
                </p>
              </div>

              <Button
                size="sm"
                onClick={() => setCreateTransferModalOpen(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                <ArrowRightLeft className="w-4 h-4" />
                Initiate Transfer
              </Button>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Transfer #</th>
                      <th className="px-4 py-3.5">Route</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5 text-right">Items</th>
                      <th className="px-4 py-3.5 text-right">Total Value</th>
                      <th className="px-4 py-3.5">Date & Staff</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transfers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                          <ArrowRightLeft className="w-8 h-8 mx-auto mb-2 opacity-50" />
                          <p className="font-medium text-slate-600">No branch transfers recorded</p>
                          <p className="text-xs mt-1">
                            Initiate transfers to share inventory across branches during peak
                            periods or rebalancing.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      transfers.map((t) => {
                        const isPending = t.status === StockTransferStatus.PENDING;
                        const isTargetOutlet = t.targetOutletId === currentOutletId;
                        const isSourceOutlet = t.sourceOutletId === currentOutletId;

                        return (
                          <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-5 py-3.5 font-mono font-semibold text-slate-900">
                              {t.transferNumber}
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              <div className="font-medium text-slate-800">
                                {t.sourceOutletName || 'Source Branch'} →{' '}
                                {t.targetOutletName || 'Target Branch'}
                              </div>
                              {t.notes && (
                                <div className="text-slate-400 text-[11px] mt-0.5">{t.notes}</div>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              {isPending ? (
                                <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-xs">
                                  Pending Receipt
                                </Badge>
                              ) : t.status === StockTransferStatus.COMPLETED ? (
                                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-xs">
                                  Completed
                                </Badge>
                              ) : (
                                <Badge className="bg-gray-100 text-gray-800 border-gray-200 text-xs">
                                  Cancelled
                                </Badge>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold text-slate-800">
                              {t.itemCount} items
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold text-emerald-700">
                              {formatInrFromPaise(t.totalValuePaise)}
                            </td>
                            <td className="px-4 py-3.5 text-xs text-slate-500">
                              <div>
                                {new Date(t.initiatedAt).toLocaleDateString('en-IN', {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                              {t.initiatedByName && (
                                <div className="text-[11px] text-slate-400">
                                  By: {t.initiatedByName}
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              {isPending && (
                                <div className="flex items-center justify-end gap-2">
                                  {isTargetOutlet && (
                                    <Button
                                      size="sm"
                                      onClick={() => handleCompleteTransfer(t.id)}
                                      disabled={submitting}
                                      className="h-8 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                    >
                                      Confirm Receipt
                                    </Button>
                                  )}
                                  {isSourceOutlet && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleCancelTransfer(t.id)}
                                      disabled={submitting}
                                      className="h-8 px-2.5 text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                                    >
                                      Cancel
                                    </Button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: CATEGORIES */}
        {activeTab === 'categories' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-white p-3.5 rounded-xl border border-slate-200">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Inventory Categories</h3>
                <p className="text-xs text-slate-500">
                  Organize raw materials and stock items into clear operational groups (e.g. Dairy,
                  Spices, Vegetables).
                </p>
              </div>

              <Button
                size="sm"
                onClick={() => setCreateCategoryModalOpen(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                <Plus className="w-4 h-4" />
                New Category
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {categories.map((cat) => (
                <Card
                  key={cat.id}
                  className="p-4 bg-white border border-slate-200 shadow-sm rounded-xl"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-semibold text-slate-900 text-base">{cat.name}</h4>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                        {cat.description || 'No description provided.'}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-xs bg-slate-50 text-slate-700">
                      {cat.itemCount ?? 0} items
                    </Badge>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 1: CREATE ITEM */}
        {/* ========================================================================= */}
        {createItemModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <PackagePlus className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-lg font-bold text-slate-900">Add Inventory Item</h3>
                </div>
                <button
                  onClick={() => setCreateItemModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateItem} className="space-y-4 mt-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Item Name *</Label>
                  <Input
                    required
                    placeholder="e.g. Paneer (Fresh Cottage Cheese)"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Category</Label>
                    <select
                      value={newItemCategory}
                      onChange={(e) => setNewItemCategory(e.target.value)}
                      className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      <option value="">None / Unassigned</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">SKU / Item Code</Label>
                    <Input
                      placeholder="e.g. ING-PAN-01"
                      value={newItemSku}
                      onChange={(e) => setNewItemSku(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Base Unit *</Label>
                    <select
                      value={newItemUnit}
                      onChange={(e) => setNewItemUnit(e.target.value as InventoryUnit)}
                      className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      {Object.keys(UNIT_LABELS).map((u) => (
                        <option key={u} value={u}>
                          {UNIT_LABELS[u as InventoryUnit]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Storage Unit</Label>
                    <select
                      value={newItemStorageUnit}
                      onChange={(e) => setNewItemStorageUnit(e.target.value as InventoryUnit)}
                      className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      {Object.keys(UNIT_LABELS).map((u) => (
                        <option key={u} value={u}>
                          {UNIT_LABELS[u as InventoryUnit]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Factor</Label>
                    <Input
                      type="number"
                      step="any"
                      placeholder="e.g. 1000"
                      value={newItemConversionFactor}
                      onChange={(e) => setNewItemConversionFactor(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Min Alert Stock</Label>
                    <Input
                      type="number"
                      placeholder="e.g. 500"
                      value={newItemMinStock}
                      onChange={(e) => setNewItemMinStock(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Reorder Qty</Label>
                    <Input
                      type="number"
                      placeholder="e.g. 2000"
                      value={newItemReorderQty}
                      onChange={(e) => setNewItemReorderQty(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Opening Stock (Optional)
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs text-slate-600">
                        Initial Quantity ({newItemUnit})
                      </Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={newItemInitialStock}
                        onChange={(e) => setNewItemInitialStock(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-slate-600">Unit Cost (₹)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={newItemInitialCostRupees}
                        onChange={(e) => setNewItemInitialCostRupees(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreateItemModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {submitting ? 'Creating...' : 'Create Item'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 2: RECEIVE STOCK */}
        {/* ========================================================================= */}
        {receiveStockModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <PackagePlus className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-lg font-bold text-slate-900">Receive Stock Addition</h3>
                </div>
                <button
                  onClick={() => setReceiveStockModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleReceiveStockSubmit} className="space-y-4 mt-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Select Item *</Label>
                  <select
                    value={receiveItemId}
                    onChange={(e) => {
                      setReceiveItemId(e.target.value);
                      const it = items.find((x) => x.id === e.target.value);
                      if (it) setReceiveUnit(it.storageUnit || it.unit);
                    }}
                    className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} (Current: {it.currentStock ?? 0} {it.unit.toLowerCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Quantity *</Label>
                    <Input
                      type="number"
                      step="any"
                      required
                      placeholder="e.g. 25"
                      value={receiveQuantity}
                      onChange={(e) => setReceiveQuantity(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Unit</Label>
                    <select
                      value={receiveUnit}
                      onChange={(e) => setReceiveUnit(e.target.value as InventoryUnit)}
                      className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      {Object.keys(UNIT_LABELS).map((u) => (
                        <option key={u} value={u}>
                          {UNIT_LABELS[u as InventoryUnit]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Total Invoice Cost (₹) *
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      required
                      placeholder="e.g. 5200.00"
                      value={receiveTotalCostRupees}
                      onChange={(e) => setReceiveTotalCostRupees(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Invoice / Bill #</Label>
                    <Input
                      placeholder="e.g. INV-2026-904"
                      value={receiveInvoiceNo}
                      onChange={(e) => setReceiveInvoiceNo(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Batch Number</Label>
                    <Input
                      placeholder="Optional batch #"
                      value={receiveBatchNo}
                      onChange={(e) => setReceiveBatchNo(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Notes</Label>
                    <Input
                      placeholder="Supplier / delivery notes"
                      value={receiveNotes}
                      onChange={(e) => setReceiveNotes(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setReceiveStockModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {submitting ? 'Recording...' : 'Receive Stock'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 3: ADJUST STOCK */}
        {/* ========================================================================= */}
        {adjustStockModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-5 h-5 text-blue-600" />
                  <h3 className="text-lg font-bold text-slate-900">
                    Physical Stock Count Adjustment
                  </h3>
                </div>
                <button
                  onClick={() => setAdjustStockModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAdjustStockSubmit} className="space-y-4 mt-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Select Item *</Label>
                  <select
                    value={adjustItemId}
                    onChange={(e) => {
                      setAdjustItemId(e.target.value);
                      const it = items.find((x) => x.id === e.target.value);
                      if (it) setAdjustActualQuantity(String(it.currentStock ?? 0));
                    }}
                    className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} (Current: {it.currentStock ?? 0} {it.unit.toLowerCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Actual Physical Count *
                    </Label>
                    <Input
                      type="number"
                      step="any"
                      required
                      value={adjustActualQuantity}
                      onChange={(e) => setAdjustActualQuantity(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Adjustment Reason
                    </Label>
                    <select
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      <option value="PHYSICAL_AUDIT">Physical Stocktake / Audit</option>
                      <option value="DISCREPANCY_CORRECTION">Correction of Count Error</option>
                      <option value="INTERNAL_CONSUMPTION">Internal Staff / Kitchen Tasting</option>
                      <option value="DAMAGED_CORRECTION">Found Damaged in Store</option>
                      <option value="OTHER">Other Operational Reason</option>
                    </select>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">Audit Notes</Label>
                  <Input
                    placeholder="Details for the audit trail"
                    value={adjustNotes}
                    onChange={(e) => setAdjustNotes(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAdjustStockModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    {submitting ? 'Adjusting...' : 'Save Adjustment'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 4: RECORD WASTAGE */}
        {/* ========================================================================= */}
        {recordWastageModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <PackageX className="w-5 h-5 text-rose-600" />
                  <h3 className="text-lg font-bold text-slate-900">Record Wastage / Spoilage</h3>
                </div>
                <button
                  onClick={() => setRecordWastageModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleRecordWastageSubmit} className="space-y-4 mt-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Select Item *</Label>
                  <select
                    value={wasteItemId}
                    onChange={(e) => {
                      setWasteItemId(e.target.value);
                      const it = items.find((x) => x.id === e.target.value);
                      if (it) setWasteUnit(it.unit);
                    }}
                    className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} (Available: {it.currentStock ?? 0} {it.unit.toLowerCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Waste Quantity *</Label>
                    <Input
                      type="number"
                      step="any"
                      required
                      placeholder="e.g. 1.5"
                      value={wasteQuantity}
                      onChange={(e) => setWasteQuantity(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Unit</Label>
                    <select
                      value={wasteUnit}
                      onChange={(e) => setWasteUnit(e.target.value as InventoryUnit)}
                      className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      {Object.keys(UNIT_LABELS).map((u) => (
                        <option key={u} value={u}>
                          {UNIT_LABELS[u as InventoryUnit]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">Wastage Reason</Label>
                  <select
                    value={wasteReason}
                    onChange={(e) => setWasteReason(e.target.value)}
                    className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                  >
                    <option value="SPOILED">Spoiled / Rotten</option>
                    <option value="EXPIRED">Passed Expiry Date</option>
                    <option value="BURNT_PREPARATION">Burnt / Preparation Error in Kitchen</option>
                    <option value="ACCIDENTAL_DROP">Accidental Drop / Spillage</option>
                    <option value="CONTAMINATED">Contaminated / Hygiene Issue</option>
                  </select>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">Notes</Label>
                  <Input
                    placeholder="Explanation for supervisor review"
                    value={wasteNotes}
                    onChange={(e) => setWasteNotes(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRecordWastageModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {submitting ? 'Logging...' : 'Record Wastage'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 5: INITIATE INTER-BRANCH TRANSFER */}
        {/* ========================================================================= */}
        {createTransferModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-lg font-bold text-slate-900">
                    Initiate Branch Stock Transfer
                  </h3>
                </div>
                <button
                  onClick={() => setCreateTransferModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateTransferSubmit} className="space-y-4 mt-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Destination Branch *
                  </Label>
                  <select
                    required
                    value={transferTargetOutletId}
                    onChange={(e) => setTransferTargetOutletId(e.target.value)}
                    className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                  >
                    <option value="">Select Destination Outlet</option>
                    {outlets
                      .filter((o) => o.id !== currentOutletId)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Item to Transfer *
                    </Label>
                    <select
                      value={transferItemId}
                      onChange={(e) => setTransferItemId(e.target.value)}
                      className="w-full mt-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                    >
                      <option value="">Select Item</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} ({it.currentStock ?? 0} {it.unit.toLowerCase()} available)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">Quantity *</Label>
                    <Input
                      type="number"
                      step="any"
                      required
                      placeholder="e.g. 5"
                      value={transferQuantity}
                      onChange={(e) => setTransferQuantity(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">Transfer Notes</Label>
                  <Input
                    placeholder="Dispatch reason or vehicle/delivery info"
                    value={transferNotes}
                    onChange={(e) => setTransferNotes(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreateTransferModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {submitting ? 'Transferring...' : 'Dispatch Transfer'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 6: CREATE CATEGORY */}
        {/* ========================================================================= */}
        {createCategoryModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-lg font-bold text-slate-900">New Inventory Category</h3>
                </div>
                <button
                  onClick={() => setCreateCategoryModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateCategorySubmit} className="space-y-4 mt-4">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Category Name *</Label>
                  <Input
                    required
                    placeholder="e.g. Dairy & Cheeses"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">Description</Label>
                  <Input
                    placeholder="Optional description"
                    value={newCategoryDesc}
                    onChange={(e) => setNewCategoryDesc(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreateCategoryModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {submitting ? 'Creating...' : 'Create Category'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
