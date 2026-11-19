import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import { Button } from '@autonex/ui';
import { BrandLogo } from '@/components/brand-logo';

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2">
            <BrandLogo
              variant="primary-horizontal"
              className="h-9 w-auto max-w-[170px] object-contain dark:hidden"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
            <BrandLogo
              variant="dark-background"
              className="hidden h-9 w-auto max-w-[170px] object-contain dark:block"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            <FileText className="h-3.5 w-3.5" />
            Platform Agreement & Commercial Terms
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Terms of Service
          </h1>
          <p className="text-sm text-muted-foreground">
            Last Updated: November 19, 2026 | Effective Date: November 19, 2026
          </p>
        </div>

        <div className="prose prose-neutral mt-8 max-w-none dark:prose-invert space-y-6 text-sm leading-relaxed text-muted-foreground">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">1. Acceptance of Terms</h2>
            <p>
              By accessing, registering for, or operating the <strong>ORDINO</strong> platform (provided by AutoNex Technologies), restaurant operators, employees, and authorized users agree to be bound by these Terms of Service. If you do not agree, do not use the platform.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">2. Restaurant Operator Responsibilities</h2>
            <p>Each restaurant partner agrees that:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>It holds a valid and active <strong>FSSAI License</strong> for food preparation and distribution.</li>
              <li>Menu pricing, applicable Goods and Services Tax (GST) rates, and service charges accurately represent lawful commercial operations.</li>
              <li>Staff PINs, credentials, and access permissions are managed responsibly to prevent unauthorized drawer access or billing modifications.</li>
              <li>Digital menus displayed to customers do not violate intellectual property or food safety standards.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">3. Customer QR Self-Ordering Protocol</h2>
            <p>
              ORDINO provides an autonomous QR dining workflow designed to deliver orders directly to Kitchen Display Systems (KDS) without waiter gatekeeping. Restaurants are responsible for setting accurate item availability (In-Stock / 86 status) to prevent unfulfillable customer orders.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">4. Billing & Financial Transactions</h2>
            <p>
              All billing totals within ORDINO are computed in integer paise (₹0.01 resolution) to eliminate floating-point rounding errors. Cash collections recorded in the system must be reconciled with physical cash drawers upon closing shift Z-Reports. AutoNex Technologies is not liable for physical cash discrepancies or unregistered offline transactions.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">5. Service Availability & Data Backups</h2>
            <p>
              We provide automated daily database backups and high-availability architecture. However, restaurant operators must maintain basic internet connectivity (broadband or 4G/5G hotspot) on floor tablets and KDS monitors to communicate with cloud servers.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">6. Governing Law & Jurisdiction</h2>
            <p>
              These Terms are governed by and construed in accordance with the laws of India. Any disputes arising out of or in connection with the use of ORDINO shall be subject to the exclusive jurisdiction of the competent courts in India.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
