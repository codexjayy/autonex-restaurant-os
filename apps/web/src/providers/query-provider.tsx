'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@autonex/ui';
import { ServiceWorkerProvider } from './sw-provider';

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15 * 1000, // 15 seconds stale time for POS responsiveness
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ServiceWorkerProvider>
        <ToastProvider>{children}</ToastProvider>
      </ServiceWorkerProvider>
    </QueryClientProvider>
  );
}
