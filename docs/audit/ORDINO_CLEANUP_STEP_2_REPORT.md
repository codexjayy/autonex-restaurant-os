# ORDINO Cleanup — Step 2: Verified Mock / Duplicate Frontend Features Report

**Date:** 2026-12-10
**Basis:** [ORDINO_PRD_ALIGNMENT_AUDIT.md](./ORDINO_PRD_ALIGNMENT_AUDIT.md) and [ORDINO_CLEANUP_STEP_1_REPORT.md](./ORDINO_CLEANUP_STEP_1_REPORT.md)
**Scope:** Strictly Step 2 (Verified mock-only, obsolete, and duplicate frontend routes and their exclusive unshared components only). Zero changes to `/t/[token]`, `/dashboard/waiter`, `/dashboard/floor`, `/dashboard/kds`, `/dashboard/menu`, `/dashboard/tables`, `/dashboard`, Billing, Reports, Settings, Auth, Team, Onboarding, Subscriptions, `/super-admin/*`, or backend/Prisma/RLS code.

---

## 1. Exact Routes & Files Removed

### Removed App Router Pages (5 routes / 5 files)

- `apps/web/src/app/dashboard/pos/page.tsx` (`/dashboard/pos` — hardcoded mock `DEFAULT_CATEGORIES` / `DEFAULT_MENU_ITEMS` 3-pane terminal; omitted from `DashboardShell`; superseded by live `/dashboard/waiter`)
- `apps/web/src/app/dashboard/staff-order/page.tsx` (`/dashboard/staff-order` — 18-line exact duplicate wrapper of `<WaiterOrderingWorkspace />`; omitted from `DashboardShell`, which routes to `/dashboard/waiter`)
- `apps/web/src/app/order/page.tsx` (`/order` — hardcoded mock `SAMPLE_MENU` delivery/pickup storefront calling `/api/v1/channels/direct/checkout` with hardcoded outlet UUID; outside dine-in QR V1 PRD scope)
- `apps/web/src/app/order/[outletSlug]/page.tsx` (`/order/[outletSlug]` — thin wrapper re-exporting mock `/order/page.tsx`)
- `apps/web/src/app/admin/page.tsx` (`/admin` — 24-line unreferenced legacy client redirect shim forwarding to `/super-admin` or `/super-admin/login`)

### Removed Unshared Mock Feature Folder & Exclusive Components (13 files)

_(Verified zero references outside deleted `/dashboard/pos`:)_

- `apps/web/src/features/pos/` (entire directory — 10 files):
  - `apps/web/src/features/pos/index.ts`
  - `apps/web/src/features/pos/types/pos.types.ts`
  - `apps/web/src/features/pos/state/pos-order-reducer.ts`
  - `apps/web/src/features/pos/components/pos-three-pane.tsx`
  - `apps/web/src/features/pos/components/category-rail.tsx`
  - `apps/web/src/features/pos/components/item-grid.tsx`
  - `apps/web/src/features/pos/components/item-tile.tsx`
  - `apps/web/src/features/pos/components/modifier-sheet.tsx`
  - `apps/web/src/features/pos/components/numpad-tender-modal.tsx`
  - `apps/web/src/features/pos/components/pos-cart.tsx`
- `apps/web/src/components/pos/hold-recall-drawer.tsx` (only imported by `pos-three-pane.tsx`)
- `apps/web/src/components/pos/order-type-selector.tsx` (only imported by `pos-three-pane.tsx`)
- `apps/web/src/components/pos/table-transfer-modal.tsx` (0 references across repo)

### Updated PWA Shell Route References (3 files)

_(Preventing 404 start URLs and Service Worker precache failures after removing `/dashboard/pos` and `/dashboard/staff-order`:)_

- [apps/web/public/manifest.json](../../apps/web/public/manifest.json): Updated `"start_url"` from `"/dashboard/pos"` to `"/dashboard"` and first shortcut `"url"` from `"/dashboard/pos"` to `"/dashboard/waiter"`.
- [apps/web/public/sw.js](../../apps/web/public/sw.js): Removed `'/dashboard/pos'` and `'/dashboard/staff-order'` from `PRECACHE_ASSETS`.
- [apps/web/public/offline.html](../../apps/web/public/offline.html): Updated fallback CTA link from `/dashboard/pos` to `/dashboard` (`Launch ORDINO Dashboard`).

---

## 2. Reference & Dependency Checks Performed

Scanned `apps/web/src`, `apps/web/e2e`, `apps/web/public`, `apps/api/src`, `apps/api/test`, `packages`, and `scripts` for every candidate:

| Candidate                                                                                                                | Reference Scan Findings                                                                                                                                                                                                                                                                                                                                                                     | Decision                                                          |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `/dashboard/pos` + `features/pos/*` + `components/pos/{hold-recall-drawer,order-type-selector,table-transfer-modal}.tsx` | Zero callers in live UI (`DashboardShell`, `/dashboard/waiter`, `/dashboard/floor`, `/t/[token]`). Only referenced in `manifest.json`, `sw.js`, `offline.html`, and obsolete mock E2E specs (`phase-3-offline-hardware.spec.ts`, `phase-5-offline-pwa.spec.ts`, `pos-lifecycle-flow.spec.ts`). Zero references to `features/pos` or its internal components outside `pos/page.tsx`.         | **Removed** + updated `manifest.json`, `sw.js`, `offline.html`    |
| `/dashboard/staff-order`                                                                                                 | Identical JSX wrapper to `/dashboard/waiter/page.tsx`. Zero links in `DashboardShell` or `manifest.json`. Only referenced in `sw.js` `PRECACHE_ASSETS` and `scripts/validate-complete-workflow.cjs:816` (`api/test/ordering.service.spec.ts:414` uses string `'staff-order-initial-001'` as an idempotency key, unrelated to UI route).                                                     | **Removed** + updated `sw.js`                                     |
| `/order` & `/order/[outletSlug]`                                                                                         | Zero links in `/t/[token]`, QR PDF, onboarding, Floor, KDS, Waiter, Menu, Tables, or Billing. Referenced only by `<a href="/order">` inside out-of-scope mock page `apps/web/src/app/dashboard/settings/channels/page.tsx:194` and `apps/web/e2e/phase-4a-channels.spec.ts:35`.                                                                                                             | **Removed** (left `settings/channels` untouched per Safeguard #3) |
| `/cfd`                                                                                                                   | Actively opened via `window.open('/cfd', ...)` in `apps/web/src/features/hardware/lib/customer-display.ts:50`, which is imported by [apps/web/src/app/dashboard/settings/printers/page.tsx](../../apps/web/src/app/dashboard/settings/printers/page.tsx#L28) for the live `"Launch CFD Window"` button (`line 227`). Also referenced by `apps/web/e2e/phase-3-offline-hardware.spec.ts:52`. | **Deliberately Retained** (see §3 & §5)                           |
| `/admin`                                                                                                                 | Zero links, middleware rules, or test references anywhere in the repo. Verified `/super-admin`, `/super-admin/dashboard`, `/super-admin/login`, `/super-admin/reset-password`, and `SuperAdminLayout` work independently without `/admin`.                                                                                                                                                  | **Removed** (`/super-admin/*` destination behavior preserved)     |

---

## 3. Routes & Files Deliberately Retained (and Why)

1. **`/cfd` ([apps/web/src/app/cfd/page.tsx](../../apps/web/src/app/cfd/page.tsx)):**
   Retained untouched under Safeguards #3 and #6 because `/dashboard/settings/printers` (a Settings page protected from modification in Step 2) directly imports `customerDisplay` (`features/hardware/lib/customer-display.ts`) and renders a `"Launch CFD Window"` button opening `/cfd`. Deleting `/cfd` now would leave a broken button on `/dashboard/settings/printers`, while deleting `customer-display.ts` would break the build or force out-of-scope edits to Settings. Should be removed together with `/dashboard/settings/printers` and `features/hardware/*` in a future step.
2. **All Required V1 PRD & Core Platform Routes Preserved:**
   `/`, `/login`, `/register`, `/invite`, `/privacy`, `/terms`, `/t/[token]`, `/dashboard`, `/dashboard/onboarding`, `/dashboard/menu`, `/dashboard/tables`, `/dashboard/floor`, `/dashboard/waiter`, `/dashboard/kds`, `/dashboard/billing` (including its `split-bill-dialog.tsx` dependency, untouched per Safeguard #3/#4), `/dashboard/reports`, `/dashboard/team`, `/dashboard/settings`, `/dashboard/outlets`, `/dashboard/plan`, and `/super-admin/*`.
3. **Out-of-Scope PRD Routes Not Targeted in Step 2 (Deferred to Later Cleanup):**
   `/dashboard/reservations`, `/dashboard/drawer`, `/dashboard/inventory`, `/dashboard/recipes`, `/dashboard/customers`, `/dashboard/multistore`, `/dashboard/settings/printers`, `/dashboard/settings/channels`, `/dashboard/settings/communication` (along with sidebar entries in `dashboard-shell.tsx`).

---

## 4. Verification Commands & Actual Results

All checks ran after final file deletions and PWA reference updates:

| Check                               | Command                                                                                                               | Exit Code | Result Summary                                                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web Production Build                | `pnpm --filter @autonex/web build`                                                                                    | `0`       | `next build` compiled cleanly (all 36 remaining routes generated) and regenerated `.next/types`                                                         |
| Web Typecheck (fresh `.next/types`) | `pnpm --filter @autonex/web typecheck`                                                                                | `0`       | Passed (`tsc --noEmit`, 0 errors)                                                                                                                       |
| Workspace Typecheck                 | `pnpm typecheck`                                                                                                      | `0`       | `16 successful, 16 total` (`@autonex/web:typecheck` cache miss executed fresh)                                                                          |
| Web Lint                            | `pnpm --filter @autonex/web lint`                                                                                     | `0`       | Passed with 0 errors (44 pre-existing `no-explicit-any` warnings in untouched `multistore`, `printers`, `hardware`, `offline`, `sw-provider.tsx` files) |
| Prettier Check                      | `pnpm exec prettier --check "apps/web/public/manifest.json" "apps/web/public/sw.js" "apps/web/public/offline.html"`   | `0`       | All matched files pass Prettier code style                                                                                                              |
| Web `test` / `test:e2e`             | Not run (`test` maps to `tsc --noEmit` above; `test:e2e` requires live servers and contains obsolete phase E2E specs) | —         | See unresolved references in §5                                                                                                                         |

_(Note: An initial `tsc --noEmit` executed concurrently with `next build` failed on stale `.next/types` entries from Step 1; once `next build` finished regenerating `.next/types`, both `pnpm typecheck` and standalone `pnpm --filter @autonex/web typecheck` passed with exit code `0`.)_

---

## 5. Unresolved Candidates & Downstream References

- **Deferred Route — `/cfd` ([apps/web/src/app/cfd/page.tsx](../../apps/web/src/app/cfd/page.tsx)):** Linked by `/dashboard/settings/printers` (`customerDisplay.openCfdWindow()`). Remove together with `apps/web/src/app/dashboard/settings/printers/page.tsx` and `apps/web/src/features/hardware/*` in Step 3.
- **Unmodified Link in Mock Settings Page:** [apps/web/src/app/dashboard/settings/channels/page.tsx](../../apps/web/src/app/dashboard/settings/channels/page.tsx#L194) still contains `<a href="/order">Open Direct Storefront</a>`; left untouched per Safeguard #3 because `channels/page.tsx` is slated for removal in the next cleanup step.
- **Obsolete Mock-Era Playwright & Workflow Scripts:** The following pre-existing test scripts still navigate to removed routes (or other deprecated mock routes) and were left untouched pending test-suite alignment:
  - `apps/web/e2e/phase-3-offline-hardware.spec.ts` (`/dashboard/pos`, `/cfd`, `/dashboard/settings/printers`)
  - `apps/web/e2e/phase-4a-channels.spec.ts` (`/order`, `/dashboard/settings/channels`)
  - `apps/web/e2e/phase-5-offline-pwa.spec.ts` (`/dashboard/pos`, `manifest.start_url`, `/dashboard/reservations`, `/dashboard/customers`)
  - `apps/web/e2e/pos-lifecycle-flow.spec.ts` (`/dashboard/pos`, mock `KOT #101`)
  - `scripts/validate-complete-workflow.cjs` (line `816` checks `/dashboard/staff-order` among 17 routes)

---

_Step 2 complete. Stopped before Step 3 as instructed._
