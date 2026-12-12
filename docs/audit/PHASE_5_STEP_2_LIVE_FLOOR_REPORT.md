# Phase 5 — Step 2: Live Floor Dashboard + Ready-to-Serve Alerts Report

**Date:** 2026-11-30  
**Project:** AutoNex Restaurant OS (ORDINO)  
**Scope:** Phase 5, Step 2 — Replace mock `/dashboard/floor` and `useFloorData()` with real backend-connected table/session state, Ready-to-Serve alerts, and realtime updates.

---

## 1. Scope & Files Changed

- **Modified:**
  - `apps/web/src/lib/api-client.ts` — Added `fetchFloorSessionTables` (`GET /sessions`), `openFloorSession` (`POST /sessions/open`), `requestDiningSessionBill` (`POST /sessions/:id/request-bill`), and `closeDiningSession` (`POST /sessions/:id/close`).
  - `apps/web/src/features/floor/hooks/use-floor-data.ts` — Removed all hardcoded mock tables (`tbl_t1`, `Rahul S.`, `Pooja V.`) and wired `fetchFloorSessionTables()` + `groupFloorSections()`.
  - `apps/web/src/app/dashboard/floor/page.tsx` — Replaced mock floor state with live `DashboardShell`-wrapped Floor Dashboard (`onOutletChanged` reset, Ready-to-Serve alerts, `READY → SERVED` confirmation, session lifecycle actions, Socket.IO `/kds` + `5s` polling fallback, offline banner, loading/empty/error states).
- **Created:**
  - `apps/web/src/features/floor/lib/floor-sync.ts` — Pure helpers for table/session status consistency (`deriveTableVisualStatus`), elapsed session timers (`computeSessionElapsedMinutes`), section grouping (`groupFloorSections`), Ready-to-Serve alert derivation (`deriveReadyToServeAlerts`), and role-permission UI guards (`canMarkOrderServed`, `canPerformSessionOrderAction`, `canAccessBilling`, `canViewFloorAmounts`).
  - `docs/audit/PHASE_5_STEP_2_LIVE_FLOOR_REPORT.md` — This report.

---

## 2. Data, API & Realtime Architecture

- **APIs Integrated:**
  - `GET /api/v1/sessions` (`fetchFloorSessionTables`) & `GET /api/v1/kds/orders` (`fetchKdsBoard` with `?since=` cursor).
  - `POST /api/v1/sessions/open`, `POST /api/v1/sessions/:id/request-bill`, `POST /api/v1/sessions/:id/reopen`, `POST /api/v1/sessions/:id/close`, and `PATCH /api/v1/kds/orders/:id/status` (`SERVED`).
- **Single Reusable Socket.IO Connection:**
  - Connects to `${WS_BASE_URL}/kds` using the authenticated staff JWT (`KitchenGateway` joins both `kdsStaffRoom` and `kdsKitchenRoom`), handling both `floor.event` and `kds.event` without opening a duplicate Socket.IO client.
  - On `kds:connected` (including reconnects) and browser `online`, reconciles both floor sessions and KDS orders.
  - When disconnected or offline, displays `floor-offline-banner` and polls every `5s` (with `20s` consistency reconciliation when connected).

---

## 3. Ready-to-Serve & Security Controls

- **Ready-to-Serve Workflow:** `deriveReadyToServeAlerts` highlights all `READY` KOTs with Table #, KOT #, `ADD-ON` round badge, and item summary. `Mark Served` (`floor-serve-btn-${orderId}`) is shown only to roles with `Permissions.KITCHEN_UPDATE` (`OWNER`, `MANAGER`, `WAITER`, `KITCHEN`), guarded by `pendingOrderIds` to prevent duplicate clicks, and updates state only after backend `200` confirmation.
- **Tenant & Outlet Isolation:** `onOutletChanged` resets `tables`, `kdsTickets`, `kdsCursorRef`, and filters; incoming WS events and `?since=` KDS responses are scoped to `activeOutletIdRef`, backed by server-side `KitchenGateway` JWT room scoping and PostgreSQL RLS.

---

## 4. Verification Results

- **Floor Sync Unit Tests (`verify-floor-sync-unit.mjs`):** **PASS** (`deriveTableVisualStatus`, `computeSessionElapsedMinutes`, `groupFloorSections`, `deriveReadyToServeAlerts`, role permission helpers).
- **Live Headless Edge E2E (`verify-phase5-step2-live-floor.mjs` vs `http://localhost:3000` + `http://127.0.0.1:4000`):** **PASS**
  - Waiter PIN login on `768x1024` tablet viewport: `Live Floor Sync` connected, `T1`/`T2` rendered from DB, zero mock `Rahul S.` data, zero Tenant B `B1` leakage.
  - Seated `T1`, placed QR order (`1 round` + `₹250.00` live update), Kitchen marked `KOT #1` `READY` → `floor-ready-alerts` & `READY TO SERVE` badge appeared automatically, Waiter clicked `Mark Served` → alert cleared cleanly.
  - Verified `Request Bill` (`BILL_REQUESTED`) → `Reopen` (`OCCUPIED`), `floor-offline-banner` on offline event, zero horizontal overflow at `768px`, and Cashier role seeing `Settle` without `Mark Served`.
- **Regression E2E (`verify-phase4-step2-kds-live.mjs`, `verify-phase3-step3-waiter-ordering.mjs`):** **PASS**.
- **API Jest & Live RLS (`pnpm --filter @autonex/api test`, `test:rls`):** **PASS** (`38/38` suites, `300/300` tests; `1/1` RLS suite, `9/9` tests).
- **Monorepo `pnpm typecheck` & `pnpm lint` (`0` errors):** **PASS**.
- **Prettier Check (`apps/`, `packages/`, `prisma/`, `docs/`):** **PASS** _(note: newly installed `.agents/skills/gravitas/**` third-party skill files were excluded from repo formatting)_.

---

## 5. Remaining Gaps (Next Step in Phase 5)

- **Phase 5 Step 3:** Implement the Staff Order Edit / Pre-Prep Cancel modal (`modifySessionOrderItems`) and Customer Running Bill E2E verification.
