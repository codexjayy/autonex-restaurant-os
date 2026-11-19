import Link from 'next/link';
import { ArrowLeft, Shield } from 'lucide-react';
import { Button } from '@autonex/ui';
import { BrandLogo } from '@/components/brand-logo';

export default function PrivacyPolicyPage() {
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
            <Shield className="h-3.5 w-3.5" />
            Compliance & Data Protection Notice
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="text-sm text-muted-foreground">
            Last Updated: November 19, 2026 | Effective Date: November 19, 2026
          </p>
        </div>

        <div className="prose prose-neutral mt-8 max-w-none dark:prose-invert space-y-6 text-sm leading-relaxed text-muted-foreground">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">1. Introduction</h2>
            <p>
              AutoNex Technologies (&quot;Company&quot;, &quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) operates <strong>ORDINO</strong>, a QR-first restaurant operating platform. We respect the privacy of our restaurant partners, their staff, and dining customers. This Privacy Policy outlines how we collect, store, process, and protect your information in compliance with the Digital Personal Data Protection Act (DPDP Act 2023) of India and applicable regulations.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">2. Information We Collect</h2>
            <p>We collect information strictly necessary to provide restaurant operating, ordering, and billing services:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Restaurant Account Data:</strong> Business name, FSSAI registration number, GSTIN, business address, owner and manager contact information, email, and billing records.</li>
              <li><strong>Staff Information:</strong> Name, phone number, assigned outlet, role, and staff PIN for POS and KDS station authentication.</li>
              <li><strong>Diner Information:</strong> Phone number and optional name provided during table QR session check-in or loyalty ledger accrual. We do not require account registration or mobile app installation for dining customers.</li>
              <li><strong>Order & Transaction Data:</strong> Table numbers, order items, special preparation instructions, invoice totals, payment methods (Cash, UPI, Card), and transaction timestamps.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">3. Purpose and Legal Basis of Processing</h2>
            <p>Data collected through ORDINO is utilized exclusively for:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Transmitting table orders in real time to Kitchen Display Systems (KDS) and food runners.</li>
              <li>Generating accurate Indian GST tax invoices (CGST + SGST) complying with commercial tax guidelines.</li>
              <li>Reconciling cash drawer shifts, split payments, and manager Z-Reports.</li>
              <li>Maintaining multi-tenant security isolation using PostgreSQL Row-Level Security (RLS).</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">4. Tenant Data Isolation & Security</h2>
            <p>
              ORDINO employs database-level Row-Level Security (RLS) to enforce strict isolation between restaurants. No tenant or restaurant outlet can view, query, or access data belonging to another restaurant. All passwords and staff credentials are cryptographically protected using modern Argon2id hashing algorithms.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">5. Data Retention & Customer Rights</h2>
            <p>
              Financial transactions and tax invoices are retained in compliance with Indian commercial statutory periods. Diners have the right to request deletion or correction of their contact information from restaurant loyalty programs by contacting the respective restaurant or writing to support@ordino.in.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-foreground">6. Contact & Grievance Officer</h2>
            <p>
              For privacy inquiries, grievance redressal, or data protection officer communications, please contact:
              <br />
              <strong>Grievance Officer:</strong> AutoNex Technologies Grievance Desk
              <br />
              <strong>Email:</strong> privacy@ordino.in | support@ordino.in
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
