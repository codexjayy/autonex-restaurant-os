# AutoNex Restaurant OS — Phase 1, Step 4: Restaurant Profile & Settings Report

**Date:** 2026-11-28  
**Phase / Step:** Phase 1 — SaaS Foundation + Restaurant Registration / Step 4 — Restaurant Profile & Settings  
**Source of Truth:** `prd.md`, `plan.md`, `architecture.md`, and Step 1–3 Reports (`docs/audit/`)

---

## 1. Profile & Settings Scope

Per `prd.md` and `plan.md` Phase 1, Restaurant Profile & Settings cover:

- **Personal Account Profile (`GET/PATCH /api/v1/users/me`):** Display name and email (phone immutable).
- **Restaurant Tenant Settings (`GET/PATCH /api/v1/tenants/current`):** Restaurant brand name, currency (`INR`), locale (`en-IN` / `gu-IN` / `hi-IN`), default timezone (`Asia/Kolkata`). Restricted to `OWNER` (`@Roles(StaffRole.OWNER)`, `Permissions.TENANT_UPDATE`).
- **Active Outlet Profile & Tax Settings (`GET/PATCH /api/v1/outlets/:id`, `GET/PATCH /api/v1/outlet/profile`):** Outlet name, contact phone, address, logo URL, GSTIN, GST rate (bps), tax mode (`EXCLUSIVE` / `INCLUSIVE` / `NONE`), KDS language (`en` / `gu` / `hi`), and receipt footer. Restricted to `OWNER` / `MANAGER` (`Permissions.OUTLET_UPDATE`).
- **Active Session Management (`GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:id`):** View and revoke active refresh-token families.

---

## 2. Changes Implemented in Step 4

- **Frontend (`apps/web/src/app/dashboard/settings/page.tsx`):**
  - Added shared Zod validation (`updateTenantSchema` and `updateOutletSchema` from `@autonex/validation`) before submitting restaurant or outlet updates.
  - Added `contactPhone` and `logoUrl` fields to the Active Outlet Configuration form so all Phase 1 profile fields (`prd.md` / `plan.md`) can be updated from `/dashboard/settings`.
  - Added explicit role-aware button gating (`OWNER` for Restaurant Tenant Defaults; `OWNER` / `MANAGER` for Active Outlet Configuration), backed by authoritative backend guards.
- **Tests (`apps/api/test/milestone1-foundation.spec.ts`):**
  - Added unit tests verifying `PermissionsGuard` rejection for non-Owner (`MANAGER` on `TENANT_UPDATE`) and `WAITER` (on `OUTLET_UPDATE`), missing `tenantId` rejection (`ForbiddenException`), and cross-tenant outlet mutation protection inside `TenancyService.updateOutletById`.

---

## 3. Security & Branding

- **Tenant Isolation:** Every profile/settings read and mutation executes inside `PrismaService.runInTenantTx` with JWT-derived `tenantId`, Layer 1 `$extends` query guard, and Layer 2 PostgreSQL RLS (`SET LOCAL app.current_tenant_id`).
- **Branding Preserved:** Reused `ORDINO — Powered by AutoNex Technologies`, `DashboardShell`, `@autonex/ui` primitives, and `--primary: 24 95% 47%` design tokens.
