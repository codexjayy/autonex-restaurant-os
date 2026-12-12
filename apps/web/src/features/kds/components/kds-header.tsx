import * as React from 'react';
import Link from 'next/link';
import {
  Volume2,
  VolumeX,
  History,
  Sun,
  Moon,
  Contrast,
  BellRing,
  UtensilsCrossed,
  HelpCircle,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Eye,
} from 'lucide-react';
import { Button, cn } from '@autonex/ui';

export interface KdsHeaderProps {
  selectedStation: string;
  onSelectStation: (station: string) => void;
  activeCount: number;
  servedCount?: number;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onTestChime?: () => void;
  onOpenRecall: () => void;
  canManageStock?: boolean;
  wakeLockSupported?: boolean;
  wakeLockActive?: boolean;
  onToggleWakeLock?: () => void;
  themeMode: 'dark' | 'light' | 'high-contrast';
  onCycleTheme: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  showGuide?: boolean;
  onToggleGuide?: () => void;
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
  servedCount = 0,
  audioEnabled,
  onToggleAudio,
  onTestChime,
  onOpenRecall,
  canManageStock = true,
  wakeLockSupported = false,
  wakeLockActive = false,
  onToggleWakeLock,
  themeMode,
  onCycleTheme,
  isFullscreen = false,
  onToggleFullscreen,
  showGuide = false,
  onToggleGuide,
  className,
}: KdsHeaderProps) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const themeLabel =
    themeMode === 'high-contrast'
      ? 'High Contrast'
      : themeMode === 'dark'
        ? 'Dark Mode'
        : 'Light Mode';

  return (
    <header
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 shadow-sm select-none shrink-0',
        className,
      )}
    >
      {/* Kitchen Station Selector */}
      <div
        role="tablist"
        aria-label="Kitchen stations"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto md:flex-wrap md:overflow-visible"
      >
        {STATIONS.map((st) => {
          const isSelected = selectedStation === st.id;
          return (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`kds-station-${st.id.toLowerCase()}`}
              onClick={() => onSelectStation(st.id)}
              className={cn(
                'min-h-[40px] shrink-0 rounded-xl border px-3.5 py-2 text-xs font-bold tracking-tight transition-all md:text-sm',
                isSelected
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : 'border-border bg-background text-muted-foreground hover:border-foreground/20 hover:text-foreground',
              )}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      {/* Primary Kitchen Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          data-testid="kds-active-count-badge"
          className="inline-flex min-h-[38px] items-center rounded-lg border border-border bg-muted/60 px-3 text-xs font-bold text-foreground tabular-nums"
        >
          {activeCount} Open {activeCount === 1 ? 'Ticket' : 'Tickets'}
        </span>

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="kds-sound-toggle"
          onClick={onToggleAudio}
          className={cn(
            'min-h-[38px] gap-1.5 px-3 text-xs font-bold',
            audioEnabled
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300',
          )}
          title={audioEnabled ? 'New order sound alert is ON' : 'New order sound alert is MUTED'}
        >
          {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          <span>{audioEnabled ? 'Sound On' : 'Muted'}</span>
        </Button>

        {wakeLockSupported && onToggleWakeLock && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="kds-wakelock-toggle"
            onClick={onToggleWakeLock}
            className={cn(
              'min-h-[38px] gap-1.5 px-3 text-xs font-bold',
              wakeLockActive && 'border-primary/40 bg-primary/10 text-primary',
            )}
            title="Keep kitchen display screen awake"
          >
            <Eye className="h-4 w-4" />
            <span className="hidden sm:inline">{wakeLockActive ? 'Awake On' : 'Keep Awake'}</span>
          </Button>
        )}

        {canManageStock && (
          <Link
            href="/dashboard/menu"
            data-testid="kds-stock-link"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-bold text-foreground transition-colors hover:bg-muted"
            title="Mark dishes Available or Out of Stock"
          >
            <UtensilsCrossed className="h-3.5 w-3.5 text-primary" />
            <span>Stock</span>
          </Link>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="kds-recall-btn"
          onClick={onOpenRecall}
          className="min-h-[38px] gap-1.5 px-3 text-xs font-bold"
          title="View recently served tickets and reprint KOTs"
        >
          <History className="h-4 w-4" />
          <span>Recall{servedCount > 0 ? ` (${servedCount})` : ''}</span>
        </Button>

        {/* Secondary Display & Helper Menu */}
        <div className="relative" ref={menuRef}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="kds-display-menu-btn"
            onClick={() => setMenuOpen((o) => !o)}
            className="min-h-[38px] gap-1.5 px-3 text-xs font-bold"
            title="Display options and kitchen guide"
          >
            <MoreHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Display</span>
          </Button>

          {menuOpen && (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-xl border border-border bg-card p-1.5 shadow-lg">
              {onTestChime && (
                <button
                  type="button"
                  onClick={() => {
                    onTestChime();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <BellRing className="h-4 w-4 text-primary" />
                  <span>Test New-Order Sound</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onCycleTheme();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted"
              >
                <span className="inline-flex items-center gap-2">
                  {themeMode === 'high-contrast' ? (
                    <Contrast className="h-4 w-4 text-amber-500" />
                  ) : themeMode === 'dark' ? (
                    <Moon className="h-4 w-4 text-sky-500" />
                  ) : (
                    <Sun className="h-4 w-4 text-amber-500" />
                  )}
                  <span>Theme</span>
                </span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                  {themeLabel}
                </span>
              </button>

              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleFullscreen();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4 text-slate-500" />
                  ) : (
                    <Maximize2 className="h-4 w-4 text-slate-500" />
                  )}
                  <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Kitchen Mode'}</span>
                </button>
              )}

              {onToggleGuide && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleGuide();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <HelpCircle className="h-4 w-4 text-primary" />
                  <span>{showGuide ? 'Hide Kitchen Guide' : 'Show Kitchen Guide'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
