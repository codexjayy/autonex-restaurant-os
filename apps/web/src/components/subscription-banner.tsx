'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlertTriangle, Clock, Lock, ShieldAlert, Sparkles } from 'lucide-react';
import {
  apiRequest,
  getStoredSession,
  subscribeWorkspaceSync,
  SubscriptionSummaryDto,
  TenantStatus,
} from '@/lib/api-client';

interface OwnerSubscriptionState {
  tenant: {
    id: string;
    name: string;
    status: TenantStatus;
    pendingSuspensionAfterService: boolean;
    suspensionReason: string | null;
  };
  subscription: SubscriptionSummaryDto | null;
}

export function SubscriptionBanner() {
  const [state, setState] = useState<OwnerSubscriptionState | null>(null);

  useEffect(() => {
    let active = true;
    const fetchState = () => {
      const session = getStoredSession('tenant');
      const role = session?.user?.role;
      // Only show subscription/renewal notices to Owners; keep Cashier, Waiter, Kitchen, and Manager screens focused on operations
      if (role !== 'OWNER') return;

      apiRequest<OwnerSubscriptionState>('/subscriptions/current?summaryOnly=true')
        .then((res) => {
          if (active) setState(res);
        })
        .catch(() => {
          // Gracefully ignore transient subscription fetch failures
        });
    };
    fetchState();
    const unsub = subscribeWorkspaceSync(fetchState);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  if (!state?.subscription) return null;

  const { tenant, subscription } = state;
  const ev = subscription.evaluation;

  if (tenant.pendingSuspensionAfterService) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-200">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <span className="font-semibold">Account suspension scheduled after live service:</span>{' '}
            New tables &amp; orders are paused. Finish active KDS tickets, settle open bills, and
            export today&apos;s summary.
          </div>
        </div>
        <Link
          href="/dashboard/plan"
          className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-800"
        >
          Export / Contact Support
        </Link>
      </div>
    );
  }

  if (ev.isReadOnlyLocked || tenant.status === TenantStatus.LOCKED) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-200">
        <div className="flex items-center gap-2.5">
          <Lock className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <span className="font-semibold">Read-only mode ({subscription.plan.name}):</span>{' '}
            Subscription expired. Open tables can still finish KDS &amp; settle bills; renew your
            plan to resume new QR &amp; staff orders.
          </div>
        </div>
        <Link
          href="/dashboard/plan"
          className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-800"
        >
          Manage Plan &amp; Export
        </Link>
      </div>
    );
  }

  if (ev.inGracePeriod) {
    return (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/90 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <span className="font-semibold">
              Grace Period ({ev.graceDaysRemaining} day{ev.graceDaysRemaining === 1 ? '' : 's'}{' '}
              left):
            </span>{' '}
            {subscription.plan.name} plan ended — renew to avoid read-only lock.
          </span>
        </div>
        <Link
          href="/dashboard/plan"
          className="rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-amber-800"
        >
          Plan &amp; Support
        </Link>
      </div>
    );
  }

  if (subscription.status === 'TRIAL' && ev.daysRemaining <= 14) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900 dark:border-sky-800/80 dark:bg-sky-950/50 dark:text-sky-200">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>
            <span className="font-semibold">Free Trial ({subscription.plan.name}):</span>{' '}
            {ev.daysRemaining} day{ev.daysRemaining === 1 ? '' : 's'} remaining.
          </span>
        </div>
        <Link
          href="/dashboard/plan"
          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300"
        >
          <Sparkles className="h-3.5 w-3.5" /> Plan &amp; Support
        </Link>
      </div>
    );
  }

  return null;
}
