import * as React from 'react';
import { cn } from '@autonex/ui';

export interface PosCategory {
  id: string;
  name: string;
  icon?: string;
  itemCount?: number;
}

export interface CategoryRailProps {
  categories: PosCategory[];
  selectedCategoryId?: string;
  onSelectCategory: (categoryId?: string) => void;
  className?: string;
}

export function CategoryRail({
  categories,
  selectedCategoryId,
  onSelectCategory,
  className,
}: CategoryRailProps) {
  return (
    <aside
      className={cn(
        'flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto p-2 bg-card border-r border-border shrink-0 select-none no-scrollbar md:w-44 lg:w-48',
        className,
      )}
      aria-label="Menu Categories"
    >
      <button
        type="button"
        onClick={() => onSelectCategory(undefined)}
        className={cn(
          'flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl text-left text-sm font-bold transition-all min-h-[44px] shrink-0 md:w-full',
          !selectedCategoryId
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        <span>All Items</span>
      </button>

      {categories.map((cat) => {
        const isSelected = selectedCategoryId === cat.id;
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.id)}
            className={cn(
              'flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl text-left text-sm font-bold transition-all min-h-[44px] shrink-0 md:w-full',
              isSelected
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="truncate">{cat.name}</span>
            {cat.itemCount !== undefined && (
              <span
                className={cn(
                  'text-xs rounded-full px-2 py-0.5 tabular-nums font-semibold shrink-0',
                  isSelected
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-muted-foreground/15 text-muted-foreground',
                )}
              >
                {cat.itemCount}
              </span>
            )}
          </button>
        );
      })}
    </aside>
  );
}
