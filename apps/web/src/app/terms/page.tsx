import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, AlertCircle, Scale, ShieldCheck } from 'lucide-react';
import { Button, Badge } from '@autonex/ui';
import { BrandLogo } from '@/components/brand-logo';

export const metadata: Metadata = {
  title: 'Terms of Service — ORDINO',
  description:
    'Platform terms of service, acceptable use policy, and commercial conditions for ORDINO, the complete restaurant operating platform powered by AutoNex Technologies.',
};

export default function TermsOfServicePage() {
  const sections = [
    { id: 'section-1', title: '1. Introduction and Acceptance' },
    { id: 'section-2', title: '2. Company and Product Identification' },
    { id: 'section-3', title: '3. Eligibility and Account Registration' },
    { id: 'section-4', title: '4. Restaurant Owner Responsibilities' },
    { id: 'section-5', title: '5. Staff Accounts and Access Permissions' },
    { id: 'section-6', title: '6. Subscription and Plan Conditions' },
    { id: 'section-7', title: '7. QR Ordering Functionality' },
    { id: 'section-8', title: '8. Orders, Menu Pricing & Restaurant Responsibilities' },
    { id: 'section-9', title: '9. Kitchen and Billing Workflows' },
    { id: 'section-10', title: '10. Payments and Settlement Responsibilities' },
    { id: 'section-11', title: '11. Payment Gateway Availability' },
    { id: 'section-12', title: '12. Customer Data & Privacy Responsibilities' },
    { id: 'section-13', title: '13. Acceptable Use Policy' },
    { id: 'section-14', title: '14. Prohibited Activities' },
    { id: 'section-15', title: '15. Intellectual Property & ORDINO Branding' },
    { id: 'section-16', title: '16. Service Availability, Maintenance & Offline Prerequisites' },
    { id: 'section-17', title: '17. Third-Party Services, Hardware & Devices' },
    { id: 'section-18', title: '18. Account Suspension and Termination' },
    { id: 'section-19', title: '19. Limitation of Liability' },
    { id: 'section-20', title: '20. Indemnification' },
    { id: 'section-21', title: '21. Dispute Resolution and Governing Law' },
    { id: 'section-22', title: '22. Changes and Modifications to Terms' },
    { id: 'section-23', title: '23. Contact Information & Legal Inquiries' },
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
              <Link href="/privacy" className="text-xs">
                Privacy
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
              <Scale className="h-3.5 w-3.5 text-primary" />
              Platform Agreement & Commercial Terms
            </Badge>
            <Badge variant="secondary" className="text-xs">
              Indian IT & Contract Law Framework
            </Badge>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
            Terms of Service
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
                <strong>Notice to Operators & Legal Reviewers:</strong> This document sets forth the
                commercial and operational terms governing access to and use of the ORDINO platform.
                Items enclosed within bracketed placeholders (such as{' '}
                <code>[AutoNex Technologies Private Limited]</code> and{' '}
                <code>[City / State, India]</code>) represent configuration parameters pending
                formal corporate entity filings. This document must undergo review by qualified
                Indian legal counsel prior to public commercial launch.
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
        <div className="prose prose-neutral mt-8 max-w-none dark:prose-invert space-y-10 text-sm leading-relaxed text-muted-foreground">
          {/* Section 1 */}
          <section id="section-1" className="space-y-4">
            <h2 className="text-xl font-bold text-foreground">1. Introduction and Acceptance</h2>
            <p>
              These Terms of Service (&quot;<strong>Terms</strong>&quot;) constitute a legally
              binding commercial agreement between <strong>AutoNex Technologies</strong> (&quot;
              <strong>Company</strong>&quot;, &quot;<strong>we</strong>&quot;, &quot;
              <strong>us</strong>&quot;, or &quot;<strong>our</strong>&quot;) and the subscribing
              restaurant entity, proprietor, partnership firm, corporate entity, or authorized
              representative (&quot;<strong>Restaurant</strong>&quot;, &quot;
              <strong>Operator</strong>&quot;, &quot;<strong>Subscriber</strong>&quot;, or &quot;
              <strong>you</strong>&quot;) accessing or using{' '}
              <strong>ORDINO — The Complete Restaurant Operating Platform</strong>.
            </p>
            <p>
              By registering an account, provisioning a restaurant workspace, accessing management
              dashboards, deploying table QR codes, utilizing counter POS or Kitchen Display Systems
              (KDS), or permitting staff to authenticate with PINs, you unconditionally acknowledge
              that you have read, understood, and agreed to be bound by these Terms. If you do not
              agree to these Terms in their entirety, you must immediately refrain from creating an
              account, accessing the platform, or deploying ORDINO software in your premises.
            </p>
          </section>

          {/* Section 2 */}
          <section id="section-2" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              2. Company and Product Identification
            </h2>
            <p>
              <strong>Product Identity:</strong> ORDINO is an enterprise restaurant operating
              software platform engineered and operated by AutoNex Technologies.
            </p>
            <p>
              <strong>Parent Brand & Technology Provider:</strong> AutoNex Technologies. Corporate
              information and product updates are maintained at our official corporate portal:{' '}
              <a
                href="https://autonextechnologies.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary font-medium hover:underline"
              >
                https://autonextechnologies.in/
              </a>
              .
            </p>
            <p>
              <strong>Corporate Entity Status:</strong> Operations, commercial licensing, and cloud
              hosting infrastructure are provided under{' '}
              <code>[AutoNex Technologies Private Limited / Registered Entity Name]</code>, a
              commercial entity organized under the applicable corporate laws of the Republic of
              India.
            </p>
            <p>
              <strong>Pure Software Provider Status:</strong> AutoNex Technologies is exclusively a
              B2B software-as-a-service (SaaS) and technology platform provider. AutoNex
              Technologies is not a food aggregator (such as Zomato or Swiggy), not a cloud kitchen
              operator, not a food business operator (FBO), and not a licensed banking or payment
              institution.
            </p>
          </section>

          {/* Section 3 */}
          <section id="section-3" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              3. Eligibility and Account Registration
            </h2>
            <p>To register for and operate an ORDINO workspace, you represent and warrant that:</p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                You represent a bona fide commercial food and beverage establishment, restaurant,
                quick-service café, bar, food truck, cloud kitchen, or hospitality outlet legally
                authorized to conduct commercial retail business in India.
              </li>
              <li>
                The individual executing account creation is at least eighteen (18) years of age and
                possesses full legal capacity and corporate or proprietorship authority to bind the
                restaurant establishment.
              </li>
              <li>
                All information submitted during registration—including legal establishment name,
                outlet address, proprietor/owner contact telephone, email address, and tax
                registration identifiers—is authentic, current, and verifiable.
              </li>
              <li>
                You will maintain the security and confidentiality of master administrator
                credentials and immediately notify AutoNex Technologies upon suspecting any
                unauthorized breach or credential compromise.
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section id="section-4" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              4. Restaurant Owner Responsibilities
            </h2>
            <p>
              The subscribing Restaurant Operator retains exclusive operational and statutory
              responsibility for all activities conducted within its dining premises and through the
              ORDINO software:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>FSSAI Licensing:</strong> The Restaurant warrants that it holds and actively
                maintains a valid license or registration under the Food Safety and Standards Act,
                2006 (FSSAI) and adheres strictly to all food hygiene, safety, labeling, and
                allergen disclosure requirements.
              </li>
              <li>
                <strong>Statutory Tax Compliance & GST:</strong> The Restaurant is solely
                responsible for determining and configuring applicable Goods and Services Tax (GST)
                modes (e.g., Composite GST, standard CGST 2.5% + SGST 2.5%, or 18% where
                applicable), issuing compliant tax invoices, maintaining tax audit records, and
                remitting statutory tax collections to the relevant tax authorities.
              </li>
              <li>
                <strong>Physical Premises & Hardware Protection:</strong> The Restaurant is solely
                responsible for safeguarding on-premises hardware, including counter POS screens,
                Kitchen Display System (KDS) tablets, thermal receipt printers, and cash drawer
                equipment.
              </li>
              <li>
                <strong>Menu Veracity:</strong> The Restaurant guarantees that all dish titles,
                ingredient descriptions, dietary classifications, pricing, and allergen notices
                comply with the Consumer Protection Act, 2019 and Legal Metrology standards.
              </li>
            </ul>
          </section>

          {/* Section 5 */}
          <section id="section-5" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              5. Staff Accounts and Access Permissions
            </h2>
            <p>
              ORDINO incorporates granular Role-Based Access Control (RBAC) tiers designed to
              enforce operational boundaries across restaurant workflows:
            </p>
            <div className="rounded-xl border border-border bg-card/60 p-4 space-y-2 text-xs">
              <p>
                <strong>• Restaurant Owner:</strong> Full administrative governance, financial
                reports, outlet settings, billing configuration, and staff management.
              </p>
              <p>
                <strong>• General Manager:</strong> Operational management, shift closing approval,
                refund/void authorization, and menu adjustments.
              </p>
              <p>
                <strong>• Cashier:</strong> Order settlement, physical cash drawer declarations,
                manual UPI verification, and shift cash handovers.
              </p>
              <p>
                <strong>• Waiter / Floor Captain:</strong> Table assignment, customer assistance,
                order creation, and service request resolution.
              </p>
              <p>
                <strong>• Kitchen Staff:</strong> KDS ticket preparation, kitchen station routing,
                and fulfillment status updates.
              </p>
            </div>
            <p>
              <strong>Staff PIN Security:</strong> Floor staff authenticate using 4–6 digit numeric
              PINs tied to specific outlets. Operators are strictly responsible for assigning
              unique, non-shared PINs to individual employees, deactivating departed staff accounts
              immediately, and auditing cashier drawer actions. All orders, voids, discounts, or
              cash drawer entries made using a valid staff PIN are legally deemed the authorized
              acts of the Restaurant.
            </p>
          </section>

          {/* Section 6 */}
          <section id="section-6" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              6. Subscription, Billing Cycles and Plan Conditions
            </h2>
            <p>
              <strong>Commercial Evaluation & Trials:</strong> AutoNex Technologies may offer
              promotional or introductory evaluation periods. Following evaluation periods,
              continued access requires an active commercial subscription plan.
            </p>
            <p>
              <strong>Billing Schedules & Renewals:</strong> Subscription fees are payable in
              advance on monthly, annual, or negotiated commercial schedules. All subscription
              charges are non-refundable, except where explicitly mandated by applicable statutory
              Indian law.
            </p>
            <p>
              <strong>Grace Period & Suspension Protocol:</strong> In the event of subscription
              renewal failure or account delinquency, ORDINO provides a three (3) calendar-day
              administrative grace period. If non-payment continues beyond the grace period,
              administrative dashboard access may be temporarily suspended.
            </p>
            <p>
              <strong>Active Mid-Meal Dining Session Protection:</strong> To ensure that paying
              restaurant patrons seated inside your premises do not experience service failure due
              to account administrative status changes, ORDINO software safeguards in-flight dining
              sessions initiated prior to a suspension event, permitting pending orders to be
              fulfilled and bills to be settled.
            </p>
          </section>

          {/* Section 7 */}
          <section id="section-7" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              7. QR Ordering Functionality & Dynamic Menus
            </h2>
            <p>
              <strong>Cryptographic Table Tokens:</strong> ORDINO provisions unique,
              cryptographically signed table tokens for every physical table QR code (e.g.,{' '}
              <code>/t/[token]</code>). Diners scan the physical table QR code to access real-time
              digital menus directly in their mobile browser without downloading mobile applications
              or undergoing mandatory login friction.
            </p>
            <p>
              <strong>Token Invalidation & Rotation:</strong> The Restaurant administrator maintains
              the technical capability to rotate table QR tokens at any time via the management
              console, immediately invalidating printed or photographed QR tokens to prevent
              unauthorized remote ordering.
            </p>
            <p>
              <strong>Physical QR Code Placement & Tamper Prevention:</strong> The Restaurant
              Operator is solely responsible for physically securing and periodically inspecting
              acrylic table stands, tent cards, and QR stickers to ensure third parties have not
              placed fraudulent stickers or malicious overlays on your tables.
            </p>
          </section>

          {/* Section 8 */}
          <section id="section-8" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              8. Orders, Menu Pricing and Restaurant Responsibilities
            </h2>
            <p>
              <strong>Sole Merchant of Record:</strong> The Restaurant is the sole Merchant of
              Record, seller of food and beverages, and contracting party for all orders placed
              through the platform. AutoNex Technologies has no ownership, custody, control, or
              involvement in food preparation, beverage storage, pricing, or delivery.
            </p>
            <p>
              <strong>Menu Management & Real-Time Availability (&quot;86&quot; Items):</strong> The
              Restaurant maintains complete control over dish prices, taxes, descriptions, and
              dietary indicators. The Restaurant is obligated to mark items out of stock
              (&quot;86&quot;) immediately when kitchen stock is depleted to prevent unfulfillable
              customer orders.
            </p>
            <p>
              <strong>Bilateral Customer Contract:</strong> Submission of an order by a dining
              customer creates a direct bilateral commercial contract between the customer and the
              Restaurant. AutoNex Technologies bears no responsibility for order fulfillment speed,
              kitchen preparation delays, ingredient substitutions, food temperature, taste, or
              allergen cross-contamination.
            </p>
          </section>

          {/* Section 9 */}
          <section id="section-9" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">9. Kitchen and Billing Workflows</h2>
            <p>
              <strong>Direct Kitchen Routing:</strong> When enabled, customer QR orders transmit
              directly to Kitchen Display System (KDS) stations without requiring waiter gatekeeping
              or manual re-keying, optimizing preparation throughput.
            </p>
            <p>
              <strong>Standard Operational Progression:</strong> Kitchen tickets advance
              sequentially through operational states: <code>PENDING</code> &rarr;{' '}
              <code>CONFIRMED</code> &rarr; <code>PREPARING</code> &rarr; <code>READY</code> &rarr;{' '}
              <code>SERVED</code>. Voids, item cancellations, and discount modifications require
              authorization under designated staff roles.
            </p>
            <p>
              <strong>Integer Paise Arithmetic:</strong> To eliminate floating-point rounding errors
              and fractional discrepancies common in legacy POS software, all financial calculations
              across ORDINO—including line item sums, custom taxes, CGST, SGST, service charges,
              discounts, and rounding adjustments—are computed, validated, and stored strictly in{' '}
              <strong>integer paise</strong> (where <code>₹1.00 = 100 paise</code>).
            </p>
          </section>

          {/* Section 10 */}
          <section id="section-10" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              10. Payments and Settlement Responsibilities
            </h2>
            <p>
              <strong>Supported Settlement Methods:</strong> In the current production release,
              ORDINO supports on-premises physical Cash settlements, manually verified UPI payments
              (via restaurant-owned static Soundbox or UPI QR displays), external card POS swipe
              terminals, and customer credit ledger recordings.
            </p>
            <p>
              <strong>Cash Drawer & Shift Z-Reports:</strong> Cashiers must execute structured
              opening float declarations, record intermediate cash-in/cash-out movements with
              descriptive reason codes, and perform closing shift reconciliations (Z-Reports).
            </p>
            <p>
              <strong>Financial Variance & Discrepancy Accountability:</strong> AutoNex Technologies
              is not liable for physical cash shortages, counterfeit banknotes, unverified staff
              manual UPI confirmations, or unrecorded cash transactions. The Restaurant Operator is
              solely responsible for physical cash reconciliation.
            </p>
            <p>
              <strong>Non-Banking Entity Disclosure:</strong> AutoNex Technologies does not operate
              a payment gateway, does not maintain escrow or nodal accounts, does not collect diner
              funds on behalf of restaurants, and does not provide banking or deposit services.
            </p>
          </section>

          {/* Section 11 */}
          <section id="section-11" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              11. Payment Gateway Availability & Truthful Disclosure
            </h2>
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs space-y-2">
              <p className="font-semibold text-foreground flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Truthful Disclosure of Online Payment Gateway Status
              </p>
              <p>
                <strong>Direct Counter &amp; Manual UPI Settlement:</strong> ORDINO operates on a
                direct payment model without any third-party online payment gateway. Restaurant
                diners settle their final bill directly at the counter via Cash, Counter UPI QR, or
                Card, and staff confirm receipt before recording settlement. SaaS subscriptions are
                paid directly via AutoNex&apos;s official UPI QR and activated only after Super
                Admin bank-credit verification.
              </p>
            </div>
            <p>
              <strong>Operator Representation Restrictions:</strong> The Restaurant Operator agrees
              that it shall not represent to diners or third parties that automated payment gateway
              settlements or automatic online refund processing are currently available through
              ORDINO until formal gateway certification and onboarding are completed.
            </p>
            <p>
              <strong>Refunds and Chargebacks:</strong> All customer refunds, transaction disputes,
              or billing adjustments must be handled directly between the Restaurant and the diner
              using physical cash or direct bank transfers. AutoNex Technologies has no custody of
              transaction funds and makes no warranties regarding online gateway settlement
              schedules.
            </p>
          </section>

          {/* Section 12 */}
          <section id="section-12" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              12. Customer Data & Privacy Responsibilities
            </h2>
            <p>
              <strong>Regulatory Classification under DPDP Act, 2023:</strong> In accordance with
              the Digital Personal Data Protection Act, 2023 of India:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                The <strong>Restaurant Operator</strong> acts as the <strong>Data Fiduciary</strong>{' '}
                (Data Controller) regarding diner personal data (including customer telephone
                numbers provided for billing, order history, and dining preferences).
              </li>
              <li>
                <strong>AutoNex Technologies</strong> acts as the <strong>Data Processor</strong>,
                processing customer information strictly on behalf of the Restaurant to generate
                orders, render bills, and maintain operational logs.
              </li>
            </ul>
            <p>
              <strong>Lawful Purpose & Prohibition of Data Resale:</strong> The Restaurant warrants
              that it collects customer contact numbers solely for legitimate order fulfillment and
              digital invoice delivery. The Restaurant shall not export, transfer, or sell customer
              contact information for unauthorized third-party marketing, telemarketing, or bulk
              spam campaigns.
            </p>
          </section>

          {/* Section 13 */}
          <section id="section-13" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">13. Acceptable Use Policy</h2>
            <p>
              You agree to use ORDINO exclusively for legitimate, lawful food service, dining
              management, and commercial restaurant operational purposes. You agree to comply with
              all applicable local, municipal, state, and central Indian laws, including the
              Information Technology Act, 2000, the Consumer Protection Act, 2019, and local health
              safety ordinances.
            </p>
            <p>
              You shall not utilize the platform to transmit unlawful, defamatory, infringing, or
              harmful content, nor shall you overload, disrupt, or impair the stability of our
              multi-tenant cloud infrastructure.
            </p>
          </section>

          {/* Section 14 */}
          <section id="section-14" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">14. Prohibited Activities</h2>
            <p>Subscribers, operators, and authorized users are strictly prohibited from:</p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                Decompiling, disassembling, reverse-engineering, or attempting to discover the
                source code, underlying algorithms, or database schemas of the ORDINO platform.
              </li>
              <li>
                Attempting to bypass, circumvent, or exploit PostgreSQL Row Level Security (RLS)
                policies, multi-tenant isolation boundaries, cryptographic token signatures, or
                staff PIN hashing algorithms.
              </li>
              <li>
                Accessing, reading, or tampering with another restaurant tenant&apos;s data, orders,
                financial records, or configuration.
              </li>
              <li>
                Employing automated web crawlers, scrapers, data-mining tools, or bots to harvest
                platform data without written consent.
              </li>
              <li>
                Conducting unauthorized penetration testing, vulnerability scanning, or
                denial-of-service simulations against production endpoints.
              </li>
            </ul>
            <p className="text-xs text-muted-foreground">
              Violation of these restrictions constitutes a material breach of contract and may lead
              to immediate account termination and legal action under Section 66 of the Information
              Technology Act, 2000.
            </p>
          </section>

          {/* Section 15 */}
          <section id="section-15" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              15. Intellectual Property & ORDINO Branding
            </h2>
            <p>
              <strong>Proprietary Ownership:</strong> The ORDINO software, application code,
              database structures, UI components, brand logos, graphic marks, documentation, and
              technical designs are the sole and exclusive intellectual property of AutoNex
              Technologies and its licensors.
            </p>
            <p>
              <strong>Limited Operational License:</strong> During your active subscription, AutoNex
              Technologies grants you a revocable, non-exclusive, non-transferable,
              non-sublicensable license to access and use the software solely for managing your
              authorized restaurant outlets.
            </p>
            <p>
              <strong>Restaurant Content:</strong> The Restaurant retains ownership of its uploaded
              trademarks, logos, menu dish names, and food photography. You grant AutoNex
              Technologies a worldwide, royalty-free license to host, format, and display such
              content solely to provide platform services to your staff and diners.
            </p>
          </section>

          {/* Section 16 */}
          <section id="section-16" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              16. Service Availability, Maintenance & Offline Prerequisites
            </h2>
            <p>
              <strong>Uptime Commitment:</strong> AutoNex Technologies strives to provide high cloud
              availability (targeting 99.5% operational uptime during standard restaurant working
              hours), excluding scheduled maintenance windows.
            </p>
            <p>
              <strong>Maintenance Windows:</strong> Routine updates, security patches, and database
              optimizations will be scheduled during off-peak hours (typically 02:00–05:00 IST)
              whenever technically feasible.
            </p>
            <p>
              <strong>Restaurant Internet Connectivity Prerequisite:</strong> ORDINO operates as a
              cloud-native platform. The Restaurant acknowledges that reliable continuous local
              internet connectivity (via stable commercial broadband with secondary 4G/5G mobile
              backup) is an essential prerequisite for real-time order synchronization between table
              QR scans, waiter stations, and KDS monitors. AutoNex Technologies is not liable for
              kitchen delays or order dispatch interruptions caused by local internet outages, Wi-Fi
              router failures, or electrical power cuts.
            </p>
          </section>

          {/* Section 17 */}
          <section id="section-17" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              17. Third-Party Services, Hardware & Devices
            </h2>
            <p>
              The Restaurant is solely responsible for procuring, configuring, and maintaining
              on-site client devices (including Android or iOS tablets, touch monitors, thermal
              receipt printers, and wireless networking gear).
            </p>
            <p>
              AutoNex Technologies does not control third-party telecommunications networks, mobile
              internet providers, or external SMS gateway aggregators and disclaims liability for
              local device incompatibilities or carrier packet delivery failures.
            </p>
          </section>

          {/* Section 18 */}
          <section id="section-18" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              18. Account Suspension and Termination
            </h2>
            <p>
              <strong>Termination by Restaurant:</strong> The Restaurant may cancel its subscription
              at any time via the subscription settings or by delivering thirty (30) days prior
              written notice before the next renewal billing date.
            </p>
            <p>
              <strong>Suspension or Termination for Cause:</strong> AutoNex Technologies reserves
              the right to immediately suspend or terminate platform access without prior notice if:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>The Restaurant materially breaches these Terms or our Acceptable Use Policy;</li>
              <li>Subscription charges remain overdue beyond the established grace period;</li>
              <li>The Restaurant engages in fraudulent, deceptive, or abusive billing conduct;</li>
              <li>
                Compelled by an official order from a judicial authority, regulatory agency, or law
                enforcement department.
              </li>
            </ul>
            <p>
              <strong>Data Retrieval Upon Termination:</strong> Upon subscription termination, the
              Operator may request a structured export of historical order and sales records within
              thirty (30) calendar days, following which inactive tenant databases are archived and
              purged in accordance with our data retention schedule.
            </p>
          </section>

          {/* Section 19 */}
          <section id="section-19" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">19. Limitation of Liability</h2>
            <p>To the maximum extent permitted under applicable Indian law:</p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Exclusion of Consequential Damages:</strong> In no event shall AutoNex
                Technologies, its founders, directors, employees, affiliates, or licensors be liable
                for any indirect, punitive, incidental, special, consequential, or exemplary
                damages, including damages for loss of restaurant profits, goodwill, business
                interruption, customer turnover, or inventory spoilage.
              </li>
              <li>
                <strong>Monetary Liability Cap:</strong> The total aggregate cumulative liability of
                AutoNex Technologies arising out of or related to these Terms, whether in contract,
                tort (including negligence), or statutory duty, shall not exceed the total
                subscription fees actually paid by the Restaurant to AutoNex Technologies during the{' '}
                <strong>three (3) months immediately preceding</strong> the event giving rise to
                liability.
              </li>
            </ul>
          </section>

          {/* Section 20 */}
          <section id="section-20" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">20. Indemnification</h2>
            <p>
              The Restaurant Operator agrees to defend, indemnify, and hold harmless AutoNex
              Technologies, its corporate officers, directors, employees, and technological partners
              from and against any third-party claims, liabilities, damages, losses, costs, or legal
              expenses (including reasonable legal counsel fees) arising out of or relating to:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                The Restaurant&apos;s breach of applicable laws, including food safety regulations
                (FSSAI) or tax remittance mandates (GST);
              </li>
              <li>
                Any food safety claims, food poisoning allegations, adulteration issues, or allergen
                reactions occurring from meals prepared by the Restaurant;
              </li>
              <li>
                Any unauthorized use, disclosure, or spam marketing of customer contact information
                extracted by the Restaurant from ORDINO;
              </li>
              <li>
                Physical cash drawer deficits, employee theft, or billing discrepancies arising
                inside the restaurant outlet.
              </li>
            </ul>
          </section>

          {/* Section 21 */}
          <section id="section-21" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              21. Dispute Resolution and Governing Law
            </h2>
            <p>
              <strong>Governing Law:</strong> These Terms and any dispute, controversy, or claim
              arising out of or relating to their interpretation or execution shall be governed by
              and construed in accordance with the substantive laws of the Republic of India.
            </p>
            <p>
              <strong>Amicable Resolution:</strong> In the event of any commercial dispute or
              controversy, the parties agree to first attempt resolution through good-faith
              executive negotiations within thirty (30) business days following written notice.
            </p>
            <p>
              <strong>Exclusive Judicial Jurisdiction:</strong> If amicable negotiations fail to
              resolve the controversy, the courts of competent jurisdiction located in{' '}
              <code>[City / State, India]</code> shall possess exclusive territorial and
              subject-matter jurisdiction to adjudicate all claims or disputes arising under these
              Terms.
            </p>
          </section>

          {/* Section 22 */}
          <section id="section-22" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              22. Changes and Modifications to Terms
            </h2>
            <p>
              AutoNex Technologies reserves the right to amend or update these Terms periodically to
              reflect evolving legal frameworks, technological capabilities, or updated commercial
              practices.
            </p>
            <p>
              When material revisions are made, we will provide notification through the
              administrative management console, via email, or by publishing a prominent advisory on
              our portal at least fourteen (14) days prior to the effective date. Continued access
              to or operation of ORDINO following the effective date constitutes conclusive
              acceptance of the amended Terms.
            </p>
          </section>

          {/* Section 23 */}
          <section id="section-23" className="space-y-4 border-t border-border pt-8">
            <h2 className="text-xl font-bold text-foreground">
              23. Contact Information & Legal Inquiries
            </h2>
            <p>
              For commercial inquiries, contractual communications, or legal notices, please contact
              AutoNex Technologies using the designated channels below:
            </p>

            <div className="rounded-xl border border-border bg-card/60 p-5 space-y-2 text-xs">
              <p>
                <strong>Operating Brand:</strong> AutoNex Technologies
              </p>
              <p>
                <strong>Product Name:</strong> ORDINO — The Complete Restaurant Operating Platform
              </p>
              <p>
                <strong>Legal Entity:</strong> [AutoNex Technologies Private Limited / Registered
                Entity Name]
              </p>
              <p>
                <strong>Registered Corporate Address:</strong> [Registered Office Address / Suite /
                Street / City / State / PIN Code, India]
              </p>
              <p>
                <strong>Corporate Portal:</strong>{' '}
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
                <strong>General Commercial Inquiries:</strong> contact@ordino.in |
                [contact@autonextechnologies.in]
              </p>
              <p>
                <strong>Legal & Compliance Department:</strong> legal@ordino.in
              </p>
              <p>
                <strong>Grievance & Redressal Officer:</strong> [Grievance Officer Name]
                (grievance@ordino.in)
              </p>
              <p>
                <strong>Service of Legal Process:</strong> [Legal Department / Registered Address as
                above]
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
            <Link href="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="font-semibold text-foreground hover:underline">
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
