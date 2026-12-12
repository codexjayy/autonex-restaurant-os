# Phase 3 — Step 2: Customer QR Ordering UI Implementation Report

**Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS / **ORDINO**  
**Scope:** Phase 3 Step 2 — Mobile-first Customer QR Web Menu (`/t/[token]`), frictionless & policy-aware guest session handling, Cart Drawer, explicit Order Review & Confirmation step, and dedicated Order Placed & Status experience.

---

## 1. Features Implemented

### 1.1 Menu Experience (`apps/web/src/app/t/[token]/page.tsx`)

- **Live Backend Menu:** Connected directly to `GET /api/v1/public/qr/:token` (no hardcoded dishes or categories).
- **Category Navigation, Dietary Filters & Search:** Sticky mobile-first header with category filter pills, dish search input (`qr-search-input`), and dietary filter chips (`All`, `Veg`, `Non-Veg`, `Egg`).
- **Modifiers, Cooking Notes & Out-of-Stock Enforcement:** Integrates `MenuItemCustomizerModal` for `SINGLE`/`MULTI` modifiers, delta pricing, quantity, and per-item cooking notes (e.g., _"Jain / less spicy"_). Out-of-stock dishes are visibly marked (`Out of Stock`) with disabled/blocked ordering.

### 1.2 Frictionless & Policy-Aware QR Guest Flow

- **Frictionless Default (`requireWaiterApproval = false && tablePinEnabled = false`):**
  - Removed the unconditional `!guestAuth` / `!hasActiveSession` blocker that previously forced the Join Table modal or told guests to ask a waiter to open the table.
  - Displays `"Table X Ready • Order directly from your phone"` (`qr-frictionless-banner`) and lets diners browse, add items, review, and submit Round 1 immediately.
  - Persists `{ guestToken, guestId, sessionId }` returned by `POST /api/v1/public/qr/:token/orders` into `localStorage` (`saveGuestAuth`) so subsequent reloads, live kitchen status polling, and add-on rounds recover seamlessly.
- **Guarded Outlet Policies (`requireWaiterApproval` / `tablePinEnabled`):**
  - When either flag is enabled in `qrData.sessionPolicy`, enforces joining via 4-digit table code (`POST /public/qr/:token/join`) or waiter approval request (`PENDING_APPROVAL` polling every 3s until approved).
  - Hides the waiter-approval fallback link in the Join Modal when `tablePinEnabled && !requireWaiterApproval` so UI matches backend policy.
- **Invalid / Paused / Expired States:**
  - Invalid or revoked QR tokens render `"QR Code Unavailable"`.
  - `orderingBlocked` / `qrOrderingEnabled === false` shows preview-only notices and disables ordering controls.
  - Stale or revoked `401`/`403` guest tokens (`GUEST_NOT_APPROVED`, `UNAUTHORIZED`) clear `localStorage` auth cleanly, refresh QR policy, and re-prompt only if policy requires joining.

### 1.3 Cart Drawer & Explicit Order Review / Confirmation Step

- **Cart Drawer (`cartStep = 'CART'`):** Quantity `+`/`-`, item removal, modifier & cooking note display, order-level kitchen note, live price change indicator (`previousUnitPricePaise → unitPricePaise`), out-of-stock blocker, and `"Review Order →"` CTA (`qr-review-order-btn`).
- **Explicit Order Review Screen (`cartStep = 'REVIEW'`, `qr-review-screen`):**
  - Displays Table #, First Order / Add-On Round label, itemized quantities, modifiers, cooking notes, kitchen note, and Server-Verified Subtotal without dispatching any backend request.
  - Provides `"← Edit Cart"` and `"Confirm & Send to Kitchen"` (`qr-confirm-submit-btn`) actions.
  - Guarded by `submittingOrder` in-flight lock and persistent `Idempotency-Key` (`getOrCreateIdempotencyKey` in `cart-storage.ts`) so double-taps or 4G retries never create duplicate KOTs.
  - On `STALE_MENU_PRICE` or `OUT_OF_STOCK`, refreshes live menu, reconciles cart items (`reconcileCartWithLiveMenu`), clears stale idempotency key, and returns to `'CART'` step with clear notice.

### 1.4 Order Placed & Live Status Experience (`qr-order-placed-card`)

- Displays a dedicated confirmation card only after confirmed `201` response from `POST /public/qr/:token/orders`:
  - Shows **KOT `#`**, **Round `#`** (`Add-On` tag on Round 2+), **Table `#`**, live **Kitchen Status** pill (synced automatically from `sessionState.orders` polling), itemized snapshot, and order subtotal.
  - Surfaces recovery notice when `idempotentReplay: true` safely recovered an in-flight retry.
  - Offers `"Order More Items"` and `"Track Orders & Bill"` actions without disturbing existing Phase 5/6 bill/payment/feedback flows.

---

## 2. Files Changed

- `apps/web/src/lib/api-client.ts` — Extended `PlaceOrderResponse` with optional `guestToken`, `guestId`, and `sessionId`.
- `apps/web/src/lib/cart-storage.ts` — Added optional `previousUnitPricePaise` tracking inside `CartLineItem` and `reconcileCartWithLiveMenu`.
- `apps/web/src/app/t/[token]/page.tsx` — Implemented dietary filter chips (`ALL`/`VEG`/`NON_VEG`/`EGG`), frictionless vs guarded `sessionPolicy` handling, `guestToken` persistence from `placeCustomerOrder`, two-step Cart Drawer (`CART` → `REVIEW` confirmation), and dedicated `Order Placed` confirmation modal (`placedOrderSummary`).
- `docs/audit/PHASE_3_STEP_2_CUSTOMER_QR_UI_REPORT.md` — This step report.

---

## 3. API Integrations

- `GET /api/v1/public/qr/:token` — Menu catalog, outlet/table metadata, and `sessionPolicy` (`requireWaiterApproval`, `tablePinEnabled`, `qrOrderingEnabled`, `hasActiveSession`, `orderingBlocked`).
- `POST /api/v1/public/qr/:token/join` — Table PIN or waiter-approval guest session registration (`joinCode`, `displayLabel`).
- `GET /api/v1/public/qr/:token/session` — Live guest approval status, order rounds, kitchen status, and running balance (`X-Guest-Token`).
- `POST /api/v1/public/qr/:token/orders` — Idempotent (`Idempotency-Key`) order creation with server-computed pricing, stock validation, `expectedSubtotalPaise` stale-price check, and frictionless `guestToken` return.

---

## 4. Security Considerations

- **No Client Price Trust:** Totals shown in Cart/Review are reconciled against live backend menu data and verified server-side via `OrderingService.executePlaceOrderTx` (`expectedSubtotalPaise` check).
- **Idempotency Preservation:** `Idempotency-Key` persists across network failures and is cleared only upon confirmed order placement or `STALE_MENU_PRICE` / `OUT_OF_STOCK` reconciliation.
- **Tenant & Policy Enforcement:** No backend guards, RLS, or Phase 3 Step 1 security controls were weakened; `requireWaiterApproval`, `tablePinEnabled`, `qrOrderingEnabled`, and `LOCKED`/`SUSPENDED` tenant restrictions remain enforced by the API.

---

## 5. Automated Checks & Live E2E Verification Results

### 5.1 Automated Checks (Run After Final Code Edit)

- **`pnpm --filter @autonex/api test`**: **PASS** (`36/36` suites, `284/284` tests passed).
- **`pnpm typecheck`**: **PASS** (`16/16` workspace tasks succeeded).
- **`pnpm lint`**: **PASS** (`16/16` workspace tasks succeeded, `0` errors; pre-existing `no-explicit-any` warnings in unrelated files).
- **`pnpm format:check`**: **PASS** (`All matched files use Prettier code style!`).

### 5.2 Live Headless Edge Mobile E2E (`verify-phase3-step2-customer-qr.mjs`, `390x844` viewport vs `http://localhost:3000` + `http://127.0.0.1:4000`)

- **Invalid QR Handling (`INVALID_QR_HANDLED: true`):** Invalid token rendered `"QR Code Unavailable"` (causing 1 expected browser 404 resource log).
- **Menu, Filters, Search & Out-of-Stock (`MENU_FILTERS_SEARCH_OOS_VERIFIED: true`):** Live dishes loaded from DB; `Veg` / `Non-Veg` / `All` filters and search worked; out-of-stock dish (`Gulab Jamun`) displayed `Out of Stock` with ordering blocked.
- **Modifiers, Cooking Notes, Cart & Explicit Review (`EXPLICIT_REVIEW_STEP_VERIFIED: true`):** Selected `Full` (`+₹100`), entered `"Jain / less spicy"`, incremented quantity (`1 → 2`), added kitchen note `"Serve hot"`, clicked `"Review Order →"`, and verified `0` `POST /orders` requests were sent before confirmation.
- **Explicit Confirm & Order Placed (`ORDER_PLACED_CARD_VERIFIED`):** Confirmed order sent `1` `POST /orders` request, returned `201`, and rendered `"Order Sent to Kitchen!"` with `Sent to Kitchen` status badge.
- **Session Recovery & Price Snapshot (`SESSION_RECOVERY_AND_PRICE_SNAPSHOT_VERIFIED: true`):** Reloading `/t/[token]` recovered `guestAuth` (`Seated (Guest)`, `Orders (1)`) with zero duplicate orders; updating `Paneer Tikka` price `₹250 → ₹320` left placed Round 1 snapshot unchanged (`Round Total: ₹700.00`).
- **Table PIN & Waiter Approval Policies (`TABLE_PIN_JOIN_FLOW_VERIFIED: true`, `WAITER_APPROVAL_REQUEST_FLOW_VERIFIED: true`):** Verified `tablePinEnabled: true` requires and validates the 4-digit table `joinCode`, and `requireWaiterApproval: true` submits `PENDING_APPROVAL` and displays `"Waiting for waiter approval"`.

---

## 6. Remaining Gaps (Next Scope)

- **Phase 3 Step 3 (Waiter Assisted Ordering UI Consolidation):** `/dashboard/waiter` still contains mock `DEFAULT_CATEGORIES`, `DEFAULT_MENU_ITEMS`, and `useFloorData()` and needs to be wired/consolidated with `/dashboard/staff-order` live backend APIs.
