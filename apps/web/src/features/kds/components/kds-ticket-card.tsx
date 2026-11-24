import * as React from 'react';
import { Clock, Check, AlertTriangle, Flame } from 'lucide-react';
import { Badge, Button, cn } from '@autonex/ui';
import { KdsTicket } from '../types/kds.types';
import { KitchenStatus, OrderChannel, getChannelBadgeStyle } from '@autonex/shared';

export interface KdsTicketCardProps {
  ticket: KdsTicket;
  onBumpTicket: (ticketId: string) => void;
  onBumpItem: (ticketId: string, itemId: string) => void;
  className?: string;
}

export function KdsTicketCard({ ticket, onBumpTicket, onBumpItem, className }: KdsTicketCardProps) {
  // Aging calculation: Green (<10m), Amber (10-20m), Red flashing (>20m)
  const agingLevel =
    ticket.elapsedMinutes >= 20 ? 'CRITICAL' : ticket.elapsedMinutes >= 10 ? 'WARNING' : 'NORMAL';

  const cardBorderClass = {
    NORMAL: 'border-emerald-500/60 bg-card',
    WARNING: 'border-amber-500 bg-amber-50/20 dark:bg-amber-950/20',
    CRITICAL: 'border-rose-600 bg-rose-50/30 dark:bg-rose-950/30 animate-kds-expedite',
  }[agingLevel];

  const timerColorClass = {
    NORMAL: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10',
    WARNING: 'text-amber-800 dark:text-amber-300 bg-amber-500/20 font-black',
    CRITICAL: 'text-rose-700 dark:text-rose-300 bg-rose-500/20 font-black animate-pulse',
  }[agingLevel];

  return (
    <div
      className={cn(
        'flex flex-col justify-between rounded-2xl border-2 p-3.5 shadow-md min-h-[260px] select-none transition-all duration-150',
        cardBorderClass,
        className,
      )}
    >
      {/* Ticket Top Bar */}
      <div>
        <div className="flex items-start justify-between border-b border-border/60 pb-2 mb-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-black text-foreground tracking-tight">
                {ticket.kotNumber}
              </span>
              <Badge variant="outline" className="font-extrabold text-[11px] uppercase">
                {ticket.orderType.replace('_', ' ')}
              </Badge>
              {ticket.channel && ticket.channel !== OrderChannel.POS && (
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-md text-[10px] font-black uppercase border tracking-wider',
                    getChannelBadgeStyle(ticket.channel).badgeBg,
                    getChannelBadgeStyle(ticket.channel).borderColor,
                  )}
                >
                  {getChannelBadgeStyle(ticket.channel).label}
                </span>
              )}
              {ticket.isExpedited && (
                <Badge variant="destructive" className="font-black text-[10px] uppercase">
                  <Flame className="h-3 w-3 mr-0.5 fill-current" />
                  RUSH
                </Badge>
              )}
            </div>
            <div className="text-sm font-bold text-foreground mt-0.5">
              {ticket.tableNumber
                ? `Table ${ticket.tableNumber}`
                : (ticket.formattedToken ?? 'Counter')}
            </div>
          </div>

          {/* Elapsed Prep Timer */}
          <div
            className={cn(
              'flex items-center gap-1 px-2.5 py-1 rounded-xl text-sm font-black tabular-nums',
              timerColorClass,
            )}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span>{ticket.elapsedMinutes}m</span>
          </div>
        </div>

        {/* Item Rows */}
        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {ticket.items.map((item) => {
            const isReady =
              item.status === KitchenStatus.READY || item.status === KitchenStatus.SERVED;
            return (
              <div
                key={item.id}
                className={cn(
                  'flex items-start justify-between gap-2 p-2 rounded-xl transition-colors',
                  isReady
                    ? 'bg-muted/40 opacity-50 line-through'
                    : 'bg-background/80 border border-border/40 hover:border-primary/40',
                )}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-primary font-black text-sm tabular-nums shrink-0">
                      {item.quantity}
                    </span>
                    <span className="text-sm font-extrabold text-foreground truncate">
                      {item.name}
                    </span>
                  </div>
                  {item.cookingInstructions && (
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md mt-1 inline-flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      {item.cookingInstructions}
                    </div>
                  )}
                </div>

                {!isReady && (
                  <button
                    type="button"
                    onClick={() => onBumpItem(ticket.id, item.id)}
                    className="p-1.5 rounded-lg border border-border bg-card hover:bg-emerald-500 hover:text-white transition-colors shrink-0"
                    title="Mark item ready"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Ticket Footer Bump Button */}
      <div className="pt-3 border-t border-border/50 mt-2">
        <Button
          type="button"
          onClick={() => onBumpTicket(ticket.id)}
          className="w-full h-12 font-black text-sm bg-emerald-600 hover:bg-emerald-700 text-white shadow-md active:scale-[0.99]"
        >
          <Check className="h-5 w-5 mr-1.5" />
          Bump Ticket (Ready)
        </Button>
      </div>
    </div>
  );
}
