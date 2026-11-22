import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '../providers/query-provider';

export const metadata: Metadata = {
  title: 'ORDINO — Powered by AutoNex Technologies',
  description:
    'The Complete Restaurant Operating Platform. Every Order. Every Operation. One Platform.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/branding/ordino-favicon.png', sizes: '256x256', type: 'image/png' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    shortcut: '/branding/ordino-favicon.png',
    apple: [{ url: '/branding/ordino-app-icon-light.png', sizes: '235x235', type: 'image/png' }],
  },
};

export const viewport = {
  themeColor: '#e95509',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
