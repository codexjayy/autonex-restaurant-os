'use client';

import * as React from 'react';

export function ServiceWorkerProvider({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const isProduction = process.env.NODE_ENV === 'production';
    const isExplicitlyEnabled =
      typeof localStorage !== 'undefined' && localStorage.getItem('ordino_enable_sw') === 'true';

    // Register Service Worker in production, or when explicitly requested
    if (isProduction || isExplicitlyEnabled) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .then((registration) => {
            console.log(
              '[ORDINO] ServiceWorker active and registered with scope:',
              registration.scope,
            );

            // Register Background Sync if supported
            if ('sync' in registration) {
              (registration as any).sync
                .register('sync-outbox')
                .catch((err: any) => console.debug('[ORDINO] Background sync hook:', err?.message));
            }

            // Check for updates periodically
            setInterval(
              () => {
                registration.update().catch(() => {});
              },
              60 * 60 * 1000,
            );
          })
          .catch((err) => {
            console.warn('[ORDINO] ServiceWorker registration notice:', err?.message);
          });
      });

      // Forward background sync trigger to window listeners
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'TRIGGER_OUTBOX_SYNC') {
          window.dispatchEvent(new CustomEvent('ordino-trigger-sync'));
        }
      });
    }
  }, []);

  return <>{children}</>;
}
