# AutoNex Restaurant OS — Phase 1, Step 2: Identity, Authentication & Tenant Foundation Report

**Date:** 2026-11-28  
**Phase / Step:** Phase 1 — SaaS Foundation + Restaurant Registration / Step 2 — Identity, Authentication & Tenant Foundation  
**Source of Truth:** `prd.md`, `plan.md`, `architecture.md`, `docs/audit/PHASE_1_STEP_1_AUDIT_REPORT.md`

---

## 1. Identity & Authentication Architecture

The existing NestJS `AuthModule` and `@autonex/auth` foundation were audited, verified, and hardened for Phase 1 Step 2:

- **Owner Sign-up & Login:** `POST /api/v1/auth/register` (with Zod validation via `@autonex/validation`), `POST /api/v1/auth/login` (phone/email + Argon2id password), and `POST /api/v1/auth/staff-pin` (outlet + phone + 4-digit PIN with 5-attempt / 15-minute lockout).
- **JWT & Passport Strategy:** Short-lived signed access JWT (`15m`, `JWT_ACCESS_SECRET`) verified by `JwtAuthGuard` and `JwtStrategy` (`apps/api/src/modules/auth/strategies/jwt.strategy.ts`).
  - **Hardening Applied:** Removed the hardcoded secret fallback in `JwtStrategy` outside `NODE_ENV=test` (now uses `configService.getOrThrow<string>('JWT_ACCESS_SECRET')`).
- **Refresh Tokens & Revocation:** 48-byte opaque refresh tokens stored strictly as SHA-256 hex digests in `refresh_tokens`, paired with durable `sessions` records via `familyId`. Presenting a revoked token revokes the entire token family (`REFRESH_TOKEN_REUSED`).
- **HttpOnly Cookies & CSRF:** `anx_refresh` (`HttpOnly`, `SameSite=Lax`, scoped to `/api/v1/auth`, `Secure` in production) and `anx_csrf` double-submit token checked via constant-time `timingSafeEqual` on `POST /auth/refresh` and `POST /auth/logout`.
- **Frontend Auth & Protected Route Foundation:**
  - `apps/web/src/app/login/page.tsx` (Password + Staff PIN modes, Zod validation, loading/error states).
  - `apps/web/src/app/register/page.tsx` (Restaurant & Owner registration, Zod validation, loading/error states).
  - `apps/web/src/components/dashboard-shell.tsx` (protected route session check redirecting unauthenticated users to `/login`).

---

## 2. Tenant Foundation & PostgreSQL RLS

- **Tenant Context:** `TenantContextService` (`AsyncLocalStorage`) initialized by `TenantContextMiddleware` and populated exclusively from verified JWT claims in `JwtAuthGuard`. Cross-tenant `x-tenant-id` header spoofing is rejected with `403 FORBIDDEN`.
- **Dual-Layer Isolation:** `PrismaService.runInTenantTx(fn, tenantId)` applies Layer 1 (`createTenantScopedExtension(tenantId)` over `67` `TENANT_SCOPED_MODELS`) and Layer 2 (`SET LOCAL app.current_tenant_id = '<uuid>'`) on least-privilege DB role `autonex_app` (`NOSUPERUSER NOBYPASSRLS`).
- **RLS Hardening Applied:**
  - Added `central_kitchen_indents`, `central_kitchen_indent_items`, `production_batches`, `outlet_menu_overrides`, and `franchise_settlements` to `prisma/rls-policies.sql` and created additive migration `prisma/migrations/20261128000000_phase1_step2_rls_hardening/migration.sql` (applied cleanly to local PostgreSQL; `68` active RLS policies verified).

---

## 3. Authorization Foundation

- **Roles:** `OWNER`, `MANAGER`, `CASHIER`, `WAITER`, `KITCHEN`, plus `SUPER_ADMIN` (`@autonex/shared`).
- **Guards:** Global `JwtAuthGuard` -> `RolesGuard` (`@Roles(...)`) -> `PermissionsGuard` (`@RequirePermissions(...)` backed by `@autonex/permissions`) -> `TenantStatusGuard`.

---

## 4. Verification & Test Coverage Added

- Added expired JWT rejection test in `apps/api/test/tenant-isolation.spec.ts`.
- Added live `pg_roles` verification (`rolsuper = false`, `rolbypassrls = false` for `autonex_app`) and Phase 6 multi-store RLS cross-tenant read tests in `apps/api/test/rls-integration.rls-spec.ts`.
- Cleaned Quick Start diff markers in `README.md` and updated model count in `docs/security/tenant-isolation.md`.
