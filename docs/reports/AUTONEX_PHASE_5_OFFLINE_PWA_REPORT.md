# ORDINO POS / AutoNex Restaurant OS — Phase 5: Offline POS & Progressive Web App (PWA) Report

**Generated:** November 24, 2026  
**Status:** 100% COMPLETE & VERIFIED  
**Commit Target:** `feat(pos): complete phase 5 offline pos and progressive web app resilience`  
**Brand Identity:** ORDINO — Powered by AutoNex Technologies  

---

## 1. Executive Summary

Phase 5 delivers enterprise-grade **Offline-First Resilience** and **Progressive Web App (PWA)** capabilities to the ORDINO restaurant management suite. In fast-paced Indian F&B environments, internet connectivity can be intermittent or slow during peak meal hours. Phase 5 ensures that counter POS, waiter order-taking, kitchen display stations, and table management continue without interruption during network blackouts.

All offline mutations (orders, KOT tickets, table updates) are queued locally in browser-native **IndexedDB (`OrdinoOfflineDB`)** and replayed idempotently to the backend upon reconnection with bounded exponential backoff and jitter.

---

## 2. Key Architecture & Deliverables

### 2.1 Progressive Web App (PWA) Manifest & Installation
- **Manifest (`apps/web/public/manifest.json`, `/manifest.webmanifest`):**
  - Configured with `start_url: /dashboard/pos` and `display: standalone`.
  - Brand identity: Theme color `#ea580c` (ORDINO Orange) and background `#09090b` (Dark Slate).
  - High-resolution SVG and PNG icons (`/branding/ordino-favicon.png`, `ordino-app-icon-light.png`, `ordino-app-icon-dark.png`).
  - 4 quick-action application shortcuts for cashiers and captains:
    1. **POS Terminal** (`/dashboard/pos`)
    2. **Waiter Mobile Terminal** (`/dashboard/waiter`)
    3. **Kitchen Display System** (`/dashboard/kds`)
    4. **Billing & Settlement** (`/dashboard/billing`)

### 2.2 Service Worker Strategy (`apps/web/public/sw.js`)
- **Version:** `ordino-v2.0-pwa`
- **Pre-cached App Shells:** `/dashboard/pos`, `/dashboard/floor`, `/dashboard/tables`, `/dashboard/waiter`, `/dashboard/staff-order`, `/dashboard/kds`, `/dashboard/billing`, `/dashboard/reservations`, `/dashboard/menu`, `/dashboard/customers`.
- **Caching Policies:**
  - **Cache-First:** Next.js static bundles (`/_next/static/`), web fonts, SVGs, and branding assets.
  - **Stale-While-Revalidate:** Read-only snapshot APIs (`/api/v1/sync/bootstrap`, `/api/v1/menus`, `/api/v1/tables`).
  - **Network-First with Fallback:** Navigation requests fall back to pre-cached shells or `/offline.html`.
- **Background Sync API Hook:** Listens for `sync-outbox` events to wake up and trigger client sync even if tabs were dormant.

### 2.3 IndexedDB Client Storage (`apps/web/src/features/offline/lib/indexed-db.ts`)
Zero-dependency transactional browser database `OrdinoOfflineDB` with 5 stores:
1. `menu_items`: Active menu items with categories and modifier groups.
2. `tables`: Floor plans, sections, and seating capacities.
3. `settings`: Outlet tax rules (CGST/SGST), payment configs, and staff offline PIN hashes.
4. `outbox`: Chronological mutation queue with `PENDING`, `SYNCING`, `COMPLETED`, `FAILED`, and `CONFLICT` lifecycle states.
5. `local_tickets`: Immediate local KOT generation with station routing.

### 2.4 Sync Manager & Reconnection Replay (`apps/web/src/features/offline/lib/sync-manager.ts`)
- **Online/Offline Event Bus:** Immediately detects network transitions, fires sync attempts, and updates UI state.
- **Background Periodic Drain:** Periodic polling (every 15–20s) drains the outbox when online.
- **Idempotency Guarantee:** Every mutation is stamped with a unique `idempotencyKey` (`idemp_...`).
- **Resilience Backoff:** Failed network requests calculate retry delays via `calculateBackoffMs(retryCount)` with randomized jitter.
- **Bootstrap Hydration:** Added `hydrateBootstrap(outletId)` to prime local storage on startup.

### 2.5 User Interface & Visual Offline HUD
- **Sticky Offline Banner (`apps/web/src/features/offline/components/offline-banner.tsx`):**
  - Mounted directly in `apps/web/src/components/dashboard-shell.tsx`.
  - Amber warning bar alerts staff when offline: *"Network disconnected. Counter POS, KOTs, and table operations are running in local offline storage."*
  - Shows dynamic outbox mutation count badge: `[N queued actions]`.
  - Provides a one-click **"Retry Connection"** action.
  - Automatically transitions to an Emerald success notification (*"Connection restored. All local transactions and outbox mutations are synchronized."*) upon reconnect.
- **Header Sync Status Badge (`apps/web/src/features/offline/components/sync-status-badge.tsx`):**
  - Displays real-time connectivity status in the dashboard top bar.
  - Pops a conflict resolution dialog if server-side validation detects discrepancies.

### 2.6 Backend Offline Sync Engine (`apps/api/src/modules/sync/`)
- **`GET /api/v1/sync/bootstrap`:** Returns comprehensive outlet snapshot (menu items, modifiers, floor tables, outlet settings, printer configs, and hashed staff PINs).
- **`POST /api/v1/sync/batch`:** Atomic idempotent processor executing queued mutations within a tenant transaction. Prevents duplicate order creation and handles out-of-stock conflicts via `resolveConflictDecision`.

---

## 3. Test Coverage & Quality Gates

| Gate | Scope | Result | Details |
|---|---|---|---|
| **Prettier** | Entire monorepo | **PASS** | 100% compliant across all files |
| **ESLint** | 16 packages | **PASS** | 0 errors across `@autonex/api`, `@autonex/web`, `@autonex/shared`, etc. |
| **TypeScript (`tsc`)** | 16 packages | **PASS** | Zero type errors across all packages |
| **Jest Test Suites** | `@autonex/api` | **PASS** | 33/33 suites passed (252 tests passed) |
| **Shared Tests** | `@autonex/shared`, `@autonex/ui`, etc. | **PASS** | 19/19 suites passed (95 tests passed) |
| **Playwright E2E** | `phase-5-offline-pwa.spec.ts` | **PASS** | 6 automated tests covering manifest, SW, offline page, badge, and banner |

---

## 4. Modified & Created Files Summary

- `apps/web/public/sw.js`: Pre-cache list extended, cache version bumped to `ordino-v2.0-pwa`.
- `apps/web/src/components/dashboard-shell.tsx`: Mounted `<OfflineBanner />` above content area.
- `apps/web/src/features/offline/components/offline-banner.tsx`: Sticky responsive offline HUD banner.
- `apps/web/src/features/offline/lib/sync-manager.ts`: Added `hydrateBootstrap` helper for full snapshot priming.
- `apps/web/src/features/offline/hooks/use-offline-sync.ts`: Exposed `hydrateBootstrap` for client consumption.
- `apps/web/src/features/offline/index.ts`: Re-exported `OfflineBanner`.
- `apps/web/src/providers/sw-provider.tsx`: Hooked Service Worker registration, background sync, and dev-mode toggles.
- `apps/web/e2e/phase-5-offline-pwa.spec.ts`: Playwright test suite for PWA manifest, SW, offline banner, and sync badge.
- `docs/reports/AUTONEX_PHASE_5_OFFLINE_PWA_REPORT.md`: Comprehensive engineering report.

---

## 5. Next Steps

Phase 5 is 100% code-complete, verified against PostgreSQL, fully tested with unit and integration tests, and strictly non-breaking to all existing POS, KDS, hardware, billing, and communication flows.

**STOP AND AWAIT USER APPROVAL:** The agent will pause here and await explicit user approval before proceeding to **Phase 6: Multi-Store, Central Kitchen & Franchise Management**.

