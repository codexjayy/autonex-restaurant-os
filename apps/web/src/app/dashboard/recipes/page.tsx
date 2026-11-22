'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatInrFromPaise,
  InventoryUnit,
  type InventoryItemDto,
  type MenuCategoryDto,
  type MenuItemDto,
  type OrderConsumptionPreviewDto,
  type RecipeDashboardOverviewDto,
  type RecipeHistoryDto,
  type RecipeSummaryDto,
} from '@/lib/api-client';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  Input,
  Label,
  Select,
  Separator,
} from '@autonex/ui';
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  Calculator,
  CheckCircle2,
  ChefHat,
  History,
  Layers,
  PackageMinus,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  apiRequest,
  createRecipe,
  deductOrderStock,
  deleteRecipe,
  getRecipeById,
  getRecipeDashboard,
  getRecipeHistory,
  listInventoryItems,
  listRecipes,
  previewOrderConsumption,
  reverseOrderStockDeduction,
  updateRecipe,
} from '@/lib/api-client';

type TabView = 'recipes' | 'sub_recipes' | 'matrix' | 'consumption';

const UNIT_SHORT_LABELS: Record<InventoryUnit, string> = {
  [InventoryUnit.KG]: 'kg',
  [InventoryUnit.GRAM]: 'g',
  [InventoryUnit.LITRE]: 'L',
  [InventoryUnit.ML]: 'mL',
  [InventoryUnit.PIECES]: 'pcs',
  [InventoryUnit.PACKETS]: 'pkts',
};

interface RecipeLineDraft {
  id?: string;
  isSubRecipe: boolean;
  inventoryItemId?: string;
  subRecipeId?: string;
  quantity: string;
  unit: InventoryUnit;
  wastePercentage: string;
  notes?: string;
}

interface RecipeFormState {
  id?: string;
  isSubRecipe: boolean;
  menuItemId?: string;
  name: string;
  description: string;
  yieldServings: string;
  servingSize: string;
  prepInstructions: string;
  isActive: boolean;
  changeReason?: string;
  items: RecipeLineDraft[];
}

const EMPTY_RECIPE_FORM: RecipeFormState = {
  isSubRecipe: false,
  menuItemId: '',
  name: '',
  description: '',
  yieldServings: '1',
  servingSize: '1 portion',
  prepInstructions: '',
  isActive: true,
  items: [
    {
      isSubRecipe: false,
      inventoryItemId: '',
      subRecipeId: '',
      quantity: '100',
      unit: InventoryUnit.GRAM,
      wastePercentage: '0',
    },
  ],
};

export default function RecipesPage() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabView>('recipes');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Core Data States
  const [dashboard, setDashboard] = useState<RecipeDashboardOverviewDto | null>(null);
  const [recipes, setRecipes] = useState<RecipeSummaryDto[]>([]);
  const [menuCategories, setMenuCategories] = useState<MenuCategoryDto[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemDto[]>([]);

  // Filtering States
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'high_cost' | 'low_margin'>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');

  // Interactive Modals
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [recipeForm, setRecipeForm] = useState<RecipeFormState>(EMPTY_RECIPE_FORM);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // History Modal
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedRecipeHistory, setSelectedRecipeHistory] = useState<RecipeHistoryDto[]>([]);
  const [historyRecipeName, setHistoryRecipeName] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Order Consumption Simulator / Execution
  const [simulatorOrderId, setSimulatorOrderId] = useState('');
  const [consumptionPreview, setConsumptionPreview] = useState<OrderConsumptionPreviewDto | null>(
    null,
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const [deductingStock, setDeductingStock] = useState(false);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalModalOpen, setReversalModalOpen] = useState(false);

  // Target Price Calculator Workspace State
  const [calcCostRupees, setCalcCostRupees] = useState('120');
  const [calcTargetFoodCostPct, setCalcTargetFoodCostPct] = useState('30');

  // Load Data
  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [dashData, recipeList, menuData, invData] = await Promise.all([
        getRecipeDashboard().catch(() => null),
        listRecipes(),
        apiRequest<{ categories: MenuCategoryDto[] }>('/menus').catch(() => ({ categories: [] })),
        listInventoryItems().catch(() => []),
      ]);

      setDashboard(dashData);
      setRecipes(recipeList);
      setMenuCategories(menuData.categories);
      setInventoryItems(Array.isArray(invData) ? invData : []);
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Failed to load recipe & food costing data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Flattened all active menu items for selection
  const allMenuItems = useMemo(() => {
    const list: (MenuItemDto & { categoryName: string })[] = [];
    for (const cat of menuCategories) {
      for (const item of cat.menuItems) {
        list.push({ ...item, categoryName: cat.name });
      }
    }
    return list;
  }, [menuCategories]);

  // Sub-recipes list for ingredient dropdown
  const subRecipes = useMemo(() => {
    return recipes.filter((r) => r.isSubRecipe && r.isActive);
  }, [recipes]);

  // Main dishes recipes
  const mainRecipes = useMemo(() => {
    return recipes.filter((r) => !r.isSubRecipe);
  }, [recipes]);

  // Filtered recipes table
  const displayedRecipes = useMemo(() => {
    return recipes.filter((r) => {
      if (activeTab === 'sub_recipes' && !r.isSubRecipe) return false;
      if (activeTab === 'recipes' && r.isSubRecipe) return false;

      if (filterType === 'high_cost' && r.foodCostPercentage <= 35) return false;
      if (filterType === 'low_margin' && r.grossMarginPercentage >= 65) return false;

      if (selectedCategoryFilter !== 'ALL' && r.categoryName !== selectedCategoryFilter)
        return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = r.name.toLowerCase().includes(q);
        const matchesDish = r.menuItemName?.toLowerCase().includes(q);
        if (!matchesName && !matchesDish) return false;
      }
      return true;
    });
  }, [recipes, activeTab, filterType, selectedCategoryFilter, searchQuery]);

  // Open Create Recipe Modal
  const handleOpenCreateRecipe = (isSubRecipe = false) => {
    setModalError(null);
    setRecipeForm({
      ...EMPTY_RECIPE_FORM,
      isSubRecipe,
      servingSize: isSubRecipe ? '1 Litre / Batch' : '1 Handi / Portion',
    });
    setRecipeModalOpen(true);
  };

  // Open Edit Recipe Modal
  const handleOpenEditRecipe = async (recipeSummary: RecipeSummaryDto) => {
    setModalError(null);
    try {
      const full = await getRecipeById(recipeSummary.id);
      setRecipeForm({
        id: full.id,
        isSubRecipe: full.isSubRecipe,
        menuItemId: full.menuItemId || '',
        name: full.name,
        description: full.description || '',
        yieldServings: String(full.yieldServings),
        servingSize: full.servingSize || '',
        prepInstructions: full.prepInstructions || '',
        isActive: full.isActive,
        changeReason: '',
        items: full.items.map((line) => ({
          id: line.id,
          isSubRecipe: Boolean(line.subRecipeId),
          inventoryItemId: line.inventoryItemId || '',
          subRecipeId: line.subRecipeId || '',
          quantity: String(line.quantity),
          unit: line.unit,
          wastePercentage: String(line.wastePercentage || 0),
        })),
      });
      setRecipeModalOpen(true);
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Failed to load recipe details for editing.');
    }
  };

  // Open History Modal
  const handleOpenHistory = async (recipeSummary: RecipeSummaryDto) => {
    setHistoryRecipeName(recipeSummary.name);
    setLoadingHistory(true);
    setHistoryModalOpen(true);
    try {
      const history = await getRecipeHistory(recipeSummary.id);
      setSelectedRecipeHistory(history);
    } catch {
      setSelectedRecipeHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Delete Recipe
  const handleDeleteRecipe = async (id: string, name: string) => {
    if (
      !window.confirm(
        `Are you sure you want to delete the recipe '${name}'? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      await deleteRecipe(id);
      setSuccessMsg(`Recipe '${name}' deleted successfully.`);
      loadData();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Failed to delete recipe.');
    }
  };

  // Real-time Line Cost & Total Computation inside the Modal
  const computedDraftFinancials = useMemo(() => {
    let totalCostPaise = 0;
    const yieldNum = Math.max(1, parseFloat(recipeForm.yieldServings) || 1);

    for (const line of recipeForm.items) {
      const qty = parseFloat(line.quantity) || 0;
      const wastePct = parseFloat(line.wastePercentage) || 0;
      const effectiveQty = qty * (1 + wastePct / 100);

      if (line.isSubRecipe && line.subRecipeId) {
        const sub = subRecipes.find((s) => s.id === line.subRecipeId);
        if (sub && sub.costPerServingPaise) {
          totalCostPaise += Math.round(effectiveQty * sub.costPerServingPaise);
        }
      } else if (line.inventoryItemId) {
        const inv = inventoryItems.find((i) => i.id === line.inventoryItemId);
        if (inv) {
          // Check unit match or basic kg/g conversion
          let unitCost = inv.defaultCostPaise;
          if (inv.unit === InventoryUnit.KG && line.unit === InventoryUnit.GRAM) {
            unitCost = inv.defaultCostPaise / 1000;
          } else if (inv.unit === InventoryUnit.LITRE && line.unit === InventoryUnit.ML) {
            unitCost = inv.defaultCostPaise / 1000;
          }
          totalCostPaise += Math.round(effectiveQty * unitCost);
        }
      }
    }

    const costPerServingPaise = Math.round(totalCostPaise / yieldNum);
    let sellingPricePaise = 0;

    if (!recipeForm.isSubRecipe && recipeForm.menuItemId) {
      const menuItem = allMenuItems.find((m) => m.id === recipeForm.menuItemId);
      if (menuItem) sellingPricePaise = menuItem.basePricePaise;
    }

    const grossProfitPaise = sellingPricePaise > 0 ? sellingPricePaise - costPerServingPaise : 0;
    const foodCostPercentage =
      sellingPricePaise > 0
        ? Math.round((costPerServingPaise / sellingPricePaise) * 10000) / 100
        : 0;
    const grossMarginPercentage =
      sellingPricePaise > 0 ? Math.round((grossProfitPaise / sellingPricePaise) * 10000) / 100 : 0;

    return {
      totalCostPaise,
      costPerServingPaise,
      sellingPricePaise,
      grossProfitPaise,
      foodCostPercentage,
      grossMarginPercentage,
    };
  }, [recipeForm, inventoryItems, subRecipes, allMenuItems]);

  // Handle Save Recipe
  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!recipeForm.isSubRecipe && !recipeForm.menuItemId) {
      setModalError('Please select a menu item for this recipe.');
      return;
    }
    if (recipeForm.isSubRecipe && !recipeForm.name.trim()) {
      setModalError('Please enter a name for this sub-recipe batch.');
      return;
    }
    if (recipeForm.items.length === 0) {
      setModalError('Please add at least one ingredient line.');
      return;
    }

    const validLines = recipeForm.items.filter(
      (line) =>
        (line.isSubRecipe && line.subRecipeId) || (!line.isSubRecipe && line.inventoryItemId),
    );
    if (validLines.length === 0) {
      setModalError('Each line must specify an inventory item or a sub-recipe.');
      return;
    }

    setSavingRecipe(true);
    try {
      const payloadItems = validLines.map((line) => ({
        inventoryItemId: !line.isSubRecipe ? line.inventoryItemId : undefined,
        subRecipeId: line.isSubRecipe ? line.subRecipeId : undefined,
        quantity: parseFloat(line.quantity) || 1,
        unit: line.unit,
        wastePercentage: parseFloat(line.wastePercentage) || 0,
        notes: line.notes || undefined,
      }));

      if (recipeForm.id) {
        // Update
        await updateRecipe(recipeForm.id, {
          name: recipeForm.name.trim() || undefined,
          description: recipeForm.description.trim() || undefined,
          servingSize: recipeForm.servingSize.trim() || undefined,
          yieldServings: parseFloat(recipeForm.yieldServings) || 1,
          prepInstructions: recipeForm.prepInstructions.trim() || undefined,
          isActive: recipeForm.isActive,
          changeReason: recipeForm.changeReason?.trim() || 'Updated recipe formulation',
          items: payloadItems,
        });
        setSuccessMsg(`Recipe '${recipeForm.name}' updated successfully.`);
      } else {
        // Create
        await createRecipe({
          menuItemId: !recipeForm.isSubRecipe ? recipeForm.menuItemId : undefined,
          name: recipeForm.name.trim() || undefined,
          description: recipeForm.description.trim() || undefined,
          servingSize: recipeForm.servingSize.trim() || undefined,
          yieldServings: parseFloat(recipeForm.yieldServings) || 1,
          prepInstructions: recipeForm.prepInstructions.trim() || undefined,
          isSubRecipe: recipeForm.isSubRecipe,
          isActive: recipeForm.isActive,
          items: payloadItems,
        });
        setSuccessMsg(`Recipe created successfully.`);
      }

      setRecipeModalOpen(false);
      loadData();
    } catch (err: unknown) {
      setModalError((err as Error).message || 'Failed to save recipe.');
    } finally {
      setSavingRecipe(false);
    }
  };

  // Preview Order Consumption
  const handlePreviewConsumption = async (orderIdToPreview?: string) => {
    const id = orderIdToPreview || simulatorOrderId.trim();
    if (!id) return;
    setPreviewLoading(true);
    setErrorMsg(null);
    try {
      const data = await previewOrderConsumption(id);
      setConsumptionPreview(data);
      setSimulatorOrderId(id);
    } catch (err: unknown) {
      setErrorMsg(
        (err as Error).message || `No active recipe ingredients found for Order ID ${id}`,
      );
      setConsumptionPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  // Deduct Order Stock
  const handleDeductOrderStock = async () => {
    if (!consumptionPreview) return;
    setDeductingStock(true);
    try {
      await deductOrderStock({ orderId: consumptionPreview.orderId });
      setSuccessMsg(`Successfully deducted stock for KOT #${consumptionPreview.kotNumber}.`);
      handlePreviewConsumption(consumptionPreview.orderId);
      loadData();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Failed to deduct stock.');
    } finally {
      setDeductingStock(false);
    }
  };

  // Reverse Stock Deduction
  const handleReverseStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consumptionPreview || !reversalReason.trim()) return;
    try {
      await reverseOrderStockDeduction({
        orderId: consumptionPreview.orderId,
        reason: reversalReason.trim(),
      });
      setSuccessMsg(`Successfully reversed stock deduction for order.`);
      setReversalModalOpen(false);
      setReversalReason('');
      handlePreviewConsumption(consumptionPreview.orderId);
      loadData();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message || 'Failed to reverse stock deduction.');
    }
  };

  return (
    <DashboardShell
      title="Recipes & Food Costing"
      subtitle="Formulate dish recipes, track ingredient yields, analyze profit margins, and manage controlled inventory consumption."
    >
      <div className="space-y-6 max-w-7xl mx-auto pb-16">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-orange-600/10 flex items-center justify-center text-orange-600 dark:text-orange-400">
                <ChefHat className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
                  Recipes & Food Costing
                </h1>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Formulate dish recipes, track ingredient yields, analyze profit margins, and
                  manage controlled inventory consumption.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-1.5"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenCreateRecipe(true)}
              className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800"
            >
              <Layers className="h-4 w-4" />+ Prep Batch (Sub-Recipe)
            </Button>
            <Button
              size="sm"
              onClick={() => handleOpenCreateRecipe(false)}
              className="flex items-center gap-1.5 bg-orange-600 hover:bg-orange-700 text-white"
            >
              <Plus className="h-4 w-4" />
              Create Recipe
            </Button>
          </div>
        </div>

        {/* Global Notifications */}
        {errorMsg && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="flex items-center justify-between">
              <span>{errorMsg}</span>
              <button onClick={() => setErrorMsg(null)} className="text-xs hover:underline">
                Dismiss
              </button>
            </AlertDescription>
          </Alert>
        )}
        {successMsg && (
          <Alert className="border-emerald-500/50 text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/30">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <AlertDescription className="flex items-center justify-between">
              <span>{successMsg}</span>
              <button onClick={() => setSuccessMsg(null)} className="text-xs hover:underline">
                Dismiss
              </button>
            </AlertDescription>
          </Alert>
        )}

        {/* KPI Summary Cards */}
        {dashboard && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <Card className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Menu Recipe Coverage
                </span>
                <ScrollText className="h-4 w-4 text-neutral-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                  {dashboard.totalRecipes} / {dashboard.totalMenuItems}
                </span>
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  ({dashboard.menuRecipeCoveragePercentage}%)
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-500">Active dishes with formulated recipes</p>
            </Card>

            <Card className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Average Food Cost %
                </span>
                <Percent className="h-4 w-4 text-neutral-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold ${
                    dashboard.averageFoodCostPercentage <= 30
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : dashboard.averageFoodCostPercentage <= 35
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {dashboard.averageFoodCostPercentage}%
                </span>
                <Badge
                  variant={
                    dashboard.averageFoodCostPercentage <= 30
                      ? 'success'
                      : dashboard.averageFoodCostPercentage <= 35
                        ? 'warning'
                        : 'destructive'
                  }
                  className="text-[10px] px-1.5 py-0"
                >
                  {dashboard.averageFoodCostPercentage <= 30
                    ? 'OPTIMAL'
                    : dashboard.averageFoodCostPercentage <= 35
                      ? 'MODERATE'
                      : 'HIGH'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-neutral-500">Benchmark target: 28% – 32%</p>
            </Card>

            <Card className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Sub-Recipes (Batches)
                </span>
                <Layers className="h-4 w-4 text-neutral-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                  {dashboard.totalSubRecipes}
                </span>
                <span className="text-xs text-neutral-500">Batches</span>
              </div>
              <p className="mt-1 text-xs text-neutral-500">Gravies, marinades & prep bases</p>
            </Card>

            <Card className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Low Margin Alerts
                </span>
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                  {dashboard.lowMarginRecipes.length}
                </span>
                <span className="text-xs text-neutral-500">dishes</span>
              </div>
              <p className="mt-1 text-xs text-neutral-500">Gross margin below 65% target</p>
            </Card>

            <Card className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Highest Cost Recipe
                </span>
                <UtensilsCrossed className="h-4 w-4 text-neutral-400" />
              </div>
              <div className="mt-2 truncate">
                <span className="text-base font-bold text-neutral-900 dark:text-neutral-100 block truncate">
                  {dashboard.highestCostRecipes[0]?.menuItemName ||
                    dashboard.highestCostRecipes[0]?.name ||
                    'None'}
                </span>
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {dashboard.highestCostRecipes[0]?.foodCostPercentage
                    ? `${dashboard.highestCostRecipes[0].foodCostPercentage}% Food Cost`
                    : 'All normal'}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-500 truncate">
                {dashboard.highestCostRecipes[0]?.costPerServingPaise
                  ? `Cost: ${formatInrFromPaise(dashboard.highestCostRecipes[0].costPerServingPaise)}`
                  : 'N/A'}
              </p>
            </Card>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex items-center border-b border-neutral-200 dark:border-neutral-800 gap-2">
          <button
            onClick={() => setActiveTab('recipes')}
            className={`pb-3 px-3 text-sm font-medium border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'recipes'
                ? 'border-orange-600 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            Dish Recipes ({mainRecipes.length})
          </button>
          <button
            onClick={() => setActiveTab('sub_recipes')}
            className={`pb-3 px-3 text-sm font-medium border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'sub_recipes'
                ? 'border-orange-600 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            <Layers className="h-4 w-4" />
            Sub-Recipes & Prep Batches ({subRecipes.length})
          </button>
          <button
            onClick={() => setActiveTab('matrix')}
            className={`pb-3 px-3 text-sm font-medium border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'matrix'
                ? 'border-orange-600 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            <Calculator className="h-4 w-4" />
            Food Cost Matrix & Pricing Calculator
          </button>
          <button
            onClick={() => setActiveTab('consumption')}
            className={`pb-3 px-3 text-sm font-medium border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'consumption'
                ? 'border-orange-600 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            <Boxes className="h-4 w-4" />
            Order Consumption & Stock Deduction
          </button>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1 & 2: RECIPES & SUB-RECIPES TABLE                                   */}
        {/* ========================================================================= */}
        {(activeTab === 'recipes' || activeTab === 'sub_recipes') && (
          <div className="space-y-4">
            {/* Filter Toolbar */}
            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
                  <Input
                    placeholder="Search recipes or dishes..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-9 text-sm"
                  />
                </div>
                {activeTab === 'recipes' && (
                  <Select
                    value={selectedCategoryFilter}
                    onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                    className="h-9 text-xs w-44"
                  >
                    <option value="ALL">All Categories</option>
                    {menuCategories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </Select>
                )}
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <Button
                  variant={filterType === 'all' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFilterType('all')}
                  className="h-8 text-xs"
                >
                  All ({recipes.length})
                </Button>
                <Button
                  variant={filterType === 'high_cost' ? 'destructive' : 'outline'}
                  size="sm"
                  onClick={() => setFilterType('high_cost')}
                  className="h-8 text-xs"
                >
                  High Cost (&gt;35%)
                </Button>
                <Button
                  variant={filterType === 'low_margin' ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => setFilterType('low_margin')}
                  className="h-8 text-xs"
                >
                  Low Margin (&lt;65%)
                </Button>
              </div>
            </div>

            {/* Recipes Table */}
            <Card className="overflow-hidden border border-neutral-200 dark:border-neutral-800">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Recipe & Dish</th>
                      <th className="py-3 px-3">Serving / Yield</th>
                      <th className="py-3 px-3">Raw Cost / Serving</th>
                      <th className="py-3 px-3">Menu Price</th>
                      <th className="py-3 px-3">Gross Profit</th>
                      <th className="py-3 px-3">Food Cost %</th>
                      <th className="py-3 px-3">Gross Margin %</th>
                      <th className="py-3 px-3">Health Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {displayedRecipes.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-neutral-500">
                          <ChefHat className="h-10 w-10 mx-auto text-neutral-300 dark:text-neutral-700 mb-2" />
                          <p className="font-medium">No recipes found matching your filters.</p>
                          <p className="text-xs text-neutral-400 mt-1">
                            Click &apos;Create Recipe&apos; to formulate ingredients and yields.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      displayedRecipes.map((r) => (
                        <tr
                          key={r.id}
                          className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {r.name}
                            </div>
                            <div className="text-xs text-neutral-500 flex items-center gap-1.5 mt-0.5">
                              {r.categoryName && (
                                <span className="bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 rounded text-[10px]">
                                  {r.categoryName}
                                </span>
                              )}
                              <span>v{r.version}</span>
                              <span>•</span>
                              <span>{r.ingredientCount} ingredients</span>
                              {r.isSubRecipe && (
                                <Badge variant="secondary" className="text-[10px] py-0 px-1">
                                  PREP BATCH
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-neutral-700 dark:text-neutral-300 text-xs">
                            <div className="font-medium">
                              {r.yieldServings} {r.isSubRecipe ? 'unit yield' : 'serving(s)'}
                            </div>
                            <div className="text-neutral-400 text-[11px]">
                              {r.servingSize || '1 portion'}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-semibold text-neutral-900 dark:text-neutral-100">
                            {formatInrFromPaise(r.costPerServingPaise)}
                          </td>
                          <td className="py-3 px-3 text-neutral-800 dark:text-neutral-200">
                            {r.isSubRecipe ? (
                              <span className="text-neutral-400 text-xs">— (Batch)</span>
                            ) : (
                              formatInrFromPaise(r.sellingPricePaise)
                            )}
                          </td>
                          <td className="py-3 px-3 font-medium text-emerald-600 dark:text-emerald-400">
                            {r.isSubRecipe ? (
                              <span className="text-neutral-400 text-xs">—</span>
                            ) : (
                              formatInrFromPaise(r.grossProfitPaise)
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`font-bold ${
                                r.foodCostPercentage <= 30
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : r.foodCostPercentage <= 35
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {r.foodCostPercentage}%
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            {r.isSubRecipe ? (
                              <span className="text-neutral-400 text-xs">—</span>
                            ) : (
                              <span
                                className={`font-semibold ${
                                  r.grossMarginPercentage >= 65
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : r.grossMarginPercentage >= 55
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {r.grossMarginPercentage}%
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <Badge
                              variant={
                                r.costHealthTier === 'OPTIMAL'
                                  ? 'success'
                                  : r.costHealthTier === 'MODERATE'
                                    ? 'warning'
                                    : 'destructive'
                              }
                              className="text-[10px]"
                            >
                              {r.costHealthTier}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenHistory(r)}
                                title="Version History"
                                className="h-7 w-7 p-0"
                              >
                                <History className="h-3.5 w-3.5 text-neutral-500" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenEditRecipe(r)}
                                title="Edit Recipe"
                                className="h-7 w-7 p-0 text-orange-600 dark:text-orange-400"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleDeleteRecipe(r.id, r.name)}
                                title="Delete Recipe"
                                className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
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

        {/* ========================================================================= */}
        {/* TAB 3: MARGIN MATRIX & TARGET PRICE CALCULATOR                           */}
        {/* ========================================================================= */}
        {activeTab === 'matrix' && (
          <div className="space-y-6">
            {/* Interactive Price & Margin Calculator Card */}
            <Card className="p-6 bg-gradient-to-br from-orange-50/50 via-white to-amber-50/30 dark:from-neutral-900 dark:to-neutral-900 border border-orange-200 dark:border-neutral-800">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-9 w-9 rounded-lg bg-orange-600/10 flex items-center justify-center text-orange-600 dark:text-orange-400">
                  <Calculator className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                    Target Menu Price & Profit Margin Calculator
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Input raw food cost and desired food cost % to determine optimal menu selling
                    price.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-end">
                <div>
                  <Label className="text-xs font-semibold">Raw Ingredient Cost / Serving (₹)</Label>
                  <Input
                    type="number"
                    min="1"
                    step="0.5"
                    value={calcCostRupees}
                    onChange={(e) => setCalcCostRupees(e.target.value)}
                    className="mt-1.5 h-10 text-base font-semibold"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold">Target Food Cost %</Label>
                  <Input
                    type="number"
                    min="10"
                    max="60"
                    step="1"
                    value={calcTargetFoodCostPct}
                    onChange={(e) => setCalcTargetFoodCostPct(e.target.value)}
                    className="mt-1.5 h-10 text-base font-semibold"
                  />
                </div>
                <div>
                  <Label className="text-xs text-neutral-500">Recommended Menu Price</Label>
                  <div className="mt-1.5 text-2xl font-black text-orange-600 dark:text-orange-400">
                    ₹
                    {(
                      (parseFloat(calcCostRupees) || 0) /
                      ((parseFloat(calcTargetFoodCostPct) || 30) / 100)
                    ).toFixed(2)}
                  </div>
                </div>
                <div>
                  <Label className="text-xs text-neutral-500">
                    Estimated Gross Profit / Serving
                  </Label>
                  <div className="mt-1.5 text-2xl font-black text-emerald-600 dark:text-emerald-400">
                    ₹
                    {(
                      (parseFloat(calcCostRupees) || 0) /
                        ((parseFloat(calcTargetFoodCostPct) || 30) / 100) -
                      (parseFloat(calcCostRupees) || 0)
                    ).toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs text-neutral-500">
                <span>
                  Formula: Selling Price = Raw Cost ÷ (Target Food Cost % / 100). Gross Margin =
                  100% − Food Cost %.
                </span>
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Target Gross Margin: {100 - (parseFloat(calcTargetFoodCostPct) || 30)}%
                </span>
              </div>
            </Card>

            {/* Low Margin Watchlist */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                    Dishes Needing Price or Recipe Revision (Margin &lt; 65%)
                  </h3>
                  <p className="text-xs text-neutral-500">
                    These dishes yield less than 65% gross margin after ingredient costs. Consider
                    reducing portion waste or adjusting price.
                  </p>
                </div>
              </div>

              <Card className="overflow-hidden border border-neutral-200 dark:border-neutral-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-500 uppercase">
                    <tr>
                      <th className="py-2.5 px-4">Menu Dish</th>
                      <th className="py-2.5 px-3">Raw Food Cost</th>
                      <th className="py-2.5 px-3">Current Price</th>
                      <th className="py-2.5 px-3">Current Margin %</th>
                      <th className="py-2.5 px-3">Rec. Price (for 30% Cost)</th>
                      <th className="py-2.5 px-3">Additional Profit / Dish</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {dashboard?.lowMarginRecipes.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-emerald-600 font-medium">
                          All menu recipes currently meet or exceed your 65% gross margin threshold!
                        </td>
                      </tr>
                    ) : (
                      dashboard?.lowMarginRecipes.map((r) => {
                        const recPricePaise = Math.round(r.costPerServingPaise / 0.3);
                        const deltaPaise = recPricePaise - r.sellingPricePaise;
                        return (
                          <tr
                            key={r.id}
                            className="hover:bg-neutral-50 dark:hover:bg-neutral-900/40"
                          >
                            <td className="py-3 px-4 font-semibold text-neutral-900 dark:text-neutral-100">
                              {r.menuItemName || r.name}
                            </td>
                            <td className="py-3 px-3 text-neutral-700 dark:text-neutral-300 font-medium">
                              {formatInrFromPaise(r.costPerServingPaise)}
                            </td>
                            <td className="py-3 px-3 text-neutral-700 dark:text-neutral-300">
                              {formatInrFromPaise(r.sellingPricePaise)}
                            </td>
                            <td className="py-3 px-3 font-bold text-rose-600 dark:text-rose-400">
                              {r.grossMarginPercentage}%
                            </td>
                            <td className="py-3 px-3 font-bold text-orange-600 dark:text-orange-400">
                              {formatInrFromPaise(recPricePaise)}
                            </td>
                            <td className="py-3 px-3 text-emerald-600 font-medium">
                              +{formatInrFromPaise(deltaPaise)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenEditRecipe(r)}
                                className="h-7 text-xs"
                              >
                                Adjust Recipe
                              </Button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </Card>
            </div>

            {/* Restaurant ERP Financial Principles Card */}
            <Card className="p-4 bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-2">
                Understanding Gross Profit vs Net Profit in ORDINO
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-neutral-600 dark:text-neutral-400">
                <div>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-200 block mb-1">
                    Gross Profit (Food & Beverage Margin):
                  </span>
                  Calculated as Menu Selling Price minus Raw Food Cost (COGS). It measures
                  ingredient efficiency, portion yield, and vendor purchasing economics. Target
                  gross margin in fine & casual dining is 65% – 72%.
                </div>
                <div>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-200 block mb-1">
                    Net Restaurant Profit:
                  </span>
                  Deducts commercial kitchen labor, electricity, cooking LPG, commercial rent,
                  packaging, and royalties from gross profit. Maintaining 68%+ gross margin ensures
                  adequate contribution to cover fixed restaurant operating overheads.
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: ORDER CONSUMPTION PREVIEW & CONTROLLED STOCK DEDUCTION             */}
        {/* ========================================================================= */}
        {activeTab === 'consumption' && (
          <div className="space-y-6">
            <Card className="p-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                    Order Ingredient Consumption & Stock Deduction
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Preview exact recipe ingredient consumption for live or completed orders and
                    execute controlled, idempotent stock deductions.
                  </p>
                </div>
              </div>

              {/* Order ID Input Bar */}
              <div className="flex items-center gap-3 max-w-xl">
                <Input
                  placeholder="Enter Order ID (e.g. ord-12345 or select below)"
                  value={simulatorOrderId}
                  onChange={(e) => setSimulatorOrderId(e.target.value)}
                  className="h-10 text-sm"
                />
                <Button
                  onClick={() => handlePreviewConsumption()}
                  disabled={previewLoading || !simulatorOrderId.trim()}
                  className="h-10 px-4 bg-orange-600 hover:bg-orange-700 text-white flex items-center gap-1.5"
                >
                  <Search className="h-4 w-4" />
                  Preview Consumption
                </Button>
              </div>

              {/* Consumption Preview Content */}
              {consumptionPreview && (
                <div className="mt-6 pt-6 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 bg-neutral-50 dark:bg-neutral-800/50 p-4 rounded-xl">
                    <div className="flex items-center gap-4">
                      <div>
                        <span className="text-xs text-neutral-500 block">KOT Ticket</span>
                        <span className="font-bold text-neutral-900 dark:text-neutral-100">
                          #{consumptionPreview.kotNumber}
                        </span>
                      </div>
                      <Separator orientation="vertical" className="h-8" />
                      <div>
                        <span className="text-xs text-neutral-500 block">Total Raw Cost</span>
                        <span className="font-bold text-neutral-900 dark:text-neutral-100">
                          {formatInrFromPaise(consumptionPreview.totalCostPaise)}
                        </span>
                      </div>
                      <Separator orientation="vertical" className="h-8" />
                      <div>
                        <span className="text-xs text-neutral-500 block">Deduction Status</span>
                        {consumptionPreview.isAlreadyDeducted ? (
                          <Badge variant="success" className="text-xs">
                            STOCK DEDUCTED
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-xs">
                            PENDING DEDUCTION
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!consumptionPreview.isAlreadyDeducted ? (
                        <Button
                          onClick={handleDeductOrderStock}
                          disabled={deductingStock || !consumptionPreview.canDeduct}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2"
                        >
                          <PackageMinus className="h-4 w-4" />
                          {deductingStock ? 'Deducting...' : 'Deduct Stock from Inventory'}
                        </Button>
                      ) : (
                        <Button
                          variant="destructive"
                          onClick={() => setReversalModalOpen(true)}
                          className="flex items-center gap-2"
                        >
                          <RotateCcw className="h-4 w-4" />
                          Reverse Stock Deduction
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Stock Sufficiency Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-neutral-100 dark:bg-neutral-800 text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase">
                        <tr>
                          <th className="py-2.5 px-3">Ingredient</th>
                          <th className="py-2.5 px-3">SKU</th>
                          <th className="py-2.5 px-3">Required Qty</th>
                          <th className="py-2.5 px-3">Current Stock</th>
                          <th className="py-2.5 px-3">Stock After Deduction</th>
                          <th className="py-2.5 px-3">Line Cost</th>
                          <th className="py-2.5 px-3 text-right">Availability</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                        {consumptionPreview.items.map((line) => (
                          <tr key={line.inventoryItemId}>
                            <td className="py-2.5 px-3 font-semibold text-neutral-900 dark:text-neutral-100">
                              {line.itemName}
                            </td>
                            <td className="py-2.5 px-3 text-neutral-500 font-mono text-xs">
                              {line.sku || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-orange-600 dark:text-orange-400">
                              {line.requiredQuantity} {UNIT_SHORT_LABELS[line.unit]}
                            </td>
                            <td className="py-2.5 px-3 text-neutral-700 dark:text-neutral-300">
                              {line.currentStock} {UNIT_SHORT_LABELS[line.unit]}
                            </td>
                            <td className="py-2.5 px-3 text-neutral-700 dark:text-neutral-300">
                              {line.stockAfterDeduction} {UNIT_SHORT_LABELS[line.unit]}
                            </td>
                            <td className="py-2.5 px-3 font-medium">
                              {formatInrFromPaise(line.totalCostPaise)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {line.isSufficientStock ? (
                                <Badge variant="success" className="text-[10px]">
                                  SUFFICIENT
                                </Badge>
                              ) : (
                                <Badge variant="destructive" className="text-[10px]">
                                  STOCK DEFICIT
                                </Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 1: RECIPE FORMULATION & COSTING BUILDER (CREATE / EDIT)             */}
        {/* ========================================================================= */}
        {recipeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-4xl w-full border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden my-8 max-h-[90vh] flex flex-col">
              {/* Modal Header */}
              <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900/50">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-orange-600/10 flex items-center justify-center text-orange-600 dark:text-orange-400">
                    <ChefHat className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                      {recipeForm.id
                        ? `Edit Recipe: ${recipeForm.name}`
                        : recipeForm.isSubRecipe
                          ? 'New Prep Batch (Sub-Recipe)'
                          : 'New Menu Item Recipe'}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Specify ingredients, unit quantities, preparation waste, and yield.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setRecipeModalOpen(false)}
                  className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Modal Body */}
              <form onSubmit={handleSaveRecipe} className="p-6 space-y-6 overflow-y-auto flex-1">
                {modalError && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{modalError}</AlertDescription>
                  </Alert>
                )}

                {/* Core Header Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {!recipeForm.isSubRecipe ? (
                    <div>
                      <Label className="text-xs font-semibold">Menu Item *</Label>
                      <Select
                        value={recipeForm.menuItemId || ''}
                        disabled={Boolean(recipeForm.id)}
                        onChange={(e) => {
                          const mId = e.target.value;
                          const m = allMenuItems.find((item) => item.id === mId);
                          setRecipeForm({
                            ...recipeForm,
                            menuItemId: mId,
                            name: m ? m.name : recipeForm.name,
                          });
                        }}
                        className="mt-1.5 h-9 text-xs"
                      >
                        <option value="">Select menu dish...</option>
                        {allMenuItems.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.categoryName}) — ₹{(m.basePricePaise / 100).toFixed(0)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : (
                    <div>
                      <Label className="text-xs font-semibold">Sub-Recipe Batch Name *</Label>
                      <Input
                        placeholder="e.g. Makhani Gravy Base 5L"
                        value={recipeForm.name}
                        onChange={(e) => setRecipeForm({ ...recipeForm, name: e.target.value })}
                        className="mt-1.5 h-9 text-xs font-medium"
                      />
                    </div>
                  )}

                  <div>
                    <Label className="text-xs font-semibold">
                      Batch Yield Servings / Portions *
                    </Label>
                    <Input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={recipeForm.yieldServings}
                      onChange={(e) =>
                        setRecipeForm({ ...recipeForm, yieldServings: e.target.value })
                      }
                      className="mt-1.5 h-9 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Serving Size Description</Label>
                    <Input
                      placeholder="e.g. 1 Handi (350g) or 1 Litre"
                      value={recipeForm.servingSize}
                      onChange={(e) =>
                        setRecipeForm({ ...recipeForm, servingSize: e.target.value })
                      }
                      className="mt-1.5 h-9 text-xs"
                    />
                  </div>
                </div>

                {/* Dynamic Ingredients Table */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
                        Ingredients & Raw Materials
                      </Label>
                      <p className="text-[11px] text-neutral-400">
                        Add raw inventory items or existing sub-recipe batches.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRecipeForm({
                          ...recipeForm,
                          items: [
                            ...recipeForm.items,
                            {
                              isSubRecipe: false,
                              inventoryItemId: '',
                              quantity: '100',
                              unit: InventoryUnit.GRAM,
                              wastePercentage: '0',
                            },
                          ],
                        })
                      }
                      className="h-8 text-xs flex items-center gap-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Ingredient Line
                    </Button>
                  </div>

                  <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-neutral-100 dark:bg-neutral-800/70 text-neutral-600 dark:text-neutral-400 uppercase font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3">Item / Batch Name</th>
                          <th className="py-2.5 px-3 w-28">Quantity</th>
                          <th className="py-2.5 px-3 w-28">Unit</th>
                          <th className="py-2.5 px-3 w-24">Waste %</th>
                          <th className="py-2.5 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                        {recipeForm.items.map((line, idx) => (
                          <tr
                            key={idx}
                            className="hover:bg-neutral-50 dark:hover:bg-neutral-900/30"
                          >
                            <td className="py-2 px-3">
                              <Select
                                value={line.isSubRecipe ? 'SUB' : 'RAW'}
                                onChange={(e) => {
                                  const isSub = e.target.value === 'SUB';
                                  const updated = [...recipeForm.items];
                                  updated[idx] = {
                                    ...line,
                                    isSubRecipe: isSub,
                                    inventoryItemId: isSub ? '' : line.inventoryItemId,
                                    subRecipeId: isSub ? line.subRecipeId : '',
                                    unit: isSub ? InventoryUnit.ML : InventoryUnit.GRAM,
                                  };
                                  setRecipeForm({ ...recipeForm, items: updated });
                                }}
                                className="h-8 text-[11px]"
                              >
                                <option value="RAW">Raw Item</option>
                                <option value="SUB">Sub-Recipe</option>
                              </Select>
                            </td>
                            <td className="py-2 px-3">
                              {!line.isSubRecipe ? (
                                <Select
                                  value={line.inventoryItemId || ''}
                                  onChange={(e) => {
                                    const updated = [...recipeForm.items];
                                    const inv = inventoryItems.find((i) => i.id === e.target.value);
                                    updated[idx] = {
                                      ...line,
                                      inventoryItemId: e.target.value,
                                      unit: inv ? inv.unit : line.unit,
                                    };
                                    setRecipeForm({ ...recipeForm, items: updated });
                                  }}
                                  className="h-8 text-xs font-medium"
                                >
                                  <option value="">Select ingredient...</option>
                                  {inventoryItems.map((inv) => (
                                    <option key={inv.id} value={inv.id}>
                                      {inv.name} ({inv.unit}) — ₹
                                      {(inv.defaultCostPaise / 100).toFixed(2)}
                                    </option>
                                  ))}
                                </Select>
                              ) : (
                                <Select
                                  value={line.subRecipeId || ''}
                                  onChange={(e) => {
                                    const updated = [...recipeForm.items];
                                    updated[idx] = { ...line, subRecipeId: e.target.value };
                                    setRecipeForm({ ...recipeForm, items: updated });
                                  }}
                                  className="h-8 text-xs font-medium"
                                >
                                  <option value="">Select sub-recipe batch...</option>
                                  {subRecipes.map((sub) => (
                                    <option key={sub.id} value={sub.id}>
                                      {sub.name} (₹{(sub.costPerServingPaise / 100).toFixed(2)}
                                      /unit)
                                    </option>
                                  ))}
                                </Select>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <Input
                                type="number"
                                min="0.01"
                                step="any"
                                value={line.quantity}
                                onChange={(e) => {
                                  const updated = [...recipeForm.items];
                                  updated[idx] = { ...line, quantity: e.target.value };
                                  setRecipeForm({ ...recipeForm, items: updated });
                                }}
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <Select
                                value={line.unit}
                                onChange={(e) => {
                                  const updated = [...recipeForm.items];
                                  updated[idx] = { ...line, unit: e.target.value as InventoryUnit };
                                  setRecipeForm({ ...recipeForm, items: updated });
                                }}
                                className="h-8 text-xs"
                              >
                                {Object.values(InventoryUnit).map((u) => (
                                  <option key={u} value={u}>
                                    {UNIT_SHORT_LABELS[u]}
                                  </option>
                                ))}
                              </Select>
                            </td>
                            <td className="py-2 px-3">
                              <Input
                                type="number"
                                min="0"
                                max="100"
                                step="1"
                                placeholder="0%"
                                value={line.wastePercentage}
                                onChange={(e) => {
                                  const updated = [...recipeForm.items];
                                  updated[idx] = { ...line, wastePercentage: e.target.value };
                                  setRecipeForm({ ...recipeForm, items: updated });
                                }}
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="py-2 px-3 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={recipeForm.items.length <= 1}
                                onClick={() => {
                                  const updated = recipeForm.items.filter((_, i) => i !== idx);
                                  setRecipeForm({ ...recipeForm, items: updated });
                                }}
                                className="h-7 w-7 p-0 text-neutral-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Real-Time Cost & Margin Preview Panel */}
                <div className="bg-gradient-to-r from-orange-50/70 via-neutral-50 to-amber-50/70 dark:from-neutral-800/60 dark:to-neutral-800/40 p-4 rounded-xl border border-orange-200 dark:border-neutral-700">
                  <div className="flex items-center gap-2 mb-3">
                    <Sparkles className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                      Live Recipe Costing & Margin Preview
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
                    <div className="bg-white dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="text-[10px] text-neutral-500 uppercase block">
                        Total Batch Cost
                      </span>
                      <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {formatInrFromPaise(computedDraftFinancials.totalCostPaise)}
                      </span>
                    </div>

                    <div className="bg-white dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="text-[10px] text-neutral-500 uppercase block">
                        Cost / Serving
                      </span>
                      <span className="text-sm font-bold text-orange-600 dark:text-orange-400">
                        {formatInrFromPaise(computedDraftFinancials.costPerServingPaise)}
                      </span>
                    </div>

                    <div className="bg-white dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="text-[10px] text-neutral-500 uppercase block">
                        Menu Price
                      </span>
                      <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                        {computedDraftFinancials.sellingPricePaise > 0
                          ? formatInrFromPaise(computedDraftFinancials.sellingPricePaise)
                          : '—'}
                      </span>
                    </div>

                    <div className="bg-white dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="text-[10px] text-neutral-500 uppercase block">
                        Food Cost %
                      </span>
                      <span
                        className={`text-sm font-black ${
                          computedDraftFinancials.foodCostPercentage <= 30
                            ? 'text-emerald-600'
                            : computedDraftFinancials.foodCostPercentage <= 35
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {computedDraftFinancials.foodCostPercentage}%
                      </span>
                    </div>

                    <div className="bg-white dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="text-[10px] text-neutral-500 uppercase block">
                        Gross Margin %
                      </span>
                      <span
                        className={`text-sm font-black ${
                          computedDraftFinancials.grossMarginPercentage >= 65
                            ? 'text-emerald-600'
                            : 'text-amber-600'
                        }`}
                      >
                        {computedDraftFinancials.grossMarginPercentage}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Edit Reason field (if updating existing recipe) */}
                {recipeForm.id && (
                  <div>
                    <Label className="text-xs font-semibold">
                      Revision Reason (Version Archiving)
                    </Label>
                    <Input
                      placeholder="e.g. Adjusted paneer quantity from 220g to 200g after kitchen audit"
                      value={recipeForm.changeReason || ''}
                      onChange={(e) =>
                        setRecipeForm({ ...recipeForm, changeReason: e.target.value })
                      }
                      className="mt-1 h-9 text-xs"
                    />
                  </div>
                )}

                {/* Kitchen Instructions */}
                <div>
                  <Label className="text-xs font-semibold">
                    Preparation Instructions & Chef Notes
                  </Label>
                  <textarea
                    rows={2}
                    placeholder="Instructions for prep line, cooking duration, heat levels..."
                    value={recipeForm.prepInstructions}
                    onChange={(e) =>
                      setRecipeForm({ ...recipeForm, prepInstructions: e.target.value })
                    }
                    className="mt-1 w-full rounded-md border border-neutral-300 dark:border-neutral-700 bg-transparent p-2 text-xs focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>

                {/* Modal Footer */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRecipeModalOpen(false)}
                    disabled={savingRecipe}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={savingRecipe}
                    className="bg-orange-600 hover:bg-orange-700 text-white min-w-32"
                  >
                    {savingRecipe ? 'Saving...' : recipeForm.id ? 'Save Revision' : 'Create Recipe'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 2: VERSION HISTORY MODAL                                            */}
        {/* ========================================================================= */}
        {historyModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-2xl w-full border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
              <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <History className="h-5 w-5 text-orange-600" />
                  <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                    Recipe History: {historyRecipeName}
                  </h3>
                </div>
                <button
                  onClick={() => setHistoryModalOpen(false)}
                  className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4">
                {loadingHistory ? (
                  <div className="py-12 text-center text-sm text-neutral-500">
                    Loading version audit logs...
                  </div>
                ) : selectedRecipeHistory.length === 0 ? (
                  <div className="py-8 text-center text-sm text-neutral-500">
                    No previous revisions archived yet.
                  </div>
                ) : (
                  selectedRecipeHistory.map((h) => (
                    <div
                      key={h.id}
                      className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/30 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-bold">
                            Version {h.version}
                          </Badge>
                          <span className="text-xs text-neutral-400">
                            {new Date(h.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                          Cost: {formatInrFromPaise(h.costPerServingPaise)} / serving
                        </div>
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="font-medium text-neutral-900 dark:text-neutral-200">
                          {h.changedByName || 'Staff'}:
                        </span>{' '}
                        {h.reason || 'Recipe formulation update'}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 text-right">
                <Button variant="outline" size="sm" onClick={() => setHistoryModalOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODAL 3: REVERSE DEDUCTION MODAL                                          */}
        {/* ========================================================================= */}
        {reversalModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full border border-neutral-200 dark:border-neutral-800 shadow-2xl p-6">
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2 text-rose-600">
                <RotateCcw className="h-5 w-5" />
                Reverse Stock Deduction
              </h3>
              <p className="text-xs text-neutral-500 mt-1">
                Restores the exact deducted ingredient quantities back to your live outlet inventory
                with an audit trail.
              </p>

              <form onSubmit={handleReverseStock} className="mt-4 space-y-4">
                <div>
                  <Label className="text-xs font-semibold">
                    Reason for Cancellation / Reversal *
                  </Label>
                  <Input
                    required
                    placeholder="e.g. Order cancelled by customer before kitchen prep"
                    value={reversalReason}
                    onChange={(e) => setReversalReason(e.target.value)}
                    className="mt-1 h-9 text-xs"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReversalModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="destructive" size="sm">
                    Confirm Reversal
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
