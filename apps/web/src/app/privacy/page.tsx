import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Shield, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Button, Badge } from '@autonex/ui';
import { BrandLogo } from '@/components/brand-logo';

export const metadata: Metadata = {
  title: 'Privacy Policy — ORDINO',
  description:
    'Privacy Policy and data governance practices for ORDINO, the complete restaurant operating platform powered by AutoNex Technologies.',
};

export default function PrivacyPolicyPage() {
  const sections = [
    { id: 'section-1', title: '1. Introduction & Company Identification' },
    { id: 'section-2', title: '2. Scope of this Policy' },
    { id: 'section-3', title: '3. Categories of Information Collected' },
    { id: 'section-4', title: '4. How Information is Collected' },
    { id: 'section-5', title: '5. Purposes and Legal Basis of Processing' },
    { id: 'section-6', title: '6. Restaurant vs. Customer Data Handling' },
    { id: 'section-7', title: '7. QR Self-Ordering & Digital Menu Privacy' },
    { id: 'section-8', title: '8. Kitchen, KDS & Billing Records' },
    { id: 'section-9', title: '9. Third-Party Service Providers & Subprocessors' },
    { id: 'section-10', title: '10. Payment Information & Gateway Availability' },
    { id: 'section-11', title: '11. Data Retention & Deletion Protocols' },
    { id: 'section-12', title: '12. Information Security Measures' },
    { id: 'section-13', title: '13. Cookies & Local Session Storage' },
    { id: 'section-14', title: '14. User Rights & Data Requests' },
    { id: 'section-15', title: '15. Children’s Privacy' },
    { id: 'section-16', title: '16. Changes to this Privacy Policy' },
    { id: 'section-17', title: '17. Contact Information & Grievance Redressal' },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo
              variant="primary-horizontal"
              className="h-8 sm:h-9 w-auto max-w-[130px] sm:max-w-[190px] object-contain dark:hidden"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
            <BrandLogo
              variant="sidebar-dark"
              className="hidden h-8 sm:h-9 w-auto max-w-[130px] sm:max-w-[190px] object-contain dark:block"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-3">
            <Button variant="ghost" size="sm" className="px-2 sm:px-3" asChild>
              <Link href="/terms" className="text-xs">
                Terms
              </Link>
            </Button>
            <Button variant="outline" size="sm" className="px-2.5 sm:px-3" asChild>
              <Link href="/" className="gap-1 text-xs">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>
                  Back<span className="hidden sm:inline"> to Home</span>
                </span>
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        {/* Document Header */}
        <div className="space-y-4 border-b border-border pb-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1.5 py-1 text-xs">
              <Shield className="h-3.5 w-3.5 text-primary" />
              Data Governance & Protection Notice
            </Badge>
            <Badge variant="secondary" className="text-xs">
              DPDP Act (India) Alignment
            </Badge>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
            Privacy Policy
          </h1>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted-foreground">
            <p>
              <strong>Brand:</strong> ORDINO — Powered by AutoNex Technologies
            </p>
            <p>
              <strong>Last Updated:</strong> November 19, 2026
            </p>
            <p>
              <strong>Effective Date:</strong> November 19, 2026
            </p>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <p className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <span>
                <strong>Notice to Operators & Legal Reviewers:</strong> This Privacy Policy outlines
                the real-world operational and technical data practices of the ORDINO platform.
                Items shown in bracketed placeholders (such as{' '}
                <code>[AutoNex Technologies Private Limited]</code>) represent configuration
                parameters to be confirmed upon final corporate entity registration. This policy
                must be formally reviewed by a qualified Indian legal counsel prior to commercial
                launch.
              </span>
            </p>
          </div>
        </div>

        {/* Quick Navigation / Table of Contents */}
        <nav
          aria-label="Table of Contents"
          className="my-8 rounded-xl border border-border bg-card/60 p-5 backdrop-blur-xs"
        >
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3">
            Table of Contents
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="text-foreground/80 hover:text-primary transition hover:underline"
              >
                {s.title}
              </a>
            ))}
          </div>
        </nav>

        {/* Legal Text Body */}
        <div className="space-y-10 text-sm leading-relaxed text-muted-foreground">
          {/* Section 1 */}
          <section id="section-1" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              1. Introduction & Company Identification
            </h2>
            <p>
              AutoNex Technologies (&quot;Company&quot;, &quot;we&quot;, &quot;us&quot;, or
              &quot;our&quot;) operates <strong>ORDINO</strong> (&quot;Platform&quot;), a
              cloud-based restaurant operating system designed for dining room floor management,
              table QR self-ordering, Kitchen Display Systems (KDS), counter POS, and GST billing.
              Our official corporate website is located at{' '}
              <a
                href="https://autonextechnologies.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary hover:underline"
              >
                https://autonextechnologies.in/
              </a>
              .
            </p>
            <p>
              This Privacy Policy explains how we collect, process, store, protect, and disclose
              information when restaurant operators, employees, staff, and dining patrons interact
              with ORDINO software, web applications, customer digital menus, and related
              interfaces.
            </p>
          </section>

          {/* Section 2 */}
          <section id="section-2" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">2. Scope of this Policy</h2>
            <p>This Privacy Policy applies to:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Restaurant Owners & Operators:</strong> Individuals or business entities
                registering an account on ORDINO to manage one or more restaurant outlets.
              </li>
              <li>
                <strong>Restaurant Staff:</strong> Floor managers, cashiers, waitstaff, and kitchen
                personnel utilizing ORDINO terminals, waiter stations, and KDS monitors.
              </li>
              <li>
                <strong>Dining Customers:</strong> Diners scanning table QR codes or ordering food
                at restaurant locations operated by our commercial partners.
              </li>
              <li>
                <strong>Website Visitors:</strong> Individuals browsing our marketing pages, legal
                documentation, or customer support resources.
              </li>
            </ul>
          </section>

          {/* Section 3 */}
          <section id="section-3" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              3. Categories of Information Collected
            </h2>
            <p>
              We collect only the categories of data strictly necessary to provide dependable
              restaurant operational services:
            </p>

            <div className="space-y-3 pl-2">
              <div>
                <h3 className="font-semibold text-foreground">
                  A. Restaurant & Outlet Information
                </h3>
                <p>
                  Commercial business name, brand name, primary outlet name, physical street
                  address, city, state, postal PIN code, telephone contact, business email address,
                  FSSAI registration numbers, and Goods and Services Tax Identification Number
                  (GSTIN).
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">
                  B. Owner & Staff Account Information
                </h3>
                <p>
                  Full names, registered mobile phone numbers, email addresses, assigned restaurant
                  roles (Owner, Manager, Cashier, Waiter, Kitchen), cryptographically salted
                  passwords (hashed using Argon2id), and 4–6 digit terminal PINs for station access.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">
                  C. Dining Customer Information (When Provided)
                </h3>
                <p>
                  ORDINO does not require dining customers to download mobile apps or register
                  permanent accounts. When scanning a table QR code, customers may optionally
                  provide a display name or mobile number during table check-in or loyalty ledger
                  accrual. Providing personal identifiers is voluntary.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">
                  D. Order, Billing & Financial Records
                </h3>
                <p>
                  Table identifiers, items ordered, modifier preferences, preparation notes, item
                  timestamps, invoice numbers, statutory tax lines (CGST and SGST calculated in
                  integer paise), payment tender types (Cash or manual UPI reference), cash drawer
                  movement records, and end-of-shift Z-Reports.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">
                  E. Technical, Browser & Device Information
                </h3>
                <p>
                  Internet Protocol (IP) addresses, browser type, operating system version, device
                  screen resolution, access timestamps, and internal audit logs required to ensure
                  tenant isolation and system stability.
                </p>
              </div>
            </div>
          </section>

          {/* Section 4 */}
          <section id="section-4" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">4. How Information is Collected</h2>
            <p>Information is collected through the following mechanisms:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Direct Submission:</strong> Information entered directly by restaurant
                administrators during onboarding, outlet creation, staff invitation, or menu
                editing.
              </li>
              <li>
                <strong>QR Dining Interaction:</strong> Information submitted by diners at their
                table when interacting with our responsive web menu (e.g. food selections, dietary
                filters, optional customer name).
              </li>
              <li>
                <strong>Automated POS & Kitchen Telemetry:</strong> System events generated
                automatically during order creation, kitchen ticket acknowledgment, cooking
                progression, bill generation, and cash drawer balance reconciliation.
              </li>
              <li>
                <strong>Technical Server Logging:</strong> Standard web server request logs
                capturing HTTP headers, response codes, and request durations for security
                diagnostics.
              </li>
            </ul>
          </section>

          {/* Section 5 */}
          <section id="section-5" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              5. Purposes and Legal Basis of Processing
            </h2>
            <p>
              Data processed by ORDINO is utilized strictly for lawful commercial purposes,
              including:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Facilitating instant order transmission from dining tables to kitchen stations
                without delays or verbal miscommunication.
              </li>
              <li>
                Generating accurate Indian Goods and Services Tax (GST) compliant tax invoices.
              </li>
              <li>
                Reconciling cash drawer shifts, float amounts, petty cash payouts, and manager
                closing reports.
              </li>
              <li>
                Enforcing cryptographic multi-tenant isolation so no restaurant can ever inspect
                another restaurant’s orders, sales, or customer data.
              </li>
              <li>
                Complying with statutory accounting and financial record-keeping obligations under
                applicable Indian laws.
              </li>
            </ul>
          </section>

          {/* Section 6 */}
          <section id="section-6" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              6. Restaurant vs. Customer Data Handling
            </h2>
            <div className="rounded-xl border border-border bg-card/40 p-4 space-y-2">
              <p>
                <strong>Delineation of Responsibilities:</strong>
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong>Restaurant Owners:</strong> Act as autonomous business operators. The
                  restaurant controls its menu pricing, tax classifications, operational policies,
                  and staff privileges.
                </li>
                <li>
                  <strong>Dining Customers:</strong> Customer dining data (such as items consumed or
                  optional contact numbers) belongs strictly to the respective restaurant&apos;s
                  isolated tenant workspace. AutoNex Technologies does not aggregate, profile, or
                  sell diner data across restaurants.
                </li>
              </ul>
            </div>
          </section>

          {/* Section 7 */}
          <section id="section-7" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              7. QR Self-Ordering & Digital Menu Privacy
            </h2>
            <p>Our QR-first philosophy guarantees customer privacy by design:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>No Compulsory Login:</strong> Diners can view menus and submit orders
                without creating user accounts, downloading applications, or granting device
                permissions (such as contacts, GPS, or storage).
              </li>
              <li>
                <strong>Cryptographic Opaque Tokens:</strong> Each table QR code contains an opaque,
                cryptographically signed token that resolves exclusively to the table and outlet.
                Tokens can be rotated or revoked by restaurant managers at any time.
              </li>
              <li>
                <strong>Session-Scoped Storage:</strong> Order drafts and table carts are stored
                locally in the diner&apos;s browser session and expire upon bill settlement and
                table release.
              </li>
            </ul>
          </section>

          {/* Section 8 */}
          <section id="section-8" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">8. Kitchen, KDS & Billing Records</h2>
            <p>
              Kitchen Display Systems (KDS) and POS billing stations record operational event
              histories:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Order placement timestamps, preparation duration, and serving confirmations.</li>
              <li>
                Itemized billing data calculated strictly in integer paise (`₹1 = 100 paise`) to
                prevent fractional rounding errors.
              </li>
              <li>
                Statutory CGST (2.5%) and SGST (2.5%) breakdown records required for restaurant GST
                filing.
              </li>
            </ul>
          </section>

          {/* Section 9 */}
          <section id="section-9" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              9. Third-Party Service Providers & Subprocessors
            </h2>
            <p>
              We engage carefully vetted cloud infrastructure providers to host and maintain the
              platform:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Cloud Hosting & Compute:</strong> Infrastructure partners hosting Docker
                container clusters and Linux operating environments.
              </li>
              <li>
                <strong>Database Services:</strong> PostgreSQL database instances operating under
                strict VPC network isolation.
              </li>
              <li>
                <strong>Technical Diagnostics:</strong> Error monitoring and performance telemetry
                services that capture anonymized stack traces without raw customer passwords or
                credit card data.
              </li>
            </ul>
            <p>
              We do not sell, rent, or monetize personal information to data brokers, marketing
              agencies, or advertising networks.
            </p>
          </section>

          {/* Section 10 */}
          <section id="section-10" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              10. Payment Information & Gateway Availability
            </h2>
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-2">
              <h3 className="font-semibold text-foreground flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Truthful Payment Processing Disclosure
              </h3>
              <p>
                <strong>Current System Functionality:</strong> In the current production release,
                payment records within ORDINO represent transactions settled directly between the
                customer and the restaurant. Supported methods include physical cash (tracked in the
                restaurant&apos;s electronic cash drawer) and manually verified in-person UPI
                payments.
              </p>
              <p>
                <strong>Direct Payment Architecture:</strong> ORDINO does not use automated
                third-party online payment gateways for restaurant orders or SaaS subscriptions.
                Restaurant guests settle bills directly at the counter via Cash, the
                restaurant&apos;s physical UPI QR, or Card, and SaaS subscriptions are paid directly
                to AutoNex via UPI QR with manual Super Admin UTR verification. ORDINO does not
                capture, process, store, or transmit payment card numbers, CVVs, or online banking
                passwords.
              </p>
              <p>
                <strong>Refunds:</strong> All payment refunds, disputes, or cancellations are
                handled directly by the restaurant management in accordance with the
                restaurant&apos;s in-house commercial policies.
              </p>
            </div>
          </section>

          {/* Section 11 */}
          <section id="section-11" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              11. Data Retention & Deletion Protocols
            </h2>
            <p>
              We retain data in compliance with operational necessity and statutory requirements:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Active Subscription Data:</strong> Restaurant configurations, menu items,
                table mappings, and staff rosters are retained for the duration of the active
                restaurant subscription.
              </li>
              <li>
                <strong>Tax & Commercial Invoices:</strong> Bill lines, tax invoices, and financial
                transaction records are retained for the statutory period mandated by Indian tax and
                commercial authorities (typically up to 8 financial years).
              </li>
              <li>
                <strong>Account Deletion:</strong> Upon formal termination of a restaurant
                subscription and settlement of outstanding dues, tenant workspaces are archived and
                purged following standard backup rotation cycles.
              </li>
            </ul>
          </section>

          {/* Section 12 */}
          <section id="section-12" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">12. Information Security Measures</h2>
            <p>ORDINO implements robust, verified technical and architectural safeguards:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>PostgreSQL Row-Level Security (RLS):</strong> 41 database policies enforce
                multi-tenant isolation directly at the database engine level. No restaurant can
                access or view another restaurant’s records.
              </li>
              <li>
                <strong>Argon2id Password Hashing:</strong> All operator passwords and staff
                terminal PINs are hashed using random cryptographic salts and high-memory Argon2id
                parameters. Plaintext passwords are never stored.
              </li>
              <li>
                <strong>Cryptographic JWT Access Tokens:</strong> Short-lived HMAC-SHA256 access
                tokens (15-minute TTL) backed by cryptographically random 64-character signing
                secrets.
              </li>
              <li>
                <strong>Transport Security:</strong> All client-to-server traffic is protected using
                Transport Layer Security (TLS 1.2 / 1.3) with HTTP Strict Transport Security (HSTS)
                headers.
              </li>
            </ul>
          </section>

          {/* Section 13 */}
          <section id="section-13" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              13. Cookies & Local Session Storage
            </h2>
            <p>ORDINO utilizes essential technical cookies and browser storage technologies:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Authentication Cookies:</strong> Secure, HttpOnly, SameSite=Lax refresh
                cookies that protect session renewals against Cross-Site Scripting (XSS) and CSRF
                attacks.
              </li>
              <li>
                <strong>Local Storage:</strong> Browser <code>localStorage</code> is used strictly
                for non-sensitive interface preferences (such as collapsed/expanded sidebar states
                and local cart item drafts).
              </li>
            </ul>
            <p>
              We do not deploy third-party advertising cookies, social-media tracking pixels, or
              cross-site fingerprinting beacons.
            </p>
          </section>

          {/* Section 14 */}
          <section id="section-14" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">14. User Rights & Data Requests</h2>
            <p>
              Under applicable Indian privacy frameworks (including the Digital Personal Data
              Protection Act, 2023), users possess defined rights regarding their personal data:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Right to Access:</strong> Restaurant operators can view all recorded
                operational, billing, and team data through the dashboard.
              </li>
              <li>
                <strong>Right to Correction:</strong> Operators can modify outlet details, staff
                profiles, and menu entries at any time.
              </li>
              <li>
                <strong>Right to Erasure:</strong> Operators can request deletion of personal
                account records, subject to statutory tax and financial retention obligations.
              </li>
              <li>
                <strong>Customer Inquiries:</strong> Dining patrons wishing to query or remove
                contact details stored in a restaurant’s loyalty ledger may contact the restaurant
                directly or submit a request to our Grievance Desk.
              </li>
            </ul>
          </section>

          {/* Section 15 */}
          <section id="section-15" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">15. Children’s Privacy</h2>
            <p>
              ORDINO is a commercial restaurant operations platform intended for use by adult
              business owners, culinary staff, and dining patrons. We do not knowingly solicit,
              collect, or process personal data from children under the age of 18 years. If you
              believe a minor has submitted personal information, please notify our Grievance Desk
              immediately.
            </p>
          </section>

          {/* Section 16 */}
          <section id="section-16" className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">
              16. Changes to this Privacy Policy
            </h2>
            <p>
              We may update this Privacy Policy periodically to reflect new features, infrastructure
              enhancements, or statutory legal requirements. The updated policy will be published on
              this page with an updated &quot;Last Updated&quot; date. Continued use of ORDINO
              following notification or publication of amendments constitutes acceptance of the
              updated policy.
            </p>
          </section>

          {/* Section 17 */}
          <section id="section-17" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              17. Contact Information & Grievance Redressal
            </h2>
            <p>
              In accordance with the Information Technology Act, 2000 and the Digital Personal Data
              Protection Act, 2023, the details of the operating entity and Grievance Officer are
              set forth below:
            </p>

            <div className="rounded-xl border border-border bg-card/60 p-5 space-y-2 text-xs">
              <p>
                <strong>Company / Operating Brand:</strong> AutoNex Technologies
              </p>
              <p>
                <strong>Legal Entity:</strong> [AutoNex Technologies Private Limited / Registered
                Entity Name]
              </p>
              <p>
                <strong>Registered Office:</strong> [Registered Office Address / State / PIN Code,
                India]
              </p>
              <p>
                <strong>Website:</strong>{' '}
                <a
                  href="https://autonextechnologies.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  https://autonextechnologies.in/
                </a>
              </p>
              <p>
                <strong>General Privacy Inquiries:</strong> privacy@ordino.in |
                [contact@autonextechnologies.in]
              </p>
              <p>
                <strong>Grievance Officer:</strong> [Name of Grievance Officer / Legal Officer]
              </p>
              <p>
                <strong>Grievance Redressal Email:</strong> grievance@ordino.in
              </p>
              <p>
                <strong>Grievance Response Window:</strong> Acknowledgment within 48 hours;
                resolution within 30 business days.
              </p>
            </div>
          </section>
        </div>
      </main>

      {/* Public Footer */}
      <footer className="border-t border-border bg-card/50 py-8 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <p>
            © {new Date().getFullYear()} ORDINO — Powered by AutoNex Technologies. All rights
            reserved.
          </p>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="font-semibold text-foreground hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:underline">
              Terms of Service
            </Link>
            <a
              href="https://autonextechnologies.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              AutoNex Technologies
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
