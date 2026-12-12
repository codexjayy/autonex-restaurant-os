# ORDINO — Cleanup Step 8: Out-of-Scope Backend Modules Removal Report

**Date:** 2026-12-10
**Scope:** Cleanup Step 8 — Trace and remove all 8 backend modules explicitly outside Ordino V1 scope (`Inventory`, `Recipes`, `Reservations`, `Multistore`, `Printers`, `Channels`, `Communication`, `ServiceRequests`) plus their exclusive frontend routes, feature folders, API helpers, and tests, without breaking any V1 workflow or touching Prisma schema, migrations, or RLS policies.
**Status:** COMPLETED — All 8 target modules verified 100% independent of V1 runtime workflows and removed. API Jest (`30/30` suites, `219/219` tests), live PostgreSQL RLS (`2/2` suites, `14/14` tests), Web billing helpers (`8/8`), API/Web typecheck & lint (`0` errors), Next.js production build (`27/27` routes), removed-endpoint HTTP `404` probes (`9/9`), and live Playwright billing E2E (`1/1` passed) all succeeded.

---

## 1. Module-by-Module Dependency Map & Removal Decisions

Every target module was traced across `apps/api/src`, `apps/api/test`, `apps/api/src/common/queue`, `apps/web/src`, `apps/web/public/sw.js`, `apps/web/e2e`, and `packages/`. None of the 8 modules was imported by any V1 module (`Auth`, `Tenancy`, `Menus`, `Tables`, `Ordering`, `Sessions`, `Kitchen`, `Billing`, `Payments`, `Reports`, `Subscriptions`, `Admin`, `OfflineSync`, `Customers`, `Health`).

| Target Module                                                                   | Internal Dependencies / Queues / Events                                                                                   | Cross-Module Callers in V1 Backend                                                                                                                                                                  | Exclusive Web Consumers                                                                        | Removal Decision |
| :------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- | :--------------- |
| **`InventoryModule`** (`apps/api/src/modules/inventory/`, 4 files)              | Prisma (`inventoryItem`, `inventoryCategory`, `outletStock`, `stockMovement`, `stockTransfer`)                            | **None.** Menu stock toggling lives in `MenusModule` (`PATCH /menus/items/:id/stock`, `PATCH /menus/modifier-options/:id/stock`).                                                                   | `/dashboard/inventory`, `features/inventory/`, `api-client.ts` inventory helpers               | **REMOVED**      |
| **`RecipesModule`** (`apps/api/src/modules/recipes/`, 4 files)                  | Prisma (`recipe`, `recipeItem`, `recipeHistory`, `orderStockDeduction`)                                                   | **None.**                                                                                                                                                                                           | `/dashboard/recipes`, `api-client.ts` recipe helpers                                           | **REMOVED**      |
| **`ReservationsModule`** (`apps/api/src/modules/reservations/`, 5 files)        | `PrismaModule`, `AuthModule`; read/wrote `Customer` (`customerId`, `loyaltyPointsBalance`)                                | **None.** Removing this also removes the last cross-module runtime consumer of `Customer` outside `CustomersModule`.                                                                                | `/dashboard/reservations`, `sw.js` precache entry, `phase-4c-reservations.spec.ts`             | **REMOVED**      |
| **`MultistoreModule`** (`apps/api/src/modules/multistore/`, 8 files)            | `PrismaModule`, `AuthModule` (Franchise settlements, Central Kitchen indents/batches, HQ catalog overrides)               | **None.** Standard tenant multi-outlet switching lives in `TenancyModule` and is preserved.                                                                                                         | `/dashboard/multistore`, `phase-6-multistore.spec.ts`                                          | **REMOVED**      |
| **`PrintersModule`** (`apps/api/src/modules/printers/`, 4 files)                | Prisma (`printerDevice`), ESC/POS helpers (`@autonex/shared`)                                                             | **None.** `OfflineSyncService` queries `tx.printerDevice` directly via Prisma (schema preserved for Step 9); browser thermal KOT/receipt printing (`KotPrintModal` / `ReceiptModal`) is unaffected. | `/dashboard/settings/printers`, `/cfd`, `features/hardware/`, `sw.js` `/api/v1/printers` match | **REMOVED**      |
| **`ChannelsModule`** (`apps/api/src/modules/channels/`, 9 files)                | `RealtimeEventsService` (`emit`), aggregator adapters (Zomato, Swiggy, ONDC, Direct Online)                               | **None.**                                                                                                                                                                                           | `/dashboard/settings/channels`, `phase-4a-channels.spec.ts`                                    | **REMOVED**      |
| **`CommunicationModule`** (`apps/api/src/modules/communication/`, 10 files)     | `BullModule` (`COMMUNICATION_QUEUE`, no processor registered), WhatsApp/SMS adapters (Meta, Wati, Twilio, MSG91, Sandbox) | **None.**                                                                                                                                                                                           | `/dashboard/settings/communication`, `phase-4b-communication.spec.ts`                          | **REMOVED**      |
| **`ServiceRequestsModule`** (`apps/api/src/modules/service-requests/`, 5 files) | `PrismaModule`, `RealtimeEventsService` (Call Waiter / Water / Bill service requests — not in V1 PRD)                     | **None.** (`OutletSettings.serviceRequestsEnabled` column remains in `TenancyService`/`TablesService` until Step 9 DB cleanup.)                                                                     | **Zero active UI callers**; only unused helpers in `api-client.ts`                             | **REMOVED**      |

---

## 2. Deleted Files, Directories, & Endpoints

### Backend Directories & Source Files Deleted (8 Modules, 49 Files)

- `apps/api/src/modules/inventory/` (4 files: module, controller, service, DTO)
- `apps/api/src/modules/recipes/` (4 files: module, controller, service, DTO)
- `apps/api/src/modules/reservations/` (5 files: module, reservations & waitlist controllers, service, DTO)
- `apps/api/src/modules/multistore/` (8 files: module, central-kitchen/franchise/multistore-catalog controllers & services, DTO)
- `apps/api/src/modules/printers/` (4 files: module, controller, service, DTO)
- `apps/api/src/modules/channels/` (9 files: module, controller, service, DTO, 5 adapters)
- `apps/api/src/modules/communication/` (10 files: module, controller, service, DTO, 6 adapters)
- `apps/api/src/modules/service-requests/` (5 files: module, staff & public controllers, service, DTO)

### Backend Endpoints Removed

- `/api/v1/inventory/*`
- `/api/v1/recipes/*`
- `/api/v1/reservations/*` and `/api/v1/waitlist/*`
- `/api/v1/multistore/*`, `/api/v1/central-kitchen/*`, and `/api/v1/franchise/*`
- `/api/v1/printers/*`
- `/api/v1/channels/*`
- `/api/v1/communication/*`
- `/api/v1/service-requests/*` and `/api/v1/public/qr/:token/service-requests`

### Exclusive Backend Unit Tests Deleted (8 Files)

- `apps/api/test/inventory.service.spec.ts`
- `apps/api/test/recipes.service.spec.ts`
- `apps/api/test/reservations.service.spec.ts`
- `apps/api/test/multistore.service.spec.ts`
- `apps/api/test/printers.service.spec.ts`
- `apps/api/test/channels.service.spec.ts`
- `apps/api/test/communication.service.spec.ts`
- `apps/api/test/service-requests.service.spec.ts`

### Exclusive Frontend Routes, Feature Folders, & Obsolete E2E Specs Deleted

- `apps/web/src/app/dashboard/inventory/`
- `apps/web/src/app/dashboard/recipes/`
- `apps/web/src/app/dashboard/reservations/`
- `apps/web/src/app/dashboard/multistore/`
- `apps/web/src/app/dashboard/settings/printers/`
- `apps/web/src/app/dashboard/settings/channels/`
- `apps/web/src/app/dashboard/settings/communication/`
- `apps/web/src/app/cfd/` (only consumer was `/dashboard/settings/printers`)
- `apps/web/src/features/inventory/`
- `apps/web/src/features/hardware/`
- `apps/web/e2e/phase-4a-channels.spec.ts`
- `apps/web/e2e/phase-4b-communication.spec.ts`
- `apps/web/e2e/phase-4c-reservations.spec.ts`
- `apps/web/e2e/phase-6-multistore.spec.ts`

---

## 3. Modified & Added Files

| File                                              | Exact Changes                                                                                                                                                                                                                                                                       |
| :------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/app.module.ts`                      | Removed imports and registrations for `InventoryModule`, `RecipesModule`, `ServiceRequestsModule`, `PrintersModule`, `ChannelsModule`, `CommunicationModule`, `ReservationsModule`, and `MultistoreModule`.                                                                         |
| `apps/api/src/common/queue/queue.constants.ts`    | Removed `COMMUNICATION_QUEUE`, `COMMUNICATION_JOB_DISPATCH`, and `CommunicationJobPayload` (preserved `ONBOARDING_QUEUE` and `OnboardingWelcomeJobPayload`).                                                                                                                        |
| `apps/api/src/common/queue/queue.module.ts`       | Removed `COMMUNICATION_QUEUE` from `BullModule.registerQueue` (preserved `ONBOARDING_QUEUE`, `OnboardingJobsProcessor`, `OnboardingJobsService`, `RedisHealthService`).                                                                                                             |
| `apps/api/test/step8-v1-module-isolation.spec.ts` | **Added** regression test verifying `AppModule` imports all required V1 modules, excludes all 8 removed modules (+ `DrawerModule`), and proves `MenusService.toggleItemStock` and `toggleModifierOptionStock` operate without touching `inventoryItem`, `outletStock`, or `recipe`. |
| `apps/web/src/lib/api-client.ts`                  | Removed all Inventory, Recipes, and Service Requests API client functions plus their exclusive imports and re-exports from `@autonex/shared` and `@autonex/types`.                                                                                                                  |
| `apps/web/public/sw.js`                           | Removed `/dashboard/reservations` from `PRECACHE_ASSETS` and `/api/v1/printers` from stale-while-revalidate API caching (preserved `/dashboard/customers`, `/api/v1/sync/bootstrap`, and all V1 routes).                                                                            |
| `apps/web/e2e/phase-3-offline-hardware.spec.ts`   | Removed the 2 removed-feature tests (`Printers & Hardware Settings` and `CFD`) while preserving the offline PWA manifest/SW/fallback tests.                                                                                                                                         |
| `apps/web/e2e/phase-5-offline-pwa.spec.ts`        | Removed the stale `/dashboard/reservations` assertion against `sw.js`.                                                                                                                                                                                                              |
| `apps/web/e2e/lucide-runtime.spec.ts`             | Removed the stale `/dashboard/inventory` navigation check while keeping all V1 dashboard routes.                                                                                                                                                                                    |

---

## 4. Preserved Shared & Excluded Functionality

- **Menu Stock Toggling & Kitchen Availability:** `MenusModule` (`PATCH /menus/items/:id/stock` and `PATCH /menus/modifier-options/:id/stock`) preserved and regression-tested.
- **Core V1 Modules:** `AuthModule`, `TenancyModule` (including outlet switching), `TablesModule`, `OrderingModule`, `SessionsModule`, `KitchenModule`, `BillingModule`, `PaymentsModule`, `ReportsModule` (daily sales reports), `SubscriptionsModule`, `AdminModule` (Super Admin), `OfflineSyncModule` (and KDS offline recovery), and `CustomersModule` (explicitly excluded from Step 8) all remain intact.
- **Browser Thermal Printing:** `KotPrintModal` and `ReceiptModal` 58mm/80mm print CSS workflows remain intact.
- **Database & Shared Packages (Deferred to Step 9):** Prisma models, columns (including `OutletSettings.serviceRequestsEnabled` and `PrinterDevice`), migrations, RLS policies, `packages/permissions`, `packages/shared`, and `packages/types` were intentionally left untouched.

---

## 5. Verification & Regression Evidence

| Check                         | Command                                                                                                                      | Result                                                                                                                                                                                                                                                                                                                                                       |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static Stale-Reference Scan   | `Select-String` across `apps/api/src` and `apps/web/src` for all 8 removed module/route patterns                             | **0 matches** in `apps/api/src` and `apps/web/src`                                                                                                                                                                                                                                                                                                           |
| Prettier Formatting           | `npx prettier --write` on all 9 modified/added files                                                                         | Exit `0`                                                                                                                                                                                                                                                                                                                                                     |
| API Jest Suite                | `pnpm --filter @autonex/api test`                                                                                            | **30/30 suites passed, 219/219 tests passed** (including `step8-v1-module-isolation.spec.ts`, `menus.service.spec.ts`, `offline-sync.service.spec.ts`, `chaos-offline-sync.spec.ts`, `billing.service.spec.ts`, `payments.service.spec.ts`, `reports.service.spec.ts`, `customers.service.spec.ts`, `subscriptions.service.spec.ts`, `admin-phase7.spec.ts`) |
| Live PostgreSQL RLS Suite     | `pnpm --filter @autonex/api test:rls`                                                                                        | **2/2 suites passed, 14/14 tests passed**                                                                                                                                                                                                                                                                                                                    |
| API Typecheck & Lint          | `pnpm --filter @autonex/api typecheck` & `pnpm --filter @autonex/api lint`                                                   | Exit `0` (**0 errors**; 163 pre-existing `no-explicit-any` warnings in unrelated/test files)                                                                                                                                                                                                                                                                 |
| Web Billing Unit Tests        | `pnpm exec tsx --test apps/web/src/features/billing/lib/billing-helpers.test.ts`                                             | **8/8 passed**                                                                                                                                                                                                                                                                                                                                               |
| Web Typecheck & Lint          | `pnpm --filter @autonex/web typecheck` & `pnpm --filter @autonex/web lint`                                                   | Exit `0` (**0 errors**; 12 pre-existing `no-explicit-any` warnings in `offline/` & `sw-provider.tsx`)                                                                                                                                                                                                                                                        |
| Web Production Build          | `pnpm --filter @autonex/web build` (with dev server stopped)                                                                 | Exit `0` (**27/27 routes built cleanly**; all 8 removed routes absent)                                                                                                                                                                                                                                                                                       |
| Removed API Route HTTP Probes | `Invoke-WebRequest` against live API (`:4000`)                                                                               | All 9 removed route probes (`/inventory/dashboard`, `/recipes/dashboard`, `/reservations`, `/waitlist`, `/multistore/overview`, `/printers`, `/channels`, `/communication/config`, `/service-requests`) returned **HTTP `404`**                                                                                                                              |
| Live Playwright Billing E2E   | `$env:PLAYWRIGHT_BASE_URL='http://localhost:3000'; pnpm --filter @autonex/web exec playwright test e2e/billing-live.spec.ts` | **1/1 passed (14.0s)** against live Next.js + NestJS API + PostgreSQL                                                                                                                                                                                                                                                                                        |

---

## 6. Remaining References (Deferred to Step 9 / Separate Steps)

1. **Prisma Schema, Migrations & RLS:** Models and RLS policies for inventory, recipes, reservations, waitlist, multistore, printers, channels, communication, service requests, drawer, and customers remain intact for Step 9 database cleanup.
2. **Shared Packages (`packages/shared`, `packages/types`, `packages/permissions`, `packages/database`):** Enum values, DTO interfaces, permission constants, ESC/POS helpers, and `TENANT_SCOPED_MODELS` entries for removed modules remain untouched until Step 9 schema/contract cleanup.
3. **`OfflineSyncService` (`apps/api/src/modules/sync/offline-sync.service.ts`):** Still reads `tx.printerDevice.findMany` in its bootstrap snapshot; will be evaluated alongside Step 9 schema cleanup.
4. **`TenancyService` & `TablesService`:** Still expose the `serviceRequestsEnabled` boolean column on `OutletSettings` until Step 9 removes the column.
5. **`CustomersModule`:** Intentionally retained in Step 8; now has **0 cross-module runtime callers** after `ReservationsModule` removal and can be cleanly evaluated in a subsequent step.
6. **Legacy Scripts (`scripts/`):** Older verification scripts referencing removed modules remain untouched.
