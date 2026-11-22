import * as React from 'react';
import { Search, X } from 'lucide-react';
import { SegmentedControl, Kbd, cn } from '@autonex/ui';
import { ItemTile, PosMenuItem } from './item-tile';

export interface ItemGridProps {
  items: PosMenuItem[];
  searchQuery: string;
  onSearchChange: (query: string) => void;
  dietaryFilter: 'ALL' | 'VEG' | 'NON_VEG' | 'EGG';
  onDietaryFilterChange: (filter: 'ALL' | 'VEG' | 'NON_VEG' | 'EGG') => void;
  onSelectItem: (item: PosMenuItem) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export function ItemGrid({
  items,
  searchQuery,
  onSearchChange,
  dietaryFilter,
  onDietaryFilterChange,
  onSelectItem,
  searchInputRef,
  className,
}: ItemGridProps) {
  const filteredItems = React.useMemo(() => {
    return items.filter((item) => {
      if (dietaryFilter !== 'ALL' && item.dietaryType !== dietaryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesCat = item.categoryName?.toLowerCase().includes(q);
        if (!matchesName && !matchesCat) return false;
      }
      return true;
    });
  }, [items, dietaryFilter, searchQuery]);

  return (
    <div
      className={cn('flex flex-col h-full overflow-hidden bg-background/60 p-3 flex-1', className)}
    >
      {/* Top Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-2 mb-3">
        {/* Search Input */}
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search dish or category... (Press F2)"
            className="w-full h-11 pl-9 pr-14 rounded-xl border border-border bg-card text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
          />
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="p-1 rounded text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <Kbd>F2</Kbd>
            )}
          </div>
        </div>

        {/* Dietary Switcher */}
        <SegmentedControl
          size="sm"
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'VEG', label: 'Veg' },
            { value: 'NON_VEG', label: 'Non-Veg' },
            { value: 'EGG', label: 'Egg' },
          ]}
          value={dietaryFilter}
          onChange={onDietaryFilterChange}
          className="shrink-0"
        />
      </div>

      {/* Grid of Dishes */}
      <div className="flex-1 overflow-y-auto pr-1">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-center p-6 text-muted-foreground">
            <p className="text-base font-semibold">No menu items found</p>
            <p className="text-xs mt-1">Try adjusting your search query or dietary filter</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
            {filteredItems.map((item) => (
              <ItemTile key={item.id} item={item} onSelect={onSelectItem} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
