'use client';

import * as React from 'react';
import { Plus, Search } from 'lucide-react';
import { Button, useToast } from '@autonex/ui';
import {
  MenuItemTable,
  MenuItemDialog,
  MenuItemData,
  MenuCategoryItem,
} from '../../../features/menu';
import { KitchenStation } from '@autonex/shared';

const INITIAL_CATEGORIES: MenuCategoryItem[] = [
  { id: 'cat_starters', name: 'Starters', sortOrder: 1 },
  { id: 'cat_mains', name: 'Main Course', sortOrder: 2 },
  { id: 'cat_breads', name: 'Breads & Rice', sortOrder: 3 },
  { id: 'cat_desserts', name: 'Desserts', sortOrder: 4 },
];

const INITIAL_ITEMS: MenuItemData[] = [
  {
    id: 'm_1',
    categoryId: 'cat_starters',
    categoryName: 'Starters',
    name: 'Paneer Tikka',
    description: 'Charcoal grilled cottage cheese with bell peppers',
    pricePaise: 29000,
    dietaryType: 'VEG',
    isAvailable: true,
    station: KitchenStation.MAIN_KITCHEN,
    gstRateBps: 500,
    taxMode: 'EXCLUSIVE',
  },
  {
    id: 'm_2',
    categoryId: 'cat_mains',
    categoryName: 'Main Course',
    name: 'Paneer Butter Masala',
    description: 'Creamy tomato gravy with soft paneer cubes',
    pricePaise: 34000,
    dietaryType: 'VEG',
    isAvailable: true,
    station: KitchenStation.MAIN_KITCHEN,
    gstRateBps: 500,
    taxMode: 'EXCLUSIVE',
  },
  {
    id: 'm_3',
    categoryId: 'cat_mains',
    categoryName: 'Main Course',
    name: 'Butter Chicken',
    description: 'Tandoori chicken pulled and cooked in silk makhani gravy',
    pricePaise: 42000,
    dietaryType: 'NON_VEG',
    isAvailable: true,
    station: KitchenStation.MAIN_KITCHEN,
    gstRateBps: 500,
    taxMode: 'EXCLUSIVE',
  },
  {
    id: 'm_4',
    categoryId: 'cat_breads',
    categoryName: 'Breads & Rice',
    name: 'Butter Naan',
    pricePaise: 6000,
    dietaryType: 'VEG',
    isAvailable: true,
    station: KitchenStation.MAIN_KITCHEN,
    gstRateBps: 500,
    taxMode: 'EXCLUSIVE',
  },
];

export default function MenuEditorPage() {
  const { toast } = useToast();
  const [categories] = React.useState<MenuCategoryItem[]>(INITIAL_CATEGORIES);
  const [items, setItems] = React.useState<MenuItemData[]>(INITIAL_ITEMS);
  const [selectedCatId, setSelectedCatId] = React.useState<string>('ALL');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<MenuItemData | null>(null);

  const handleToggleStock = (item: MenuItemData) => {
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, isAvailable: !i.isAvailable } : i)),
    );
    toast.info(`${item.name} marked as ${!item.isAvailable ? 'In Stock' : 'Out of Stock'}`);
  };

  const handleSaveItem = (data: Partial<MenuItemData>) => {
    if (data.id) {
      setItems((prev) =>
        prev.map((i) => (i.id === data.id ? ({ ...i, ...data } as MenuItemData) : i)),
      );
      toast.success('Dish updated');
    } else {
      const cat = categories.find((c) => c.id === data.categoryId);
      const newItem: MenuItemData = {
        id: 'm_' + Date.now(),
        categoryId: data.categoryId ?? categories[0]?.id ?? 'cat_general',
        categoryName: cat?.name ?? 'General',
        name: data.name ?? 'Untitled Dish',
        description: data.description,
        pricePaise: data.pricePaise ?? 25000,
        dietaryType: data.dietaryType ?? 'VEG',
        isAvailable: true,
        station: data.station ?? KitchenStation.MAIN_KITCHEN,
        gstRateBps: 500,
        taxMode: 'EXCLUSIVE',
      };
      setItems((prev) => [...prev, newItem]);
      toast.success('New dish added');
    }
  };

  const handleDeleteItem = (item: MenuItemData) => {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    toast.success(`${item.name} removed from menu`);
  };

  const visibleItems = React.useMemo(() => {
    return items.filter((it) => {
      if (selectedCatId !== 'ALL' && it.categoryId !== selectedCatId) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return it.name.toLowerCase().includes(q) || it.categoryName?.toLowerCase().includes(q);
      }
      return true;
    });
  }, [items, selectedCatId, searchQuery]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">Menu Manager</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure dishes, categories, dietary markers, live stock toggles and station routing
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            setEditingItem(null);
            setIsDialogOpen(true);
          }}
          className="h-10 text-xs font-bold shadow-sm bg-primary text-white"
        >
          <Plus className="h-4 w-4 mr-1.5" />
          Add Dish
        </Button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCatId('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              selectedCatId === 'ALL'
                ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                : 'bg-card border-border text-foreground hover:bg-muted'
            }`}
          >
            All Categories ({items.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCatId(c.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                selectedCatId === c.id
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-card border-border text-foreground hover:bg-muted'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="relative flex-1 w-full sm:max-w-xs ml-auto">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search dishes..."
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-border bg-card text-xs font-medium focus:ring-2 focus:ring-primary outline-none"
          />
        </div>
      </div>

      {/* Menu Item Table */}
      <div className="flex-1">
        <MenuItemTable
          items={visibleItems}
          onToggleStock={handleToggleStock}
          onEditItem={(item) => {
            setEditingItem(item);
            setIsDialogOpen(true);
          }}
          onDeleteItem={handleDeleteItem}
        />
      </div>

      {/* Item Modal */}
      <MenuItemDialog
        open={isDialogOpen}
        item={editingItem}
        categories={categories}
        onClose={() => setIsDialogOpen(false)}
        onSave={handleSaveItem}
      />
    </div>
  );
}
