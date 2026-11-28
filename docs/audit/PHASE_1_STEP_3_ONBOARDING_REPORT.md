# AutoNex Restaurant OS — Phase 1, Step 3: Restaurant Registration & Onboarding Report

**Date:** 2026-11-28  
**Phase / Step:** Phase 1 — SaaS Foundation + Restaurant Registration / Step 3 — Restaurant Registration & Onboarding  
**Source of Truth:** `prd.md`, `plan.md`, `architecture.md`, `docs/audit/PHASE_1_STEP_1_AUDIT_REPORT.md`, `docs/audit/PHASE_1_STEP_2_IDENTITY_TENANCY_REPORT.md`

---

## 1. Restaurant Registration & Onboarding Implementation

- **Restaurant Registration (`POST /api/v1/auth/register` & `/register`):**
  - Validates `restaurantName`, `outletName`, `ownerName`, `email`, `phone`, `password`, `pin`, and optional `address`, `timezone`, `gstin` via `registerRestaurantSchema` (`@autonex/validation`).
  - Atomically provisions `Tenant` (`PENDING_APPROVAL`), primary `Outlet`, `User`, `Membership` (`OWNER`), `TenantSettings` (`onboardingStep: 1`, `onboardingCompleted: false`), `OutletSettings`, `RefreshToken`, `Session`, and `AuditLog` inside `adminDb.$transaction`, rejecting duplicate contacts with `409 Conflict`.
  - Redirects newly registered owners directly to `/dashboard/onboarding`.
- **Authenticated Owner Onboarding Wizard (`/dashboard/onboarding`):**
  - Implemented `apps/web/src/app/dashboard/onboarding/page.tsx` inside protected `DashboardShell` with save-and-resume backed by `GET/PATCH /api/v1/tenants/current` (`onboardingStep`, `onboardingCompleted`), `GET/PATCH /api/v1/outlet/profile`, and `GET /api/v1/outlet/onboarding`:
    - **Step 1:** Restaurant & Brand Identity (`name`, `currency`, `locale`, `defaultTimezone`, optional `logoUrl`).
    - **Step 2:** Outlet Address & GST Setup (`name`, `contactPhone`, `address`, optional `gstin`, `gstRateBps`, `taxMode`, `kdsLanguage`, `receiptFooter`).
    - **Step 3:** Review & Complete Onboarding (summary + checklist readiness + marks `onboardingCompleted: true` and redirects to `/dashboard`).
  - Fixed `TenancyService.updateOutletProfile` (`apps/api/src/modules/tenancy/tenancy.service.ts`) to persist `contactPhone` updates alongside `name`, `address`, `logoUrl`, `gstin`, `gstRateBps`, and `taxMode`.
  - Linked `/dashboard` Onboarding Progress card to `/dashboard/onboarding` via **Setup Wizard**.

---

## 2. Branding & Security

- **Branding Preserved:** Reused `ORDINO — Powered by AutoNex Technologies`, `DashboardShell`, `@autonex/ui` primitives, and `--primary: 24 95% 47%` orange design tokens with zero visual redesign.
- **Security:** All onboarding endpoints require authenticated JWT + `@Roles(StaffRole.OWNER)` / `@RequirePermissions(...)`, resolve `tenantId` exclusively from JWT/CLS `TenantContext`, and execute mutations inside `PrismaService.runInTenantTx` (Layer 1 `$extends` + Layer 2 PostgreSQL RLS).
