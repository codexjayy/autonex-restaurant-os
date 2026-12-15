import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@autonex/ui';
import { ServiceWorkerProvider } from '../providers/sw-provider';

export const metadata: Metadata = {
  title: 'ORDINO — Powered by AutoNex Technologies',
  description:
    'The Complete Restaurant Operating Platform. Every Order. Every Operation. One Platform.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/branding/ordino-favicon.webp', sizes: '256x256', type: 'image/webp' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    shortcut: '/branding/ordino-favicon.webp',
    apple: [{ url: '/branding/ordino-app-icon-light.webp', sizes: '235x235', type: 'image/webp' }],
  },
};

export const viewport = {
  themeColor: '#e95509',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <ServiceWorkerProvider>
          <ToastProvider>{children}</ToastProvider>
        </ServiceWorkerProvider>
      </body>
    </html>
  );
}
