import * as React from 'react';
import { cn } from '@autonex/ui';
import { FloorSection } from '../types/floor.types';

export interface FloorSectionTabsProps {
  sections: FloorSection[];
  selectedSection: string;
  onSelectSection: (section: string) => void;
  className?: string;
}

export function FloorSectionTabs({
  sections,
  selectedSection,
  onSelectSection,
  className,
}: FloorSectionTabsProps) {
  const totalTables = sections.reduce((a, s) => a + s.tableCount, 0);
  const totalOccupied = sections.reduce((a, s) => a + s.occupiedCount, 0);

  return (
    <div
      className={cn(
        'flex items-center gap-2 overflow-x-auto py-1 no-scrollbar select-none',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onSelectSection('ALL')}
        className={cn(
          'flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all min-h-[44px] shrink-0',
          selectedSection === 'ALL'
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'bg-card border border-border text-foreground hover:bg-muted',
        )}
      >
        <span>All Tables</span>
        <span
          className={cn(
            'text-xs px-2 py-0.5 rounded-full tabular-nums font-semibold',
            selectedSection === 'ALL'
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {totalOccupied}/{totalTables}
        </span>
      </button>

      {sections.map((sec) => {
        const isSelected = selectedSection === sec.name;
        return (
          <button
            key={sec.id}
            type="button"
            onClick={() => onSelectSection(sec.name)}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all min-h-[44px] shrink-0',
              isSelected
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-card border border-border text-foreground hover:bg-muted',
            )}
          >
            <span>{sec.name}</span>
            <span
              className={cn(
                'text-xs px-2 py-0.5 rounded-full tabular-nums font-semibold',
                isSelected
                  ? 'bg-primary-foreground/20 text-primary-foreground'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              {sec.occupiedCount}/{sec.tableCount}
            </span>
          </button>
        );
      })}
    </div>
  );
}
