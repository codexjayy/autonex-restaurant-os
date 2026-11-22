# AutoNex Restaurant OS — Comprehensive UX & Navigation Architecture Audit

**Author:** Antigravity AI — Senior SaaS Product Architect & Restaurant-Tech UX Auditor  
**Audit Date:** November 18, 2026  
**Audit Type:** Read-Only Usability, Navigation, Role Experience & Feature Discoverability Evaluation  
**Status:** COMPLETE (Zero Code Changes — Pure Architecture & UX Assessment)  
**Target Product:** AutoNex Restaurant OS (Multi-Tenant Restaurant Platform)  

---

## Executive Summary

AutoNex Restaurant OS has assembled a remarkably solid and sophisticated architectural foundation. It features strict PostgreSQL Row-Level Security, multi-round KOT kitchen order synchronization, real-time WebSocket telemetry, 64-bit integer paise billing with 5% GST breakdown, an auditable Cash Drawer session engine with variance calculations, and 80mm thermal Z-Report receipt generation.

However, from a **Product UX, Navigation, and Restaurant Staff Ergonomics** standpoint, the platform currently exhibits significant friction that prevents it from feeling like a seamless, world-class SaaS product for both small single-outlet eateries and multi-branch chains.

### Top 5 Critical UX Blockers Identified
1. **Orphaned Staff Order Entry (`/dashboard/staff-order`):** A fully implemented, high-velocity waiter POS order entry module exists in the codebase (`apps/web/src/app/dashboard/staff-order/page.tsx`) but has **zero links** anywhere in the navigation shell or floor screens. It is completely invisible to users unless manually typed into the browser URL bar.
2. **Zero Role-Based Navigation Filtering:** The desktop and mobile sidebar (`apps/web/src/components/dashboard-shell.tsx`) renders the identical 11 navigation links for **every user role**. A floor waiter or kitchen line cook sees "Plan & Support", "Outlets", "Settings", "Cash Drawer", and "Team & Roles".
3. **Disorienting Staff PIN Login Experience:** To sign in via PIN on a floor tablet (`/login`), non-technical waiters and cooks are asked to enter a 36-character UUID (`"UUID of your outlet"`), creating an impossible daily login barrier.
4. **Overlapping & Confusing Mental Models:** "Tables & QR" (`/dashboard/tables`) and "Dining Floor" (`/dashboard/floor`) both feature table creation and modification workflows, causing cognitive dissonance for first-time owners.
5. **Misplaced Administrative Features in Operations:** "Plan & Support" (SaaS subscriptions, invoices, quotas, and support desk tickets) is housed inside `OPERATIONS_NAV` alongside kitchen display and cash drawer tools.

---

## 1. Existing Navigation Map

The navigation shell is defined in [apps/web/src/components/dashboard-shell.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/dashboard-shell.tsx#L55-L71):

```mermaid
flowchart TD
  subgraph Sidebar["AutoNex Dashboard Navigation"]
    subgraph Workspace["Workspace Navigation"]
      W1["Overview (/dashboard)"]
      W2["Outlets (/dashboard/outlets)"]
      W3["Team & Roles (/dashboard/team)"]
      W4["Settings (/dashboard/settings)"]
    end

    subgraph Operations["Operations Navigation"]
      O1["Menu Editor (/dashboard/menu)"]
      O2["Tables & QR (/dashboard/tables)"]
      O3["Dining Floor (/dashboard/floor)"]
      O4["Kitchen KDS (/dashboard/kds)"]
      O5["Billing & Payments (/dashboard/billing)"]
      O6["Cash Drawer (/dashboard/drawer)"]
      O7["Plan & Support (/dashboard/plan)"]
    end

    subgraph Platform["Platform (Super Admin Only)"]
      P1["Super Admin (/super-admin)"]
    end
  end

  subgraph Orphaned["Orphaned / Unlinked Routes"]
    OR1["Staff Assisted Ordering (/dashboard/staff-order)"]
  end

  subgraph CustomerFacing["Customer Experience"]
    C1["Customer QR Portal (/t/[token])"]
  end
```

### Complete Route Inventory

| Route | Label in Shell | Icon | Target Role Intended | Current Visibility |
|---|---|---|---|---|
| `/dashboard` | Overview | `LayoutDashboard` | Owner, Manager | Visible to ALL roles |
| `/dashboard/outlets` | Outlets | `Store` | Owner | Visible to ALL roles |
| `/dashboard/team` | Team & Roles | `Users` | Owner, Manager | Visible to ALL roles |
| `/dashboard/settings` | Settings | `Settings` | Owner, Manager | Visible to ALL roles |
| `/dashboard/menu` | Menu Editor | `UtensilsCrossed` | Owner, Manager, Chef | Visible to ALL roles |
| `/dashboard/tables` | Tables & QR | `QrCode` | Owner, Manager | Visible to ALL roles |
| `/dashboard/floor` | Dining Floor | `Building2` | Manager, Waiter, Cashier | Visible to ALL roles |
| `/dashboard/kds` | Kitchen KDS | `ChefHat` | Kitchen Staff, Manager | Visible to ALL roles (Full-screen) |
| `/dashboard/billing` | Billing & Payments | `ReceiptIndianRupee` | Cashier, Manager | Visible to ALL roles |
| `/dashboard/drawer` | Cash Drawer | `Wallet` | Cashier, Manager, Owner | Visible to ALL roles |
| `/dashboard/plan` | Plan & Support | `CreditCard` | Owner | Visible to ALL roles |
| `/dashboard/staff-order` | *(None — Unlinked)* | *(None)* | Waiter, Cashier | **0 links — Orphaned** |
| `/t/[token]` | Customer QR Ordering | *(N/A)* | Customer (Table QR scan) | Public QR access token |
| `/login` | Sign In | *(N/A)* | All Users (Password or PIN) | Public auth gateway |
| `/register` | Restaurant Onboarding | *(N/A)* | New Owner | Public registration |
| `/super-admin` | Super Admin | `ShieldCheck` | Platform Admin | Conditioned on `isSuperAdmin` |

---

## 2. Module-by-Module UX Assessment

### 2.1 Workspace Overview (`/dashboard`)
- **Primary Purpose:** Central hub displaying restaurant verification status, subscription life, live operational KPIs, onboarding progress, and recent activity telemetry.
- **Strengths:**
  - High-visibility onboarding checklist (6 steps synced with live DB telemetry).
  - Prominent verification status banner (`PENDING_APPROVAL`, `SUSPENDED`, `ACTIVE`).
  - Real-time KPI metrics (Staff count, total tables, menu count, today's orders, today's revenue).
  - Quick operations shortcuts to Menu, Tables, KDS, and Settings.
- **UX Friction Points:**
  - **Overwhelming for Floor Staff:** When a cashier or waiter signs in, they land on `/dashboard` and see subscription expiry days, platform approval status, and revenue totals, which are irrelevant to their daily shift duties.
  - **Checklist Link Inconsistency:** Checklist step 4 ("Add dining floor tables") links to `/dashboard/floor` instead of `/dashboard/tables`, where table setup actually happens.

### 2.2 Live Dining Floor (`/dashboard/floor`)
- **Primary Purpose:** Real-time visual table grid for floor managers and captains to track occupancy, customer join PINs, order rounds, guest approvals, and table session lifecycle stages.
- **Strengths:**
  - Clear color-coded table states (`AVAILABLE` green, `OCCUPIED` orange, `RESERVED` amber, `CHECKOUT_LOCKED` purple, `SETTLED` sky-blue).
  - WebSocket auto-reconnect with visual indicator (`Wifi` / `WifiOff`).
  - Granular session balance display (`estimatedTotalPaise`).
  - Multi-round KOT item status tracking (`NEW`, `PREPARING`, `READY`, `SERVED`).
- **UX Friction Points:**
  - **Redundant Table Creation:** Includes an entire "Add Table" modal and form that duplicates `/dashboard/tables`.
  - **Missing "Take Order" Action:** When a table is `AVAILABLE` or `OCCUPIED`, there is no direct button to "Take Order / Add Items" (which should navigate to `/dashboard/staff-order?tableId=...`). Waiters must manually navigate or rely on customer QR scans.
  - **Extreme Vertical Density:** On busy floors (20+ tables), long lists of order items inside cards push content down.

### 2.3 Tables & QR Configuration (`/dashboard/tables`)
- **Primary Purpose:** Back-of-house table setup, seating capacity configuration, floor section assignment, and QR code sticker generation / bulk PDF sheet export.
- **Strengths:**
  - Instant client-side QR preview with custom canvas branding sticker download (PNG).
  - Server-side bulk 80mm/A4 PDF generation with protected access.
  - Token renewal / rotation capabilities.
- **UX Friction Points:**
  - **Confusion with "Dining Floor":** New owners are unsure whether to configure tables in "Tables & QR" or "Dining Floor".
  - **Labeling:** "Tables & QR" sounds like an operations screen rather than a "Floor Plan & QR Setup" configuration screen.

### 2.4 Staff-Assisted Ordering (`/dashboard/staff-order`) — *The Hidden Gem*
- **Primary Purpose:** Waiter / Floor Captain tablet POS for taking orders, selecting menu items, customizing modifiers, and firing KOTs to kitchen stations.
- **Strengths:**
  - Category filter pills, instant live search, dietary indicators (Veg/Non-Veg/Vegan).
  - Cart drawer with quantity increment/decrement and modifier breakdown.
  - Table selection matrix with occupancy status and pending QR guest counters.
- **UX Blocker:**
  - **Completely Orphaned:** The page is fully implemented ([apps/web/src/app/dashboard/staff-order/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/staff-order/page.tsx)) but has **no link** in the navigation sidebar, overview page, or dining floor cards!

### 2.5 Kitchen Display System (`/dashboard/kds`)
- **Primary Purpose:** Full-screen station-based order management for kitchen cooks and chefs.
- **Strengths:**
  - Deliberately bypasses the standard sidebar for a full-screen touchscreen layout.
  - Audio chime notifications for incoming orders (`playKdsChime`).
  - Delay alerting: 8 minutes (yellow warning border) and 15 minutes (flashing red alert).
  - Trilingual i18n support: English, Hindi, and Gujarati.
  - Station routing filters (Hot Kitchen, Cold Kitchen, Bar, Bakery, Desserts).
- **UX Friction Points:**
  - No default landing redirect for users with role `KITCHEN`. They still land on `/dashboard` upon login and must find and click "Kitchen KDS".

### 2.6 Billing & Payments (`/dashboard/billing`)
- **Primary Purpose:** POS settlement counter for generating invoices, applying discounts, recording cash/UPI/card payments, and printing customer receipts.
- **Strengths:**
  - Unbilled active tables notification strip at top with estimated totals.
  - Live GST tax calculation with CGST/SGST split and round-off option.
  - Cash Drawer closed warning banner with direct jump to open shift.
  - Detailed audit trail for voids and discounts.
- **UX Friction Points:**
  - **Tax Configuration Embedded in Billing:** Cashiers are greeted by an embedded form to change outlet GSTIN, tax mode, and GST rate (lines 1450–1520), which belongs in Settings. Cashiers should not be tempted or distracted by tax reconfiguration while checking out guests.
  - **Left Rail Stacking on Tablets:** In portrait tablet orientation, the 5-tab bills list stacks on top of the active bill workspace, forcing cashiers to scroll past dozens of bills.

### 2.7 Cash Drawer & Daily Z-Report (`/dashboard/drawer`)
- **Primary Purpose:** Cash management, float tracking, petty cash logging, shift closing, and thermal Z-Report generation.
- **Strengths:**
  - Clear visual metrics: Opening Float, Cash Sales, Cash In, Cash Out, Expected Cash.
  - Live variance calculation in Close Shift modal (`Balanced`, `Over`, `Short`).
  - One-click 80mm PDF download for shift sign-off.
- **UX Friction Points:**
  - Denomination breakdown calculator (counting 500s, 200s, 100s) is currently manual, requiring cashiers to sum physical bills before entering the total.

### 2.8 Menu Editor (`/dashboard/menu`)
- **Primary Purpose:** Categorization, dish creation, pricing, modifier groups, and kitchen station routing.
- **Strengths:**
  - Dietary badges, category reordering with up/down arrows.
  - Deep modifier configuration (single/multiple select, min/max limits, price deltas).
  - Instant in-stock and active toggles.
- **UX Friction Points:**
  - Modifiers form is nested deeply inside the dish modal, making bulk modifier assignments (e.g. applying "Extra Cheese" to 20 pizzas) repetitive.

### 2.9 Outlets Management (`/dashboard/outlets`)
- **Primary Purpose:** Multi-branch restaurant administration, creating branch locations, managing timezones and physical addresses.
- **Strengths:**
  - Clean card-based branch overview with copyable outlet UUIDs and quick outlet switching.
- **UX Friction Points:**
  - Outlet switching exists in two places: the top header dropdown and the Outlets card list.

### 2.10 Team & Staff Management (`/dashboard/team`)
- **Primary Purpose:** Staff invitations via magic link, direct offline PIN onboarding, and role-capability matrix review.
- **Strengths:**
  - Direct PIN creation allows owners to onboard floor staff in 10 seconds without requiring staff email addresses.
- **UX Friction Points:**
  - Named "Team & Roles" in navigation, but mostly used for daily staff roster management.

### 2.11 Settings & Configuration (`/dashboard/settings`)
- **Primary Purpose:** Restaurant organization defaults, outlet tax rules, KDS language preferences, and active login session revocations.
- **Strengths:**
  - Combines user profile, brand defaults, and outlet-specific tax settings cleanly.
- **UX Friction Points:**
  - Form submission buttons are active for all roles; non-owner users only find out they lack permission after hitting save and receiving a 403 error.

### 2.12 Plan, Telemetry & Support (`/dashboard/plan`)
- **Primary Purpose:** Subscription plan details, quota tracking, invoices, daily summary export, and support ticket desk.
- **Strengths:**
  - In-app support ticketing with full reply thread history.
  - Real-time quota usage telemetry.
- **UX Friction Points:**
  - **Severely Misplaced:** Located in `OPERATIONS_NAV` alongside KDS and Dining Floor instead of Workspace settings.

### 2.13 Login & Staff Authentication (`/login`)
- **Primary Purpose:** Dual-mode authentication (Email/Password for owners; Phone/PIN for floor staff).
- **Strengths:**
  - Fast tab switcher between Account Sign In and Staff PIN Sign In.
- **UX Blocker:**
  - **The "Outlet ID" Input Field:** The PIN form asks line staff for an `Outlet ID` with placeholder `"UUID of your outlet"`. Floor staff do not know or remember 36-character UUIDs. The device should persist the outlet ID in `localStorage` after first setup, or allow selecting from a dropdown of outlets.

---

## 3. Role-Wise Usability Assessment

```mermaid
quadrantChart
  title AutoNex Role Usability vs Feature Relevance
  x-axis Low Relevance --> High Relevance
  y-axis High Friction --> Low Friction
  quadrant-1 Ideal Experience
  quadrant-2 Over-Privileged / Distracted
  quadrant-3 High Frustration
  quadrant-4 Needs Refinement
  "Owner (Admin)": [0.85, 0.75]
  "Manager (Operations)": [0.80, 0.70]
  "Cashier (Counter)": [0.65, 0.55]
  "Waiter (Floor)": [0.30, 0.25]
  "Kitchen Cook": [0.35, 0.40]
```

### 1. Restaurant Owner
- **Current Experience:** Very strong. The owner has access to all screens, onboarding guidance, subscription details, and multi-outlet management.
- **Deficiencies:** Lacks an aggregated multi-outlet reporting dashboard. Finding daily summaries requires digging into `/dashboard/plan`.

### 2. Restaurant Manager
- **Current Experience:** Good. Managers can oversee dining floor tables, manage staff, handle voids/discounts, and review KDS.
- **Deficiencies:** Overwhelmed by owner-specific settings (Subscription Plan, Platform Approval modals, Organization defaults).

### 3. Cashier
- **Current Experience:** Moderate. The billing page is fast and supports cash drawer status tracking.
- **Deficiencies:** Distracted by embedded tax settings forms in the billing screen. Sidebar contains 8 items they never use.

### 4. Waiter / Captain
- **Current Experience:** **Poor / High Friction.**
  - When a waiter logs in, they land on the owner's Overview page.
  - The waiter's primary tool (`/dashboard/staff-order`) is **nowhere in the sidebar**.
  - Waiters must navigate to "Dining Floor" and can only monitor tables, not easily create new orders.
  - Waiters see "Outlets", "Settings", and "Plan & Support" in their navigation.

### 5. Kitchen Staff
- **Current Experience:** **Fragmented.**
  - The KDS screen itself is fantastic (full-screen, audio chime, multilingual).
  - However, the login flow drops cooks on the Overview dashboard. They must find "Kitchen KDS" in the sidebar every time they log in.

---

## 4. Critical Usability Problems

### Problem 1: Orphaned Staff Order Entry (Severity: Critical)
- **Location:** [apps/web/src/app/dashboard/staff-order/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/staff-order/page.tsx)
- **Issue:** The staff assisted ordering screen has zero links in `dashboard-shell.tsx` or `floor/page.tsx`.
- **Impact:** Restaurant staff cannot take walk-in or phone orders from the dashboard unless customers scan QR codes.

### Problem 2: Zero Role-Based Navigation Scoping (Severity: High)
- **Location:** [apps/web/src/components/dashboard-shell.tsx#L423-L439](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/dashboard-shell.tsx#L423-L439)
- **Issue:** All 11 navigation links are rendered unconditionally for all users.
- **Impact:** Cluttered UI for waiters and cashiers; accidental clicks on administrative screens; cognitive overload.

### Problem 3: Staff PIN Login Demands Raw Outlet UUID (Severity: High)
- **Location:** [apps/web/src/app/login/page.tsx#L269-L280](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/login/page.tsx#L269-L280)
- **Issue:** Staff PIN login requires typing a 36-character UUID string.
- **Impact:** Line cooks and waiters cannot log into counter or floor tablets without manager assistance.

### Problem 4: Duplicate Table Setup Mental Model (Severity: Medium)
- **Location:** `/dashboard/tables` vs `/dashboard/floor`
- **Issue:** Tables are created and edited in two different screens with different layouts.
- **Impact:** Beginners do not understand the difference between table configuration and live floor monitoring.

### Problem 5: Tax Configuration Clutter on Billing POS (Severity: Medium)
- **Location:** [apps/web/src/app/dashboard/billing/page.tsx#L1450-L1522](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/billing/page.tsx#L1450-L1522)
- **Issue:** Form for changing GSTIN, tax mode, and GST percentage is embedded in the live checkout view.
- **Impact:** Visual clutter and risk of cashier tampering with legal tax settings.

### Problem 6: Misplaced "Plan & Support" in Operations (Severity: Low)
- **Location:** [apps/web/src/components/dashboard-shell.tsx#L69](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/dashboard-shell.tsx#L69)
- **Issue:** Account subscription billing is categorized as daily restaurant operations.
- **Impact:** Misleading categorization that breaks SaaS IA conventions.

---

## 5. Recommended Navigation Structure

To resolve these issues without hiding functionality, the information architecture should clearly distinguish **Daily High-Velocity Operations** from **Setup & Management**, dynamically filtered by role.

### Proposed 4-Section IA

```mermaid
flowchart TD
  subgraph TargetNav["Target Information Architecture"]
    subgraph S1["1. Live Operations (Shift Team)"]
      D1["Live Floor (/dashboard/floor)"]
      D2["Take Order POS (/dashboard/staff-order)"]
      D3["Kitchen KDS (/dashboard/kds)"]
      D4["Billing & Register (/dashboard/billing)"]
      D5["Cash Drawer Shifts (/dashboard/drawer)"]
    end

    subgraph S2["2. Restaurant Catalog (Setup)"]
      C1["Menu Catalog (/dashboard/menu)"]
      C2["Floor Plan & QR (/dashboard/tables)"]
    end

    subgraph S3["3. Business & Insights (Management)"]
      B1["Overview & KPIs (/dashboard)"]
      B2["Sales & Reports (/dashboard/reports)"]
      B3["Staff & Shifts (/dashboard/team)"]
      B4["Outlets & Branches (/dashboard/outlets)"]
    end

    subgraph S4["4. Organization & Account"]
      A1["Settings & Tax (/dashboard/settings)"]
      A2["Subscription & Invoices (/dashboard/plan)"]
      A3["Help & Support (/dashboard/support)"]
    end
  end
```

### Role-Based Visibility Matrix

| Screen | Owner | Manager | Cashier | Waiter | Kitchen |
|---|:---:|:---:|:---:|:---:|:---:|
| **Take Order POS (`/staff-order`)** | Yes | Yes | Yes | **Primary (Landing)** | No |
| **Live Floor (`/floor`)** | Yes | Yes | Yes | Yes | No |
| **Kitchen KDS (`/kds`)** | Yes | Yes | No | No | **Primary (Landing)** |
| **Billing & POS (`/billing`)** | Yes | Yes | **Primary (Landing)** | View only | No |
| **Cash Drawer (`/drawer`)** | Yes | Yes | Yes | No | No |
| **Menu Catalog (`/menu`)** | Yes | Yes | View only | View only | View only |
| **Floor Plan & QR (`/tables`)** | Yes | Yes | No | No | No |
| **Workspace Overview (`/dashboard`)** | **Primary (Landing)** | **Primary (Landing)** | No | No | No |
| **Staff & Shifts (`/team`)** | Yes | Yes | No | No | No |
| **Outlets (`/outlets`)** | Yes | No | No | No | No |
| **Settings & Tax (`/settings`)** | Yes | View only | No | No | No |
| **Subscription Plan (`/plan`)** | Yes | No | No | No | No |

---

## 6. Quick Wins vs. Major Redesigns

### Quick Wins (Low Effort, High Immediate Impact)
1. **Surface `/dashboard/staff-order` in the Navigation:** Add `{ label: 'Take Order POS', href: '/dashboard/staff-order', icon: ShoppingBag }` to `OPERATIONS_NAV`.
2. **Add "Take Order" Button to Table Cards:** In `/dashboard/floor`, add an action button on occupied/available table cards that links directly to `/dashboard/staff-order?tableId=<id>`.
3. **Remember Outlet ID on PIN Login:** Store `last_outlet_id` in `localStorage` when on the login page, automatically populating the Outlet ID field for staff members.
4. **Relocate "Plan & Support":** Move `/dashboard/plan` from `OPERATIONS_NAV` to `WORKSPACE_NAV`.
5. **Clean Up Billing Top Strip:** Remove the embedded tax configuration form from `/dashboard/billing` and replace it with a small settings link (`"Configure GST in Settings"`).
6. **Default Role Landing Routes:**
   - Waiter logs in $\rightarrow$ redirects directly to `/dashboard/staff-order`.
   - Kitchen logs in $\rightarrow$ redirects directly to `/dashboard/kds`.
   - Cashier logs in $\rightarrow$ redirects directly to `/dashboard/billing`.

### Major Redesigns (Strategic Product Evolution)
1. **Unified Table Management:** Consolidate `/dashboard/tables` and `/dashboard/floor` into a single module with two tabs: `Live Floor Matrix` and `Layout & QR Setup`.
2. **Dedicated Mobile POS View:** Redesign `/dashboard/staff-order` with a collapsible mobile bottom-sheet cart for handheld Android/iOS waiter devices.
3. **Centralized Analytics Hub:** Extract daily sales summaries, tender distributions, and GST reports into a dedicated `/dashboard/reports` analytics page.
4. **Terminal Pairing Mode:** Allow POS terminals to be "paired" once via QR code, removing the need for manual Outlet ID entry forever.

---

## 7. Features That Must Remain Prominently Discoverable

To maintain commercial SaaS competitiveness against platforms like Toast, Petpooja, and Clover, the following advanced capabilities must **never** be buried or simplified away:
1. **Multi-Station Kitchen Routing:** Dish-level routing to Hot Kitchen, Bar, Bakery, and Desserts.
2. **Item-Level GST Breakdown:** Dynamic CGST/SGST audit capabilities supporting multi-tier tax rates.
3. **Cash Drawer Reconciliation & Z-Reports:** Strict integer paise variance calculation, handover override, and 80mm printable receipts.
4. **QR Ordering Guest Approval & PIN:** Rotating table join codes and waiter authorization controls for fraud prevention.
5. **Direct Offline PIN Staff Onboarding:** Fast phone + PIN onboarding without requiring email addresses.
6. **Bulk Table QR Sticker Export:** Instant printable sheets and PNG stickers.
7. **In-App Support Case Desk:** Integrated ticketing with ticket history and threaded replies.

---

## 8. Three-Level Experience Structure

Rather than creating artificial UI modes, AutoNex should adapt its UX dynamically across three user stages:

### Level 1: Guided (Onboarding & First-Time Operators)
- **Target Audience:** First-time owners setting up a single small café or cloud kitchen.
- **Experience Characteristics:**
  - Active Onboarding Checklist on dashboard with progress percentages.
  - "Next Step" prompts across empty states (e.g., if no menu exists, a clear call-to-action button to "Add First Dish").
  - Sensible defaults (5% GST exclusive, Main Branch, Indian Rupee currency).

### Level 2: Professional (Daily Shift Operations)
- **Target Audience:** Cashiers, floor captains, waiters, and kitchen cooks during live service.
- **Experience Characteristics:**
  - Role-gated landing screens (POS for waiters, KDS for kitchen, Register for cashiers).
  - High-contrast visual cues, large touch targets (minimum 48px), and keyboard shortcuts.
  - Audio chimes on KDS and instant status badges.
  - Cash drawer open/closed warnings on billing checkout.

### Level 3: Advanced (Multi-Outlet Chains & Business Owners)
- **Target Audience:** General managers, multi-unit franchisees, and chain operators.
- **Experience Characteristics:**
  - Instant branch switcher in top navigation with zero reload friction.
  - Granular RBAC permissions matrix.
  - Organization-wide tax and currency defaults with per-outlet overrides.
  - Exportable CSV/PDF financial summaries for accounting and audit reconciliation.

---

## 9. Evidence: Files & Screens Inspected

The following source files were directly inspected to produce this audit:

| Module / Component | Inspected Source File | Lines of Code |
|---|---|:---:|
| **Navigation Shell** | [apps/web/src/components/dashboard-shell.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/dashboard-shell.tsx) | 535 lines |
| **Workspace Overview** | [apps/web/src/app/dashboard/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/page.tsx) | 871 lines |
| **Billing & Payments** | [apps/web/src/app/dashboard/billing/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/billing/page.tsx) | 3,121 lines |
| **Dining Floor Live** | [apps/web/src/app/dashboard/floor/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/floor/page.tsx) | 1,831 lines |
| **Kitchen KDS** | [apps/web/src/app/dashboard/kds/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/kds/page.tsx) | 1,977 lines |
| **Staff Order POS** | [apps/web/src/app/dashboard/staff-order/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/staff-order/page.tsx) | 677 lines |
| **Tables & QR Setup** | [apps/web/src/app/dashboard/tables/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/tables/page.tsx) | 1,482 lines |
| **Menu Editor** | [apps/web/src/app/dashboard/menu/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/menu/page.tsx) | 1,340 lines |
| **Outlets Management** | [apps/web/src/app/dashboard/outlets/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/outlets/page.tsx) | 397 lines |
| **Team & Roles** | [apps/web/src/app/dashboard/team/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/team/page.tsx) | 541 lines |
| **Settings & Tax** | [apps/web/src/app/dashboard/settings/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/settings/page.tsx) | 477 lines |
| **Plan & Support** | [apps/web/src/app/dashboard/plan/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/plan/page.tsx) | 592 lines |
| **Customer QR Order** | [apps/web/src/app/t/[token]/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/t/[token]/page.tsx) | 1,573 lines |
| **Login & Staff PIN** | [apps/web/src/app/login/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/login/page.tsx) | 341 lines |
| **Registration** | [apps/web/src/app/register/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/register/page.tsx) | 320 lines |

---

## 10. Prioritized Roadmap & Recommendations

```mermaid
gantt
  title AutoNex UX Roadmap
  dateFormat  X
  axisFormat %d
  section Quick Wins
  Surface /dashboard/staff-order in navigation :active, 0, 1
  Remember last Outlet ID for Staff PIN login   :active, 1, 2
  Relocate Plan & Support to Workspace section   :active, 2, 3
  Role-based default landing routes (Waiter/KDS/Cashier) :active, 3, 4
  section Strategic Polish
  Role-gated sidebar navigation filtering        : 4, 6
  Remove embedded Tax form from Billing POS      : 6, 8
  Add "Take Order" action to Dining Floor cards  : 8, 10
  section Future Platform Upgrades
  Unified Floor Plan & QR Setup screen           : 10, 14
  Mobile Bottom-Sheet Cart for Waiter POS        : 14, 18
  Denomination Breakdown Calculator in Cash Drawer: 18, 20
```

1. **Immediate Priority (Sprint 1): Fix the 3 Severe Friction Points**
   - Expose the orphaned `/dashboard/staff-order` route in `OPERATIONS_NAV` as **"Take Order POS"**.
   - Store the last selected `outletId` in browser storage so non-technical staff logging in via PIN only type their phone number and 4-digit PIN, eliminating UUID friction.
   - Set role-specific default redirects upon login (e.g., Waiters straight to POS, Cooks straight to KDS).
2. **Secondary Priority (Sprint 2): Clean Up Navigation Scoping & Page Clutter**
   - Move `/dashboard/plan` out of `OPERATIONS_NAV` and into `WORKSPACE_NAV`.
   - Filter sidebar navigation items based on the authenticated user's role (`OWNER`, `MANAGER`, `CASHIER`, `WAITER`, `KITCHEN`).
   - Remove the embedded tax configuration form from the top of the Billing page to protect cashiers from configuration distraction.
3. **Long-Term Platform Enhancement (Sprint 3): Ergonomic Redesigns**
   - Unify Table configuration and Floor monitoring into a cohesive two-tab experience.
   - Add denomination breakdown counting to the Cash Drawer Close Shift modal.

