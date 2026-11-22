# AutoNex Restaurant OS — Owner Analytics & Business Reports Report

> **Product Mission:** Making Small Cities Digital  
> **Product Tagline:** Smart Restaurant Management. Made Simple.  
> **Module:** Owner Analytics & Executive Business Reports  
> **Status:** Fully Implemented, Integrated, and 100% Verified  
> **Date:** November 19, 2026  

---

## 1. Executive Summary

The **Owner Analytics & Business Reports** module for AutoNex Restaurant OS delivers a fast, transparent, and integer-safe business intelligence suite designed specifically for small-city Indian restaurant owners and multi-outlet operators. 

In small-city restaurants, owners need immediate clarity on their daily gross and net collections, peak customer rush hours, top-selling dishes, and cash vs digital (UPI/Card) reconciliation without requiring accounting or data science expertise.

This implementation connects directly to authoritative database records (`Bill`, `BillLine`, `Order`, `PaymentAttempt`, `CashDrawerSession`, `CashMovement`, and `ZReport`), eliminates any floating-point drift by computing all monetary values strictly in integer paise, respects Indian Standard Time (`Asia/Kolkata`, UTC+05:30) business day boundaries, enforces strict multi-tenant RLS and RBAC, and clearly distinguishes gross receipts from operational profit.

---

## 2. Audit of Existing Systems & Authoritative Sources

Before building new capabilities, an in-depth audit of the AutoNex data models and services was conducted:

| Existing Entity | Purpose & Authoritative Data Reused |
| :--- | :--- |
| `Bill` | Canonical source for sales calculations: `subtotalPaise`, `discountPaise`, `discountReason`, `refundedPaise`, `cgstPaise`, `sgstPaise`, `totalPaise`, `paidPaise`, `status` (`PAID`, `VOID`), `paidAt`. |
| `BillLine` | Line-level item snapshots: `description` (historical name), `unitAmountPaise` (historical price), `lineAmountPaise`, `taxAmountPaise`, `gstRateBps`. |
| `Order` | Order source (`CUSTOMER_QR`, `STAFF_POS`), kitchen status (`CANCELLED`, `SERVED`), and hourly volume. |
| `PaymentAttempt` | Multi-channel collections: `CASH`, `UPI_GATEWAY`, `UPI_MANUAL`, `CARD`. Succeeded payments only. |
| `CashDrawerSession` | Physical cash drawer control: `openingFloatPaise`, `closingActualPaise`, `closingExpectedPaise`, `variancePaise`, `status`. |
| `CashMovement` | Authoritative cash flows: `SALE`, `EXPENSE` (petty cash vouchers), `ADD` (float replenishment), `DROP` (safe drops). |
| `ZReport` | End-of-day register closing snapshots and audit trails. |

---

## 3. Core Principles & Business Logic (`@autonex/shared`)

All business logic and math calculations are centralized in `packages/shared/src/reports.ts`, covered by comprehensive automated tests:

### 3.1 Financial Definitions & Integrity
- **Gross Sales:** The sum of all bill item subtotals before any discounts or refunds.
- **Discounts:** Total price reductions granted (separated into promotional coupon codes vs manual manager waivers).
- **Refunds:** Monies returned to customers from cancelled or adjusted orders.
- **Net Sales:** $\text{Gross Sales} - \text{Discounts} - \text{Refunds}$.
- **Average Order Value (AOV):** $\frac{\text{Net Sales}}{\text{Paid Order Count}}$ (integer-safe, avoiding division by zero).
- **Statutory Clarification (Revenue $\neq$ Profit):** Revenue represents total receipts and does not equal operational profit. Net profit requires deducting ingredient food costs, staff salaries, utilities, and store rent.
- **GST Statutory Note:** The GST Summary is an operational report for internal bookkeeping and does not constitute a statutory GSTR-1 or GSTR-3B tax filing.

### 3.2 Timezone & Business Day Handling (`Asia/Kolkata`, UTC+05:30)
In India, restaurants operate past midnight. Calculations strictly convert between IST calendar days and UTC ISO boundaries:
- A date string `2026-11-19` corresponds to:
  - Start: `2026-11-18T18:30:00.000Z`
  - End: `2026-11-19T18:29:59.999Z`
- Presets supported: `today`, `yesterday`, `last7days`, `thismonth`, and `custom` (arbitrary start and end dates).

### 3.3 Cash Drawer & Digital Payment Physical Separation
A strict separation rule is implemented:
- **Expected Drawer Cash** = $\text{Opening Float} + \text{Cash Sales} + \text{Manual Cash In} - \text{Cash Drops} - \text{Petty Cash Expenses}$.
- **Non-Cash Separation:** UPI Gateway, UPI Manual, and Card transactions settle directly to the restaurant's bank account and are **never added** to physical drawer cash.

---

## 4. Architecture & Endpoints

### 4.1 Permissions (`@autonex/permissions`)
- `REPORTS_READ` (`reports:read`): Granted to `OWNER`, `MANAGER`, and `SUPER_ADMIN`.
- `REPORTS_EXPORT` (`reports:export`): Granted to `OWNER`, `MANAGER`, and `SUPER_ADMIN`.
- `WAITER` and `CASHIER` roles are blocked from accessing owner reports.

### 4.2 API Controller Endpoints (`apps/api/src/modules/reports/`)
All routes require JWT authentication, Tenant scoping, and `@Roles(StaffRole.OWNER, StaffRole.MANAGER)`:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/reports/overview` | Executive KPI dashboard with sales, payments, discounts, refunds, and AOV. |
| `GET` | `/api/v1/reports/sales` | Time-series daily sales, outlet comparisons, channel breakdown, payment distribution. |
| `GET` | `/api/v1/reports/items` | Bestsellers, slow-moving items, and category revenue contribution. |
| `GET` | `/api/v1/reports/hourly` | 24-hour business distribution (0 to 23), identifying peak rush periods. |
| `GET` | `/api/v1/reports/cash-drawer` | Drawer session reconciliation, expected vs actual cash, petty cash expenses. |
| `GET` | `/api/v1/reports/gst-tax` | Dynamic multi-slab GST breakdown (Taxable amount, CGST, SGST, Total tax). |
| `GET` | `/api/v1/reports/discounts-refunds` | Audit log of manual discounts, coupon redemptions, refunds, and voided bills. |
| `GET` | `/api/v1/reports/export` | Formatted CSV export with restaurant branding, date range, and totals. |

---

## 5. Web Frontend Experience (`apps/web/src/app/dashboard/reports/page.tsx`)

A dedicated analytics portal was built at `/dashboard/reports` featuring:

1. **Date Range Filter Bar:**
   - Quick presets: **Today**, **Yesterday**, **Last 7 Days**, **This Month**, and **Custom Range**.
   - Outlet selector for multi-branch restaurant owners.
   - Live CSV Export button.
2. **Revenue $\neq$ Profit Educational Banner:**
   - Prominently informs owners that sales revenue is not profit and explains the formula: $\text{Net Sales} = \text{Gross Sales} - \text{Discounts} - \text{Refunds}$.
3. **Tabbed Analytics View:**
   - **Overview:** 6 KPI metric cards (Gross Sales, Net Sales, Paid Orders, Average Order Value, Physical Cash, Digital UPI/Card), Collections breakdown, and Sales waterfall.
   - **Daily Sales:** Detailed daily sales ledger with Gross, Discounts, Refunds, Net Sales, Tax, and Order counts.
   - **Item Performance:** Top 10 Bestsellers with visual share bars and Slow-moving menu items needing attention.
   - **Hourly Analysis:** 24-hour visual bar chart highlighting peak lunch (12:00–15:00) and dinner (19:00–22:00) rush hours.
   - **Cash Drawer Audit:** Register session status, opening float, cash sales, petty expenses, and drawer variance.
   - **GST Tax Summary:** Multi-slab tax breakdown table (5%, 12%, 18%) with taxable values and CGST/SGST splits, plus statutory GSTR non-filing disclaimer.
   - **Discounts & Refunds:** Chronological audit list of voided bills, customer refunds, and discount reasons.

---

## 6. Comprehensive Verification & Test Results

### 6.1 Shared Unit Tests (`@autonex/shared`)
- **Suite:** `packages/shared/src/reports.spec.ts`
- **Result:** 10 test suites, 48 total tests passed (100% pass rate).

### 6.2 Backend Unit & Integration Tests (`@autonex/api`)
- **Suite:** `apps/api/test/reports.service.spec.ts`
- **Result:** 21 test suites, 189 total tests passed (100% pass rate).

### 6.3 14-Scenario E2E Live Database Verification (`scripts/verify-owner-analytics.cjs`)
All 14 operational scenarios were executed against the live PostgreSQL database:

| # | Scenario | Status | Key Verification Point |
| :-: | :--- | :---: | :--- |
| 1 | Daily sales calculation accuracy | **PASSED** | Gross Sales (₹2,000) - Discounts (₹200) - Refunds (₹100) = Net Sales (₹1,700). |
| 2 | Weekly & monthly aggregation | **PASSED** | Business day calendar windowing aggregates across multi-day periods without drift. |
| 3 | Date and timezone boundaries | **PASSED** | Exact Indian Standard Time (`Asia/Kolkata`, UTC+05:30) day cutoffs validated. |
| 4 | Average Order Value (AOV) | **PASSED** | Integer division arithmetic without division by zero on empty periods. |
| 5 | Payment method distribution | **PASSED** | Cash, UPI Gateway, UPI Manual, and Card amounts tracked independently. |
| 6 | Cash drawer reconciliation | **PASSED** | Expected cash = Float + Cash Sales - Expenses. Non-cash (UPI/Card) strictly excluded. |
| 7 | Discounts breakdown | **PASSED** | Promotional coupons distinguished from manual staff/manager bill waivers. |
| 8 | Refunds & net sales deduction | **PASSED** | Refunds correctly decrease net sales without negative drift. |
| 9 | Cancelled orders & voided bills | **PASSED** | Voided bills and cancelled kitchen tickets tracked in audit log without inflating sales. |
| 10 | Tax summary from invoice lines | **PASSED** | Dynamic multi-slab tax calculation without hardcoded GST percentages. |
| 11 | Historical price snapshot preservation | **PASSED** | Updating menu item price in catalog does not alter past historical `BillLine` snapshots. |
| 12 | Outlet scoping & tenant isolation | **PASSED** | Outlet 1 reports never leak sales, orders, or cash records from Outlet 2. |
| 13 | Report CSV export format & metadata | **PASSED** | Generated CSV contains restaurant name, outlet branding, timestamp, and headers. |
| 14 | RBAC permissions enforcement | **PASSED** | Owner and Manager granted access; Cashier and Waiter strictly blocked. |

### 6.4 Build & Lint Verification
- `pnpm --filter @autonex/permissions build`: **Exit Code 0**
- `pnpm --filter @autonex/types build`: **Exit Code 0**
- `pnpm --filter @autonex/shared build`: **Exit Code 0**
- `pnpm --filter @autonex/api build`: **Exit Code 0**
- `pnpm --filter @autonex/web build`: **Exit Code 0** (`○ /dashboard/reports` 7.59 kB)

### 6.5 Live Server Status
- **API Dev Server:** Listening on `http://localhost:4000/api/v1/health` (HTTP 200 `{"status":"ok","dependencies":{"database":"connected"}}`)
- **Web Dev Server:** Listening on `http://localhost:3000/dashboard/reports` (HTTP 200)

---

## 7. Deliverables Checklist

| Step | Requirement | Status |
| :--- | :--- | :---: |
| Step 1 | Audit existing reporting, orders, bills, drawer sessions, tax | **COMPLETED** |
| Step 2 | Owner Overview Dashboard with Gross, Net, AOV, Collections, Presets | **COMPLETED** |
| Step 3 | Sales reports (daily, weekly, monthly, outlet, source, payment channel) | **COMPLETED** |
| Step 4 | Item & Category performance with historical price snapshot safety | **COMPLETED** |
| Step 5 | Hourly business analysis (24 buckets, peak hours identification) | **COMPLETED** |
| Step 6 | Cash drawer reconciliation & physical non-cash segregation | **COMPLETED** |
| Step 7 | GST & Tax summary from invoice snapshots with statutory disclaimer | **COMPLETED** |
| Step 8 | Discounts, refunds, voided bills, and cancelled orders audit | **COMPLETED** |
| Step 9 | Downloadable formatted CSV business report export | **COMPLETED** |
| Step 10 | Modern, responsive Owner Web UI at `/dashboard/reports` | **COMPLETED** |
| Step 11 | Integer paise calculations, timezone safety, tenant RLS, RBAC | **COMPLETED** |
| Step 12 | 14-scenario automated verification & documentation | **COMPLETED** |

*All objectives and product principles for AutoNex Owner Analytics & Business Reports have been successfully achieved.*

