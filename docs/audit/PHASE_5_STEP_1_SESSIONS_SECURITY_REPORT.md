# Phase 5 — Step 1: Dining Sessions Backend Security Hardening Report

**Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS (ORDINO)  
**Scope:** Phase 5, Step 1 — `SessionsController` permissions, tenant/outlet isolation, DTO validation, transactional consistency, RLS review, and audit logging (`docs/audit/PHASE_5_NEXT_STEP_AUDIT_REPORT.md`).

---

## 1. Scope & Findings

- **Permission Enforcement Gap Fixed:** `SessionsController` previously relied on `@Roles(...)` without `@RequirePermissions(...)` on all 7 endpoints.
- **Lock-Scope Review:** Verified `@AllowDuringLockOrSettlement()` is applied only to read/settlement/close/join-code-revoke routes, while `PATCH /sessions/:id/orders/:orderId/items` and `POST /sessions/:id/reopen` remain blocked on `LOCKED` tenants.
- **DTO & Validation Review:** Verified `ModifyOrderItemsDto`, `ModifyOrderItemLineDto`, `SettleSessionDto`, and `CloseSessionDto` enforce strict `class-validator` rules and `forbidNonWhitelisted` rejects forged `tenantId`, `outletId`, or `subtotalPaise`.
- **Transaction, RLS & Audit Review:** Verified all `SessionsService` methods execute inside `this.prisma.runInTenantTx(..., tenantId)` with `ctx.outletId` filtering, `ctx.userId` staff audit identity (no `membershipId` substitution), and `P2002` / `uq_active_session_per_table` race handling in `OrderingService`.

---

## 2. Files Changed

- **Modified:**
  - `apps/api/src/modules/sessions/sessions.controller.ts` — Added `@RequirePermissions(...)` to all 7 endpoints.
- **Created:**
  - `apps/api/test/phase5-sessions-security.spec.ts` — Unit/security tests for `SessionsController` permissions/guards, `LOCKED` tenant scope, DTO validation, `SessionsService` outlet/order isolation, pre-prep edit/cancel rules, and `AuditLog.actorUserId` verification.
  - `docs/audit/PHASE_5_STEP_1_SESSIONS_SECURITY_REPORT.md` — This report.

---

## 3. Permissions Added & Mappings (`SessionsController`)

| Route                                        | Method  | `@Roles(...)`                     | `@RequirePermissions(...)`   | `@AllowDuringLockOrSettlement()` |
| :------------------------------------------- | :------ | :-------------------------------- | :--------------------------- | :------------------------------- |
| `/api/v1/sessions/:id`                       | `GET`   | `OWNER, MANAGER, CASHIER, WAITER` | `Permissions.ORDER_READ`     | Yes                              |
| `/api/v1/sessions/:id/revoke-join-code`      | `POST`  | `OWNER, MANAGER, CASHIER, WAITER` | `Permissions.ORDER_CREATE`   | Yes                              |
| `/api/v1/sessions/:id/orders/:orderId/items` | `PATCH` | `OWNER, MANAGER, CASHIER, WAITER` | `Permissions.ORDER_CREATE`   | No (blocked when `LOCKED`)       |
| `/api/v1/sessions/:id/request-bill`          | `POST`  | `OWNER, MANAGER, CASHIER, WAITER` | `Permissions.ORDER_CREATE`   | Yes                              |
| `/api/v1/sessions/:id/reopen`                | `POST`  | `OWNER, MANAGER, CASHIER, WAITER` | `Permissions.ORDER_CREATE`   | No (blocked when `LOCKED`)       |
| `/api/v1/sessions/:id/settle`                | `POST`  | `OWNER, MANAGER, CASHIER`         | `Permissions.BILLING_MANAGE` | Yes                              |
| `/api/v1/sessions/:id/close`                 | `POST`  | `OWNER, MANAGER, CASHIER, WAITER` | `Permissions.ORDER_CREATE`   | Yes                              |

---

## 4. Verification Results

- **`pnpm --filter @autonex/api test`:** **PASS** (`38/38` suites, `300/300` tests passed, including `phase5-sessions-security.spec.ts` and `sessions.service.spec.ts`).
- **`pnpm --filter @autonex/api test:rls`:** **PASS** (`1/1` suite, `9/9` live PostgreSQL RLS tests under `autonex_app`).
- **`pnpm typecheck`:** **PASS** (`16/16` tasks succeeded).
- **`pnpm lint`:** **PASS** (`16/16` tasks succeeded, `0` errors).
- **`pnpm format:check`:** **PASS** (`All matched files use Prettier code style!`).

---

## 5. Remaining Gaps (Next Steps in Phase 5)

Per Phase 5 Step 1 scope control, frontend work was excluded from this step:

- **Phase 5 Step 2:** Replace mock `useFloorData()` on `/dashboard/floor` with live `/sessions` + `/kds/orders` Ready-to-Serve alerts and real-time updates.
- **Phase 5 Step 3:** Implement the Staff Order Edit / Pre-Prep Cancel modal (`modifySessionOrderItems`) and live Customer Running Bill E2E verification.
