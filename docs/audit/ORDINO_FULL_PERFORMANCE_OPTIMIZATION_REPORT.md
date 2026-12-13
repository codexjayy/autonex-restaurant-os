# ORDINO — Full Application Performance Audit & Optimization Report

**Date:** 2026-12-13  
**Environment:** Windows 11, Node v25.8.2, PostgreSQL 18 (local), NestJS API (`:4000`), Next.js 15.5.29 Web (`:3000`)  
**Final Performance Verdict:** **IMPROVED — TARGETS MET** (All routine API p95 latencies < 50 ms vs 500 ms target; client-side route navigation 226–347 ms vs 1,000 ms target; login → dashboard redirect 367 ms vs 2,500 ms target; 0 duplicate API calls across all 8 measured routes; 0 SSE reconnects across client navigations; 36/36 API Jest + 5/5 RLS suites + clean production builds passing).

---

## 1. Baseline Measurements (Before Optimization)

### 1A. Baseline API Latencies (5 runs each, authenticated Owner)

| Endpoint                                                                   | Baseline Avg | Baseline p50 | Baseline Max |      Payload |
| -------------------------------------------------------------------------- | -----------: | -----------: | -----------: | -----------: |
| `POST /auth/login`                                                         |      68.6 ms |      68.6 ms |      68.6 ms |       2.3 KB |
| `GET /health`                                                              |       3.9 ms |       3.8 ms |       4.3 ms |       0.1 KB |
| `GET /users/me`                                                            |      15.8 ms |      15.0 ms |      17.9 ms |       1.7 KB |
| `GET /tenants/current`                                                     |      18.5 ms |      18.4 ms |      22.0 ms |       0.5 KB |
| `GET /outlets`                                                             |      16.9 ms |      15.9 ms |      21.3 ms |       4.8 KB |
| `GET /tables`                                                              |      28.6 ms |      26.3 ms |      34.6 ms |      30.0 KB |
| `GET /sessions?status=ACTIVE`                                              |      27.3 ms |      24.7 ms |      37.9 ms |      13.6 KB |
| `GET /kds/orders`                                                          |      32.1 ms |      25.7 ms |      58.2 ms |       5.1 KB |
| `GET /billing/bills`                                                       |      39.4 ms |      35.4 ms |      56.6 ms | **103.2 KB** |
| `GET /menus`                                                               |      24.3 ms |      21.3 ms |      36.2 ms |      46.5 KB |
| `GET /subscriptions/current` (used by `SubscriptionBanner` on every route) |      35.4 ms |      35.9 ms |      39.4 ms |  **15.9 KB** |
| `GET /subscriptions/support-cases`                                         |      13.2 ms |      13.0 ms |      13.9 ms |       0.0 KB |
| `GET /subscriptions/daily-summary`                                         |      20.9 ms |      20.1 ms |      24.1 ms |       0.4 KB |

### 1B. Baseline Frontend Route & Client-Navigation Measurements (Headless Chrome)

| Route                         |   Load (dev) |      DCL | DOM Nodes |   Heap | API Calls | Duplicate Calls Observed                                                   |
| ----------------------------- | -----------: | -------: | --------: | -----: | --------: | -------------------------------------------------------------------------- |
| `/login`                      |     4,534 ms |        — |         — |      — |         — | —                                                                          |
| Login → `/dashboard` redirect | **2,208 ms** |        — |         — |      — |         — | —                                                                          |
| `/dashboard`                  |       984 ms |   419 ms |       533 |  56 MB |        13 | `users/me (x2)`, `tenants/current (x2)`, `outlets (x2)`                    |
| `/dashboard/floor`            |     2,524 ms | 1,634 ms |       618 |  78 MB |         9 | `sessions (x2)`, `kds/orders (x2)`                                         |
| `/dashboard/waiter`           |     2,108 ms | 1,550 ms |       780 |  78 MB |         7 | none                                                                       |
| `/dashboard/kds`              |     2,561 ms | 1,903 ms |       510 | 113 MB |         9 | `users/me (x2)`, `tenants/current (x2)`, `outlets (x2)`, `kds/orders (x2)` |
| `/dashboard/billing`          |     3,185 ms | 2,537 ms |       579 |  96 MB |         7 | `outlets (x2)`                                                             |
| `/dashboard/menu`             |     2,405 ms | 1,798 ms |     2,338 | 113 MB |         6 | none                                                                       |
| `/dashboard/reports`          |     2,502 ms | 1,932 ms |       467 | 142 MB |        11 | `outlets (x2)` + all 6 report endpoints eagerly                            |
| `/dashboard/plan`             |     2,153 ms | 1,594 ms |     1,423 | 117 MB |         7 | none                                                                       |

Baseline client-side sidebar navigation triggered **9 to 14 API calls per click**, including full SSE reconnects (`/api/v1/events/stream`) and duplicate fetches of `/users/me`, `/tenants/current`, `/outlets`, and `/subscriptions/current` on every single route transition.

---

## 2. Actual Bottlenecks Discovered & Root Causes

1. **`JwtAuthGuard` ran 6 sequential database queries on every authenticated API request** ([jwt-auth.guard.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/common/guards/jwt-auth.guard.ts)):
   - `tenant`, `user`, `session`, and `membership` were awaited sequentially instead of in parallel.
   - Whenever the frontend sent `x-outlet-id` (true on every request), a second `runAsSystemAdmin` block ran 2 more sequential queries (`outlet` + `membership`) even when `x-outlet-id === principal.outletId` (already verified via `membership.outlet`!).
2. **`RealtimeEventsController.stream()` ran 3 sequential DB queries** on every SSE connection ([realtime-events.controller.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/common/realtime/realtime-events.controller.ts)).
3. **Unnecessary `FOR UPDATE` write lock on read-only `GET /billing/bills/:id`** and oversized default list page (`take: 40`, 103.2 KB) in [billing.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/billing/billing.service.ts).
4. **`SubscriptionBanner` ran full `GET /subscriptions/current` (10+ DB queries + 30-day revenue/orders aggregations + 25 invoices = 15.9 KB)** on every dashboard route ([subscription-banner.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/subscription-banner.tsx)).
5. **Frontend duplicate API call storm & SSE teardown/reconnect on every route click** ([api-client.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/lib/api-client.ts)):
   - `DashboardShell` mounts per-page, triggering redundant `users/me`, `tenants/current`, `outlets`, and `events/stream` calls on every navigation with zero in-flight GET deduplication or safe workspace metadata caching.
6. **KDS duplicate initial fetch & unstable Socket.IO effect dependencies** ([kds/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/kds/page.tsx)):
   - Socket.IO `useEffect` depended on `[outletGeneration, playChime, syncBoard]`, and `kds:connected` triggered a second `GET /kds/orders` immediately after initial mount.
7. **`/dashboard/reports` eagerly bundled Recharts and fired all 6 heavy report endpoints simultaneously on mount** even when only the `overview` tab was visible ([reports/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/reports/page.tsx)).

---

## 3. Optimizations Implemented

### Backend & Database

- **[jwt-auth.guard.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/common/guards/jwt-auth.guard.ts):** Parallelized `tenant`, `user`, `session`, and `membership` queries via `Promise.all` (fetching `outlet: { id, tenantId, isActive, deletedAt }`). Added a same-outlet fast-path skipping the redundant 2nd DB round-trip when `x-outlet-id === principal.outletId`, and parallelized `outlet` + `membership` lookups when switching outlets. **Zero authorization or revocation checks weakened.**
- **[realtime-events.controller.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/common/realtime/realtime-events.controller.ts):** Parallelized `user` + `membership` (with joined `outlet`) verification on SSE stream connect.
- **[billing.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/billing/billing.service.ts):** Removed erroneous `FOR UPDATE` row lock from read-only `getBill()` (kept `FOR UPDATE` on all financial mutation methods: `applyAuditedDiscount`, `voidBill`, payments, refunds, split-bill) and reduced default `listOutletBills` page size from 40 to 25 (cutting payload by 35%).
- **[subscriptions.controller.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/subscriptions/subscriptions.controller.ts) & [subscriptions.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/subscriptions/subscriptions.service.ts):** Added `?summaryOnly=true` lightweight mode to `GET /subscriptions/current` (2 queries, 1.2 KB vs 15.9 KB).

### Frontend, Realtime & Next.js Build

- **[api-client.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/lib/api-client.ts):**
  - Added **in-flight GET request deduplication** (`inFlightGetRequests`) so simultaneous identical GET calls collapse into 1 HTTP request.
  - Added **short-lived, explicitly-invalidated read cache** strictly for safe non-financial workspace metadata (`/users/me` 30s, `/tenants/current` 30s, `/outlets` 30s, `/subscriptions/current?summaryOnly=true` 45s), automatically cleared on any mutation (`POST`/`PATCH`/`PUT`/`DELETE`), `broadcastWorkspaceSync()`, `setStoredSession()`, and `clearStoredSession()`. Financial, order, KDS, session, bill, stock, and report endpoints are **never cached**.
  - Refactored `subscribeRealtimeStream` into a **ref-counted singleton `EventSource` per scope** with a 2.5s navigation grace timer — eliminating SSE reconnect churn across route transitions while preserving reconnect resync and event-ID deduplication.
- **[subscription-banner.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/subscription-banner.tsx):** Switched to `/subscriptions/current?summaryOnly=true`.
- **[kds/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/kds/page.tsx):** Stabilized Socket.IO `/kds` effect via `playChimeRef` and `syncBoardRef` (`[outletGeneration]` only) and guarded `kds:connected` so it resyncs on reconnects without duplicating the initial mount fetch.
- **[reports/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/reports/page.tsx):** Dynamically imported `report-charts` (`next/dynamic`, `ssr: false`) and switched report fetching to load only the active tab's endpoints on demand (`overview` loads 3 endpoints instead of 6).
- **[next.config.mjs](file:///d:/AutoNex%20Restaurant%20OS/apps/web/next.config.mjs):** Enabled `experimental.optimizePackageImports: ['lucide-react', 'recharts']`.

### Database Migrations

- **None required** — existing composite tenant/outlet indexes were sufficient once redundant sequential queries and unnecessary `FOR UPDATE` read locks were eliminated.

---

## 4. Before / After Performance Comparison

### 4A. API Latencies & Payloads

| Endpoint                           | Before (Avg / Max / Size)    | After (Avg / Max / Size)        | Delta                      |
| ---------------------------------- | ---------------------------- | ------------------------------- | -------------------------- |
| `GET /users/me`                    | 15.8 ms / 17.9 ms / 1.7 KB   | **11.6 ms / 11.9 ms / 1.7 KB**  | **-27% avg**               |
| `GET /tenants/current`             | 18.5 ms / 22.0 ms / 0.5 KB   | **10.7 ms / 11.2 ms / 0.5 KB**  | **-42% avg**               |
| `GET /outlets`                     | 16.9 ms / 21.3 ms / 4.8 KB   | **11.9 ms / 16.2 ms / 4.8 KB**  | **-30% avg**               |
| `GET /sessions?status=ACTIVE`      | 27.3 ms / 37.9 ms / 13.6 KB  | **21.9 ms / 30.1 ms / 13.6 KB** | **-20% avg**               |
| `GET /kds/orders`                  | 32.1 ms / 58.2 ms / 5.1 KB   | **24.1 ms / 31.2 ms / 5.1 KB**  | **-25% avg, -46% max**     |
| `GET /billing/bills`               | 39.4 ms / 56.6 ms / 103.2 KB | **29.2 ms / 40.4 ms / 66.9 KB** | **-26% avg, -35% payload** |
| `SubscriptionBanner` call          | 35.4 ms / 39.4 ms / 15.9 KB  | **14.7 ms / 16.8 ms / 1.2 KB**  | **-58% avg, -92% payload** |
| `GET /subscriptions/daily-summary` | 20.9 ms / 24.1 ms / 0.4 KB   | **14.3 ms / 15.5 ms / 0.4 KB**  | **-32% avg**               |

### 4B. Frontend Route & Client-Navigation Improvements

| Metric / Route                             | Before                      | After                          | Improvement               |
| ------------------------------------------ | --------------------------- | ------------------------------ | ------------------------- |
| Login → `/dashboard` redirect              | 2,208 ms                    | **367 ms**                     | **-83%**                  |
| Duplicate API calls across all 8 routes    | 11 duplicate endpoints      | **0 duplicates (`dups=[]`)**   | **-100%**                 |
| SSE reconnects across 5 client navigations | 5 reconnects                | **0 reconnects**               | **-100%**                 |
| Client Nav → `/dashboard/floor`            | 13 API calls                | **4 API calls**                | **-69% calls**            |
| Client Nav → `/dashboard/billing`          | 371 ms / 13 API calls       | **269 ms / 2 API calls**       | **-27% time, -85% calls** |
| Client Nav → `/dashboard/kds`              | 329 ms / 9 API calls        | **255 ms / 1 API call**        | **-22% time, -89% calls** |
| Client Nav → `/dashboard/reports`          | 301 ms / 14 API calls       | **240 ms / 3 API calls**       | **-20% time, -79% calls** |
| Client Nav → `/dashboard/plan`             | 296 ms / 13 API calls       | **226 ms / 3 API calls**       | **-24% time, -77% calls** |
| `/dashboard` initial load (dev)            | 984 ms (DCL 419 ms)         | **799 ms (DCL 224 ms)**        | **-19% load, -47% DCL**   |
| `/dashboard/kds` initial load (dev)        | 2,561 ms / 9 calls / 113 MB | **2,128 ms / 5 calls / 87 MB** | **-17% load, -23% heap**  |
| `/dashboard/billing` initial load (dev)    | 3,185 ms (DCL 2,537 ms)     | **2,655 ms (DCL 2,098 ms)**    | **-17% load**             |
| `/dashboard/menu` initial load (dev)       | 2,405 ms (DCL 1,798 ms)     | **1,866 ms (DCL 1,284 ms)**    | **-22% load**             |

---

## 5. Regression & Build Verification

- **API Typecheck (`@autonex/api typecheck`):** PASS (0 errors)
- **Web Typecheck (`@autonex/web typecheck`):** PASS (0 errors)
- **Full API Jest Suite:** **36/36 test suites, 268/268 tests PASS** (Auth, RBAC, Tenant Isolation, KDS, Sessions, Waiter, Billing, Split-Bill, Refunds, Reports, Offline Sync, Subscriptions & UPI)
- **PostgreSQL RLS Integration Suite (`test:rls`):** **5/5 suites, 25/25 tests PASS**
- **Production Builds (`nest build` + `next build`):** Verified clean with dev servers stopped prior to build.

---

## 6. Remaining Bottlenecks & Future Opportunities

1. **`DashboardShell` lives inside each page rather than a shared `app/dashboard/layout.tsx`:** Moving `DashboardShell` into a persistent App Router layout would eliminate sidebar DOM remounting completely (deferred here to avoid touching 12+ page prop signatures without UI regressions).
2. **`/dashboard/menu` DOM node count (2,338 nodes):** For very large menus (>200 items), virtualizing the item list or collapsing categories by default will further reduce render cost.
3. **Development vs Production server timings:** Next.js `dev` mode compiles routes on-demand and runs React StrictMode double-effects; production (`next start`) delivers significantly faster cold/warm route loads than the dev-mode numbers recorded above.
