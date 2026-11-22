# ORDINO — SaaS Subscription & License Management Implementation Report

**Product:** ORDINO — The Complete Restaurant Operating Platform  
**Parent Brand:** Powered by AutoNex Technologies  
**Date:** November 20, 2026  
**Status:** Verification Complete & Ready for Production Deployment (Live Razorpay Intentionally Excluded)

---

## 1. Executive Summary & Architecture Overview

The ORDINO SaaS Subscription and License Management foundation is now fully implemented and verified across the backend API, shared types/utilities, database schema, and restaurant owner & super admin web interfaces.

### Core Distinction
- **SaaS Software Licensing:** Collects platform operating fees from restaurant operators and tenants to access ORDINO software, table QR ordering, Gujarati/Hindi kitchen display systems (KDS), and billing desks.
- **Customer Food Ordering Payments:** Handled separately at the restaurant POS / diner checkout level (Cash, manual UPI QR, or merchant gateway). Software subscription expiration or lockouts never interfere with legitimate diner settlements.

```mermaid
flowchart TD
    subgraph SaaS_License_Management [ORDINO SaaS Subscription Platform]
        Plans["Configurable Plan Catalog\n(Starter / Growth / Pro)"]
        SubLifecycle["Subscription State Machine\n(Trial → Active → Grace → Past Due → Expired → Cancelled)"]
        AccessGuard["TenantStatusGuard\n(Entitlement & Mid-Meal Protection)"]
        PaymentAbstraction["SubscriptionPaymentProvider Abstraction\n(Manual Admin / Razorpay Pending KYC)"]
    end

    subgraph User_Portals [User Interfaces]
        OwnerUI["Owner Subscription Dashboard\n(/dashboard/plan)"]
        SuperAdminUI["AutoNex Platform Admin Console\n(/super-admin)"]
    end

    Plans --> SubLifecycle
    SubLifecycle --> AccessGuard
    SubLifecycle --> PaymentAbstraction
    AccessGuard --> OwnerUI
    PaymentAbstraction --> OwnerUI
    SubLifecycle --> SuperAdminUI
```

---

## 2. Configurable SaaS Subscription Plans

All plans are stored and dynamically managed in the PostgreSQL database (`Plan` model) and can be modified at runtime by Super Administrators via the Admin API (`POST /admin/plans`, `PATCH /admin/plans/:planId`). No plan prices are hardcoded in application logic.

### Canonical Pricing Catalog
| Plan Code | Plan Name | Monthly Price (INR) | Monthly Price (Paise) | Annual Price (INR) | Annual Price (Paise) | Max Tables | Max Staff | Max Outlets | Safety Grace | Features |
|---|---|---|---|---|---|---|---|---|---|---|
| **`STARTER`** | Starter | **₹999** / mo | `99900` | **₹9,990** / yr | `999000` | 15 | 8 | 1 | 3 Days | Permanent Table QRs, KDS Real-time Tickets, GST Bills & Cash/UPI Tracking |
| **`GROWTH`** | Growth | **₹1,999** / mo | `199900` | **₹19,990** / yr | `1999000` | 40 | 20 | 1 | 3 Days | Everything in Starter, Split Payments, PDF Receipts & Waiter Desk |
| **`PRO`** | Pro | **₹2,999** / mo | `299900` | **₹29,990** / yr | `2999000` | 100 | 50 | 3 | 5 Days | Everything in Growth, Multi-Floor / Multi-Outlet, Priority Phone Support |

*Note: Annual billing includes an ~17% multi-month discount (equivalent to 2 free months).*

---

## 3. Subscription State Machine & Lifecycle Transitions

The system implements a deterministic, state-driven lifecycle via `evaluateSubscriptionLifecycle()` in `@autonex/shared` and periodic sweep tasks in `SubscriptionsService`.

```mermaid
stateDiagram-v2
    [*] --> TRIAL: Tenant Approved (14-day default)
    TRIAL --> ACTIVE: Paid Subscription / Admin Activation
    TRIAL --> GRACE: Trial Ends (3-day grace)
    GRACE --> EXPIRED: Grace Period Ends
    ACTIVE --> GRACE: Billing Period Ends (No Auto-Renew)
    ACTIVE --> PAST_DUE: Recurring Charge Fails (In Grace)
    PAST_DUE --> EXPIRED: Grace Period Ends Without Settlement
    PAST_DUE --> ACTIVE: Payment Cleared / UTR Reconciled
    ACTIVE --> CANCELLED: Owner Disables Auto-Renew & Cancels
    EXPIRED --> ACTIVE: License Renewed
    CANCELLED --> ACTIVE: Reactivated by Admin/Owner
```

### Supported Lifecycle States
1. **`TRIAL`**: Fully functional access during onboarding (14 days default). Owners can freely test all features and change plan tiers without immediate billing.
2. **`ACTIVE`**: Full entitled operational access across POS, table QR ordering, kitchen display, waiter desk, and reports.
3. **`GRACE`**: Activated automatically when a trial or active billing period lapses. Full live ordering and KDS remain active for safety (3 to 5 days) while displaying a prominent grace banner.
4. **`PAST_DUE`**: Activated when an automatic recurring payment fails or an invoice is generated but awaiting reconciliation.
5. **`EXPIRED`**: Activated when the grace period expires without renewal. The tenant is locked into **Read-Only Mode**.
6. **`CANCELLED`**: Auto-renewal disabled by the restaurant owner; the account remains operational until the period end or transitions to locked if cancelled immediately.
7. **`SUSPENDED`**: Administrative intervention for non-payment or policy violation.

---

## 4. Backend Access Control & Entitlement Guards

Access control is strictly enforced on the server side via `TenantStatusGuard` (`apps/api/src/common/guards/tenant-status.guard.ts`), ensuring security cannot be bypassed by frontend tampering.

### Entitlement Matrix
| Operation / Endpoint | `ACTIVE` / `TRIAL` | `GRACE` / `PAST_DUE` | `EXPIRED` (`LOCKED`) | `SUSPENDED` | Super Admin |
|---|---|---|---|---|---|
| **Public QR Menu Browsing** | Allowed | Allowed | Allowed | Allowed | N/A |
| **New QR Table Ordering** | Allowed | Allowed | **Blocked** (`SUBSCRIPTION_LOCKED`) | **Blocked** | Allowed |
| **Kitchen KDS Tickets Completion** | Allowed | Allowed | **Allowed** (Drain protection) | **Allowed** (Drain protection) | Allowed |
| **Bill Settlement & Cash/UPI Recording** | Allowed | Allowed | **Allowed** (`@AllowDuringLockOrSettlement`) | **Allowed** (Drain protection) | Allowed |
| **End-of-Day Settlement CSV Export** | Allowed | Allowed | **Allowed** (`GET /subscriptions/daily-summary`) | **Allowed** | Allowed |
| **Subscription Plan Renewal & Checkout** | Allowed | Allowed | **Allowed** (`/subscriptions/*`) | **Allowed** | Allowed |
| **Support Desk Ticket Creation & Notes** | Allowed | Allowed | **Allowed** (`/subscriptions/support-cases`) | **Allowed** | Allowed |
| **Menu / Table / Staff Management** | Allowed | Allowed | **Blocked** (Read-only GET only) | **Blocked** | Allowed |

### Zero Data Loss & Mid-Meal Service Protections
- **Never drop in-flight meals:** When a subscription expires or transitions to `LOCKED` while diners are eating, active dining sessions (`ACTIVE`, `BILL_REQUESTED`, `SETTLED`) are protected. Kitchen staff can fulfill placed items, cashiers can print final bills and collect payment, and the dining session can be closed cleanly.
- **Never delete restaurant data:** Restaurant master data, historical menus, bills, customer records, and operational audit logs are preserved indefinitely.

---

## 5. Subscription Payment Provider Abstraction

In strict compliance with architectural constraints, **live Razorpay is NOT integrated**. Instead, a robust payment provider abstraction was implemented:

### Interface: `SubscriptionPaymentProvider`
Located at `apps/api/src/modules/subscriptions/payment-provider/subscription-payment-provider.interface.ts`:
- `createCheckoutSession(params: CreateCheckoutParams): Promise<CheckoutSessionResult>`
- `verifyWebhookSignature(rawBody: string | Buffer, signature: string, secret?: string): boolean`
- `processWebhookEvent(payload: unknown): Promise<SubscriptionWebhookResult>`
- `cancelRemoteSubscription?(providerSubscriptionId: string): Promise<boolean>`

### Implemented Providers
1. **`ManualAdminPaymentProvider` (`manual_admin`)**:
   - Handles offline bank transfers (NEFT/RTGS), direct UPI payments, cash payments, cheques, and administrative grants.
   - Generates structured offline references (e.g., `ORDINO-OFFLINE-XXXXXXXX`) and bank transfer instructions.
   - Rejects unauthorized external webhooks.
2. **`RazorpaySubscriptionProvider` (`razorpay`)**:
   - Structured for future Razorpay Subscription mandate integration.
   - **Strictly refuses fake payments:** If called without verified credentials (or while pending KYC), throws a clean `ServiceUnavailableException({ code: 'PAYMENT_GATEWAY_NOT_CONFIGURED', message: 'Online SaaS subscription payment gateway is pending Razorpay merchant account activation...' })`.
   - Implements cryptographically secure HMAC-SHA256 webhook signature verification using `crypto.timingSafeEqual`.
   - Normalizes Razorpay webhook events (`subscription.charged`, `subscription.activated`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`).

---

## 6. Restaurant Owner & Super Admin Interfaces

### Restaurant Owner Dashboard (`/dashboard/plan`)
- **Current Plan & Telemetry:** Displays current plan, status badges with distinctive colors, billing interval, start date, expiry/renewal date, safety grace days remaining, and auto-renew toggle.
- **Configurable Plans Grid:** Features a Monthly / Annual billing toggle (highlighting the 17% annual discount), clear table/staff limits, itemized feature bullets, and a one-click "Switch to Plan" action.
- **Invoice & Tax Receipt Ledger:** Lists all generated subscription invoices with status (`PAID`, `PENDING`), base amount, 18% GST (SAC 998313), total, and a "Tax Receipt" button that opens an official printable GST tax invoice.
- **Daily Settlement Export:** Prominently highlights the daily settlement export button, guaranteeing owners can download their counter accounts anytime even in locked mode.
- **Support Desk Integration:** Built-in ticket submission and two-way messaging with AutoNex platform engineers.

### Super Admin Platform Management (`/super-admin`)
- **Lifecycle Analytics Panel:** Visualizes live distribution across all 7 subscription statuses (`TRIAL`, `ACTIVE`, `GRACE`, `PAST_DUE`, `EXPIRED`, `CANCELLED`, `SUSPENDED`) and tracks platform MRR and GMV.
- **Trial & Expiring Workspaces Console:** Displays all tenants in trial or grace periods, with one-click trial extensions (+7 days, +14 days, custom days), manual conversion to paid plans, and background lifecycle sweep execution.
- **Payments & Reconciliation Console:** Full ledger of subscription invoices with manual UTR/Reference entry to mark invoices paid and record audit logs.

---

## 7. Verification & Automated Testing Evidence

### 1. Monorepo Turborepo Verification
All 16 tasks across all 9 packages executed successfully with zero failures:
```
 Tasks:    16 successful, 16 total
Cached:    12 cached, 16 total
  Time:    20.392s
```

### 2. Jest API Test Suite
- `apps/api/test/subscriptions.service.spec.ts`: **4/4 passed**
  - Expired trial &rarr; grace &rarr; locked transition during background sweeps.
  - Read-only enforcement while preserving settlement and daily export.
  - Plan creation, duplicate code rejection, 18% GST invoice calculation.
  - RBAC protection of internal admin notes.
- `apps/api/test/subscription-payment-provider.spec.ts`: **7/7 passed**
  - Offline instructions generation with unique reference.
  - Public webhook rejection on manual provider.
  - Proper `ServiceUnavailableException` when Razorpay credentials are unconfigured.
  - Cryptographic HMAC-SHA256 signature verification with constant-time equality.
  - Razorpay webhook event normalization without faking payments.
  - Provider registry dispatch and invalid signature rejection.
- **Total API Suite:** **22 test suites passed, 196 tests passed (0 failures).**

### 3. Shared Library Node.js Test Suite
- `packages/shared/src/subscriptions.spec.ts`: **50 tests passed (0 failures)**
  - 14-day trial &rarr; 3-day grace &rarr; locked transition.
  - Mid-meal live service drain protections when suspension is pending.
  - `PAST_DUE` state during grace and locked after grace.
  - `CANCELLED` state with drain protection.

### 4. TypeScript Strict Compilation
- `@autonex/api`: `nest build` completed with **exit code 0**.
- `@autonex/web`: `tsc --noEmit` completed with **exit code 0**.
- `@autonex/shared`: `tsc -p tsconfig.json` completed with **exit code 0**.

---

## 8. Summary of Created & Modified Artifacts

| File Path | Type | Description |
|---|---|---|
| `prisma/schema.prisma` | Database Schema | Added `PAST_DUE` and `CANCELLED` to `SubscriptionStatus` enum |
| `prisma/seed.ts` | Seed Script | Synchronized Pro plan pricing to ₹2,999/mo (`299900` paise) and ₹29,990/yr (`2999000` paise) |
| `packages/shared/src/enums.ts` | Shared Types | Added `PAST_DUE` and `CANCELLED` enum values |
| `packages/shared/src/subscriptions.ts` | Shared Logic | Added deterministic evaluation for `PAST_DUE` and `CANCELLED` states |
| `packages/shared/src/subscriptions.spec.ts` | Unit Tests | Added unit tests covering all subscription states |
| `apps/api/src/modules/subscriptions/payment-provider/subscription-payment-provider.interface.ts` | Backend Interface | Defined abstraction for SaaS subscription checkout and webhooks |
| `apps/api/src/modules/subscriptions/payment-provider/manual-admin-payment.provider.ts` | Backend Service | Implemented manual offline bank transfer / admin licensing provider |
| `apps/api/src/modules/subscriptions/payment-provider/razorpay-subscription.provider.ts` | Backend Service | Implemented cryptographic Razorpay webhook verification and error handling (pending KYC) |
| `apps/api/src/modules/subscriptions/payment-provider/subscription-payment.service.ts` | Backend Service | Payment provider registry and dispatcher service |
| `apps/api/src/modules/subscriptions/subscriptions.service.ts` | Backend Service | Added owner plan change, cancellation, invoice receipt generation, and webhook dispatch |
| `apps/api/src/modules/subscriptions/subscriptions.controller.ts` | Backend Controller | Exposed `/subscriptions/change-plan`, `/cancel`, `/invoices`, `/invoices/:id/receipt`, `/webhook/:provider` |
| `apps/api/src/modules/subscriptions/subscriptions.module.ts` | Backend Module | Registered providers and payment services |
| `apps/api/test/subscription-payment-provider.spec.ts` | Integration Tests | Verified provider abstraction, HMAC validation, and error states |
| `apps/web/src/app/dashboard/plan/page.tsx` | Frontend Page | Enhanced owner subscription portal with plan toggle, invoice ledger, tax receipts, and grace banners |
| `apps/web/src/components/super-admin/analytics-panel.tsx` | Frontend Component | Added full 7-status subscription breakdown to super admin overview |

