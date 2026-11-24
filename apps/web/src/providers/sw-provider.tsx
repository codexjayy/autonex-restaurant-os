'use client';

import * as React from 'react';

export function ServiceWorkerProvider({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      process.env.NODE_ENV === 'production'
    ) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/sw.js')
          .then((registration) => {
            console.log(
              '[ORDINO] ServiceWorker registration successful with scope:',
              registration.scope,
            );
          })
          .catch((err) => {
            console.warn('[ORDINO] ServiceWorker registration failed:', err);
          });
      });
    }
  }, []);

  return <>{children}</>;
}
