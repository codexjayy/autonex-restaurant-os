# Phase 5 — Next Step Roadmap Audit Report

**Date:** 2026-11-29  
**Project:** AutoNex Restaurant OS (ORDINO)  
**Scope:** Read-only audit of **Phase 5: Dining Session + Multi-Order (Days 45–63)** against `prd.md`, `plan.md`, `architecture.md`, `PHASE_4_COMPLETION_AUDIT_REPORT.md`, and actual repository code.

---

## 1. Phase 5 Roadmap Requirements Checklist (`plan.md` & `prd.md`)

| Phase 5 Requirement (`plan.md` Days 45–63)                                                                                       | Status                                | Actual Codebase Evidence                                                                                                                                                                                                           |
| :------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table_sessions` / `dining_sessions` (`ACTIVE`, `BILL_REQUESTED`, `CLOSED`) + `UNIQUE (tenant_id, table_id) WHERE != 'CLOSED'`   | **Complete**                          | `prisma/migrations/20261111000200_phase3_ordering_and_sessions/migration.sql` (`uq_active_session_per_table`), `prisma/schema.prisma`                                                                                              |
| `sessions` backend: auto-open session on first order, link subsequent QR scans, `ADD-ON` round tagging, Table PIN/Waiter-Approve | **Complete**                          | `OrderingService`, `SessionsService` (`runInTenantTx` across all methods), `PublicOrderingController`, `PublicSessionsController`                                                                                                  |
| Pre-prep cancellation/edit lock once KOT hits `PREPARING` (unless Cashier/Owner override)                                        | **Complete (Backend) / Missing (UI)** | `SessionsService.modifyOrderItems` (`PATCH /api/v1/sessions/:id/orders/:orderId/items`); `modifySessionOrderItems` in `api-client.ts` has **0 UI callers**                                                                         |
| Customer Live Running Bill view (all rounds combined + "Order More" + Request Bill)                                              | **Complete**                          | `apps/web/src/app/t/[token]/page.tsx` (`ordersOpen` modal, `sessionState`, `customerBill`, `Request Bill`, `Order More`)                                                                                                           |
| Waiter / Counter Live Table Floor View (`Available`, `Occupied`, `Bill Requested` badges + Ready-to-Serve alerts)                | **Missing / Mock-Only**               | `apps/web/src/app/dashboard/floor/page.tsx` uses `useFloorData()` (`apps/web/src/features/floor/hooks/use-floor-data.ts`) with hardcoded mock tables (`tbl_t1`, `Rahul S.`, `Pooja V.`) and passes mock IDs to `/dashboard/waiter` |
| `SessionsController` `@RequirePermissions(...)` hardening                                                                        | **Gap Found**                         | `apps/api/src/modules/sessions/sessions.controller.ts` uses `@Roles(...)` and `@AllowDuringLockOrSettlement()`, **but lacks `@RequirePermissions(...)`** on all 7 endpoints                                                        |

---

## 2. Detailed Audit by Area

1. **Dining Session Lifecycle:**
   - **Backend (`SessionsService`, `OrderingService`, `PublicSessionsController`):** Auto-opens one active `DiningSession` per `(tenant_id, table_id)` enforced by PostgreSQL partial unique index `uq_active_session_per_table` (`WHERE "status" <> 'CLOSED'`). Supports `joinCode` rotation/revocation, guest approval/revocation (`requireWaiterApproval`, `tablePinEnabled`), session recovery via `X-Guest-Token`, `request-bill` (`BILL_REQUESTED`), `reopen` (`ACTIVE` + voids unpaid bill), `settle`, and `close` (`CLOSED`).
   - **Gap:** `SessionsController` lacks `@RequirePermissions(...)` decorators on its 7 routes (`GET :id`, `POST :id/revoke-join-code`, `PATCH :id/orders/:orderId/items`, `POST :id/request-bill`, `POST :id/reopen`, `POST :id/settle`, `POST :id/close`).
2. **Multi-Order Support:**
   - Multiple orders and multiple guests share one `DiningSession`; Round 2+ orders are tagged `isAddOn: true` (`ADD-ON`) and protected by `Idempotency-Key` (`UNIQUE (tenant_id, idempotency_key)`).
3. **Running Bill (`/t/[token]`):**
   - Customer QR page (`apps/web/src/app/t/[token]/page.tsx`) polls `GET /public/qr/:token/session` and `GET /public/qr/:token/bill`, displays itemized rounds, server-verified totals/taxes, `"Order More"`, and `"Request Bill"` (`POST /public/qr/:token/request-bill`).
   - **Enhancement/Gap:** Verify real-time Ready-to-Serve / bill-locked UX and ensure `409`/bill-requested state cleanly disables new cart submissions.
4. **Order Edit / Pre-Prep Cancel Workflow:**
   - **Backend Complete:** `SessionsService.modifyOrderItems` (`PATCH /sessions/:id/orders/:orderId/items`) enforces pre-prep locks (`READY`, `SERVED`, `CANCELLED` blocked; `PREPARING` requires manager/owner/cashier override reason `>= 3` chars), cancels whole order if all lines reach `0`, emits `OrderEvent` + `OutboxEvent` + `AuditLog` inside `runInTenantTx`.
   - **Frontend Missing:** `modifySessionOrderItems` exists in `apps/web/src/lib/api-client.ts` (line 1335) but **no UI screen or modal** calls it. Neither `/dashboard/waiter` nor `/dashboard/floor` exposes a Staff Order Edit / Pre-Prep Cancel modal.
5. **Floor Dashboard (`/dashboard/floor`):**
   - **Mock-Only:** `apps/web/src/features/floor/hooks/use-floor-data.ts` holds hardcoded mock tables (`T-01`, `T-02`, `T-03`, `AC-01`, `AC-02`, `ROOF-01`) with fake waiter names (`Rahul S.`, `Pooja V.`).
   - Clicking a table navigates to `/dashboard/waiter?tableId=tbl_t1` (a mock ID that does not match real DB table UUIDs).
   - No live `GET /api/v1/sessions` or `GET /api/v1/kds/orders` Ready-to-Serve alert integration, no real `request-bill` / `reopen` / `close` wiring, and no Socket.IO/SSE `floor.event` / `kds.event` live updates.
6. **Security & Architecture:**
   - `SessionsService` uses `this.prisma.runInTenantTx(..., ctx.tenantId)` and `ctx.userId` for staff `AuditLog` entries consistently.
   - Main security gap is missing `@RequirePermissions(...)` on `SessionsController` (e.g., `Permissions.ORDER_READ`, `Permissions.SESSION_MANAGE`, `Permissions.ORDER_CREATE`, `Permissions.BILLING_MANAGE`).

---

## 3. Testing Evidence Available & Gaps

- **Available:** `apps/api/test/sessions.service.spec.ts`, `apps/api/test/table-operations.spec.ts`, `apps/api/test/rls-integration.rls-spec.ts` (covers `dining_sessions`, `session_guests`, `orders`, `order_items`), and Phase 3/4 E2E scripts.
- **Gaps:**
  - No permission-guard unit test suite (`phase5-sessions-security.spec.ts`) for `SessionsController` `@RequirePermissions(...)` enforcement.
  - No live browser E2E for `/dashboard/floor` live session statuses (`Available`, `Occupied`, `Bill Requested`), Ready-to-Serve alerts, or Staff Pre-Prep Order Edit/Cancel modal (`PATCH /sessions/:id/orders/:orderId/items`), nor concurrent first-order race test against `uq_active_session_per_table`.

---

## 4. Recommended Phase 5 Implementation Sequence

1. **Step 1 — Sessions Backend Security Hardening & Race Verification:**
   - Add `@RequirePermissions(...)` to all 7 endpoints in `SessionsController` (`ORDER_READ`, `SESSION_MANAGE`, `ORDER_CREATE`, `BILLING_MANAGE`), verify `ModifyOrderItemsDto` / `SettleSessionDto` / `CloseSessionDto` validation, add `phase5-sessions-security.spec.ts`, and verify concurrent first-order race handling (`uq_active_session_per_table`) + `runInTenantTx` / RLS.
2. **Step 2 — Live Table Floor View (`/dashboard/floor`) & Ready-to-Serve Alerts:**
   - Replace mock `useFloorData()` in `apps/web/src/app/dashboard/floor/page.tsx` and `use-floor-data.ts` with live `GET /api/v1/sessions`, `GET /api/v1/kds/orders` (Ready-to-Serve alerts), `request-bill` / `reopen` / `close` actions, `DashboardShell` `onOutletChanged` support, and real-time `floor.event` / `kds.event` Socket.IO + polling sync. Ensure table handoff passes real DB `tableId` to `/dashboard/waiter?tableId=<uuid>`.
3. **Step 3 — Staff Order Edit / Pre-Prep Cancel Modal & Customer Running Bill Verification:**
   - Build and wire the Staff Order Edit / Pre-Prep Cancel modal (using `modifySessionOrderItems`) into `/dashboard/waiter` and `/dashboard/floor` for active session orders (`NEW` / `ACKNOWLEDGED` pre-prep edits, plus `PREPARING` override reason for authorized roles).
   - Verify Customer Running Bill & `"Order More"` / `"Request Bill"` flow on `/t/[token]` end-to-end with Playwright Edge E2E (including multi-guest shared session & pre-prep cancel reflected on KDS).

---

## 5. Exact Next Implementation Step

> **Phase 5 — Step 1: Sessions Backend Security Hardening & Concurrency Verification**

### Recommended Antigravity Prompt for Phase 5 Step 1

```text
Implement Phase 5 — Step 1: Sessions Backend Security Hardening & Concurrency Verification for AutoNex Restaurant OS (ORDINO), following `docs/audit/PHASE_5_NEXT_STEP_AUDIT_REPORT.md`.

1. Inspect `apps/api/src/modules/sessions/sessions.controller.ts`, `sessions.service.ts`, `dto/session-lifecycle.dto.ts`, `public-sessions.controller.ts`, and `packages/permissions/src/index.ts`.
2. Add `@RequirePermissions(...)` to every `SessionsController` endpoint aligned with the existing `@autonex/permissions` role matrix, without weakening `TenantStatusGuard` or `@AllowDuringLockOrSettlement()`.
3. Verify DTO validation, `runInTenantTx` scoping, `AuditLog` actor identity, and concurrent first-order session-open race handling (`uq_active_session_per_table`).
4. Add unit/security tests in `apps/api/test/phase5-sessions-security.spec.ts` and run `pnpm --filter @autonex/api test`, `pnpm --filter @autonex/api test:rls`, `pnpm typecheck`, `pnpm lint`, and `pnpm format:check`.
5. Do not implement `/dashboard/floor` or Staff Order Edit UI in this step.
```
