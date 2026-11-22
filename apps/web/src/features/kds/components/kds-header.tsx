import * as React from 'react';
import { Volume2, VolumeX, History, Sun, Moon, Contrast, BellRing } from 'lucide-react';
import { Button, Badge, cn } from '@autonex/ui';

export interface KdsHeaderProps {
  selectedStation: string;
  onSelectStation: (station: string) => void;
  activeCount: number;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onTestChime?: () => void;
  onOpenRecall: () => void;
  themeMode: 'dark' | 'light' | 'high-contrast';
  onCycleTheme: () => void;
  className?: string;
}

const STATIONS: { id: string; label: string }[] = [
  { id: 'ALL', label: 'All Stations' },
  { id: 'MAIN_KITCHEN', label: 'Main Kitchen' },
  { id: 'BAR', label: 'Bar' },
  { id: 'TANDOOR', label: 'Tandoor' },
  { id: 'DESSERT', label: 'Dessert' },
  { id: 'PIZZA_STATION', label: 'Pizza' },
];

export function KdsHeader({
  selectedStation,
  onSelectStation,
  activeCount,
  audioEnabled,
  onToggleAudio,
  onTestChime,
  onOpenRecall,
  themeMode,
  onCycleTheme,
  className,
}: KdsHeaderProps) {
  return (
    <header
      className={cn(
        'flex items-center justify-between px-4 py-2.5 bg-card border-b border-border shadow-xs select-none shrink-0',
        className,
      )}
    >
      {/* Station Selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {STATIONS.map((st) => {
          const isSelected = selectedStation === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onSelectStation(st.id)}
              className={cn(
                'px-3.5 py-2 rounded-xl text-xs md:text-sm font-extrabold tracking-tight transition-all min-h-[40px]',
                isSelected
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      {/* Control Buttons */}
      <div className="flex items-center gap-2">
        <Badge variant="outline" className="text-xs font-black tabular-nums py-1">
          {activeCount} Active Tickets
        </Badge>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onToggleAudio}
          className="h-9 px-2.5"
          title={audioEnabled ? 'Audio Alerts Enabled' : 'Audio Alerts Muted'}
        >
          {audioEnabled ? (
            <Volume2 className="h-4 w-4 text-emerald-500" />
          ) : (
            <VolumeX className="h-4 w-4 text-rose-500" />
          )}
        </Button>

        {onTestChime && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onTestChime}
            className="h-9 px-2"
            title="Test audio chime"
          >
            <BellRing className="h-4 w-4 text-primary" />
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCycleTheme}
          className="h-9 px-2.5"
          title={`Theme: ${themeMode} (Click to toggle)`}
        >
          {themeMode === 'high-contrast' ? (
            <Contrast className="h-4 w-4 text-amber-500" />
          ) : themeMode === 'dark' ? (
            <Moon className="h-4 w-4 text-sky-400" />
          ) : (
            <Sun className="h-4 w-4 text-amber-500" />
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenRecall}
          className="h-9 font-bold text-xs"
        >
          <History className="h-4 w-4 mr-1.5" />
          Recall
        </Button>
      </div>
    </header>
  );
}
