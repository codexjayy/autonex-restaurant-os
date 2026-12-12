import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Observable, Subject } from 'rxjs';

export type PlatformRealtimeEventType =
  | 'restaurant.approved'
  | 'restaurant.rejected'
  | 'restaurant.suspended'
  | 'restaurant.reactivated'
  | 'outlet.created'
  | 'outlet.updated'
  | 'subscription.updated'
  | 'trial.updated'
  | 'menu.updated'
  | 'order.created'
  | 'order.updated'
  | 'session.updated'
  | 'session.closed'
  | 'payment.updated';

export interface PlatformRealtimeEvent {
  id: string;
  seq: number;
  type: PlatformRealtimeEventType;
  tenantId: string;
  outletId?: string | null;
  entityId?: string | null;
  tenantWide?: boolean;
  timestamp: string;
  payload: Record<string, unknown>;
}

const MAX_HISTORY_PER_TENANT = 150;

const SENSITIVE_PAYLOAD_KEYS = new Set([
  'password',
  'passwordHash',
  'pin',
  'pinHash',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'signature',
  'razorpaySignature',
  'apiKey',
]);

function sanitizePayload(raw?: Record<string, unknown>): Record<string, unknown> {
  if (!raw) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (SENSITIVE_PAYLOAD_KEYS.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

@Injectable()
export class RealtimeEventsService {
  private readonly stream$ = new Subject<PlatformRealtimeEvent>();
  private readonly tenantHistory = new Map<string, PlatformRealtimeEvent[]>();
  private globalSeq = 0;

  get events$(): Observable<PlatformRealtimeEvent> {
    return this.stream$.asObservable();
  }

  emit(input: {
    id?: string;
    type: PlatformRealtimeEventType;
    tenantId: string;
    outletId?: string | null;
    entityId?: string | null;
    tenantWide?: boolean;
    timestamp?: string;
    payload?: Record<string, unknown>;
  }): PlatformRealtimeEvent {
    this.globalSeq += 1;
    const event: PlatformRealtimeEvent = {
      id: input.id || randomUUID(),
      seq: this.globalSeq,
      type: input.type,
      tenantId: input.tenantId,
      outletId: input.outletId ?? null,
      entityId: input.entityId ?? null,
      tenantWide: input.tenantWide ?? !input.outletId,
      timestamp: input.timestamp ?? new Date().toISOString(),
      payload: sanitizePayload(input.payload),
    };

    if (event.tenantId) {
      let buf = this.tenantHistory.get(event.tenantId);
      if (!buf) {
        buf = [];
        this.tenantHistory.set(event.tenantId, buf);
      }
      buf.push(event);
      if (buf.length > MAX_HISTORY_PER_TENANT) {
        buf.splice(0, buf.length - MAX_HISTORY_PER_TENANT);
      }
    }

    this.stream$.next(event);
    return event;
  }

  /**
   * Returns committed events after `lastEventId` for the specified tenant/outlet
   * if `lastEventId` is still within the bounded in-memory replay window.
   * Returns `null` when the cursor has expired (signaling the client to resync snapshot).
   */
  getMissedEvents(
    tenantId: string,
    lastEventId: string,
    outletId?: string | null,
  ): PlatformRealtimeEvent[] | null {
    const buf = this.tenantHistory.get(tenantId);
    if (!buf || buf.length === 0) return null;
    const idx = buf.findIndex((e) => e.id === lastEventId);
    if (idx === -1) return null;
    return buf.slice(idx + 1).filter((event) => {
      if (!event.tenantWide && event.outletId && outletId && event.outletId !== outletId) {
        return false;
      }
      return true;
    });
  }

  emitToOutlet(
    outletId: string,
    type: string,
    payload: Record<string, unknown> = {},
    tenantId = '',
  ): PlatformRealtimeEvent {
    return this.emit({
      type: type as PlatformRealtimeEventType,
      tenantId,
      outletId,
      tenantWide: false,
      payload,
    });
  }
}
