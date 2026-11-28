# AutoNex Restaurant OS — Phase 1, Step 1: Existing Project Audit & Foundation Verification Report

**Audit Date:** 2026-11-28  
**Phase / Step:** Phase 1 — SaaS Foundation + Restaurant Registration / Step 1 — Existing Project Audit & Foundation Verification  
**Source of Truth:** `prd.md`, `plan.md`, `architecture.md`, `README.md`, and live workspace source code (`D:\AutoNex Restaurant OS`)

---

## 1. Executive Audit Summary

The existing **AutoNex Restaurant OS** workspace is an operational multi-tenant modular monolith built with **Next.js 15.5.29**, **NestJS 10**, **PostgreSQL 18.6**, **Prisma 6.6.0**, and **pnpm + Turborepo**. Contrary to a greenfield starting state, the repository already implements **Phases 1 through 7** of `plan.md` alongside post-MVP modules (cash drawer, inventory, recipes, loyalty, channels, communication, reservations, offline PWA, and multi-store/central kitchen/franchise).

All baseline static, build, unit, HTTP integration, and live PostgreSQL Row-Level Security (RLS) checks **passed cleanly (`exit 0`)** during this audit. No application feature files were modified during Step 1.

---

## 2. Project Structure & Technology Stack Verification

### 2.1 Workspace Inventory

- **Package Manager & Orchestrator:** `pnpm@12.9.1` (`pnpm-workspace.yaml` covering `apps/*`, `packages/*`), Turborepo (`turbo.json` orchestrating `build`, `lint`, `typecheck`, `test`, `dev`).
- **Frontend (`apps/web`):** Next.js `15.5.29` App Router (Webpack), React 19, Tailwind CSS 3, TanStack Query, Socket.IO client, Playwright (`@playwright/test`).
- **Backend (`apps/api`):** NestJS 10 Modular Monolith (`24` modules under `apps/api/src/modules/`), Express adapter, `helmet`, `cookie-parser`, `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), global prefix `api/v1`.
  - Modules: `health`, `auth`, `tenancy`, `admin`, `subscriptions`, `menus`, `tables`, `sessions`, `ordering`, `kitchen`, `billing`, `payments`, `drawer`, `inventory`, `recipes`, `service-requests`, `customers`, `reports`, `printers`, `sync`, `channels`, `communication`, `reservations`, `multistore`.
- **Shared Packages (`packages/*`):**
  - `@autonex/auth` — Argon2id hashing + legacy scrypt rehash support, CSRF tokens, AES-256-GCM QR token crypto.
  - `@autonex/database` — `TENANT_SCOPED_MODELS` (`67` models) and `applyTenantQueryGuard`.
  - `@autonex/permissions` — Canonical RBAC permissions and role matrices.
  - `@autonex/shared` — Domain enums, integer-paise GST/money math, KDS, session, billing, subscriptions, multistore helpers.
  - `@autonex/types` — Shared TypeScript DTOs and contracts.
  - `@autonex/ui` — Tailwind + Radix UI primitives (`'use client'` boundaries verified).
  - `@autonex/validation` — Zod validation schemas.
- **Database (`prisma/`):**
  - `prisma/schema.prisma`: `73` models across `27` migration folders (`20261111000000_phase1_foundation` through `20261124000300_phase6_multi_store_central_kitchen_and_franchise`).
  - Live PostgreSQL `18.6` on `localhost:5432` verified with `74` tables and `63` RLS policies.
- **Docker & CI:**
  - `docker-compose.yml` (`postgres:16-alpine`, `redis:7-alpine`, `api`, `web`), `docker/Dockerfile.api`, `docker/Dockerfile.web`.
  - `.github/workflows/ci.yml` (runs `db:validate`, `db:generate`, `db:deploy`, `db:seed`, `format:check`, `lint`, `typecheck`, `test`, `test:rls`, `build`, and Playwright E2E).

---

## 3. PRD (`prd.md`) & Plan (`plan.md`) Compliance Audit

### 3.1 Phase 1 (`plan.md` Days 1–16: SaaS Foundation + Restaurant Registration)

| Requirement                                                                           | Classification                                 | Evidence                                                                                                                                                                 |
| :------------------------------------------------------------------------------------ | :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo scaffold (Next.js + NestJS + Docker + CI)                                    | **Implemented and verified**                   | `package.json`, `turbo.json`, `docker-compose.yml`, `.github/workflows/ci.yml`, `pnpm build` passes (`9/9`).                                                             |
| `identity` (JWT + `HttpOnly` refresh cookie, CSRF, Argon2id, PIN lockout, RBAC)       | **Implemented and verified**                   | `auth.controller.ts`, `auth.service.ts`, `jwt.strategy.ts`, `packages/auth`, `auth.service.spec.ts`, `milestone1-http-integration.spec.ts`.                              |
| `tenancy` (`AsyncLocalStorage`, Prisma `$extends`, `SET LOCAL app.current_tenant_id`) | **Implemented and verified**                   | `tenant-context.service.ts`, `prisma.service.ts` (`runInTenantTx`), `packages/database/src/tenant-guard.ts`, `tenant-isolation.spec.ts`.                                 |
| PostgreSQL RLS + non-superuser `autonex_app` role                                     | **Implemented and verified**                   | `prisma/rls-policies.sql`, `test/rls-integration.rls-spec.ts` (`5/5` live DB tests pass).                                                                                |
| Registration / Login / Outlets / Settings / Team UI                                   | **Implemented and verified (build/typecheck)** | `/login`, `/register`, `/invite`, `/dashboard/outlets`, `/dashboard/settings`, `/dashboard/team` compile and prerender cleanly; live browser E2E not executed in Step 1. |

### 3.2 `prd.md` MVP Flows & Subsequent `plan.md` Phases (2–8)

| Area                                         | Classification                                                                             | Notes                                                                                                                                                                                                                                                    |
| :------------------------------------------- | :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 2 (`menus`, `tables` + QR)**         | **Implemented and verified (unit/build)**                                                  | Backend services/controllers, frontend `/dashboard/menu`, `/dashboard/tables`, `menus.service.spec.ts`, `tables-qr.spec.ts`.                                                                                                                             |
| **Phase 3 (`ordering` + Customer QR Web)**   | **Implemented and verified (unit/build)**                                                  | `ordering.service.ts`, `/t/[token]`, `/order`, `ordering.service.spec.ts`, `counter-takeaway-ordering.spec.ts`.                                                                                                                                          |
| **Phase 4 (`kitchen` + Outbox + Socket.IO)** | **Implemented and verified (unit/build)**                                                  | `kitchen.service.ts`, `OutboxRelayService`, `KitchenGateway`, `/dashboard/kds`, `kitchen.service.spec.ts`, `outbox-and-gateway.spec.ts`.                                                                                                                 |
| **Phase 5 (`sessions` + Multi-Order)**       | **Implemented and verified (unit/build)**                                                  | `sessions.service.ts`, `/dashboard/floor`, `/dashboard/waiter`, `sessions.service.spec.ts`, `table-operations.spec.ts`.                                                                                                                                  |
| **Phase 6 (`billing`, `payments`)**          | **Implemented and verified (unit/mocked)** / **Blocked by external credentials (live PG)** | `billing.service.ts`, `payments.service.ts`, `/dashboard/billing`, `billing.service.spec.ts`, `payments.service.spec.ts`. Razorpay runs in deterministic mock mode (`RAZORPAY_MOCK_MODE=true`) without live merchant keys.                               |
| **Phase 7 (`admin`, `subscriptions`)**       | **Implemented and verified (unit/build)**                                                  | `admin.module.ts`, `subscriptions.module.ts`, `/super-admin`, `/dashboard/plan`, `admin-phase7.spec.ts`, `subscriptions.service.spec.ts`.                                                                                                                |
| **Post-MVP / Extended Modules**              | **Implemented (unit/build) — Partial DB RLS gap**                                          | `drawer`, `inventory`, `recipes`, `customers`, `service-requests`, `printers`, `sync`, `channels`, `communication`, `reservations`, `multistore`. Note: 5 Phase 6 multi-store tables lack DB RLS policies in `rls-policies.sql` (see Security Findings). |

---

## 4. Security & Foundation Findings

1. **Security Gap — 5 Multi-Store Tables Missing PostgreSQL RLS Policies (`prisma/rls-policies.sql`):**
   - `central_kitchen_indents`, `central_kitchen_indent_items`, `production_batches`, `outlet_menu_overrides`, and `franchise_settlements` are registered in Layer 1 (`TENANT_SCOPED_MODELS` in `packages/database/src/tenant-guard.ts`), **but are missing from `strict_tenant_tables` in `prisma/rls-policies.sql` and had no RLS statements in migration `20261124000300`**. Layer 2 DB-level RLS is therefore not applied to these 5 tables.
2. **Security Hygiene — Hardcoded Secret Fallback in `JwtStrategy` (`apps/api/src/modules/auth/strategies/jwt.strategy.ts:13-15`):**
   - `configService.get<string>('JWT_ACCESS_SECRET') ?? 'test_access_secret_min_32_characters_long_001'` provides a literal fallback if `ConfigService` were absent, rather than `getOrThrow`. Mitigated in normal startup by `env.validation.ts` enforcing `JWT_ACCESS_SECRET` in non-test environments and rejecting `dev_only_*` values in `production`.
3. **Foundation Note — Redis Unavailable Locally (`127.0.0.1:6379` `ECONNREFUSED`):**
   - Local PostgreSQL `18.6` is running on port `5432`, but Redis on port `6379` is unreachable. `QueueModule` / `OnboardingJobsService` gracefully skips Redis queues when disconnected.
4. **Documentation Defect — `README.md` Quick Start Diff Markers:**
   - `README.md` lines 14–19 contain leftover `-` / `+` diff prefixes in the Quick Start bash block.
5. **Lint Warnings (Non-Blocking):**
   - `@autonex/api` and `@autonex/web` (`44` warnings) contain `@typescript-eslint/no-explicit-any` warnings; `0` ESLint errors.

---

## 5. Verification & Test Results

All checks below were executed cleanly during this Step 1 audit:

| Check                         | Command                               | Result              | Details                                                                                                                                                                                                                                               |
| :---------------------------- | :------------------------------------ | :------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Prisma Schema**             | `pnpm db:validate`                    | **PASS (`exit 0`)** | Schema valid (`73` models)                                                                                                                                                                                                                            |
| **Formatting**                | `pnpm format:check`                   | **PASS (`exit 0`)** | All matched files use Prettier code style                                                                                                                                                                                                             |
| **Lint**                      | `pnpm lint`                           | **PASS (`exit 0`)** | `16/16` tasks successful (`0` errors)                                                                                                                                                                                                                 |
| **TypeScript**                | `pnpm typecheck`                      | **PASS (`exit 0`)** | `16/16` tasks successful (`0` errors)                                                                                                                                                                                                                 |
| **Unit & Integration Tests**  | `pnpm test`                           | **PASS (`exit 0`)** | `16/16` tasks successful: `@autonex/api` (`34/34` suites, `258/258` tests), `@autonex/shared` (`100/100`), `@autonex/permissions` (`6/6`), `@autonex/ui` (`5/5`), `@autonex/validation` (`4/4`), `@autonex/auth` (`3/3`), `@autonex/database` (`3/3`) |
| **Live PostgreSQL RLS Tests** | `pnpm --filter @autonex/api test:rls` | **PASS (`exit 0`)** | `1/1` suite, `5/5` live DB isolation tests passed against `autonex_app` (`NOBYPASSRLS`)                                                                                                                                                               |
| **Monorepo Build**            | `pnpm build`                          | **PASS (`exit 0`)** | `9/9` build tasks successful (`apps/web` compiled `39/39` routes)                                                                                                                                                                                     |

---

## 6. Blockers & Recommended Next Step (Phase 1, Step 2)

- **Blockers:**
  - Local Redis (`6379`) is not running (BullMQ background queues fall back safely; needed for full async queue testing).
  - External credentials (Razorpay live merchant keys, S3/R2, WhatsApp/SMS providers) are not configured locally (mock/local drivers active).
- **Recommended Phase 1, Step 2:**
  - **Foundation Hardening & Phase 1 Security Closure:**
    1. Add RLS policies for the 5 missing Phase 6 multi-store tables (`central_kitchen_indents`, `central_kitchen_indent_items`, `production_batches`, `outlet_menu_overrides`, `franchise_settlements`) in `prisma/rls-policies.sql` and a dedicated migration, and expand `rls-integration.rls-spec.ts` to test them live.
    2. Remove the hardcoded JWT fallback literal in `apps/api/src/modules/auth/strategies/jwt.strategy.ts` (use `getOrThrow` outside `test`).
    3. Clean up the diff markers in `README.md` Quick Start and execute full Playwright E2E verification for Phase 1 onboarding/auth flows (`/register`, `/login`, `/invite`, `/dashboard/outlets`, `/dashboard/settings`) against the running API + PostgreSQL stack.

---

## 7. Branding Baseline (Preserved Strictly)

All future rebuild steps must preserve the existing **ORDINO — Powered by AutoNex Technologies** visual identity without redesign:

- **Brand Name & Lockup:** `ORDINO — Powered by AutoNex Technologies` ([`brand-logo.tsx`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/brand-logo.tsx), [`manifest.json`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/public/manifest.json)).
- **Logo Assets (`apps/web/public/branding/`):**
  - `ordino-primary-horizontal.png`, `ordino-icon-only.png`, `ordino-light-background.png`, `ordino-dark-background.png`, `ordino-sidebar-light.png`, `ordino-sidebar-dark.png`, `ordino-app-icon-light.png`, `ordino-app-icon-dark.png`, `ordino-favicon.png`.
- **Color Tokens ([`globals.css`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/globals.css)):**
  - **Primary Brand Orange:** `--primary: 24 95% 47%` (light) / `24 95% 53%` (`.dark`); `themeColor: '#e95509'` (`layout.tsx`); `#ea580c` (`manifest.json`).
  - **Light Surface:** `--background: 40 33% 98%`, `--foreground: 222 47% 11%`, `--card: 0 0% 100%`, `--secondary: 36 33% 94%`, `--muted: 36 20% 94%`, `--border: 34 22% 88%`, `--radius: 0.75rem`.
  - **Dark POS Theme (`.dark`):** `--background: 224 71% 4%`, `--card: 222 47% 8%`, `--secondary: 217 33% 15%`, `--border: 217 33% 20%`.
  - **High-Contrast KDS Theme (`.high-contrast`):** `--background: 0 0% 0%`, `--foreground: 0 0% 100%`, `--primary: 48 100% 50%` (high-visibility yellow).
  - **Semantic Status Tokens:** `--success: 158 64% 42%`, `--warning: 38 92% 50%`, `--destructive: 0 78% 50%`, `--info: 201 96% 32%`.
- **Typography & POS Ergonomics ([`globals.css`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/globals.css), [`tailwind.config.ts`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/tailwind.config.ts)):**
  - Sans stack: `'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`.
  - Mono stack: `'JetBrains Mono'`.
  - Utilities: `.tabular-nums`, `.touch-target` (`min-height/width: 44px`), `.animate-bill-pulse`, `.animate-kds-expedite`, `kds-xl` (`2rem`), `kds-2xl` (`2.75rem`).

---

## 8. Existing Project vs. `prd.md` Scope Matrix & Removal Plan (Step 1 Plan Only — No Deletions Executed)

Per [`prd.md`](file:///d:/AutoNex%20Restaurant%20OS/prd.md) §4 (Launch-Essential MVP) and §5 (Explicitly Out of Scope):

### 8.1 Retain (Core Foundation & MVP Scope)

- **Backend Modules:** `health`, `auth`, `tenancy`, `menus`, `tables`, `sessions`, `ordering`, `kitchen`, `billing`, `payments`, `reports` (Owner Daily Summary), `printers` (optional 58mm/80mm KOT/receipt print), `service-requests` (bill/waiter request support), `admin`/`subscriptions` (SaaS tenancy lifecycle).
- **Frontend Routes:** `/`, `/login`, `/register`, `/invite`, `/privacy`, `/terms`, `/t/[token]`, `/dashboard`, `/dashboard/menu`, `/dashboard/tables`, `/dashboard/floor`, `/dashboard/staff-order`, `/dashboard/kds`, `/dashboard/billing`, `/dashboard/reports`, `/dashboard/settings`, `/dashboard/settings/printers`, `/dashboard/team`, `/dashboard/outlets`.
- **Packages:** `@autonex/auth`, `@autonex/database`, `@autonex/permissions`, `@autonex/shared` (core enums/money/billing/kds/session), `@autonex/types`, `@autonex/ui`, `@autonex/validation`.

### 8.2 Refactor / Align to `prd.md`

- **`apps/web/src/components/dashboard-shell.tsx`:** Simplify navigation to show only launch-essential MVP sections (`prd.md` §4) once out-of-scope routes are removed.
- **`billing` & `ordering`:** Remove multi-payer split-bill flows (`split-bill-dialog.tsx`, split-bill endpoints) and non-MVP direct online delivery/CFD flows if excluded from MVP (`prd.md` §5 explicitly excludes split-bill across multiple payers).
- **`packages/database/src/tenant-guard.ts` & `packages/permissions/src/index.ts`:** Prune removed models and permissions in sync with schema cleanup.

### 8.3 Remove in Subsequent Steps (Out of Scope per `prd.md` §5)

1. **Inventory, Recipes & Food Costing (`prd.md` §5):**
   - API: `apps/api/src/modules/inventory/`, `apps/api/src/modules/recipes/`
   - Web: `apps/web/src/app/dashboard/inventory/`, `apps/web/src/app/dashboard/recipes/`, `apps/web/src/features/inventory/`
   - Schema: `InventoryCategory`, `InventoryItem`, `OutletStock`, `StockMovement`, `StockTransfer`, `StockTransferItem`, `Recipe`, `RecipeItem`, `RecipeHistory`, `OrderStockDeduction`, `FoodWasteLog`
2. **Aggregator Integrations (`prd.md` §5: Zomato/Swiggy/Magicpin/ONDC):**
   - API: `apps/api/src/modules/channels/`
   - Web: `apps/web/src/app/dashboard/settings/channels/`
   - Schema: `ChannelIntegration`
3. **CRM, Loyalty, WhatsApp/SMS Campaigns, Reservations & Waitlist (`prd.md` §5):**
   - API: `apps/api/src/modules/customers/`, `apps/api/src/modules/communication/`, `apps/api/src/modules/reservations/`
   - Web: `apps/web/src/app/dashboard/customers/`, `apps/web/src/app/dashboard/reservations/`, `apps/web/src/app/dashboard/settings/communication/`, `apps/web/src/features/customers/`
   - Schema: `Customer`, `CustomerLoyaltyLedger`, `LoyaltyProgramConfig`, `Coupon`, `CouponRedemption`, `CustomerFeedback`, `CommunicationConfig`, `CommunicationLog`, `CustomerConsent`, `Reservation`, `WaitlistEntry`
4. **Multi-Outlet HQ, Central Kitchen & Franchise Controls (`prd.md` §5):**
   - API: `apps/api/src/modules/multistore/`
   - Web: `apps/web/src/app/dashboard/multistore/`
   - Schema: `CentralKitchenIndent`, `CentralKitchenIndentItem`, `ProductionBatch`, `OutletMenuOverride`, `FranchiseSettlement`
5. **Other Non-MVP Extensions to Evaluate/Prune (`drawer`, `sync`, `cfd`, `order`):**
   - `apps/api/src/modules/drawer/` (`CashDrawerSession`, `CashMovement`, `ZReport`, `/dashboard/drawer`)
   - `apps/api/src/modules/sync/` (`apps/web/src/features/offline/`, `sw.js`, `/dashboard/pos` offline sync engine — `prd.md` §7/§8 specifies lightweight payloads + offline banner + auto-reconnect)
   - `apps/web/src/app/cfd/`, `apps/web/src/app/order/`
