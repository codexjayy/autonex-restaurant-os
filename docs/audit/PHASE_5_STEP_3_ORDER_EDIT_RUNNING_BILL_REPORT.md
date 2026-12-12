# Phase 5 — Step 3: Staff Order Edit / Pre-Prep Cancel UI + Customer Running Bill E2E Report

**Date:** 2026-11-30  
**Project:** AutoNex Restaurant OS (ORDINO)  
**Scope:** Phase 5, Step 3 — Staff-facing order modification & pre-preparation cancellation UI integrated into Waiter Station & Live Floor Dashboard, plus Customer Running Bill E2E verification.

---

## 1. Scope & Files Changed

- **Created:**
  - `apps/web/src/features/sessions/lib/order-edit.ts` — Pure helpers mirroring `SessionsService.modifyOrderItems` (`getOrderEditEligibility`, `computeOrderEditDiff`, `validateOrderEditDraft`).
  - `apps/web/src/components/order-edit-cancel-modal.tsx` — Reusable 2-step (`EDIT → REVIEW`) modal (`OrderEditCancelModal`) with per-item quantity `+`/`-`/remove (`0`), one-tap `Cancel Entire KOT`, before/after subtotal diff, `PREPARING` manager/cashier override reason enforcement (`>= 3` chars), and double-submit lock.
  - `docs/audit/PHASE_5_STEP_3_ORDER_EDIT_RUNNING_BILL_REPORT.md` — This report.
- **Modified:**
  - `apps/api/src/modules/sessions/sessions.service.ts` — Fixed PostgreSQL `CHECK ("quantity" > 0)` constraint violation in `modifyOrderItems` when cancelling an `OrderItem` (preserves original `quantity > 0` while setting `status = 'CANCELLED'` and `lineTotalPaise = 0`, and skips already-cancelled items).
  - `apps/web/src/components/waiter-ordering-workspace.tsx` — Integrated `Edit / Cancel` / `Override Edit / Cancel` triggers and lock badges (`Preparing (Manager Override)`, `Locked (READY/SERVED/CANCELLED)`) on active session rounds, plus `<OrderEditCancelModal />`.
  - `apps/web/src/app/dashboard/floor/page.tsx` — Integrated `Edit KOT #<n>` action on occupied table cards with eligible orders, plus `<OrderEditCancelModal />`.

---

## 2. Staff Modification, Cancellation & Manager Override Behavior

- **Pre-Prep (`NEW` / `ACKNOWLEDGED`):** `OWNER`, `MANAGER`, `CASHIER`, and `WAITER` can adjust quantities (`0..50`) or cancel an entire KOT (`all items = 0`) with optional reason.
- **`PREPARING` Override:** `WAITER` sees `Preparing (Manager Override)` lock indicator (and backend returns `403 Forbidden`); `OWNER`, `MANAGER`, and `CASHIER` see `Override Edit / Cancel` and must provide a reason (`>= 3` chars).
- **`READY` / `SERVED` / `CANCELLED` / `BILL_REQUESTED`:** Locked on both UI and backend (`409 Conflict`).
- **KOT & Running Bill Consistency:** Backend updates `Order`, `OrderItem`, `OrderEvent`, `AuditLog` (`ctx.userId`), and `OutboxEvent` (`kot.updated` + `session.updated`) inside `runInTenantTx`, immediately removing cancelled KOTs from KDS and updating Customer Running Bill totals.

---

## 3. Customer Running Bill Verification (`/t/[token]`) & Phase 6 Finding

- **Verified Working in `/t/[token]`:**
  - Multi-guest shared dining session (`Guest 1` + `Guest 2`), Round 1 + `Round 2 (Add-On)` display, modifier (`Full`) & price snapshots, `"Order More Items"`, and live Running Bill recalculation (`₹220.00` subtotal + `₹5.50` CGST + `₹5.50` SGST = `₹231.00` estimated payable) after staff quantity edits and whole-KOT cancellation (`(Cancelled)` strikethrough).
- **Phase 6 Blocker Discovered During Live E2E (Out of Phase 5 Scope):**
  - Clicking `"Request Bill"` on `/t/[token]` calls `POST /api/v1/public/qr/:token/bill` (`BillingService.generateCustomerBill` in `apps/api/src/modules/billing/billing.service.ts:840`), which passes `actorUserId: guest.id` into `AuditLog.create(...)`. Because `AuditLog.actorUserId` has a PostgreSQL FK to `users(id)` and a QR guest has no `User` row, PostgreSQL rejects the insert (`"Invalid or missing referenced database field."`). Left untouched per Phase 5 Step 3 scope (must be fixed in Phase 6 Billing hardening by passing `actorUserId: null` for guest-initiated bills).

---

## 4. Verification Results

- **Order-Edit Unit Tests (`verify-order-edit-unit.mjs`):** **PASS** (`getOrderEditEligibility`, `computeOrderEditDiff`, `validateOrderEditDraft`).
- **Live Headless Edge E2E (`verify-phase5-step3-order-edit-running-bill.mjs` vs `:3000` & `:4000`):** **PASS**
  - Multi-guest (`Guest 1` + `Guest 2`) Round 1 & `Round 2 (Add-On)` on `/t/[token]`.
  - Waiter pre-prep edit (`2 → 1` `Paneer Tikka`) on `/dashboard/waiter` with before/after review.
  - Waiter pre-prep whole-KOT cancel (`Round 2 KOT #2`) on `/dashboard/floor` + verified removal from active `/kds/orders`.
  - Kitchen `PREPARING` lock verified on Waiter (`Preparing (Manager Override)`), followed by Owner override with reason (`Guest dairy allergy`) removing `Paneer Tikka`.
  - Customer Running Bill verified `1 × Paneer Tikka (Cancelled)` + `Round 2 (Cancelled)` + `₹220.00` subtotal / `₹231.00` total + `Order More Items`.
- **Regression E2E (`verify-phase5-step2-live-floor.mjs`, `verify-phase4-step2-kds-live.mjs`, `verify-phase3-step3-waiter-ordering.mjs`):** **PASS**.
- **API Jest & Live RLS (`pnpm --filter @autonex/api test`, `test:rls`):** **PASS** (`38/38` suites, `300/300` tests; `1/1` RLS suite, `9/9` tests).
- **Monorepo `pnpm typecheck`, `pnpm lint` (`0` errors), Prettier check (`apps/`, `packages/`, `docs/`):** **PASS**.
