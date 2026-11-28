# AutoNex Restaurant OS — Phase 1, Step 6: Staff & Role Management (Phase 1 Closure) Report

**Date:** 2026-11-29  
**Phase / Step:** Phase 1 — SaaS Foundation + Restaurant Registration / Step 6 — Staff & Role Management & Phase 1 Verification  
**Source of Truth:** `prd.md`, `plan.md`, `architecture.md`, and Steps 1–4 Reports (`docs/audit/`)

---

## 1. Plan & Scope Alignment

- [`plan.md`](file:///d:/AutoNex%20Restaurant%20OS/plan.md#L24-L45) defines **Phase 1: SaaS Foundation + Restaurant Registration** without numbered `Step 1`–`Step 6` sub-headings, covering:
  1. Restaurant Owner Sign-up / Login (Phone + OTP/PIN) — _completed in Steps 2–3_
  2. Outlet Setup Wizard & Profile/Settings — _completed in Steps 3–4_
  3. **Staff & Role Management screen (add Waiter, Cashier, Kitchen PIN users)** — _final Phase 1 module audited, hardened, and verified in this step (following the Rule 10 pause during Step 5)_
  4. Phase 1 testing scenarios: Cross-tenant RLS isolation, 5-attempt PIN lockout, and Waiter/non-Owner RBAC blocking on Owner settings.

---

## 2. Features Implemented / Hardened

- **Backend Staff Role Sync & Self-Lockout Protection (`apps/api/src/modules/auth/auth.service.ts`):**
  - Updated `AuthService.updateStaff` so changing a staff member's `role` also syncs `roleId` from `tx.role.findFirst({ where: { tenantId: null, code: dto.role } })`.
  - Prevented Owners from disabling or demoting their own `OWNER` membership (`ForbiddenException`).
  - Cleared `failedAttempts` and `lockedUntil` automatically on both PIN reset (`dto.pin`) and reactivation (`dto.isActive: true`), enabling Owners/Managers to unlock PIN-locked staff directly from the dashboard.
- **Frontend Staff & Role Management Console (`apps/web/src/app/dashboard/team/page.tsx`):**
  - Displayed active **Outlet ID** (`team-active-outlet-id`) with one-click copy for Staff PIN logins.
  - Added `PIN LOCKED` badge display using `lockedUntil` returned by `GET /api/v1/auth/staff`.
  - Added inline **Edit Role / PIN** controls (`PATCH /api/v1/auth/staff/:membershipId`) with `PIN_REGEX` validation for non-Owner staff (`MANAGER`, `CASHIER`, `WAITER`, `KITCHEN`).
  - Added role-aware gating (`canManageStaff` for `OWNER` / `MANAGER`) so read-only `WAITER` viewers do not trigger 403 errors on `GET /api/v1/auth/invitations` or see unauthorized creation/edit forms.
- **Tests Added (`apps/api/test/auth.service.spec.ts`):**
  - Verified `updateStaff` syncs `roleId` and clears PIN lockout state.
  - Verified `updateStaff` blocks Owners from disabling or demoting their own `OWNER` membership.

---

## 3. APIs & Database Changes

- **APIs Used / Verified:**
  - `GET /api/v1/auth/staff` (`OWNER`, `MANAGER`, `WAITER`; `Permissions.STAFF_READ`)
  - `POST /api/v1/auth/staff` (`OWNER`, `MANAGER`; `Permissions.STAFF_MANAGE`)
  - `PATCH /api/v1/auth/staff/:membershipId` (`OWNER`, `MANAGER`; `Permissions.STAFF_MANAGE`)
  - `GET /api/v1/auth/invitations`, `POST /api/v1/auth/invitations`, `POST /api/v1/auth/invitations/:invitationId/revoke`, `POST /api/v1/auth/invitations/accept`
  - `GET /api/v1/roles`
  - `POST /api/v1/auth/staff-pin` (with 5-attempt / 15-minute lockout)
- **Database Changes / Migrations:** None required (reused existing `memberships`, `roles`, `permissions`, `invitations`, `audit_logs`, and existing PostgreSQL RLS policies).

---

## 4. Verification Results

- **API Unit & HTTP Integration Tests (`auth.service.spec.ts`, `milestone1-foundation.spec.ts`, `milestone1-http-integration.spec.ts`, `tenant-isolation.spec.ts`):** `4/4` suites passed, `38/38` tests passed.
- **Live PostgreSQL RLS Tests (`pnpm --filter @autonex/api test:rls`):** `1/1` suite passed, `7/7` tests passed against `autonex_app` (`NOSUPERUSER NOBYPASSRLS`).
- **Typecheck & Lint:** `@autonex/api` and `@autonex/web` `tsc --noEmit` and ESLint passed with `0` errors (`307` pre-existing `no-explicit-any` warnings in `@autonex/api`, `44` in `@autonex/web`).
- **Live Edge E2E Verification (`localhost:3000` + `localhost:4000`):**
  - Registered fresh restaurant (`201`) -> approved via Super Admin (`201`) -> Owner login (`/dashboard`) -> verified `/dashboard/team` Outlet ID -> created Waiter PIN user (`Ravi Waiter`) -> updated role to `CASHIER` & reset PIN to `8765` -> logged in via `/login` Staff PIN tab -> verified `PATCH /api/v1/tenants/current` rejected `CASHIER` with `403 Forbidden`.
  - Pre-existing unrelated issue observed in browser console on `/dashboard/team`: `SyncStatusBadge` emits a React hydration mismatch warning because it reads `navigator.onLine` during initial render (outside Step 6 scope).
