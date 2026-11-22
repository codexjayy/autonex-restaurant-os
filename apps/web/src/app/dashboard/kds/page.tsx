'use client';

import * as React from 'react';
import { Maximize2, Minimize2, UtensilsCrossed } from 'lucide-react';
import { Button, useToast } from '@autonex/ui';
import { KdsHeader, KdsTicketCard, KdsTicket, useKdsAudio } from '../../../features/kds';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@autonex/ui';
import { KitchenStatus, OrderType } from '@autonex/shared';

export default function KdsBoardPage() {
  const [selectedStation, setSelectedStation] = React.useState('ALL');
  const [themeMode, setThemeMode] = React.useState<'dark' | 'light' | 'high-contrast'>('dark');
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [isRecallOpen, setIsRecallOpen] = React.useState(false);
  const { toast } = useToast();
  const { audioEnabled, toggleAudio, playChime } = useKdsAudio(true);

  // Active tickets state
  const [tickets, setTickets] = React.useState<KdsTicket[]>([
    {
      id: 'kot_101',
      kotNumber: 'KOT #101',
      orderType: OrderType.DINE_IN,
      tableNumber: 'T-04',
      status: KitchenStatus.PREPARING,
      isExpedited: true,
      createdAt: new Date(Date.now() - 22 * 60000).toISOString(),
      elapsedMinutes: 22,
      items: [
        {
          id: 'item_1',
          name: 'Paneer Butter Masala',
          quantity: 2,
          dietaryType: 'VEG',
          status: KitchenStatus.PREPARING,
          cookingInstructions: 'Less Spicy / Jain Preparation',
        },
        {
          id: 'item_2',
          name: 'Butter Naan',
          quantity: 4,
          dietaryType: 'VEG',
          status: KitchenStatus.PREPARING,
        },
      ],
    },
    {
      id: 'kot_102',
      kotNumber: 'KOT #102',
      orderType: OrderType.TAKEAWAY,
      tokenNumber: 42,
      formattedToken: '#042',
      status: KitchenStatus.PREPARING,
      createdAt: new Date(Date.now() - 12 * 60000).toISOString(),
      elapsedMinutes: 12,
      items: [
        {
          id: 'item_3',
          name: 'Chicken Biryani',
          quantity: 1,
          dietaryType: 'NON_VEG',
          status: KitchenStatus.PREPARING,
          cookingInstructions: 'Serve with Extra Salan & Raita',
        },
      ],
    },
    {
      id: 'kot_103',
      kotNumber: 'KOT #103',
      orderType: OrderType.DINE_IN,
      tableNumber: 'AC-02',
      status: KitchenStatus.PREPARING,
      createdAt: new Date(Date.now() - 4 * 60000).toISOString(),
      elapsedMinutes: 4,
      items: [
        {
          id: 'item_4',
          name: 'Dal Makhani',
          quantity: 1,
          dietaryType: 'VEG',
          status: KitchenStatus.PREPARING,
        },
        {
          id: 'item_5',
          name: 'Tandoori Roti',
          quantity: 3,
          dietaryType: 'VEG',
          status: KitchenStatus.PREPARING,
          cookingInstructions: 'Crispy',
        },
      ],
    },
  ]);

  // Recently bumped tickets
  const [bumpedTickets, setBumpedTickets] = React.useState<KdsTicket[]>([]);

  // Apply dark / high-contrast theme to body
  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'high-contrast');
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else if (themeMode === 'high-contrast') {
      root.classList.add('dark', 'high-contrast');
    }
  }, [themeMode]);

  const handleCycleTheme = () => {
    setThemeMode((prev) => {
      if (prev === 'dark') return 'high-contrast';
      if (prev === 'high-contrast') return 'light';
      return 'dark';
    });
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleBumpTicket = (ticketId: string) => {
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) return;

    setTickets((prev) => prev.filter((t) => t.id !== ticketId));
    setBumpedTickets((prev) => [ticket, ...prev.slice(0, 9)]);
    toast.success(`${ticket.kotNumber} bumped — marked READY!`);
  };

  const handleBumpItem = (ticketId: string, itemId: string) => {
    setTickets((prev) =>
      prev.map((t) => {
        if (t.id !== ticketId) return t;
        return {
          ...t,
          items: t.items.map((it) =>
            it.id === itemId ? { ...it, status: KitchenStatus.READY } : it,
          ),
        };
      }),
    );
    toast.info('Item marked ready');
  };

  const handleRecallTicket = (ticket: KdsTicket) => {
    setBumpedTickets((prev) => prev.filter((t) => t.id !== ticket.id));
    setTickets((prev) => [ticket, ...prev]);
    setIsRecallOpen(false);
    toast.info(`${ticket.kotNumber} recalled to active board`);
  };

  const visibleTickets = React.useMemo(() => {
    if (selectedStation === 'ALL') return tickets;
    return tickets;
  }, [tickets, selectedStation]);

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-background select-none">
      {/* Top KDS Header */}
      <KdsHeader
        selectedStation={selectedStation}
        onSelectStation={setSelectedStation}
        activeCount={tickets.length}
        audioEnabled={audioEnabled}
        onToggleAudio={toggleAudio}
        onTestChime={() => {
          playChime();
          toast.info('Chime sound played');
        }}
        onOpenRecall={() => setIsRecallOpen(true)}
        themeMode={themeMode}
        onCycleTheme={handleCycleTheme}
      />

      {/* Main KDS Grid Canvas */}
      <main className="flex-1 overflow-y-auto p-4 bg-muted/20">
        {visibleTickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-8 text-muted-foreground">
            <UtensilsCrossed className="h-16 w-16 mb-4 opacity-40 text-primary" />
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              All Kitchen Orders Cleared!
            </h2>
            <p className="text-sm mt-1 max-w-sm">
              Waiting for new orders from dine-in QR menus, counter terminals and waiter tablets.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleTickets.map((ticket) => (
              <KdsTicketCard
                key={ticket.id}
                ticket={ticket}
                onBumpTicket={handleBumpTicket}
                onBumpItem={handleBumpItem}
              />
            ))}
          </div>
        )}
      </main>

      {/* Bottom Status & Fullscreen Toggle Bar */}
      <footer className="flex items-center justify-between px-4 py-2 bg-card border-t border-border text-xs text-muted-foreground shrink-0">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-bold text-foreground">KDS WebSocket Connected</span>
          <span>· High-contrast display optimized for 10-inch tablets</span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleToggleFullscreen}
          className="h-8 text-xs font-bold text-foreground"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="h-3.5 w-3.5 mr-1" /> Exit Fullscreen
            </>
          ) : (
            <>
              <Maximize2 className="h-3.5 w-3.5 mr-1" /> Fullscreen KDS
            </>
          )}
        </Button>
      </footer>

      {/* Recall Bumped Tickets Drawer */}
      <Sheet open={isRecallOpen} onOpenChange={setIsRecallOpen} side="right">
        <SheetHeader>
          <SheetTitle>Recently Bumped Tickets</SheetTitle>
        </SheetHeader>
        <SheetContent className="space-y-3">
          {bumpedTickets.length === 0 ? (
            <div className="text-sm text-muted-foreground text-center py-8">
              No tickets bumped in this session yet.
            </div>
          ) : (
            bumpedTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="flex items-center justify-between p-3 rounded-xl border border-border bg-card shadow-xs"
              >
                <div>
                  <div className="font-bold text-sm text-foreground">{ticket.kotNumber}</div>
                  <div className="text-xs text-muted-foreground">
                    {ticket.tableNumber ? `Table ${ticket.tableNumber}` : ticket.formattedToken} ·{' '}
                    {ticket.items.length} items
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleRecallTicket(ticket)}
                  className="h-8 text-xs font-bold text-primary border-primary/40 hover:bg-primary/10"
                >
                  Recall
                </Button>
              </div>
            ))
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
