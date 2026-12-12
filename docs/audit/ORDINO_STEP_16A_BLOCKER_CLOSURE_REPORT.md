# ORDINO STEP 16A — FINAL BLOCKER CLOSURE REPORT

**Date:** 2026-12-11
**Verdict:** **`READY FOR RESTRICTED PILOT`**

---

## 1. Executive Summary

All launch-blocking risks identified in `ORDINO_STEP_15_PRODUCTION_READINESS_REPORT.md` have been closed and verified against real code paths, unit/failure-injection suites, live PostgreSQL concurrency & RLS integration tests, a disposable PostgreSQL backup restore, and a clean workspace production build:

1. **Discount/Payment Concurrency (`applyAuditedDiscount`):** Serialized via `SELECT id FROM bills WHERE id = $1::uuid FOR UPDATE` inside `runInTenantTx`, with active split-parent and pending-refund guards, verified under concurrent execution in PostgreSQL (`test/step12b-high-security.rls-spec.ts`).
2. **Durable Idempotent Razorpay Refund Recovery:** Correlation `notes` (`refundId`, `idempotencyKey`) sent to Razorpay; Tx 2 DB completion failures after gateway success preserve `PENDING` state with best-effort `gatewayRefundId` persistence; `ReconciliationService.reconcileStaleRefunds()`, `refund.processed` webhook handling, and same-`Idempotency-Key` retries safely finalize `Refund` + `Bill` + `DiningSession` + `Table` + `AuditLog` + `OutboxEvent` ONLY upon explicit gateway confirmation (`status === 'processed'`).
3. **Redis Deployment Boundary Enforcement:** Added `DEPLOYMENT_TOPOLOGY` (`single-instance` | `multi-instance`) and `API_INSTANCE_COUNT`. Multi-instance production aborts startup if Redis is unavailable/disabled and fails closed (`503 ServiceUnavailableException`) in `RedisThrottlerStorage`, `ManagerApprovalService`, and `OrderingService` rather than silently falling back to process-local memory.
4. **Backup Restore Verification:** Restored the Step 15 archive (`ordino_autonex_20261211165224.dump`) into disposable database `autonex_scratch_16a_restore` (`pg_restore` exit `0`), confirming full schema, migration, RLS policy, `FORCE RLS`, partial unique index, and table row parity (`52/53` exact match; `+10` post-backup `refresh_tokens` diff in live `autonex`), then dropped the scratch database cleanly.
5. **Readiness Probe:** Preserved `GET /api/v1/health` liveness (`HTTP 200`) and added `GET /api/v1/health/ready` (`HTTP 503` when PostgreSQL is disconnected or multi-instance production Redis is unavailable).

---

## 2. Exact Code Changes

### Migrations

- **Prisma schema / SQL migrations:** None required (`0` new migrations).

### Application & Configuration Changes

| Workstream                               | File                                                                                                         | Implemented Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :--------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discount concurrency                     | `apps/api/src/modules/billing/billing.service.ts`                                                            | Updated `applyAuditedDiscount` to acquire `SELECT id FROM bills WHERE id = ${billId}::uuid FOR UPDATE` via `tx.$queryRaw` inside `runInTenantTx` before loading the bill; added `activeSplitChild` guard (`parentBillId === bill.id`, non-VOID) and `pendingRefund` guard (`status: PENDING` -> `409 ConflictException`). Preserves `netPaid` floor check against post-lock bill balances.                                                                                                                                                                                                                                                            |
| Gateway refund correlation & polling     | `apps/api/src/modules/payments/razorpay-client.service.ts`                                                   | Exported `GatewayRefundSnapshot` and `GatewayRefundFetchResult`; updated `createRefund` to accept optional `{ refundId, idempotencyKey }` persisted in Razorpay `notes`; added `fetchPaymentRefunds(gatewayPaymentId)` calling `GET /v1/payments/:id/refunds`.                                                                                                                                                                                                                                                                                                                                                                                        |
| Durable refund completion & recovery     | `apps/api/src/modules/payments/payments.service.ts`                                                          | Extracted `completePendingGatewayRefund` & `completePendingGatewayRefundTx` shared by Tx 2 completion, `tryRecoverPendingRefundFromGateway` (same-`Idempotency-Key` `PENDING` retry polling), and `handleRazorpayWebhook` (`refund.processed` & `refund.failed` events resolved via `gatewayRefundId`, `payment_id`, `notes.refundId`, or `notes.idempotencyKey`). Wrapped Tx 2 completion so DB failure after Razorpay success preserves `PENDING` instead of falsely marking `FAILED`, attempts best-effort `gatewayRefundId` save, and rethrows cleanly. Made `finalizeBillRefundTx` `actorUserId` nullable for `WEBHOOK`/`RECONCILER` audit logs. |
| Scheduled & manual refund reconciliation | `apps/api/src/modules/payments/reconciliation.service.ts`                                                    | Added `reconcileStaleRefunds(outletFilterId?)` scanning stale `PENDING` Razorpay refunds (`createdAt <= now - 2m`); calls `fetchPaymentRefunds` and finalizes via `completePendingGatewayRefund` ONLY when gateway returns `ok: true` and `status === 'processed'`, marks `FAILED` when gateway returns `'failed'` or absent past `STALE_TIMEOUT_FAIL_MINUTES` (`15m`), and leaves `PENDING` when gateway is unreachable/pending. Wired into `onModuleInit` interval and `runManualReconcile`.                                                                                                                                                        |
| Env & Redis topology boundary            | `apps/api/src/common/config/env.validation.ts`, `.env.example`                                               | Added `DEPLOYMENT_TOPOLOGY` (`single-instance` \| `multi-instance`, default `single-instance`) and `API_INSTANCE_COUNT` (default `1`). Rejects production startup when `DEPLOYMENT_TOPOLOGY === 'multi-instance'` or `API_INSTANCE_COUNT > 1` if `REDIS_ENABLED=false`, `SKIP_REDIS_CONNECT=true`, or `REDIS_URL` is missing. Documented both vars in `.env.example`.                                                                                                                                                                                                                                                                                 |
| Distributed Redis fail-closed primitives | `apps/api/src/common/queue/redis-health.service.ts`                                                          | Added `isMultiInstanceProduction()`, `OnModuleInit` startup abort when Redis is not `connected` in multi-instance production, and distributed `getLockoutState`, `setLockoutState`, `clearLockoutState`, and `incrementRateCounter` helpers that fail closed with `ServiceUnavailableException` (`503`) in multi-instance production if Redis drops.                                                                                                                                                                                                                                                                                                  |
| Redis rate limiter storage               | `apps/api/src/common/queue/redis-throttler.storage.ts`, `apps/api/src/app.module.ts`                         | Added `RedisThrottlerStorage` implementing `@nestjs/throttler` `ThrottlerStorage` using `redisHealth.incrementRateCounter(...)` (failing closed in multi-instance production; delegating to `ThrottlerStorageService` only in single-instance/dev/test) and wired it into `ThrottlerModule.forRootAsync` in `AppModule`.                                                                                                                                                                                                                                                                                                                              |
| Lockout coordination & counter fix       | `apps/api/src/modules/auth/manager-approval.service.ts`, `apps/api/src/modules/ordering/ordering.service.ts` | Injected `@Optional() RedisHealthService` in both services; wired distributed PIN lockout (`ordino:lock:pin:${outletId}`) and QR join-code lockout (`ordino:lock:join:${session.id}`) failing closed in multi-instance production. Fixed `lockedUntil === 0` counter reset condition in `ManagerApprovalService`.                                                                                                                                                                                                                                                                                                                                     |
| Readiness probe                          | `apps/api/src/modules/health/health.controller.ts`                                                           | Preserved `GET /api/v1/health` liveness (`HTTP 200`); added `@Public() @Get('ready')` (`GET /api/v1/health/ready`) throwing `ServiceUnavailableException` (`HTTP 503`, `status: 'not_ready'`) when PostgreSQL fails `SELECT 1` or multi-instance production Redis is not `connected`.                                                                                                                                                                                                                                                                                                                                                                 |

---

## 3. Verification & Test Evidence

### Automated Suites

- **Step 16A Focused Unit & Failure-Injection Suite (`apps/api/test/step16a-blocker-closure.spec.ts`):**
  - Command: `pnpm --filter @autonex/api test`
  - Coverage:
    - `applyAuditedDiscount`: `$queryRaw ... FOR UPDATE` row lock before bill read, split-parent active-child rejection, pending-refund rejection.
    - Razorpay refund failure injection: post-gateway Tx 2 failure preserves `PENDING` with `gatewayRefundId`; offline gateway returns `{ ok: false }` -> remains `PENDING` with `refundedPaise = 0`; `ReconciliationService.reconcileStaleRefunds()` with gateway `'processed'` finalizes `Refund`, `Bill`, `AuditLog`, `OutboxEvent` idempotently; same-`Idempotency-Key` retry self-heals without duplicate gateway refund; timed-out/failed gateway marks `FAILED` without altering `refundedPaise`.
    - Multi-instance Redis boundary: `validateEnv` startup rejection when Redis disabled/unset, `RedisHealthService.onModuleInit` abort, `RedisThrottlerStorage` & `ManagerApprovalService` `503` fail-closed behavior, single-instance PIN lockout `lockedUntil === 0` regression.
    - Health probes: `/health` returns `200` even when DB is down; `/health/ready` returns `503` when DB or multi-instance Redis is down.
  - Result: **`9 passed, 9 total`** in `step16a-blocker-closure.spec.ts`.
- **Full API Jest Suite (`pnpm --filter @autonex/api test`):**
  - Result: **`34 passed, 34 total` test suites; `254 passed, 254 total` tests** (0 skipped, 0 failed).
- **Live PostgreSQL RLS & Concurrency Suite (`pnpm --filter @autonex/api test:rls`):**
  - Includes new live PostgreSQL concurrency test in `apps/api/test/step12b-high-security.rls-spec.ts` (`Step 16A: serializes concurrent applyAuditedDiscount and recordManualPayment via FOR UPDATE lock without invalid balance`).
  - Result: **`5 passed, 5 total` test suites; `25 passed, 25 total` tests** (0 skipped, 0 failed).

### Static Analysis, Formatting & Production Build

- **Prettier:** Formatted all 13 modified/created API & test files (`exit 0`).
- **API Typecheck (`pnpm --filter @autonex/api typecheck`):** `exit 0`.
- **API ESLint (`pnpm --filter @autonex/api lint`):** `exit 0` (`0 errors, 178 warnings` — pre-existing `@typescript-eslint/no-explicit-any` warnings across older modules/specs).
- **Web Typecheck (`pnpm --filter @autonex/web typecheck`):** `exit 0`.
- **Web ESLint (`pnpm --filter @autonex/web lint`):** `exit 0` (`0 errors, 12 warnings`).
- **Clean Workspace Production Build (`pnpm build`, run after cleanly stopping dev servers):**
  - Result: **`9 successful, 9 total`** (`@autonex/types`, `@autonex/database`, `@autonex/validation`, `@autonex/auth`, `@autonex/ui`, `@autonex/permissions`, `@autonex/shared`, `@autonex/api`, `@autonex/web` static & server routes compiled cleanly, `exit 0`).

### Backup Restore Parity Verification (Step 15 Archive)

- **Archive Tested:** `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\step15_backups\ordino_autonex_20261211165224.dump`
  - Size: `1,016,176` bytes
  - SHA-256: `46343949cb2b349ef3975890ba69d1712b6be3e58f8ae6e490a81a7b2fe652c7`
  - `pg_restore --list` entries: `623`
- **Restore Execution (`autonex_scratch_16a_restore`):** `pg_restore --no-owner --no-privileges --exit-on-error` exited `0` (zero errors).
- **Catalog & Data Parity (`autonex` vs `autonex_scratch_16a_restore`):**
  - `public` tables: `53` vs `53`
  - `_prisma_migrations`: `37` rows (`34` applied) vs `37` rows (`34` applied)
  - RLS policies (`pg_policies`): `47` vs `47`
  - RLS enabled / `FORCE ROW LEVEL SECURITY` tables: `46` / `46` vs `46` / `46`
  - `uq_active_bill_per_session` partial unique index: exact predicate match (`WHERE ((status <> 'VOID'::"BillStatus") AND (parent_bill_id IS NULL))`)
  - Table row counts: `52/53` tables exact match (`refresh_tokens`: `1192` in live `autonex` vs `1182` in pre-Step-15 snapshot due to post-backup dev auth logins).
- **Cleanup:** `autonex_scratch_16a_restore` dropped cleanly; live `autonex` untouched.

### Live Restarted Dev Servers Verification

- API (`http://localhost:4000/api/v1/health`): `{ status: "ok" }`
- Readiness (`http://localhost:4000/api/v1/health/ready`): `{ status: "ready", dependencies: { database: "connected", redis: "disconnected" } }`
- Web (`http://localhost:3000/login`): `HTTP 200`

---

## 4. Remaining Deferred Risk Classification

| Risk / Observation                                                                         | Classification                                                            | Rationale & Operational Guidance                                                                                                                                    |
| :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Discount/payment concurrency (`applyAuditedDiscount` unlocked read)                        | **Closed in Step 16A** _(was Must fix before pilot)_                      | Serialized via `FOR UPDATE` + split-parent / pending-refund checks; proven under live PostgreSQL concurrency.                                                       |
| Post-Razorpay-refund DB failure recovery (`Refund` stuck in `PENDING`)                     | **Closed in Step 16A** _(was Must fix before pilot)_                      | Gateway correlation `notes`, `PENDING` preservation, `ReconciliationService.reconcileStaleRefunds()`, webhook & same-key retry self-healing verified.               |
| Multi-instance Redis deployment boundary (`DEPLOYMENT_TOPOLOGY`)                           | **Closed in Step 16A** _(was Must fix before pilot)_                      | Multi-instance production aborts startup without Redis and fails closed (`503`) at runtime.                                                                         |
| Backup restore parity & `/health/ready` readiness probe                                    | **Closed in Step 16A** _(was Must fix before pilot)_                      | Live scratch restore passed (`0` errors) and `/api/v1/health/ready` returns `503` when DB or required Redis is unavailable.                                         |
| Process-local rate limit & lockout fallback in single-instance mode                        | **Acceptable for restricted single-instance pilot**                       | Supported only when `DEPLOYMENT_TOPOLOGY=single-instance` and `API_INSTANCE_COUNT=1`; deploy behind single API instance until Redis HA is provisioned.              |
| Razorpay SaaS subscription billing (`503` while merchant KYC pending)                      | **Acceptable for restricted single-instance pilot**                       | Staff/admin onboarding can use verified Admin-assisted invoicing fallback until Razorpay subscription KYC approval completes; guest/POS billing remains unaffected. |
| `V-12A-02`: `TRANSFER_TABLE` offline replay returns `409 CONFLICT` without auto-merge      | **Acceptable for restricted single-instance pilot** _(UX polish Post-V1)_ | Preserves financial/table consistency safely (`409` instead of corrupting active table assignment); retry UI polish deferred to Post-V1.                            |
| Split-bill item-level `roundOffEnabled: true` & Split Bills beyond V1 core                 | **Acceptable for restricted single-instance pilot** _(Post-V1)_           | Item-level rounding nuance sits in out-of-V1 split-bill scope; parent/child bill invariants and equal/item split parity pass live E2E & RLS tests.                  |
| `F-17`: Access/refresh tokens in `localStorage` & nonced CSP (`HttpOnly` cookie migration) | **Post-V1**                                                               | Mitigated in V1 by zero `dangerouslySetInnerHTML`/`eval` sinks and short-lived access JWTs; full cookie-based auth & strict nonce CSP scheduled Post-V1.            |

---

## 5. Pilot Launch Verdict & Conditions

**Verdict: `READY FOR RESTRICTED PILOT`**

Deployment conditions for restricted pilot:

1. Run with `DEPLOYMENT_TOPOLOGY=single-instance` and `API_INSTANCE_COUNT=1` (until managed Redis is connected, after which `multi-instance` + `REDIS_ENABLED=true` is enforced automatically).
2. Configure live Razorpay POS credentials with `RAZORPAY_MOCK_MODE=false` and `RAZORPAY_WEBHOOK_SECRET` set.
3. Point container/load-balancer readiness probe to `GET /api/v1/health/ready` (keeping liveness on `GET /api/v1/health`).
4. Use the Admin-assisted invoicing workflow for SaaS plan onboarding while Razorpay SaaS subscription KYC completes.
