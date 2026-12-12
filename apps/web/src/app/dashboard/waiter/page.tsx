'use client';

import { Suspense } from 'react';
import { WaiterOrderingWorkspace } from '@/components/waiter-ordering-workspace';

export default function WaiterStationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading waiter station...
        </div>
      }
    >
      <WaiterOrderingWorkspace />
    </Suspense>
  );
}
