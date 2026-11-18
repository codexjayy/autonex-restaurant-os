import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AutoNex Restaurant OS',
  description: 'Build • Order • Serve • Manage — Multi-tenant QR ordering and kitchen management',
  manifest: '/manifest.json',
};

export const viewport = {
  themeColor: '#16a34a',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

