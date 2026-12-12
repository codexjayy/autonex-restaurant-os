'use client';

import * as React from 'react';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Select,
  useToast,
} from '@autonex/ui';
import { Edit2, FolderPlus, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  CategoryDialog,
  MenuItemDialog,
  MenuItemTable,
  type CreateCategoryPayload,
  type CreateMenuItemPayload,
  type MenuCategoryItem,
  type MenuItemView,
  type UpdateCategoryPayload,
  type UpdateMenuItemPayload,
} from '@/features/menu';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import {
  ApiError,
  createMenuCategory,
  createMenuItem,
  deleteMenuCategory,
  deleteMenuItem,
  getFullMenu,
  getStoredSession,
  toggleMenuItemStock,
  toggleModifierOptionStock,
  updateMenuCategory,
  updateMenuItem,
  uploadMenuItemImage,
} from '@/lib/api-client';

export default function MenuEditorPage() {
  const { toast } = useToast();

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [currentRole, setCurrentRole] = React.useState('');

  const [categories, setCategories] = React.useState<MenuCategoryItem[]>([]);
  const [selectedCatId, setSelectedCatId] = React.useState<string>('ALL');
  const [dietaryFilter, setDietaryFilter] = React.useState<'ALL' | 'VEG' | 'NON_VEG' | 'EGG'>(
    'ALL',
  );
  const [searchQuery, setSearchQuery] = React.useState('');

  const [savingCategory, setSavingCategory] = React.useState(false);
  const [isCatDialogOpen, setIsCatDialogOpen] = React.useState(false);
  const [editingCategory, setEditingCategory] = React.useState<MenuCategoryItem | null>(null);

  const [savingDish, setSavingDish] = React.useState(false);
  const [isDishDialogOpen, setIsDishDialogOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<MenuItemView | null>(null);
  const [togglingItemId, setTogglingItemId] = React.useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<
    { type: 'category'; target: MenuCategoryItem } | { type: 'item'; target: MenuItemView } | null
  >(null);
  const [deletingTarget, setDeletingTarget] = React.useState(false);

  const canManageMenu = currentRole === 'OWNER' || currentRole === 'MANAGER';
  const canToggleStock = canManageMenu || currentRole === 'KITCHEN';

  const loadMenu = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    const session = getStoredSession('tenant');
    setCurrentRole(session?.user?.role ?? '');

    try {
      const data = await getFullMenu();
      setCategories(data.categories ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load outlet menu.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  useRealtimeSync({
    events: ['menu.updated'],
    onSync: () => {
      void loadMenu();
    },
    fallbackIntervalMs: 45_000,
  });

  const allItems = React.useMemo<MenuItemView[]>(() => {
    return categories.flatMap((cat) =>
      (cat.menuItems ?? []).map((it) => ({
        ...it,
        categoryName: cat.name,
      })),
    );
  }, [categories]);

  const visibleItems = React.useMemo(() => {
    return allItems.filter((it) => {
      if (selectedCatId !== 'ALL' && it.categoryId !== selectedCatId) return false;
      if (dietaryFilter !== 'ALL' && it.dietaryType !== dietaryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          it.name.toLowerCase().includes(q) ||
          it.categoryName.toLowerCase().includes(q) ||
          (it.description?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [allItems, selectedCatId, dietaryFilter, searchQuery]);

  const handleSaveCategory = async (
    payload: CreateCategoryPayload | UpdateCategoryPayload,
    categoryId?: string,
  ) => {
    setSavingCategory(true);
    setError(null);
    try {
      if (categoryId) {
        await updateMenuCategory(categoryId, payload as UpdateCategoryPayload);
        toast.success('Category updated.');
      } else {
        const created = await createMenuCategory(payload as CreateCategoryPayload);
        toast.success(`Category "${created.name}" created.`);
        setSelectedCatId(created.id);
      }
      await loadMenu();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save category.';
      setError(msg);
      throw new Error(msg);
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat: MenuCategoryItem) => {
    setError(null);
    try {
      await deleteMenuCategory(cat.id);
      if (selectedCatId === cat.id) setSelectedCatId('ALL');
      toast.success(`Category "${cat.name}" deleted.`);
      await loadMenu();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to delete category.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleSaveDish = async (
    payload: CreateMenuItemPayload | UpdateMenuItemPayload,
    itemId?: string,
  ) => {
    setSavingDish(true);
    setError(null);
    try {
      if (itemId) {
        await updateMenuItem(itemId, payload as UpdateMenuItemPayload);
        toast.success('Dish updated.');
      } else {
        await createMenuItem(payload as CreateMenuItemPayload);
        toast.success('New dish added to menu.');
      }
      await loadMenu();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save dish.';
      setError(msg);
      throw new Error(msg);
    } finally {
      setSavingDish(false);
    }
  };

  const handleToggleStock = async (item: MenuItemView) => {
    if (!canToggleStock) return;
    setError(null);
    setTogglingItemId(item.id);
    try {
      const nextStock = !item.inStock;
      await toggleMenuItemStock(item.id, nextStock);
      toast.info(`${item.name} marked as ${nextStock ? 'In Stock' : 'Out of Stock'}.`);
      await loadMenu();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update stock status.';
      setError(msg);
      toast.error(msg);
    } finally {
      setTogglingItemId(null);
    }
  };

  const handleToggleModifierStock = async (
    optionId: string,
    nextInStock: boolean,
    optionName: string,
  ) => {
    if (!canToggleStock) return;
    setError(null);
    try {
      await toggleModifierOptionStock(optionId, nextInStock);
      toast.info(`${optionName} marked as ${nextInStock ? 'In Stock' : 'Out of Stock'}.`);
      await loadMenu();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update variant stock.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleDeleteItem = async (item: MenuItemView) => {
    setError(null);
    try {
      const res = await deleteMenuItem(item.id);
      toast.success(
        res.archived
          ? `"${item.name}" archived because existing orders reference it.`
          : `"${item.name}" deleted from menu.`,
      );
      await loadMenu();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to delete menu item.';
      setError(msg);
      toast.error(msg);
    }
  };

  const selectedCategory = categories.find((c) => c.id === selectedCatId) ?? null;

  return (
    <DashboardShell
      title="Menu Manager"
      subtitle="Manage outlet categories, dishes, Veg/Non-Veg/Egg tags, Half/Full variants, live stock, and WebP photos."
      onOutletChanged={() => {
        setSelectedCatId('ALL');
        void loadMenu();
      }}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadMenu()}
            disabled={loading}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Refresh
          </Button>
          {canManageMenu && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="add-category-btn"
                onClick={() => {
                  setEditingCategory(null);
                  setIsCatDialogOpen(true);
                }}
              >
                <FolderPlus className="mr-1.5 h-3.5 w-3.5" />
                Add Category
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="add-dish-btn"
                disabled={categories.length === 0}
                onClick={() => {
                  setEditingItem(null);
                  setIsDishDialogOpen(true);
                }}
                className="font-bold"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Add Dish
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <Alert variant="destructive" data-testid="menu-error-alert">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{error}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void loadMenu()}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* Categories Strip & Selected Category Management */}
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="category-tab-ALL"
                  onClick={() => setSelectedCatId('ALL')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    selectedCatId === 'ALL'
                      ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                      : 'bg-card border-border text-foreground hover:bg-muted'
                  }`}
                >
                  All Categories ({allItems.length})
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    data-testid={`category-tab-${c.id}`}
                    onClick={() => setSelectedCatId(c.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all inline-flex items-center gap-1.5 ${
                      selectedCatId === c.id
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-card border-border text-foreground hover:bg-muted'
                    }`}
                  >
                    <span>{c.name}</span>
                    <span className="opacity-75">({c.menuItems?.length ?? 0})</span>
                    {!c.isActive && (
                      <Badge variant="secondary" className="text-[9px] px-1 py-0">
                        Hidden
                      </Badge>
                    )}
                  </button>
                ))}
              </div>

              {canManageMenu && selectedCategory && (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="edit-selected-category-btn"
                    onClick={() => {
                      setEditingCategory(selectedCategory);
                      setIsCatDialogOpen(true);
                    }}
                  >
                    <Edit2 className="mr-1 h-3.5 w-3.5" />
                    Edit Category
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="delete-selected-category-btn"
                    onClick={() => setPendingDelete({ type: 'category', target: selectedCategory })}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                    Delete Category
                  </Button>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <div className="w-full sm:w-44">
                <Select
                  aria-label="Filter by dietary type"
                  data-testid="dietary-filter-select"
                  value={dietaryFilter}
                  onChange={(e) =>
                    setDietaryFilter(e.target.value as 'ALL' | 'VEG' | 'NON_VEG' | 'EGG')
                  }
                >
                  <option value="ALL">All Dietary Types</option>
                  <option value="VEG">Veg Only</option>
                  <option value="NON_VEG">Non-Veg Only</option>
                  <option value="EGG">Egg Only</option>
                </Select>
              </div>

              <div className="relative flex-1 sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  data-testid="menu-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dishes or categories..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-border bg-background text-xs font-medium focus:ring-2 focus:ring-primary outline-none"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Loading, Onboarding Prompt, or Live Dish Table */}
        {loading ? (
          <div className="space-y-3" data-testid="menu-loading-skeleton">
            <div className="h-14 animate-pulse rounded-xl bg-secondary/50" />
            <div className="h-14 animate-pulse rounded-xl bg-secondary/40" />
            <div className="h-14 animate-pulse rounded-xl bg-secondary/30" />
          </div>
        ) : categories.length === 0 ? (
          <div
            data-testid="menu-no-categories-state"
            className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-3"
          >
            <p className="text-sm font-bold text-foreground">No menu categories created yet</p>
            <p className="text-xs text-muted-foreground">
              Create your first category (such as Starters or Main Course) before adding dishes.
            </p>
            {canManageMenu && (
              <Button
                type="button"
                data-testid="empty-create-category-btn"
                onClick={() => {
                  setEditingCategory(null);
                  setIsCatDialogOpen(true);
                }}
              >
                <FolderPlus className="mr-1.5 h-4 w-4" />
                Create First Category
              </Button>
            )}
          </div>
        ) : (
          <MenuItemTable
            items={visibleItems}
            canManageMenu={canManageMenu}
            canToggleStock={canToggleStock}
            togglingItemId={togglingItemId}
            onToggleStock={(item) => void handleToggleStock(item)}
            onToggleModifierStock={(optId, nextInStock, optName) =>
              void handleToggleModifierStock(optId, nextInStock, optName)
            }
            onEditItem={(item) => {
              setEditingItem(item);
              setIsDishDialogOpen(true);
            }}
            onDeleteItem={(item) => setPendingDelete({ type: 'item', target: item })}
          />
        )}
      </div>

      <CategoryDialog
        open={isCatDialogOpen}
        category={editingCategory}
        nextSortOrder={categories.length}
        saving={savingCategory}
        onClose={() => setIsCatDialogOpen(false)}
        onSave={handleSaveCategory}
      />

      <MenuItemDialog
        open={isDishDialogOpen}
        item={editingItem}
        categories={categories}
        defaultCategoryId={selectedCatId !== 'ALL' ? selectedCatId : categories[0]?.id}
        saving={savingDish}
        onClose={() => setIsDishDialogOpen(false)}
        onUploadImage={async (file) => {
          const res = await uploadMenuItemImage(file);
          return { imageUrl: res.imageUrl, sizeBytes: res.sizeBytes };
        }}
        onSave={handleSaveDish}
      />

      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingTarget) setPendingDelete(null);
        }}
      >
        <DialogContent
          onClose={() => {
            if (!deletingTarget) setPendingDelete(null);
          }}
          className="max-w-md"
        >
          <DialogHeader>
            <DialogTitle>
              {pendingDelete?.type === 'category' ? 'Delete Category?' : 'Remove Menu Dish?'}
            </DialogTitle>
            <DialogDescription>
              {pendingDelete?.type === 'category'
                ? `Are you sure you want to delete "${pendingDelete.target.name}"? This action only succeeds when the category has no active dishes.`
                : pendingDelete?.type === 'item'
                  ? `Are you sure you want to delete "${pendingDelete.target.name}"? Dishes referenced by past orders are safely archived instead of permanently removed.`
                  : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={deletingTarget}
              onClick={() => setPendingDelete(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              data-testid="confirm-menu-delete-btn"
              disabled={deletingTarget}
              onClick={async () => {
                if (!pendingDelete) return;
                setDeletingTarget(true);
                try {
                  if (pendingDelete.type === 'category') {
                    await handleDeleteCategory(pendingDelete.target);
                  } else {
                    await handleDeleteItem(pendingDelete.target);
                  }
                  setPendingDelete(null);
                } finally {
                  setDeletingTarget(false);
                }
              }}
            >
              {deletingTarget ? 'Removing...' : 'Confirm Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
