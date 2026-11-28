# Phase 2 — Step 4: Table Management & QR Enhancements Report

**Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS / **ORDINO**  
**Scope:** Backend & Frontend implementation for Phase 2 Step 4 (Plan `maxTables` quota enforcement, QR revocation/recovery UX, live table status badges + realtime sync, bulk QR PDF ORDINO branding, and RBAC UI alignment)  
**Target Reference Documents:** `prd.md`, `plan.md`, `docs/audit/PHASE_2_STEP_1_MENU_QR_AUDIT_REPORT.md`, `docs/audit/PHASE_2_STEP_2_SECURITY_HARDENING_REPORT.md`, `docs/audit/PHASE_2_STEP_3_MENU_MANAGER_UI_REPORT.md`

---

## 1. Executive Summary

All pending Phase 2 Step 4 requirements from the audit and project plan are now implemented and verified across backend services, PDF generation, React UI, PostgreSQL RLS, unit tests, and live browser E2E checks:

1. **Server-Side `Plan.maxTables` Quota Enforcement (`TablesService`)** — Enforces tenant subscription `Plan.maxTables` limits atomically inside `runInTenantTx` using a tenant-scoped PostgreSQL transaction advisory lock (`pg_advisory_xact_lock`) for both active table creation and inactive-table reactivation.
2. **QR Revocation & Recovery Flow (`/dashboard/tables`)** — Added confirmation-guarded **Revoke QR** (`POST /api/v1/tables/:id/revoke-qr`) controls inside the View QR modal and inline **Regenerate QR** (`POST /api/v1/tables/:id/rotate-qr`) recovery directly on revoked table cards.
3. **Live Table Status & Realtime Updates (`/dashboard/tables`)** — Displays live backend `table.status` badges (`Available`, `Occupied`, `Bill Requested`, `Reserved`) per table card, live outlet status summary counts, and automatic refreshes via `subscribeRealtimeStream('tenant', ...)` on `table.*`, `session.*`, `bill.*`, and `order.*` events.
4. **Bulk QR PDF & Asset Branding (`QrPdfService`, `/dashboard/tables`)** — Updated `QrPdfService.buildBulkTableQrPdf` to render `ORDINO — <outletName> • Table QR Print Sheet` in the sheet header and `ORDINO — Powered by AutoNex Technologies • QR v<n>` on every card footer, standardized client PNG/PDF fallback filenames to `ordino-*`, and hardened `handlePrintQr` iframe print triggering.
5. **Role-Based UI Controls (`OWNER` / `MANAGER` vs Floor Staff)** — Restricted creation, editing, deletion, bulk PDF export, status toggling, QR rotation, and QR revocation controls to `OWNER`/`MANAGER` while preserving read-only monitoring, link copy, and sticker preview/PNG/print for `WAITER`/`CASHIER`.

---

## 2. Backend Changes

### 2.1 `Plan.maxTables` Quota Enforcement (`apps/api/src/modules/tables/tables.service.ts`)

- Added `TablesService.enforceTableQuotaTx(tx, tenantId)`:
  - Acquires `SELECT pg_advisory_xact_lock(hashtext('table_quota:' || ${tenantId}))` when executing against PostgreSQL (`$executeRaw`) to serialize concurrent table creation/reactivation requests for the same tenant.
  - Queries `tx.subscription.findUnique({ where: { tenantId }, include: { plan: { select: { maxTables: true, name: true } } } })` and counts active tenant tables via `tx.restaurantTable.count({ where: { tenantId, isActive: true } })`, matching `SubscriptionsService.computeTenantTelemetry`.
  - Throws `ForbiddenException` (`ErrorCode.FORBIDDEN`) with structured `details: { quota: 'maxTables', current, limit, planName }` when `activeCount >= maxTables`.
- Wired `enforceTableQuotaTx` into:
  - `TablesService.createTable`: enforced whenever `(dto.isActive ?? true) === true`.
  - `TablesService.updateTable`: enforced when reactivating a previously inactive table (`!existing.isActive && dto.isActive === true`).

### 2.2 Bulk QR PDF Branding (`apps/api/src/modules/tables/qr-pdf.service.ts`)

- Updated `QrPdfService.buildBulkTableQrPdf`:
  - Page header updated to `ORDINO — ${card.outletName} • Table QR Print Sheet`.
  - Per-card footer updated to `ORDINO — Powered by AutoNex Technologies • QR v${card.qrVersion}` (consistent with `buildSingleTableQrPdf`).

---

## 3. Frontend Changes (`apps/web/src/app/dashboard/tables/page.tsx`)

- **Role Gating (`canManageTables`)**: Reads stored tenant session role (`OWNER` or `MANAGER`) to conditionally render Add Table form, Add Multiple button, Bulk QR PDF download, Edit, Delete, Active/Inactive toggle button, Rotate QR Token, Revoke QR, and Regenerate QR actions.
- **Live Status Display & Realtime Subscription**:
  - Added `getTableStatusMeta(table.status)` mapping `AVAILABLE`, `OCCUPIED`, `BILL_REQUESTED`, and `RESERVED` to consistent badges rendered on active table cards (`data-testid="table-status-badge-<tableNumber>"`) alongside an outlet summary pill (`tables-live-status-summary`).
  - Subscribed to `subscribeRealtimeStream('tenant', ...)` with case-normalized event matching (`TABLE*`, `SESSION*`, `BILL*`, `ORDER*`) so floor and billing events auto-refresh table states alongside `subscribeWorkspaceSync`.
- **Plan Quota Visibility & Feedback**:
  - Fetches `getWorkspaceOverview()` alongside `listOutlets()` and `/tables` to display active table usage against plan limit (`data-testid="table-quota-pill"`), disable Add / Add Multiple controls cleanly when `activeCount >= maxTables`, and render an upgrade notice (`data-testid="table-quota-banner"`) linking to `/dashboard/plan`.
- **QR Revocation & Recovery UX**:
  - Added `Revoke QR` action inside the View QR modal (`open-revoke-qr-btn`) backed by a dedicated confirmation dialog (`confirm-revoke-qr-btn`) calling `POST /api/v1/tables/:id/revoke-qr`.
  - Replaced the static `"QR Revoked"` placeholder on cards without `activeQr` with a clear recovery state showing `"QR Revoked"` / `"Scans blocked until regenerated"` and an inline `Regenerate QR` button (`regenerate-qr-btn-<tableNumber>`) calling `POST /api/v1/tables/:id/rotate-qr`.
- **Filenames & Print Reliability**:
  - Replaced legacy `autonex-*` download filenames with `ordino-all-table-qr-codes.pdf`, `ordino-table-<num>-qr.pdf`, and `ordino-table-<num>-qr.png`.
  - Attached `iframe.onload` before `doc.open()` and added a guarded fallback trigger inside `handlePrintQr` so single-sticker printing does not stall on synchronous `about:blank` document writes.

---

## 4. Automated Test & Live E2E Verification

### 4.1 Unit & Integration Tests (`apps/api/test/tables-qr.spec.ts`)

- Added coverage for:
  - `Plan.maxTables` quota rejection on `createTable`, PostgreSQL advisory lock invocation, inactive-table creation exclusion, reactivation quota blocking via `updateTable`, and success once active count drops below limit.
  - `revokeQrToken` followed by `rotateQrToken` recovery incrementing `qrVersion` and emitting `TABLE_QR_ROTATED` audit entry.
  - `QrPdfService.buildBulkTableQrPdf` rendering `ORDINO — Spice Garden • Table QR Print Sheet` and `ORDINO — Powered by AutoNex Technologies • QR v3`.

### 4.2 Executed Checks (Latest Run After Final Edit)

- **Full API Jest Suite (`pnpm --filter @autonex/api test`)**: **35/35 test suites passed, 277/277 tests passed** (including `test/tables-qr.spec.ts`).
- **PostgreSQL RLS Suite (`pnpm --filter @autonex/api test:rls`)**: **1/1 test suite passed, 8/8 tests passed**.
- **Monorepo Typecheck (`pnpm typecheck`)**: **16/16 tasks succeeded**.
- **Monorepo Lint (`pnpm lint`)**: **16/16 tasks succeeded** (0 errors).
- **Formatting Check (`pnpm format:check`)**: Passed cleanly.
- **Live Headless Edge E2E (`verify-step4-tables-qr.mjs`)**:
  - Assigned a `maxTables: 2` subscription plan via Admin API and fired concurrent `POST /api/v1/tables` requests (`T2` + `T3`) after `T1`: observed `[201, 403]` concurrency enforcement.
  - Verified `/dashboard/tables` quota pill (`2 / 2 active (Micro 2-Table)`), visible quota banner, and disabled add button.
  - Verified live status badges rendered from backend records (`T1: Available`, `T2: Reserved`).
  - Verified QR revoke (`POST /tables/:id/revoke-qr`) rejected old token on `GET /api/v1/public/qr/:token` (`404`), displayed inline `Regenerate QR` button, and recovery (`POST /tables/:id/rotate-qr`) restored resolution (`200`) with `v2`.
  - Verified Bulk QR PDF download returned HTTP `200`, sent `x-outlet-id`, downloaded `ordino-all-table-qr-codes.pdf`, and started with `%PDF-`.
  - Verified `WAITER` login rendered `/dashboard/tables` in read-only mode (`add-table-btn`: 0, `bulk-qr-pdf-btn`: 0, `Delete Table`: 0) with `0` console errors.
- **Menu Manager Regression E2E (`verify-step3-menu-manager.mjs`)**: Passed cleanly.

---

## 5. Modified Files

- `apps/api/src/modules/tables/tables.service.ts`
- `apps/api/src/modules/tables/qr-pdf.service.ts`
- `apps/api/test/tables-qr.spec.ts`
- `apps/web/src/app/dashboard/tables/page.tsx`
- `docs/audit/PHASE_2_STEP_3_MENU_MANAGER_UI_REPORT.md` (Prettier formatting alignment)
- `docs/audit/PHASE_2_STEP_4_TABLE_QR_UI_REPORT.md`
