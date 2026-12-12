# ORDINO Cleanup — Sidebar & Dashboard Navigation Report

**Date:** 2026-12-10
**Basis:** [ORDINO_PRD_ALIGNMENT_AUDIT.md](./ORDINO_PRD_ALIGNMENT_AUDIT.md) and [prd.md](../../prd.md)
**Scope:** Sidebar navigation, dashboard shortcuts, settings navigation links, nested links, and role-visibility verification only. Zero backend modules, database models, migrations, APIs, or `/cfd` / page route files deleted.

---

## 1. Removed Sidebar Navigation Entries

Updated [apps/web/src/components/dashboard-shell.tsx](../../apps/web/src/components/dashboard-shell.tsx) (`NAV_GROUPS` & unused Lucide icon imports):

| Group                               | Removed Label                   | Removed Href                        | Reason                                                                                         |
| ----------------------------------- | ------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| Restaurant Floor                    | `Reservations & Waitlist`       | `/dashboard/reservations`           | Excluded by V1 PRD §5                                                                          |
| Orders & Billing                    | `Cash Drawer`                   | `/dashboard/drawer`                 | Excluded by V1 PRD (Cash payments already decoupled in Step 3)                                 |
| Menu & Inventory _(renamed `Menu`)_ | `Inventory & Stock`             | `/dashboard/inventory`              | Excluded by V1 PRD §5                                                                          |
| Menu & Inventory _(renamed `Menu`)_ | `Recipes & Costing`             | `/dashboard/recipes`                | Excluded by V1 PRD §5                                                                          |
| Reports                             | `Customers & Loyalty`           | `/dashboard/customers`              | Excluded by V1 PRD §5                                                                          |
| Settings                            | `Multi-Store & Central Kitchen` | `/dashboard/multistore`             | Excluded by V1 PRD §5                                                                          |
| Settings                            | `Printers & Hardware`           | `/dashboard/settings/printers`      | Out of V1 PRD MVP scope (CSS 58mm/80mm browser print used instead; `/cfd` preserved untouched) |
| Settings                            | `Sales Channels`                | `/dashboard/settings/channels`      | Excluded by V1 PRD §5 (Zomato/Swiggy/ONDC/Magicpin)                                            |
| Settings                            | `Communication & WhatsApp`      | `/dashboard/settings/communication` | Excluded by V1 PRD §5 (WhatsApp/SMS campaigns)                                                 |

Also removed the 9 now-unused Lucide icon imports (`Boxes`, `CalendarDays`, `Globe`, `HeartHandshake`, `MessageSquare`, `Network`, `Printer`, `ScrollText`, `Wallet`) from `dashboard-shell.tsx` and renamed the `Menu & Inventory` group to `Menu` (`id: 'menu'`).

---

## 2. Preserved Navigation Items & Role Visibility Verification

Checked every kept nav entry in [dashboard-shell.tsx](../../apps/web/src/components/dashboard-shell.tsx) against [packages/permissions/src/index.ts](../../packages/permissions/src/index.ts), backend controller `@Roles` / `@RequirePermissions`, and target page components:

| Group                    | Label                 | Href                  | Visible Roles                              | Role Alignment Check                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | --------------------- | --------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview                 | `Overview`            | `/dashboard`          | `OWNER, MANAGER, CASHIER`                  | Preserved V1 entry                                                                                                                                                                                                                                                                                                                                                                      |
| Restaurant Floor         | `Dining Floor`        | `/dashboard/floor`    | `OWNER, MANAGER, CASHIER, WAITER`          | Matches `TablesController` / `SessionsController`                                                                                                                                                                                                                                                                                                                                       |
| Restaurant Floor         | `Tables & QR`         | `/dashboard/tables`   | `OWNER, MANAGER, CASHIER`                  | Matches `TablesController.listTables`                                                                                                                                                                                                                                                                                                                                                   |
| Restaurant Floor         | `Waiter Station`      | `/dashboard/waiter`   | `OWNER, MANAGER, CASHIER, WAITER`          | Matches `OrderingController` / `SessionsController`                                                                                                                                                                                                                                                                                                                                     |
| Restaurant Floor         | `Kitchen KDS`         | `/dashboard/kds`      | `OWNER, MANAGER, CASHIER, WAITER, KITCHEN` | Matches `KitchenController.listBoard`                                                                                                                                                                                                                                                                                                                                                   |
| Orders & Billing         | `Billing & Payments`  | `/dashboard/billing`  | `OWNER, MANAGER, CASHIER`                  | Matches `BillingController` / `PaymentsController`                                                                                                                                                                                                                                                                                                                                      |
| Menu                     | `Menu Editor`         | `/dashboard/menu`     | `OWNER, MANAGER, CASHIER, KITCHEN`         | **Fixed role visibility:** Added `StaffRole.KITCHEN` because `MenusController` (`PATCH /items/:id/stock`, `PATCH /modifier-options/:id/stock`), `SYSTEM_ROLE_PERMISSIONS[KITCHEN]` (`MENU_READ`, `MENU_WRITE`), and `menu/page.tsx:66` (`canToggleStock`) explicitly authorize Kitchen staff for Out-of-Stock toggles; previously `KITCHEN` was hidden from Menu Editor in the sidebar. |
| Reports                  | `Analytics & Reports` | `/dashboard/reports`  | `OWNER, MANAGER`                           | Matches `ReportsController` (`OWNER, MANAGER`)                                                                                                                                                                                                                                                                                                                                          |
| Settings                 | `Outlets`             | `/dashboard/outlets`  | `OWNER, MANAGER`                           | Matches `OutletsController`                                                                                                                                                                                                                                                                                                                                                             |
| Settings                 | `Team & Roles`        | `/dashboard/team`     | `OWNER, MANAGER`                           | Matches `AuthController` staff/invite routes                                                                                                                                                                                                                                                                                                                                            |
| Settings                 | `Settings`            | `/dashboard/settings` | `OWNER, MANAGER`                           | Matches `TenancyController` / `TenantsController`                                                                                                                                                                                                                                                                                                                                       |
| Settings                 | `Plan & Support`      | `/dashboard/plan`     | `OWNER, MANAGER`                           | Matches `SubscriptionsController`                                                                                                                                                                                                                                                                                                                                                       |
| Platform _(conditional)_ | `Super Admin`         | `/super-admin`        | `me?.isSuperAdmin`                         | Shown only to Super Admins                                                                                                                                                                                                                                                                                                                                                              |

---

## 3. Dashboard Shortcuts, Settings Links & Deleted-Route Reference Audit

Scanned all `href=`, `Link`, and `router.push`/`router.replace` calls across `apps/web/src/app/**` and `apps/web/src/components/**`:

1. **[apps/web/src/app/dashboard/page.tsx](../../apps/web/src/app/dashboard/page.tsx):**
   - `Quick Operations Shortcuts` (`lines 752–792`) contains only 4 V1 cards: `/dashboard/menu` (`Menu Editor`), `/dashboard/tables` (`Tables & QR`), `/dashboard/kds` (`Kitchen KDS`), `/dashboard/settings` (`Settings & GST`). Zero out-of-scope shortcut cards existed.
   - Overview KPI cards and onboarding checklist link only to `/dashboard/plan`, `/dashboard/outlets`, `/dashboard/team`, `/dashboard/tables`, `/dashboard/menu`, `/dashboard/kds`, `/dashboard/billing`, `/dashboard/floor`, `/dashboard/settings`, and `/dashboard/onboarding`.
2. **[apps/web/src/app/dashboard/settings/page.tsx](../../apps/web/src/app/dashboard/settings/page.tsx):**
   - Inspected in full: contains zero nested navigation links or cards pointing to Printers, Sales Channels, Communication, Multi-Store, or other removed features.
3. **[apps/web/src/components/subscription-banner.tsx](../../apps/web/src/components/subscription-banner.tsx) & [waiter-ordering-workspace.tsx](../../apps/web/src/components/waiter-ordering-workspace.tsx):**
   - Link exclusively to `/dashboard/plan`, `/dashboard/tables`, and `/dashboard/floor`.
4. **Links to Steps 1 & 2 Deleted Routes & `/cfd`:**
   - Zero active navigation items, sidebar buttons, dashboard shortcuts, auth redirects, or settings links point to `/dashboard/pos`, `/dashboard/staff-order`, `/order`, or `/admin`.
   - `/cfd` (`apps/web/src/app/cfd/page.tsx`) remains untouched per instruction (still referenced internally by deferred `/dashboard/settings/printers/page.tsx`, whose sidebar button has now been removed).
   - Deferred unlinked page `apps/web/src/app/dashboard/settings/channels/page.tsx:194` retains `<a href="/order">` until that file is removed in page/backend cleanup.

---

## 4. Verification Results

All checks ran **after final edits**:

| Check                | Command                                                                    | Exit Code | Result Summary                                                                                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier Check       | `pnpm exec prettier --check "apps/web/src/components/dashboard-shell.tsx"` | `0`       | Passed                                                                                                                                                                                         |
| Web Typecheck        | `pnpm --filter @autonex/web typecheck`                                     | `0`       | Passed (`tsc --noEmit`, 0 errors)                                                                                                                                                              |
| Web Lint             | `pnpm --filter @autonex/web lint`                                          | `0`       | Passed with `0` errors (44 pre-existing `no-explicit-any` warnings in untouched `multistore`, `printers`, `hardware`, `offline`, `sw-provider.tsx` files; 0 warnings in `dashboard-shell.tsx`) |
| Web Production Build | `pnpm --filter @autonex/web build`                                         | `0`       | `next build` compiled cleanly (all 36 routes)                                                                                                                                                  |
| Workspace Typecheck  | `pnpm typecheck`                                                           | `0`       | `16 successful, 16 total` (`@autonex/web:typecheck` cache miss executed fresh)                                                                                                                 |

---

_Navigation cleanup complete. Zero backend files modified, zero routes deleted, and zero Git commits performed._
