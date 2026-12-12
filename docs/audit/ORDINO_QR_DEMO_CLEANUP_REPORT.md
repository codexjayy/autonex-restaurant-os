# ORDINO — Remove QR Demo / Keep 12 Real Tables Report

**Date:** 2026-12-11  
**Scope:** Tables & QR cleanup, idempotent 12-table per-outlet initialization, existing data safety, and UI redesign (`/dashboard/tables`).

---

## 1. Repository & Database Discovery

### Codebase Audit Findings

Across `apps/web/src`, `apps/api/src`, `packages/`, and `prisma/`:

- **No seeded dummy restaurants, fake table cards, or sample QR tokens** were present in `prisma/seed.ts` or backend `TablesModule`. `prisma/seed.ts` seeds only RBAC permissions/roles, subscription plans (`STARTER`, `GROWTH`, `PRO`), and optional local dev credentials.
- **Clutter & Redundant UX Identified in `apps/web/src/app/dashboard/tables/page.tsx`:**
  - Unnecessary technical/onboarding copy (`"Each table gets a permanent cryptographically random URL token. Print stickers once — menu and price updates sync automatically."`) and sample naming examples (`"e.g. T7"`, `"e.g. Window Corner"`, `"e.g. Main Hall, Patio"`, `"for example T1, T2, Patio-1"`, hardcoded section presets, batch default prefix `'T'` previewing `T1 to T4`).
  - Redundant `"Permanent QR URL • Auto-syncs menu"` boilerplate inside every card's QR preview block.
  - Duplicate QR actions (`Download`, `Print`, `Copy Link`) repeated on every table card footer AND inside the View QR modal.
  - Default filter set to `ALL`, which caused outlets with archived historical test rows (`74` inactive rows in `Main Branch`) to flood the active management view.
  - Missing default 12-table backend initialization for new restaurants/outlets or partial outlets with `< 12` tables.
- **Confirmed Retained Non-QR-Demo Items (Safety Preserved):**
  - `apps/web/src/app/t/[token]/page.tsx`: Dev-only Razorpay payment test banner (`DEMO — NOT A REAL TRANSACTION`, strictly gated off in `NODE_ENV=production`) — preserved untouched as part of payment/billing scope.
  - `apps/web/src/app/page.tsx`: Static public homepage operational preview card (`"Live Outlet Operations"`) — contains no interactive QR demo or fake table records and is covered by `milestone1.spec.ts` landing smoke assertions; retained untouched.

### Database Inspection (`autonex` Development PostgreSQL)

Inspected all outlets and `restaurant_tables` / `table_qr_tokens` rows before any code changes:

| Tenant / Outlet                                                                                                                   | Total Tables |                                Active Tables |                 Inactive Tables | Open Sessions | Bills | Action Taken / Status                                                                                       |
| :-------------------------------------------------------------------------------------------------------------------------------- | -----------: | -------------------------------------------: | ------------------------------: | ------------: | ----: | :---------------------------------------------------------------------------------------------------------- |
| `Decent` — `Main Branch` (`299e8892-02c1-4a32-97cb-5caeb46e3b2e`)                                                                 |           86 | 12 (`T01`–`T10`, `T-PH5-3832`, `T-QCK-4752`) | 74 (`T-PH5-*`, `TT-*`, `REP-*`) |            77 |    76 | **Preserved verbatim.** Has `>= 12` tables (`12` active, `86` total rows). Zero records deleted or renamed. |
| `Decent` — `Express Branch b316eb` (`de1cd68d-111a-4b67-bc8b-23843ae8bf68`)                                                       |           33 |                                           33 |                               0 |            33 |     0 | **Preserved verbatim.** Exceeds `12` tables; reported without deleting extras.                              |
| `Decent` — `Express Branch 8bfb5f`, `28600f`, `5745d2`, `e6601f`                                                                  |       1 each |                                       1 each |                               0 |        1 each |     0 | Existing single-table test outlets preserved untouched.                                                     |
| Other historical test tenants (`Isolation Dhaba`, `Step6 Kitchen...`, `MenuTenant...`, `Navrangpura Flagship`, `Outlet A1`, etc.) |          0–2 |                                          0–2 |                               0 |           0–2 |   0–7 | Left untouched per existing data safety rules.                                                              |

- Verified all **12** active tables in `Main Branch` each possess 1 active non-revoked QR token (`is_active = true`, `revoked_at IS NULL`) that decrypts cleanly via `QR_SIGNING_SECRET` (`v1:...` AES-256-GCM) and resolves via `GET /api/v1/public/qr/:token`.

---

## 2. Changes Implemented

### Shared (`packages/shared`)

- **`packages/shared/src/table-operations.ts`**: Added `formatTableDisplayName(tableNumber: string)` so identifiers stored as `Table 1`..`Table 12` render cleanly as `Table 1`..`Table 12` without double prefixing (`"Table Table 1"`), while legacy identifiers (`T01`, `4`) render as `Table T01` / `Table 4`.

### Backend (`apps/api`)

- **`apps/api/src/modules/tables/tables.service.ts`**:
  - Added `DEFAULT_OUTLET_TABLE_COUNT = 12` and `buildDefaultTableNumbers(12)` (`Table 1` .. `Table 12`).
  - Implemented `seedDefaultTablesInTx(tx, params)` with outlet-scoped PostgreSQL advisory lock (`pg_advisory_xact_lock(hashtext('table_setup:' || outletId))`), strict duplicate avoidance (`tableNumber` case-insensitive check), and idempotent behavior:
    - If `existingCount >= 12`: adds `0` tables, never deletes extras, returns `'ALREADY_COMPLETE'` (`= 12`) or `'EXCEEDS_DEFAULT'` (`> 12`).
    - If `existingCount < 12`: adds only the missing number of tables to reach `12`, generates a unique cryptographically random QR token (`qrVersion = 1`) via `issueQrTokenTx`, respects `Plan.maxTables` quota, and writes an `AuditLog` (`DEFAULT_TABLES_INITIALIZED`).
  - Added public `initializeDefaultTables(principal)` wrapping `runInTenantTx(..., ctx.tenantId)`.
- **`apps/api/src/modules/tables/tables.controller.ts`**: Added `POST /api/v1/tables/initialize-defaults` protected by `@AllowPendingTenant()`, `@Roles(StaffRole.OWNER, StaffRole.MANAGER)`, `@RequirePermissions(Permissions.TABLE_WRITE)`.
- **`apps/api/src/modules/auth/auth.module.ts` & `auth.service.ts`**: Wired optional `TablesService` into `registerRestaurant` so newly registered restaurants automatically provision `Table 1`..`Table 12` with unique QRs and report accurate `onboardingChecklist.tablesConfigured` / `qrGenerated`.
- **`apps/api/src/modules/tenancy/tenancy.module.ts` & `tenancy.service.ts`**: Wired optional `TablesService` into `createOutlet` so newly created outlets automatically provision `Table 1`..`Table 12` within tenant plan limits.
- **`apps/api/src/modules/tables/qr-pdf.service.ts`**: Used `formatTableDisplayName(card.tableNumber)` for single-table and bulk PDF headers.
- **`apps/api/test/tables-qr.spec.ts`**: Added regression tests covering empty outlet -> 12 default tables (`Table 1`..`Table 12`) with unique QR tokens, idempotent re-execution (`0` added), partial outlet (`5` -> adds `7` missing), `>12` preservation without deletion, and `Table 1` PDF label formatting.

### Frontend (`apps/web`)

- **`apps/web/src/lib/api-client.ts`**: Added `initializeDefaultTables()` API helper calling `POST /tables/initialize-defaults`.
- **`apps/web/src/app/dashboard/tables/page.tsx`**:
  - Redesigned with `@autonex/ui` `Card`, `Badge`, `Button`, `Input`, `Label`, `Dialog`, and `Alert` components matching Ordino's semantic dark/light design tokens.
  - Removed onboarding/demo hints, sample placeholders (`e.g. T7`, `Window Corner`), hardcoded section presets, and card-level duplicate `Copy Link` clutter.
  - Added `Setup 12 Tables` (`data-testid="init-default-tables-btn"`) action when `< 12` tables exist.
  - Set default view filter to `Active` (`ACTIVE`) with explicit `Active (N)` / `All (N)` / `Inactive (N)` switcher tabs so historical archived test rows do not clutter live operations.
  - Simplified each card to clean status (`Available`, `Occupied`, `Reserved`, `Bill Requested`), QR preview, and `Preview` / `Download` / `Print`, with `Copy Link`, `Download PDF`, `Open Guest Menu`, `Revoke`, and `Rotate Token` cleanly organized in the Preview Dialog.
  - Preserved all existing `data-testid` selectors (`tables-live-status-summary`, `table-card-*`, `open-batch-add-btn`, `bulk-qr-pdf-btn`, etc.).
- **Consistent `Table N` Formatting:** Updated `floor/page.tsx`, `kds/page.tsx`, `dashboard/page.tsx`, `t/[token]/page.tsx`, `kot-print-modal.tsx`, `order-edit-cancel-modal.tsx`, `waiter-ordering-workspace.tsx`, `bill-itemised-table.tsx`, and `bill-queue-sidebar.tsx` to use `formatTableDisplayName`.

---

## 3. Verification Results

| Check                                                                                         | Scope / Target                                                                                                                                                                                                                                             | Result                                                                                                                                                                                                                                              |
| :-------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@autonex/shared` build & typecheck                                                           | Updated `formatTableDisplayName`                                                                                                                                                                                                                           | **PASS** (0 errors)                                                                                                                                                                                                                                 |
| `@autonex/api` typecheck & `@autonex/web` typecheck                                           | Full workspace TypeScript checks                                                                                                                                                                                                                           | **PASS** (0 errors)                                                                                                                                                                                                                                 |
| `@autonex/web` lint                                                                           | `eslint "src/**/*.{ts,tsx}"`                                                                                                                                                                                                                               | **PASS** (0 errors, 12 pre-existing warnings in offline PWA files)                                                                                                                                                                                  |
| API Jest targeted suites                                                                      | `tables-qr`, `phase2-security`, `milestone1-foundation`, `milestone1-http-integration`, `auth.service`                                                                                                                                                     | **PASS** (5 suites passed, 48/48 tests passed, including 2 new `tables-qr` tests)                                                                                                                                                                   |
| Live API + QR resolution verification (`http://localhost:4000`)                               | All 12 active `Main Branch` tables (`GET /tables`, `GET /public/qr/:token`, `POST /tables/initialize-defaults`) + fresh registration auto-seeding (`12` real tables `Table 1`..`Table 12`, idempotent re-run, cleaned up disposable test tenant afterward) | **PASS** (12/12 `Main Branch` QRs verified unique & resolving; `initialize-defaults` returned `createdCount: 0, status: 'EXCEEDS_DEFAULT'` on `Main Branch`; new outlet created `12` unique `Table 1`..`Table 12` QRs and `0` on idempotent repeat) |
| Headless Playwright UI verification (`http://localhost:3000/dashboard/tables` & `/t/[token]`) | Desktop (`1440x900`) and Mobile (`390x844`) layout, QR image rendering, modal preview, guest `/t/[token]` route                                                                                                                                            | **PASS** (`cardCount: 12`, `imgLoadedCount: 12`, `hasDemoText: false`, `guestHasMenuOrRestaurant: true`, 0 horizontal overflow on desktop & mobile, 0 console/page errors)                                                                          |
| Playwright E2E `e2e/lucide-runtime.spec.ts`                                                   | Authenticated route sweep including `/dashboard/tables`                                                                                                                                                                                                    | **PASS** (1/1 passed against warm local dev server; first cold-compile run hit 30s route timeout on `/dashboard/billing` before warm retry passed in 16.6s)                                                                                         |
| Full Workspace Production Build (`pnpm build`)                                                | Clean build across all 9 Turbo packages with dev servers stopped first                                                                                                                                                                                     | **PASS** (9/9 tasks succeeded)                                                                                                                                                                                                                      |

---

## 4. Known Non-Blocking Observations

- **Historical DB Table Rows Preserved:** `Decent — Main Branch` retains `12` active legacy tables (`T01`–`T10`, `T-PH5-3832`, `T-QCK-4752`) and `74` inactive legacy rows (`86` total), and `Express Branch b316eb` retains `33` active tables with `33` open sessions. Per data-safety rules, none were deleted or renamed because they hold active/historical dining sessions and bills.
- **Dev Server Cold Compilation Note:** Running `lucide-runtime.spec.ts` against an un-warmed `next dev` server timed out on its first run while compiling `/dashboard/billing`; after warm-up and clean production `pnpm build`, it passed cleanly.
