# ORDINO — Internal Super Admin Separation Audit Report

**Date:** 2026-12-12  
**Status:** COMPLETE & VERIFIED  
**Scope:** Strict separation of the internal AutoNex Super Admin platform from the client-facing Ordino Restaurant OS application. All Super Admin backend modules, APIs, and internal routes remain intact and protected; zero Super Admin visibility remains in client-facing restaurant workspaces.

---

## 1. Files & Routes Inspected

### Frontend (`apps/web/src`)

- `apps/web/src/components/dashboard-shell.tsx` — Restaurant client sidebar & shell (shared across all `/dashboard/*` routes).
- `apps/web/src/app/dashboard/page.tsx` — Owner Overview & pending-approval view.
- `apps/web/src/app/dashboard/plan/page.tsx` — Plan & Support page (verified: Super Admin is NOT shown as a restaurant subscription feature).
- `apps/web/src/app/dashboard/onboarding/page.tsx` — Onboarding checklist (verified: zero Super Admin links or references).
- `apps/web/src/app/dashboard/settings/page.tsx` — Restaurant settings (verified: zero Super Admin links or references).
- `apps/web/src/app/login/page.tsx` — Tenant login page (verified: zero visible Super Admin links or buttons).
- `apps/web/src/lib/role-routing.ts` — Post-login redirect guard (verified: restaurant roles can never be redirected to `/super-admin/*`).
- `apps/web/src/lib/api-client.ts` — Session storage isolation (`autonex_auth_session` + `anx_csrf` for tenants vs. `autonex_super_admin_session` + `anx_sa_csrf` for internal Super Admin).
- `apps/web/src/app/super-admin/layout.tsx`, `/super-admin/login/page.tsx`, `/super-admin/dashboard/page.tsx` — Completely separate internal layout and auth portal (does NOT share `DashboardShell`).

### Backend (`apps/api/src` & `packages/permissions`)

- `apps/api/src/modules/admin/admin.controller.ts` — Class-level `@Roles(SYSTEM_ROLE_SUPER_ADMIN)` and `@RequirePermissions(Permissions.ADMIN_PLATFORM)`.
- `apps/api/src/common/guards/jwt-auth.guard.ts` — Live PostgreSQL verification of `user.isSuperAdmin === true`, `user.isActive === true`, `!user.deletedAt`, and `passwordChangedAt <= iat`.
- `apps/api/src/common/guards/roles.guard.ts` — Enforces BOTH `user.role === SYSTEM_ROLE_SUPER_ADMIN` AND `user.isSuperAdmin === true`.
- `packages/permissions/src/index.ts` — `SYSTEM_ROLE_PERMISSIONS[StaffRole.OWNER]` explicitly excludes `Permissions.ADMIN_PLATFORM`.

---

## 2. Navigation & Client UI Changes

| File                                          | Change Made                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/components/dashboard-shell.tsx` | Removed the `{me?.isSuperAdmin && (<Link href="/super-admin">Super Admin</Link>)}` navigation block and `ShieldCheck` import from the client-facing restaurant sidebar. Restaurant navigation now contains strictly the V1 operational workspaces (`Overview`, `Dining Floor`, `Tables & QR`, `Waiter Station`, `Kitchen KDS`, `Billing & Payments`, `Menu`, `Analytics & Reports`, `Outlets`, `Team & Roles`, `Settings`, `Plan & Support`). |
| `apps/web/src/app/dashboard/page.tsx`         | Replaced internal-facing pending-approval wording (`"Only an authorized ORDINO Super Admin can approve your account."`) with client-appropriate copy (`"The ORDINO onboarding team will verify and approve your account."`).                                                                                                                                                                                                                  |

---

## 3. Verification Results

### 3.1 Static & Unit Checks

| Check                   | Command                                                      | Result                                                                |
| ----------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| Web TypeScript Check    | `pnpm --filter @autonex/web typecheck`                       | **PASS** (`0` errors)                                                 |
| Web ESLint              | `pnpm --filter @autonex/web lint`                            | **PASS** (`0` errors; 12 pre-existing warnings in offline sync files) |
| Role-Routing Unit Tests | `pnpm exec tsx --test apps/web/src/lib/role-routing.test.ts` | **PASS** (`3/3` tests)                                                |

### 3.2 Live 5-Role Restaurant Verification + Authorized Super Admin (`verify_super_admin_separation.cjs`)

Executed against live NestJS (`:4000`) + Next.js (`:3000`) + PostgreSQL on a disposable tenant and a temporary internal Super Admin account (both cleaned up automatically on teardown):

| Account / Role           | Sidebar Super Admin Links / Text                     | Direct `/super-admin/dashboard` Access           | `GET /api/v1/admin/analytics/overview` | `GET /api/v1/admin/restaurants` | Verdict  |
| ------------------------ | ---------------------------------------------------- | ------------------------------------------------ | -------------------------------------- | ------------------------------- | -------- |
| `OWNER`                  | `0` links / `false`                                  | Denied → `/super-admin/login?error=unauthorized` | `HTTP 403`                             | `HTTP 403`                      | **PASS** |
| `MANAGER`                | `0` links / `false`                                  | Denied → `/super-admin/login?error=unauthorized` | `HTTP 403`                             | `HTTP 403`                      | **PASS** |
| `CASHIER`                | `0` links / `false`                                  | Denied → `/super-admin/login?error=unauthorized` | `HTTP 403`                             | `HTTP 403`                      | **PASS** |
| `WAITER`                 | `0` links / `false`                                  | Denied → `/super-admin/login?error=unauthorized` | `HTTP 403`                             | `HTTP 403`                      | **PASS** |
| `KITCHEN`                | `0` links / `false`                                  | Denied → `/super-admin/login?error=unauthorized` | `HTTP 403`                             | `HTTP 403`                      | **PASS** |
| Authorized `SUPER_ADMIN` | Separate internal portal (`/super-admin/layout.tsx`) | Granted → `/super-admin/dashboard` loaded        | `HTTP 200`                             | Granted                         | **PASS** |

---

## 4. Visual Evidence (Screenshots)

- Restaurant Owner Dashboard (zero Super Admin navigation): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\super_admin_sep_owner_dashboard.png`
- Restaurant Owner Direct `/super-admin/dashboard` Access Denied: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\super_admin_sep_owner_denied.png`
- Authorized Internal `SUPER_ADMIN` Portal (`/super-admin/dashboard`): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\super_admin_sep_authorized.png`

---

## 5. Remaining Security Notes

- **Host-Level / Subdomain Separation (Deployment Recommendation):** At the application level, internal `/super-admin/*` routes, storage scopes, CSRF cookies, and API guards are fully separated from restaurant tenant workspaces. For production deployment, consider placing `/super-admin/*` behind an internal admin subdomain (e.g., `admin.ordino.in`) or IP allowlist/VPN at the reverse proxy layer for defense-in-depth.
- **No Super Admin backend functionality was deleted**, no restaurant billing/operational logic was modified, and no Git commit/push or deployment was performed.
