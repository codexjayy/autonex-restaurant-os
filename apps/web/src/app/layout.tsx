import type { Metadata } from 'next';
import { Inter, JetBrains_Mono, Noto_Sans_Devanagari, Noto_Sans_Gujarati } from 'next/font/google';
import './globals.css';
import { ToastProvider } from '@autonex/ui';
import { ServiceWorkerProvider } from '../providers/sw-provider';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono',
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  display: 'swap',
  variable: '--font-devanagari',
});

const notoGujarati = Noto_Sans_Gujarati({
  subsets: ['gujarati'],
  display: 'swap',
  variable: '--font-gujarati',
});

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
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} ${notoDevanagari.variable} ${notoGujarati.variable}`}
    >
      <body className="min-h-screen font-sans antialiased">
        <ServiceWorkerProvider>
          <ToastProvider>{children}</ToastProvider>
        </ServiceWorkerProvider>
      </body>
    </html>
  );
}
