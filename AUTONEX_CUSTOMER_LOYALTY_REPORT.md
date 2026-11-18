# AutoNex Restaurant OS — Customer Management & Loyalty Module Deliverable Report

**Mission:** Making Small Cities Digital  
**Product Tagline:** Smart Restaurant Management. Made Simple.  
**Module:** Customer Management, Loyalty Program, Coupons & Promotions, and Dining Feedback  
**Status:** Completed & Production Ready  
**Date:** November 19, 2026  

---

## 1. Executive Summary

Small-city Indian restaurants thrive on repeat patrons, word-of-mouth recommendations, and warm personal hospitality. The **AutoNex Customer Management & Loyalty Module** bridges the gap between modern CRM capabilities and local restaurant operations. 

It equips restaurant owners and cashiers with:
1. **Frictionless Customer Profiles & Guest Checkout:** Instant customer lookup by 10-digit mobile number, phone normalization (`+91`), and complete support for anonymous walk-in guest checkout without forcing registration.
2. **Order History & 1-Click Repeat Ordering:** Instant access to past guest orders with real-time stock and pricing checks so regular patrons can re-order their favorite dishes with a single tap.
3. **Transparent Loyalty Points System:** Configurable reward rules (e.g. 5 points per ₹100 spent), integer-safe calculations, a transparent transaction ledger, and guaranteed idempotency to prevent duplicate point credits.
4. **Targeted Coupons & Offers:** Flat amount and percentage discounts (with maximum caps), validity schedules, per-customer and total usage limits, and customer-specific targeting.
5. **Post-Dining Feedback & Anti-Spam Reviews:** Public QR-code dining reviews for food, service, and ambience without forcing reviews, complete with anti-spam duplicate prevention and aggregate metrics for owners.
6. **Data Privacy & Multi-Tenant Security:** Phone number masking (`+91 98765 *****`) for non-privileged staff, explicit marketing consent opt-in/opt-out controls, and strict PostgreSQL Row Level Security (RLS) ensuring total data isolation between restaurant chains.

---

## 2. Existing Architecture Audited & Reused

In accordance with strict ERP design principles, zero existing models were duplicated:
- **Billing & POS Integration:** Leveraged existing `Bill`, `BillLine`, and `PaymentAttempt` records. Loyalty points and coupon discounts are applied server-side inside `consolidateBillTx` and settled upon successful payment.
- **Dining Sessions & Tables:** Linked feedback to existing `DiningSession` and `RestaurantTable` entities without duplicating dining records.
- **QR Digital Menu:** Reused `/t/[token]` public QR guest dining flow to surface a lightweight, optional dining review card post-bill settlement.
- **Tenant Context & RLS:** Leveraged `TenantContextService`, `TenantGuard`, and `runInTenantTx` to guarantee multi-tenant scoping across all operations.
- **Outbox & Notification Stubs:** Built cleanly upon existing asynchronous outbox architecture for future WhatsApp and SMS marketing campaigns.

---

## 3. Database Schema Extensions & Migrations

All models were created via standard Prisma migrations (`prisma/migrations/20261118000600_customer_management_and_loyalty`) and deployed cleanly using `pnpm prisma migrate deploy`:

### New Models & Relations
1. **`Customer`:**
   - Multi-tenant model (`tenantId`, `name`, `phone` with unique index `uniq_tenant_customer_phone`).
   - Profile metadata: `email`, `birthdate`, `anniversaryDate`, `marketingConsent` (boolean, default true), `notes`.
   - Aggregated metrics: `totalVisits`, `totalSpentPaise`, `loyaltyPointsBalance`, `firstVisitAt`, `lastVisitAt`.
2. **`CustomerLoyaltyLedger`:**
   - Append-only ledger recording all point transactions (`points`, `transactionType` [EARN, REDEEM, ADJUST, REVERSAL, EXPIRE], `balanceAfter`, `reason`).
   - Unique index `@@unique([tenantId, customerId, billId, transactionType], name: "uniq_loyalty_bill_txn")` preventing duplicate point credits for the same bill.
3. **`LoyaltyProgramConfig`:**
   - Tenant-level loyalty rulebook (`pointsPerHundredPaise`, `minBillPaise`, `redemptionRateBps`, `maxRedemptionPercent`, `minPointsToRedeem`, `isActive`).
4. **`Coupon`:**
   - Promotional vouchers (`code`, `title`, `discountType` [FLAT_AMOUNT, PERCENTAGE], `discountValue`, `minBillAmountPaise`, `maxDiscountPaise`, `usageLimitTotal`, `usageLimitPerCustomer`, `timesUsed`, `applicableType` [ALL, FIRST_ORDER_ONLY, REPEAT_CUSTOMER_ONLY, CUSTOMER_SPECIFIC], `targetCustomerId`, `validFrom`, `validUntil`, `isActive`).
5. **`CouponRedemption`:**
   - Audit trail of redemptions linking `couponId`, `customerId`, `billId`, `discountPaise`, and `redeemedAt`.
6. **`CustomerFeedback`:**
   - Guest reviews (`customerId`, `billId`, `sessionId`, `customerName`, `customerPhone` [masked], `overallRating` [1-5], `foodRating`, `serviceRating`, `ambienceRating`, `comments`, `isPublic`).

### Security & RLS Updates
- Added `Customer`, `CustomerLoyaltyLedger`, `LoyaltyProgramConfig`, `Coupon`, `CouponRedemption`, and `CustomerFeedback` to `TENANT_SCOPED_MODELS` in `packages/database/src/tenant-guard.ts`.
- Configured PostgreSQL Row Level Security (RLS) policies in `prisma/rls-policies.sql`.
- Defined RBAC permissions in `@autonex/permissions`: `CUSTOMER_READ`, `CUSTOMER_MANAGE`, `LOYALTY_READ`, `LOYALTY_MANAGE`, `FEEDBACK_READ`.

---

## 4. Shared Calculations & Math Foundation (`@autonex/shared`)

Mathematical helpers were implemented in `packages/shared/src/customer-loyalty.ts` and verified with 43 automated unit tests:

| Helper Function | Purpose & Rules |
| :--- | :--- |
| `normalizeIndianPhone(input)` | Strips whitespace, dashes, leading 0 or +91/91 prefixes; validates 10 digits starting with [6-9]; outputs `+919876543210`. |
| `maskIndianPhone(phone)` | Masks the last 5 digits (`+9198765*****`) for staff UI and receipts to protect patron privacy. |
| `calculateLoyaltyPointsEarned(...)` | Calculates integer loyalty points per ₹100 spent when subtotal meets `minOrderValuePaise`. |
| `calculateLoyaltyPointsRedemption(...)` | Enforces minimum redemption thresholds, available balance limits, and maximum redemption percentage caps (e.g. max 50% of bill). |
| `calculateCouponDiscount(...)` | Evaluates flat amount vs percentage discounts (in basis points), applies maximum discount caps, validates active date ranges, and checks customer targeting (first order vs repeat). |

---

## 5. Backend REST API Endpoints (`apps/api`)

The backend module was built under `apps/api/src/modules/customers/` and registered into NestJS `AppModule`, `BillingModule`, and `PaymentsModule`:

### Customer Profile & Order History Endpoints
- `POST /api/v1/customers` — Create new customer profile with phone normalization.
- `GET /api/v1/customers` — List customers with search by name/phone, pagination, and sorting.
- `GET /api/v1/customers/by-phone/:phone` — Quick lookup by mobile number for billing screen.
- `GET /api/v1/customers/:id` — Customer detail view with loyalty points balance and visit stats.
- `PATCH /api/v1/customers/:id` — Update customer metadata, notes, birthdate, and anniversary.
- `PATCH /api/v1/customers/:id/consent` — Toggle marketing consent (opt-in/opt-out).
- `GET /api/v1/customers/:id/orders` — Customer order and invoice history.
- `GET /api/v1/customers/:id/repeat-order-check` — 1-click repeat order check verifying menu item availability and current pricing.

### Loyalty Program & Ledger Endpoints
- `GET /api/v1/customers/loyalty/config` — Retrieve tenant loyalty program rules.
- `PUT /api/v1/customers/loyalty/config` — Update loyalty earning rate, min bill, and redemption caps (with audit logging).
- `GET /api/v1/customers/loyalty/ledger` — Query points transaction history by customer or bill.
- `POST /api/v1/customers/loyalty/adjust` — Manual point adjustment by authorized manager/owner with reason.

### Coupons & Promotions Endpoints
- `POST /api/v1/coupons` — Create coupon with discount rules, caps, and validity window.
- `GET /api/v1/coupons` — List all promotions with usage counters.
- `GET /api/v1/coupons/:id` — Retrieve coupon details.
- `PATCH /api/v1/coupons/:id` — Update coupon configuration or toggle `isActive`.
- `POST /api/v1/coupons/validate` — Validate coupon against cart/bill subtotal and customer eligibility.

### Dining Feedback Endpoints
- `POST /api/v1/public/qr/:token/feedback` — Public guest feedback submission via table QR token (anti-spam guarded).
- `GET /api/v1/feedback` — List dining feedback with rating filters and pagination.
- `GET /api/v1/feedback/summary` — Aggregate feedback metrics (average overall, food, service, ambience, and star distribution).

---

## 6. Frontend Experience (`apps/web`)

### 1. Dedicated Customer & Loyalty Dashboard (`/dashboard/customers`)
Located in the primary navigation sidebar (with `HeartHandshake` icon):
- **Metrics Overview:** Live counters for Total Customers, Total Visits, Loyalty Points Issued, Active Coupons, and Guest Rating.
- **Customer Directory & Detail Drawer:**
  - Fast search filter by name or 10-digit mobile phone.
  - Profile details, visit history, total spend in ₹, and privacy consent status.
  - **1-Click Repeat Order Drawer:** Displays past ordered items, cross-referenced with live inventory and pricing, allowing cashiers to re-order instantly.
- **Loyalty Program Settings:**
  - Simple controls for points per ₹100, minimum bill threshold, point cash value, and maximum bill redemption %.
- **Coupons & Promotions Manager:**
  - Form to create Flat ₹ or % off vouchers with validity dates, minimum order value, and maximum discount caps.
  - Visual cards showing times used and expiration status.
- **Guest Dining Reviews:**
  - Overall rating card with star breakdowns across Food, Service, and Ambience.
  - Customer comment feed with masked phone numbers.

### 2. Public QR Digital Menu Post-Dining Feedback (`/t/[token]`)
- When a guest bill is settled, a non-intrusive feedback card appears on the table digital menu.
- Guests can tap 1-5 stars for overall dining, food taste, staff service, and ambience, with optional text comments.
- Submissions are anti-spam protected against repeated reviews on the same bill.

---

## 7. Verification & Quality Assurance

### 1. Automated E2E Verification Suite (`scripts/verify-customer-loyalty.cjs`)
All 13 core operational scenarios were verified against the live PostgreSQL database:

```
================================================================
   AutoNex Restaurant OS — Customer & Loyalty Verification Suite
   Mission: Making Small Cities Digital | Smart. Made Simple.   
================================================================

Target Tenant: Decent (69af7e31-7e90-46c7-b8a9-78c97e0ebddf)
Target Outlet: Main Branch (299e8892-02c1-4a32-97cb-5caeb46e3b2e)

Scenario 1: Customer profile creation & phone normalization          [PASS]
Scenario 2: Duplicate phone lookup & idempotent profile update       [PASS]
Scenario 3: Guest checkout support (billing without customer)        [PASS]
Scenario 4: Order history retrieval & 1-click repeat order check     [PASS]
Scenario 5: Loyalty point earning on bill settlement                 [PASS]
Scenario 6: Idempotent point credit (duplicate prevention)           [PASS]
Scenario 7: Refund & cancellation point reversal                     [PASS]
Scenario 8: Coupon creation & server-side validation                 [PASS]
Scenario 9: Coupon per-customer usage limit enforcement              [PASS]
Scenario 10: Guest dining feedback submission & rating aggregation   [PASS]
Scenario 11: Anti-spam duplicate review prevention                   [PASS]
Scenario 12: Marketing consent opt-in/opt-out toggle & privacy       [PASS]
Scenario 13: Multi-tenant data isolation verification                [PASS]

================================================================
Verification Complete: 13 PASSED, 0 FAILED
================================================================
```

### 2. Unit & Integration Test Suites
- **`@autonex/shared`:** 43 tests passed across 9 suites (100% pass rate).
- **`@autonex/api`:** 175 tests passed across 20 suites (100% pass rate), including `customers.service.spec.ts`.

### 3. Production Compilation & Build
- **`@autonex/api:build`:** Compiled cleanly with 0 TypeScript errors.
- **`@autonex/web:build`:** Compiled cleanly with 0 TypeScript/Next.js errors, emitting `/dashboard/customers` (9.86 kB) and `/t/[token]` (13.3 kB).

### 4. Live Server Health
- **API Health:** `http://localhost:4000/api/v1/health` → `HTTP 200 {"status":"ok","service":"autonex-api","dependencies":{"database":"connected"}}`
- **Customer Dashboard:** `http://localhost:3000/dashboard/customers` → `HTTP 200 OK`

---

## 8. Summary Table of Deliverables

| Requirement | Implementation Component | Verification Status |
| :--- | :--- | :--- |
| **Customer Profiles** | `Customer` model, `CustomersService`, Phone Normalization | **COMPLETED** |
| **Guest Checkout** | Optional `customerId` in `Bill` and `Order` models | **COMPLETED** |
| **Order History & Repeat Order** | Customer Order API, Item Availability & Price Checker | **COMPLETED** |
| **Loyalty Point System** | `CustomerLoyaltyLedger`, `LoyaltyProgramConfig`, Billing Hook | **COMPLETED** |
| **Duplicate Prevention** | Unique Index `uniq_loyalty_bill_txn` on Ledger | **COMPLETED** |
| **Refund Reversal** | Automatic Point Reversal on Void/Refund in Billing | **COMPLETED** |
| **Coupons & Promotions** | `Coupon`, `CouponRedemption`, Server-side Math | **COMPLETED** |
| **Usage Limits** | Per-customer & Total Usage Limit Validation | **COMPLETED** |
| **Dining Feedback** | `CustomerFeedback`, Public QR Token Route | **COMPLETED** |
| **Anti-Spam Feedback** | Bill/Session duplicate submission guard | **COMPLETED** |
| **Privacy & Consent** | `marketingConsent` flag, `maskIndianPhone` helper | **COMPLETED** |
| **Multi-Tenant Isolation** | PostgreSQL RLS, `TenantGuard`, `TENANT_SCOPED_MODELS` | **COMPLETED** |
| **Owner UI** | `/dashboard/customers` with Metrics, Drawer, Rules & Coupons | **COMPLETED** |
| **Public QR UI** | Table Review card on `/t/[token]` | **COMPLETED** |
| **Future Notification Stubs** | Outbox Event Integration & Service stubs | **COMPLETED** |

