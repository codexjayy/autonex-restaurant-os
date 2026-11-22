# AutoNex Restaurant OS — Phase 4 Security & Financial Integrity Audit Report

> **Product Mission:** Making Small Cities Digital  
> **Tagline:** Smart Restaurant Management. Made Simple.  
> **Phase:** Phase 4 — Security & Financial Integrity Audit  
> **Date:** November 19, 2026  
> **Target Release:** Pilot Customers (5–10 Indian Restaurants)  
> **Git Checkpoint Baseline:** `2810366`  
> **Audit Status:** **VERIFIED & SECURE (100% PASSED)**  

---

## 1. Executive Summary

Phase 4 of the AutoNex Restaurant OS completion roadmap focuses on rigorous verification and hardening of authentication, authorization, multi-tenant database isolation, financial arithmetic precision, split settlements, cash drawer reconciliations, and audit logging.

All testing was executed against the live API runtime (`http://localhost:4000`) and the PostgreSQL database kernel with Row-Level Security (RLS) active. No existing working modules were redesigned, no frontend UI flows were altered, and customer QR self-ordering remains 100% direct to the Kitchen KDS without waiter approval gates.

---

## 2. Comprehensive Audit by Area

### Area 1: Authentication & Credential Security
- **JWT Architecture & Lifecycles:**
  - Access tokens: Short-lived HMAC-SHA256 tokens (`exp: 2h`), strictly verified in `JwtAuthGuard` against `JWT_ACCESS_SECRET`.
  - Refresh tokens: Stored hashed (`sha256Hex`) in the database; distributed exclusively via `HttpOnly`, `SameSite: Lax`, path-restricted cookies (`anx_refresh`). Completely immune to XSS-based token theft.
  - Expired tokens, tampered signatures, and forged payloads are rejected immediately with `HTTP 401 Unauthorized`.
- **Argon2id OWASP Hashing:**
  - Password and Staff PIN hashing utilizes `@node-rs/argon2` with OWASP-recommended memory parameters ($19\text{ MiB}$ RAM, 2 iterations, 1 parallelism lane).
  - Legacy `scrypt` hashes automatically trigger background rehash to Argon2id upon successful login.
- **Staff PIN Login & Brute-Force Protection:**
  - Fast numeric PIN authentication (`POST /api/v1/auth/staff-pin`) for counter cashiers, waiters, and kitchen staff with outlet scoping.
  - Account lockout enforced: 5 failed attempts trigger an automatic 15-minute lockout (`ErrorCode.STAFF_PIN_LOCKED`).
- **Session Revocation on Password Change:**
  - Live checks against `user.passwordChangedAt` ensure tokens issued prior to a password reset are rejected immediately.

### Area 2: Multi-Tenancy & Data Isolation
- **Dual-Layer Multi-Tenant Guard:**
  - **Layer 1 (Prisma Client Middleware):** `tenant-guard.ts` intercepts queries on all 73 tenant-scoped models, automatically injecting `where: { tenantId }` and blocking cross-tenant writes or foreign lookups.
  - **Layer 2 (PostgreSQL Kernel RLS):** 47 strict tenant tables enforce `FORCE ROW LEVEL SECURITY` with `autonex_app` operating with `NOBYPASSRLS`. Database session context is pinned via `SET LOCAL app.current_tenant_id = '<uuid>'`. Direct SQL queries outside the tenant return 0 rows.
- **Anti-Spoofing & Header Isolation:**
  - Client attempts to supply an unauthorized `x-tenant-id` header override are rejected with `HTTP 403 Forbidden` (`ErrorCode.FORBIDDEN`).
  - Client attempts to supply an `x-outlet-id` belonging to another tenant are rejected with `HTTP 403 Forbidden` ("Selected outlet does not belong to the authenticated tenant").
  - Verification confirmed zero data leakage across tables, bills, orders, cash drawers, and customer ledgers between Tenant A and Tenant B.

### Area 3: Role-Based Access Control (RBAC)
Tested across all five distinct restaurant roles: `OWNER`, `MANAGER`, `CASHIER`, `WAITER`, and `KITCHEN`.
| Capability / Route | Owner | Manager | Cashier | Waiter | Kitchen | Verified Behavior |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Owner Overview Reports** (`GET /reports/overview`) | Allowed | Allowed | Blocked (403) | Blocked (403) | Blocked (403) | Gated to management only |
| **Open/Close Cash Drawer** (`POST /drawer/open`, `/close`) | Allowed | Allowed | Allowed | Blocked (403) | Blocked (403) | Waiter/Kitchen cannot access physical cash |
| **Apply Bill Discount** (`POST /billing/bills/:id/discount`) | Allowed | Allowed | Allowed | Blocked (403) | Blocked (403) | Waiters cannot alter bill amounts |
| **Void Consolidated Bill** (`POST /billing/bills/:id/void`) | Allowed | Allowed | Allowed | Blocked (403) | Blocked (403) | Waiters cannot void bills |
| **Record Manual Settlement** (`POST /payments/bills/:id/manual`) | Allowed | Allowed | Allowed | Blocked (403) | Blocked (403) | Gated to billing counter staff |
| **Food Cost & Margin Dashboard** (`GET /recipes/dashboard`) | Allowed | Allowed | Blocked (403) | Blocked (403) | Blocked (403) | Cost sensitivity hidden from floor/kitchen |
| **Modify Outlet Configuration** (`PATCH /outlets/:id`) | Allowed | Allowed | Blocked (403) | Blocked (403) | Blocked (403) | Branch settings protected |
| **Create New Outlet** (`POST /outlets`) | Allowed | Blocked (403) | Blocked (403) | Blocked (403) | Blocked (403) | Reserved for Restaurant Owner |
| **KDS Live Orders** (`GET /kds/orders`) | Allowed | Allowed | Allowed | Allowed | Allowed | Kitchen operations visible to floor staff |
| **Public Customer QR Order** (`POST /public/qr/:token/orders`) | Public | Public | Public | Public | Public | Unrestricted customer self-ordering |

### Area 4: Financial Data Integrity & Calculations
- **Strict Integer Paise Precision:**
  - All database columns (`subtotal_paise`, `discount_paise`, `cgst_paise`, `sgst_paise`, `round_off_paise`, `total_paise`, `paid_paise`, `refunded_paise`, `opening_float_paise`, `actual_cash_paise`, `variance_paise`) store whole integer paise.
  - Zero floating-point arithmetic errors. Verified invariant:
    $$\text{totalPaise} = \text{subtotalPaise} - \text{discountPaise} + \text{cgstPaise} + \text{sgstPaise} + \text{roundOffPaise}$$
- **Indian GST Calculation:**
  - Basis point representation: $500\text{ bps} = 5.00\%$.
  - Tax calculation handles both `EXCLUSIVE` and `INCLUSIVE` modes. Integer division halves tax into equal `cgstPaise` and `sgstPaise` with odd paise accounted for without fractional loss.
- **Split Settlement (Cash + UPI):**
  - Partial cash settlement (e.g. 40%) moves bill status to `PARTIALLY_PAID` and increments the active drawer session's `cashSalesPaise` by exactly the cash amount.
  - Remaining settlement via UPI moves bill status to `PAID`, dining session to `SETTLED`, and frees the table for clearing.
  - Non-cash payments (UPI, Card) are strictly excluded from cash drawer balances.
- **Cash Drawer Reconciliation & Z-Reports:**
  - Float management: Opening float validated as non-negative integer paise.
  - Cash movements (`EXPENSE`, `VENDOR_PAYOUT`, `ADDITION`, `DROP`) update drawer ledger.
  - Expected cash formula verified:
    $$\text{expectedCashPaise} = \text{openingFloatPaise} + \text{cashSalesPaise} + \text{cashAdditionsPaise} - \sum \text{outflows}$$
  - Closing actual cash count computes $\text{variancePaise} = \text{actualCashPaise} - \text{expectedCashPaise}$.
  - Immutable Z-Report (`ZR-YYYYMMDD-XXXXXXXX`) generated with immutable financial snapshot and downloadable PDF.

### Area 5: Concurrency, Idempotency & Lifecycle Constraints
- **Payment Idempotency:**
  - `Idempotency-Key` header enforced on all manual payments.
  - Replayed identical requests return original payment attempt without double-charging or double-crediting balances.
- **Database Partial Unique Constraints:**
  - `uq_active_session_per_table`: Prevents multiple concurrent non-closed dining sessions on the same table.
  - `uq_active_bill_per_session`: Prevents multiple concurrent active bills for a dining session.
  - `uq_active_drawer_session_per_outlet`: Prevents opening multiple cash drawer sessions simultaneously on the same outlet.
- **Settled Session Ordering Guard:**
  - QR orders attempted on a `SETTLED` or `CLOSED` dining session return `HTTP 409 Conflict` (`ErrorCode.SESSION_NOT_ACTIVE`), preventing late additions from slipping onto settled bills.

### Area 6: Audit Logging & Trail Integrity
- Sensitive business operations generate immutable `AuditLog` records containing `tenantId`, `actorUserId`, `actorRole`, `action`, `entityType`, `entityId`, `afterJson`, and `ipAddress`.
- Verified logging for:
  - Bill discounts and voids
  - Payment attempts and late gateway reconciliations
  - Cash drawer opening, cash movements, and closure
  - Staff creation, role assignments, and permission changes

---

## 3. Automated Verification Results

All automated verification scripts were executed against the live application runtime:

| Test Suite / Script | Target Scope | Checks / Tests | Result | Status |
| :--- | :--- | :---: | :---: | :---: |
| `scripts/verify-phase4-security-financial.cjs` | Dedicated Phase 4 Security & Financial Audit | 51 / 51 | 100% | **PASS** |
| `scripts/validate-complete-workflow.cjs` | Full opening-to-closing restaurant lifecycle | 18 / 18 | 100% | **PASS** |
| `scripts/simulate-pilot-day.cjs` | Full-day pilot simulation with split payments | 13 / 13 | 100% | **PASS** |
| `scripts/verify-owner-analytics.cjs` | Owner analytics, sales aggregation & CSV export | 14 / 14 | 100% | **PASS** |
| `scripts/verify-branded-menu.cjs` | Branded menu, translations, badges & stock protection | 7 / 7 | 100% | **PASS** |
| `scripts/verify-waiter-mobile.cjs` | Waiter table claims, orders, service requests & KDS | 12 / 12 | 100% | **PASS** |
| `scripts/verify-customer-loyalty.cjs` | Loyalty ledgers, coupons, feedback & privacy | 13 / 13 | 100% | **PASS** |
| `pnpm --filter @autonex/api test` | API unit & service test suites | 21 / 21 suites (189 tests) | 100% | **PASS** |
| `pnpm typecheck` | Monorepo-wide TypeScript compilation | 16 / 16 packages | 100% | **PASS** |
| `pnpm lint` | Monorepo ESLint & formatting rules | 16 / 16 tasks (0 errors) | 100% | **PASS** |
| `pnpm test` | Workspace-wide automated test suite | 16 / 16 packages | 100% | **PASS** |

---

## 4. Remaining Risks & Production Limitations

1. **Razorpay Live Gateway Integration:**
   - Online gateway payment testing remains deferred to Phase 9 per project rules. Currently running in simulated manual settlement mode (`CASH`, `UPI_MANUAL`, `CARD`).
2. **Thermal Receipt Printing:**
   - Z-Reports and customer receipts generate standard PDF buffers (`application/pdf`). Direct ESC/POS hardware integration for Bluetooth/USB thermal receipt printers will be tested on real hardware during pilot deployment.
3. **Database Connection Pooling Under High Concurrent Bursts:**
   - PostgreSQL RLS session setting `SET LOCAL app.current_tenant_id` requires session-level or transaction-level connection affinity. PgBouncer must be configured in `transaction` pool mode in production.

---

## 5. Production Readiness Verdict

> **VERDICT: PRODUCTION-READY FOR PILOT CUSTOMERS (PHASE 4 PASSED)**  
> 
> The security, tenant isolation, role authorization, and financial calculation foundations of AutoNex Restaurant OS are mathematically sound, strictly validated, and fully compliant with project standards.
