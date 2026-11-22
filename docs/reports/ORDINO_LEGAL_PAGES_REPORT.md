# ORDINO — Legal Pages Implementation & Audit Report
**Product:** ORDINO — Powered by AutoNex Technologies  
**Mission:** Making Small Cities Digital  
**Execution Date:** November 19, 2026  
**Status:** **COMPLETE & VERIFIED**  
*(Strict Exclusion: Online payment gateway integrations like Razorpay are explicitly disclosed as under active development and not live)*

---

### 1. Executive Summary

Two complete, professional legal information pages—**Privacy Policy (`/privacy`)** and **Terms of Service (`/terms`)**—have been authored and integrated into the ORDINO restaurant operating platform. Both pages adhere strictly to the visual design, typography, dark/light themes, and official branding assets of ORDINO, and feature accessible table of contents quick navigation, responsive headers with brand logos, and structured legal prose tailored to the Indian regulatory framework.

In strict adherence to project directives:
- **Zero Live Payment Claims:** Live online payment gateway processing (including Razorpay) is explicitly and truthfully disclosed as **under active integration and not active** in the current production release. On-premises cash drawer collections and manually recorded UPI transactions are distinguished from automated gateway processing.
- **Truthful Identity & Placeholders:** Unverified legal entities, registered office addresses, and grievance officer names are clearly designated with bracketed configuration placeholders (e.g., `[AutoNex Technologies Private Limited]`, `[Registered Office Address / State / PIN Code, India]`) to prevent fabrication.
- **Full Responsive Compliance:** Automated Playwright headless Chrome testing verified **0 horizontal overflow** across all screen sizes (1920px desktop down to 390px mobile).

---

### 2. Pages Created & Sections Implemented

#### A. Privacy Policy (`/privacy`) — 17 Comprehensive Sections
**File:** `apps/web/src/app/privacy/page.tsx`  
**Route:** `http://localhost:3000/privacy` (HTTP 200)

| Section | Title | Key Governance & Technical Scope |
|---|---|---|
| **1** | Introduction & Company Identification | Identifies ORDINO and technology provider AutoNex Technologies (`https://autonextechnologies.in/`). |
| **2** | Scope of this Policy | Covers web portals, QR dining interfaces, KDS displays, and administrative consoles. |
| **3** | Categories of Information Collected | Details Restaurant business data, Staff account credentials, Diner contact data, Billing data, and Technical metrics. |
| **4** | How Information is Collected | Explains direct registration, counter entry, QR scan requests, and automated server logs. |
| **5** | Purposes and Legal Basis of Processing | Grounded in contractual necessity, statutory GST tax invoicing, and legitimate operational interests. |
| **6** | Restaurant vs. Customer Data Handling | Categorizes the Restaurant Operator as the **Data Fiduciary** and AutoNex Technologies as the **Data Processor** under the Digital Personal Data Protection Act, 2023 (DPDP Act). |
| **7** | QR Self-Ordering & Digital Menu Privacy | Details zero-install progressive web apps, signed cryptographic table tokens (`/t/[token]`), and ephemeral dining session tokens. |
| **8** | Kitchen, KDS & Billing Records | Operational routing of orders to kitchen displays; immutable billing snapshots and shift records. |
| **9** | Third-Party Service Providers & Subprocessors | Cloud hosting infrastructure (AWS/GCP/Supabase), SMS gateway delivery, and PostgreSQL data persistence. |
| **10** | Payment Information & Gateway Availability | **Truthful Disclosure:** Explains that payments currently operate via physical Cash and manual UPI. Discloses that online payment gateways (including Razorpay) are under active development and not live. |
| **11** | Data Retention & Deletion Protocols | Active tenant data lifecycle; statutory 6-year retention of GST tax invoices under Indian commercial law; post-termination purge protocol. |
| **12** | Information Security Measures | PostgreSQL Row Level Security (RLS) with 41 policies, Argon2id password hashing, stateless JWT tokens, and encrypted HttpOnly cookies. |
| **13** | Cookies & Local Session Storage | Essential HttpOnly authentication cookies, theme preferences, and customer local cart storage. |
| **14** | User Rights & Data Requests | Rights of access, correction, and erasure in alignment with the DPDP Act 2023. |
| **15** | Children’s Privacy | Commercial platform intended for authorized business operators; policy regarding minors dining at restaurant tables. |
| **16** | Changes to this Privacy Policy | 14-day advance notice for material amendments via administrative console or website advisory. |
| **17** | Contact Information & Grievance Redressal | Grievance Officer designation, contact emails, and statutory 48-hour acknowledgment / 30-day resolution window under the IT Act 2000. |

---

#### B. Terms of Service (`/terms`) — 23 Comprehensive Sections
**File:** `apps/web/src/app/terms/page.tsx`  
**Route:** `http://localhost:3000/terms` (HTTP 200)

| Section | Title | Key Commercial & Operational Scope |
|---|---|---|
| **1** | Introduction and Acceptance | Legally binding SaaS contract between AutoNex Technologies and subscribing restaurant operators. |
| **2** | Company and Product Identification | Identifies ORDINO, AutoNex Technologies, corporate entity status, and classification as pure B2B software provider (not a food aggregator or food business operator). |
| **3** | Eligibility and Account Registration | Commercial hospitality establishment criteria, 18+ legal capacity requirement, and truthfulness of registration information. |
| **4** | Restaurant Owner Responsibilities | Mandatory FSSAI food safety licensing, statutory GST invoicing and remittance, premises hardware security, and menu veracity. |
| **5** | Staff Accounts and Access Permissions | Multi-tier RBAC (Owner, Manager, Cashier, Waiter, Kitchen); 4–6 digit counter staff PIN security; strict liability of operator for staff actions. |
| **6** | Subscription and Plan Conditions | Evaluation trial rules, advance billing schedules, 3-day grace period, and **in-flight mid-meal dining session protection** during administrative suspension. |
| **7** | QR Ordering Functionality | Cryptographic table tokens, table token rotation capability to revoke stale or photographed QR codes, and acrylic tent tamper prevention. |
| **8** | Orders, Menu Pricing & Restaurant Responsibilities | Restaurant as sole **Merchant of Record**; real-time "86" out-of-stock management; bilateral customer-restaurant contract. |
| **9** | Kitchen and Billing Workflows | Direct-to-KDS queue routing; sequential ticket progression (`PENDING` → `SERVED`); **integer paise arithmetic (`₹1.00 = 100 paise`)** to prevent floating-point rounding errors. |
| **10** | Payments and Settlement Responsibilities | Cash drawer float declarations, shift cash handovers, Z-Reports; non-liability of AutoNex for physical cash deficits; non-banking disclosure. |
| **11** | Payment Gateway Availability | **Truthful Disclosure:** Online payment gateways (including Razorpay) are under integration and NOT active; restrictions on advertising online gateway processing; direct handling of refunds. |
| **12** | Customer Data & Privacy Responsibilities | Operator as Data Fiduciary under DPDP Act 2023; lawful use of diner telephone numbers strictly for billing; absolute prohibition of data resale or bulk spam marketing. |
| **13** | Acceptable Use Policy | Lawful hospitality and dining management purposes; compliance with IT Act 2000 and Consumer Protection Act 2019. |
| **14** | Prohibited Activities | Ban on reverse engineering, RLS bypass attempts, PIN brute forcing, token forgery, unauthorized multi-tenant cross-talk, and automated scraping. |
| **15** | Intellectual Property & ORDINO Branding | Software ownership by AutoNex Technologies; limited revocable license; restaurant retains ownership of uploaded menus and trademarks. |
| **16** | Service Availability, Maintenance & Offline Prerequisites | 99.5% operational uptime target; off-peak maintenance windows (02:00–05:00 IST); **mandatory restaurant internet connectivity prerequisite** (broadband + mobile backup). |
| **17** | Third-Party Services, Hardware & Devices | Operator responsibility for thermal receipt printers, tablets, and network infrastructure; disclaimer of carrier/telecom packet loss. |
| **18** | Account Suspension and Termination | Cancellation rights; suspension for material breach or default; 30-day post-termination structured data export window. |
| **19** | Limitation of Liability | Exclusion of consequential, punitive, or food-spoilage damages; **monetary liability capped at 3 months of subscription fees**. |
| **20** | Indemnification | Restaurant indemnifies AutoNex against food poisoning/hygiene claims (FSSAI), tax evasion (GST), diner privacy breaches, or physical cash shortages. |
| **21** | Dispute Resolution and Governing Law | Governed by substantive laws of the Republic of India; 30-day executive negotiation; exclusive jurisdiction of designated Indian courts. |
| **22** | Changes and Modifications to Terms | Right to amend with 14-day notice for material modifications. |
| **23** | Contact Information & Legal Inquiries | Configuration placeholders for legal entity, registered office address, Grievance Officer, and service of legal process. |

---

### 3. Public Footer Navigation Integration

Working links to both **Privacy Policy (`/privacy`)** and **Terms of Service (`/terms`)** were audited and confirmed across all public-facing pages:

| Page Route | Component / Path | Footer Status | Navigation Targets |
|---|---|:---:|---|
| `/` | `apps/web/src/app/page.tsx` | **VERIFIED** | `/privacy`, `/terms` |
| `/register` | `apps/web/src/app/register/page.tsx` | **VERIFIED** | `/privacy`, `/terms` |
| `/login` | `apps/web/src/app/login/page.tsx` | **VERIFIED** | `/privacy`, `/terms` |
| `/privacy` | `apps/web/src/app/privacy/page.tsx` | **VERIFIED** | `/privacy`, `/terms`, `https://autonextechnologies.in/` |
| `/terms` | `apps/web/src/app/terms/page.tsx` | **VERIFIED** | `/privacy`, `/terms`, `https://autonextechnologies.in/` |
| `/t/[token]` | `apps/web/src/app/t/[token]/page.tsx` | **VERIFIED** | `/privacy` (new tab), `/terms` (new tab) |

*Note: In accordance with product rules, legal links were intentionally NOT added to the authenticated dashboard sidebar to prevent navigation clutter during restaurant operations.*

---

### 4. Technical Verification & Audit Results

#### A. Automated Playwright Responsiveness & Overflow Audit
Executed via headless Google Chrome across 6 distinct standard viewports:

| Viewport | Device Profile | Target Width | `/privacy` Status & Width | `/terms` Status & Width | Horizontal Overflow | Result |
|---|---|:---:|:---:|:---:|:---:|:---:|
| **Desktop Full HD** | Standard Monitor | 1920px | 200 (1920px) | 200 (1920px) | `false` | **PASS** |
| **Laptop Widescreen** | MacBook / High-DPI | 1440px | 200 (1440px) | 200 (1440px) | `false` | **PASS** |
| **Laptop Standard** | Business Notebook | 1366px | 200 (1366px) | 200 (1366px) | `false` | **PASS** |
| **Tablet Landscape** | iPad Pro / Counter Display | 1024px | 200 (1024px) | 200 (1024px) | `false` | **PASS** |
| **Tablet Portrait** | iPad Mini / Waiter Tablet | 768px | 200 (768px) | 200 (768px) | `false` | **PASS** |
| **Mobile** | iPhone 12/13/14/15 | 390px | 200 (390px) | 200 (390px) | `false` | **PASS** |

- **Cross-Link Navigation:** Clicking `Terms of Service` from `/privacy` navigates successfully to `/terms`; clicking `Privacy Policy` from `/terms` navigates back to `/privacy`.
- **TOC Anchor Scrolling:** Clicking Table of Contents anchor links (e.g., `#section-10`) updates the URL hash and jumps directly to the designated section ID without page reload.
- **Mobile Header Optimization:** On mobile viewports (< 640px), the logo width adapts to `130px`, button text condenses to "Back" (hiding "to Home"), and nav links use compact padding, ensuring **zero horizontal overflow** (`document.documentElement.scrollWidth === 390px`).

#### B. TypeScript Compilation & Linting
- **`pnpm --filter @autonex/web typecheck`:** **0 errors** (`tsc --noEmit` exited with code 0).
- **`pnpm --filter @autonex/web lint`:** **0 errors, 0 warnings** (ESLint exited with code 0).
- **Metadata Export:** Both pages export standard Next.js `Metadata` objects containing descriptive page titles and SEO descriptions.

---

### 5. Missing Company Information & Configuration Placeholders

Because formal corporate registration documents were not finalized in the repository, clearly marked bracketed placeholders are utilized across both `/privacy` and `/terms`:

| Placeholder Token | Field Description | Recommended Value to Fill Upon Filing |
|---|---|---|
| `[AutoNex Technologies Private Limited / Registered Entity Name]` | Corporate Registered Name | Official Certificate of Incorporation entity name |
| `[Registered Office Address / Suite / Street / City / State / PIN Code, India]` | Official Registered Office Address | Address filed with the Ministry of Corporate Affairs (MCA) |
| `[City / State, India]` | Judicial Jurisdiction for Disputes | Municipal city of company headquarters (e.g., Pune, Maharashtra / Bengaluru, Karnataka) |
| `[Grievance Officer Name]` | Designated Grievance Officer | Name of designated legal/compliance officer required under Section 5(1) of IT Rules, 2021 |
| `[contact@autonextechnologies.in]` | Secondary Corporate Contact Email | Primary operational email registered on the official corporate domain |

---

### 6. Mandatory Indian Legal Review Items

Prior to public commercial onboarding or launching marketing campaigns, the following items must be reviewed and signed off by qualified Indian legal counsel:

1. **Digital Personal Data Protection Act, 2023 (DPDP Act) Readiness:**
   - Verify specific notice templates for dining customers when requesting mobile numbers for SMS receipts.
   - Confirm explicit data retention schedules for anonymizing customer dining records.
2. **Food Business Operator (FBO) Liability Insulation:**
   - Confirm that the terms adequately protect AutoNex Technologies from joint liability under the Food Safety and Standards Act (FSSAI) in the event of food adulteration or consumer health claims.
3. **Goods and Services Tax (GST) Liability Disclaimer:**
   - Ensure the disclaimer regarding restaurant tax invoicing shields the SaaS platform from restaurant non-remittance or tax misclassification audits under the Central Goods and Services Tax Act, 2017.
4. **Razorpay Live Activation Readiness:**
   - When merchant KYC is submitted and Razorpay gateway keys are formally provisioned, update Section 10 and Section 11 of both `/privacy` and `/terms` to reflect live payment processing, webhook idempotency, and the official refund/cancellation timeline policy.
5. **Consumer Protection (E-Commerce) Rules, 2020:**
   - Confirm that QR dine-in ordering is correctly classified as an on-premises technology facilitator rather than a remote e-commerce marketplace entity.

---

### 7. Files Changed in this Milestone

- `apps/web/src/app/privacy/page.tsx` — Full Privacy Policy (17 sections, responsive header, DPDP Act framing, bracketed placeholders).
- `apps/web/src/app/terms/page.tsx` — Full Terms of Service (23 sections, responsive header, Indian legal framework, bracketed placeholders).
- `apps/web/src/app/register/page.tsx` — Added public footer with Privacy Policy and Terms of Service links.
- `apps/web/src/app/login/page.tsx` — Added public footer with Privacy Policy and Terms of Service links.
- `apps/web/src/app/t/[token]/page.tsx` — Added Privacy Policy and Terms of Service links in diner view footer.
- `scripts/verify-legal-pages.cjs` — Automated HTTP and DOM section integrity auditor.
- `scripts/test-legal-responsive.cjs` — Playwright multi-viewport responsive and overflow auditor.
- `ORDINO_LEGAL_PAGES_REPORT.md` — This comprehensive documentation report.
