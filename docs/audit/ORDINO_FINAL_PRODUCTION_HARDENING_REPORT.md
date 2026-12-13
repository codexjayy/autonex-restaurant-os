# ORDINO — Final Production Hardening & Readiness Report

**Date:** 2026-12-13  
**Final Verdict:** **READY WITH CONDITIONS**

---

## 1. Original Step 15 Findings Summary

`docs/audit/ORDINO_STEP_15_PRODUCTION_READINESS_REPORT.md` identified 9 production-readiness areas, with the following code-level and external conditions:

1. Discount/payment concurrency (`applyAuditedDiscount` unlocked `paidPaise` pre-read).
2. Post-gateway Razorpay refund DB failure recovery (missing background reconciler for `PENDING` refunds).
3. Split-bill item-level `roundOffEnabled: true` hardcoded discrepancy in `split-bill.service.ts:429`.
4. Redis deployment boundary (`DEPLOYMENT_TOPOLOGY` / multi-instance fail-closed vs. single-instance pilot + managed Redis TLS).
5. Readiness probe returning HTTP `200` when PostgreSQL was disconnected (`GET /api/v1/health`).
6. Full restore + RLS test execution against the Step 15 backup archive (`ordino_autonex_20261211165224.dump`).
7. Offline `TRANSFER_TABLE` retry conflict handling (`V-12A-02`).
8. Deferred `F-17` (`localStorage` token storage, JSON refresh token, nonced CSP).
9. External cloud/account provisioning: production secrets, managed Redis (`rediss://`), S3/R2 bucket credentials, live Razorpay POS keys, and Razorpay SaaS subscription KYC approval.

---

## 2. Findings Already Resolved Before This Task (Step 16A)

Verified intact from `docs/audit/ORDINO_STEP_16A_BLOCKER_CLOSURE_REPORT.md`:

- **Discount/Payment Concurrency (`applyAuditedDiscount`):** Serialized via `SELECT id FROM bills WHERE id = $1::uuid FOR UPDATE` inside `runInTenantTx`, with active split-child and pending-refund guards, verified under live PostgreSQL concurrency (`test/step12b-high-security.rls-spec.ts`).
- **Durable Idempotent Razorpay Refund Reconciliation:** `RazorpayClientService` attaches `{ refundId, idempotencyKey }` correlation `notes` and exposes `fetchPaymentRefunds()`; `PaymentsService` preserves `PENDING` state on post-gateway DB failures; `ReconciliationService.reconcileStaleRefunds()` polls and finalizes ONLY on explicit `status === 'processed'` gateway confirmation; webhook signature + replay protection verified.
- **Multi-Instance Redis Boundary:** `DEPLOYMENT_TOPOLOGY` (`single-instance` | `multi-instance`) and `API_INSTANCE_COUNT` enforced in `env.validation.ts`, `RedisHealthService.onModuleInit`, `RedisThrottlerStorage`, `ManagerApprovalService`, and `OrderingService` (`503` fail-closed in multi-instance production).
- **Liveness vs. Readiness Probe:** `GET /api/v1/health` (liveness, `200`) separated from `GET /api/v1/health/ready` (`503` when PostgreSQL is disconnected or multi-instance production Redis is unavailable).

---

## 3. Findings Fixed During This Task

1. **Split-Bill Round-Off Consistency (`split-bill.service.ts`):**
   - Replaced hardcoded `roundOffEnabled: true` in `SplitBillService.itemSplitBill` with `foundBill.outlet?.roundOffEnabled ?? foundBill.roundOffPaise !== 0` (matching `BillingService`).
   - Added exact paisa reconciliation across child shares so `SUM(child.totalPaise) === parent.totalPaise` always holds without overcharging or undercharging.
2. **Managed Redis TLS & Auto-Reconnect (`redis-health.service.ts`):**
   - Added explicit TLS configuration (`tls: { rejectUnauthorized }`) whenever `REDIS_URL` uses `rediss://` or `REDIS_TLS=true`.
   - Added bounded reconnect backoff (`250ms`–`3000ms`, up to 10 attempts) in multi-instance production and reset error logging on `'ready'`.
3. **Offline `TRANSFER_TABLE` Idempotent Retry & Authoritative Conflict Protection (`V-12A-02` in `offline-sync.service.ts`):**
   - Confirmed prior `TABLE_TRANSFERRED` audit logs allow network retries of an already-completed transfer to return `status: 'SUCCESS'` with `idempotentReplay: true` without re-executing the transfer.
   - Mismatched `fromTableId` without a matching prior transfer OR sessions that moved to another table on the server continue returning `status: 'CONFLICT'` without overwriting newer server state.
4. **Full Backup Restore + Live RLS Verification on Restored Database:**
   - Restored the exact Step 15 archive into disposable scratch DB `autonex_scratch_final_restore`, verified 100% catalog/RLS/index parity, executed all **`5/5` PostgreSQL RLS suites (`25/25` tests)** directly against the restored DB, and dropped the scratch DB cleanly.

---

## 4. Findings Still Open

- **Code-Level Deferred (Post-V1):**
  - **`F-17` (`localStorage` token storage / JSON `refreshToken` / nonced CSP):** Migrating to `HttpOnly`-only cookies and strict per-request nonce CSP requires coordinated changes across Next.js SSR middleware, Socket.IO `/kds` handshake auth, and SSE `/events/stream` auth. Mitigated in V1 by zero `dangerouslySetInnerHTML`/`eval` sinks, `HSTS`/`nosniff`/`SAMEORIGIN` headers, short-lived access JWTs, and live `passwordChangedAt` revocation. Scheduled for Post-V1.
- **External Cloud / Merchant Provisioning Blockers (Cannot Be Completed in Code):**
  - Provisioning production PostgreSQL (`autonex_app` `NOSUPERUSER NOBYPASSRLS`), managed TLS Redis (`rediss://`), S3/R2 storage credentials, production secrets, live Razorpay POS keys, and Razorpay SaaS recurring subscription KYC approval.

---

## 5. Exact Source Files Changed

| File                                                 | Change Summary                                                                                                                                                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/modules/billing/split-bill.service.ts` | Replaced hardcoded `roundOffEnabled: true` with `foundBill.outlet?.roundOffEnabled ?? foundBill.roundOffPaise !== 0` and added exact-paisa child-to-parent total reconciliation.                                                       |
| `apps/api/src/common/queue/redis-health.service.ts`  | Added `rediss://` / `REDIS_TLS` TLS options, `REDIS_TLS_REJECT_UNAUTHORIZED` handling, `'ready'` recovery logging, and bounded multi-instance reconnect strategy.                                                                      |
| `apps/api/src/modules/sync/offline-sync.service.ts`  | Added audit-verified idempotent replay for `TRANSFER_TABLE` retries while strictly preserving `CONFLICT` rejection for mismatched or newer-server-state transfers.                                                                     |
| `apps/api/test/final-production-hardening.spec.ts`   | Added unit/regression tests covering item-split rounding parity, `TRANSFER_TABLE` idempotent replay vs. authoritative conflict, `RedisHealthService` disabled fallback, and `HealthController` liveness (`200`) vs. readiness (`503`). |

---

## 6. Database Migrations Created

- **None (`0` new migrations).** Existing `34` forward-only Prisma migrations remain up to date and fully reproducible.

---

## 7. Required Production Environment Variables

All placeholders are documented in `.env.example` (no real secrets printed):

- **Core & DB:** `NODE_ENV=production`, `DATABASE_URL` (`autonex_app`, `NOSUPERUSER NOBYPASSRLS`), `DATABASE_ADMIN_URL`, `DATABASE_MIGRATION_URL`, `APP_URL`, `CORS_ORIGIN` (explicit origin list, no `*`).
- **Secrets (distinct, >=32 chars / 64 hex):** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`, `SUPER_ADMIN_SETUP_TOKEN`.
- **Redis & Topology:** `DEPLOYMENT_TOPOLOGY` (`single-instance` | `multi-instance`), `API_INSTANCE_COUNT`, `REDIS_ENABLED`, `REDIS_URL` (`rediss://...` for managed TLS), `REDIS_TLS` (`true`), `REDIS_TLS_REJECT_UNAUTHORIZED` (`true`).
- **Razorpay:** `RAZORPAY_MOCK_MODE=false`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
- **S3 Storage:** `S3_STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL`.

---

## 8. Redis Configuration & Test Results

- **TLS Support:** Verified in both `QueueModule` (`rediss://` -> `tls: {}`) and `RedisHealthService` (`rediss://` / `REDIS_TLS=true` -> `tls: { rejectUnauthorized }`).
- **Redis Unavailable (Dev / Single-Instance Pilot):** Verified graceful degradation (`status: 'disabled'` / `'disconnected'`), `OnboardingJobsService` non-blocking skip, PostgreSQL Outbox relay unaffected, and `/api/v1/health/ready` returning `200` when `DEPLOYMENT_TOPOLOGY=single-instance`.
- **Multi-Instance Fail-Closed:** Verified in `step16a-blocker-closure.spec.ts` — startup aborts if Redis is unavailable/disabled, and `RedisThrottlerStorage` / `ManagerApprovalService` / `HealthController.readiness` fail closed with `HTTP 503`.
- **Worker / Deployment Note:** BullMQ worker (`OnboardingJobsProcessor`) runs in-process when `REDIS_ENABLED=true`. Multi-instance horizontal scaling requires managed TLS Redis (`DEPLOYMENT_TOPOLOGY=multi-instance`); multi-instance runtime has been verified via fail-closed unit/integration tests, not live multi-node cloud load testing.

---

## 9. Razorpay Verification Results

- `RAZORPAY_MOCK_MODE` forcibly rejected/disabled in production (`env.validation.ts` + `RazorpayClientService` constructor).
- Webhook HMAC-SHA256 verification and `webhook_events` replay deduplication verified (`payments.service.spec.ts`, `step12a-critical-security.spec.ts`, `subscription-payment-provider.spec.ts`).
- Refund reconciliation (`ReconciliationService.reconcileStaleRefunds`) verified under failure injection (`step16a-blocker-closure.spec.ts`).
- **External Blocker:** Self-serve recurring SaaS subscriptions remain gated (`503`) pending Razorpay merchant KYC; Admin-assisted invoicing remains the verified pilot fallback.

---

## 10. S3 Configuration & Test Results

- Audited `apps/api/src/modules/menus/media.service.ts` and `env.validation.ts`:
  - `S3_STORAGE_DRIVER=s3` requires `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` at startup (`env.validation.ts`).
  - Strict validation of MIME type (`image/jpeg`, `image/png`, `image/webp`), decoded Sharp header verification, 5 MB upload ceiling, EXIF auto-orientation, WebP conversion, and tenant-scoped key prefix (`tenants/${tenantId}/menu/${uuid}.webp`).
  - Upload executes before DB reference persistence, preventing broken DB image references on upload failure.
- **External Condition:** Live S3/R2 bucket upload/download test requires production S3 credentials not provisioned in local dev.

---

## 11. Backup SHA-256 & Full Restore Verification Evidence

- **Archive:** `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\step15_backups\ordino_autonex_20261211165224.dump`
- **File Size:** `1,016,176` bytes
- **SHA-256:** `46343949CB2B349EF3975890BA69D1712B6BE3E58F8AE6E490A81A7B2FE652C7`
- **Restore Execution (`autonex_scratch_final_restore`):** `pg_restore --no-owner --no-privileges --exit-on-error` exited **`0`** (zero errors).
- **Catalog & Policy Parity (`autonex` vs. `autonex_scratch_final_restore`):**
  - Base Tables: `53` vs `53`
  - Enums: `45` vs `45`
  - RLS Policies: `47` vs `47`
  - `FORCE ROW LEVEL SECURITY` Tables: `46` vs `46`
  - Applied Prisma Migrations: `34` vs `34`
  - `uq_active_bill_per_session` partial unique index: exact predicate match (`WHERE ((status <> 'VOID'::"BillStatus") AND (parent_bill_id IS NULL))`)
- **RLS & Tenant Isolation Suite Against Restored Database:** **`5/5` suites, `25/25` tests PASSED** (`exitCode: 0`).
- **Cleanup:** `autonex_scratch_final_restore` dropped cleanly; live development `autonex` untouched.

---

## 12. Database Readiness Test Results

- `GET /api/v1/health` (Liveness): Returns `HTTP 200` (`status: 'ok'`) with safe dependency states (`database`, `redis`), never exposing credentials or connection strings.
- `GET /api/v1/health/ready` (Readiness): Verified returning `HTTP 503 ServiceUnavailableException` (`status: 'not_ready'`) when PostgreSQL fails `SELECT 1` or multi-instance production Redis is unavailable (`final-production-hardening.spec.ts` + `step16a-blocker-closure.spec.ts`).

---

## 13. Financial Concurrency & Refund Test Results

- `test/billing.service.spec.ts`, `test/payments.service.spec.ts`, `test/split-billing.spec.ts`, `test/step12b-high-security.spec.ts`, `test/step16a-blocker-closure.spec.ts`, `test/final-production-hardening.spec.ts`: **ALL PASS**.
- Live PostgreSQL concurrency & split-bill constraint suites (`test/split-bill-constraint.rls-spec.ts`, `test/step12b-high-security.rls-spec.ts`): **ALL PASS**.

---

## 14. Security Test Results

- `test/step12a-critical-security.spec.ts`, `test/step12b-high-security.spec.ts`, `test/step12c-security-hardening.spec.ts`, `test/phase2-security.spec.ts`, `test/phase3-security.spec.ts`, `test/phase5-sessions-security.spec.ts`, `test/tenant-isolation.spec.ts`: **ALL PASS**.
- PostgreSQL RLS suites (`test:rls`): **`5/5` suites, `25/25` tests PASS** (verified against both live dev DB and freshly restored Step 15 backup).

---

## 15. Build & Test Summary

| Check                                                          | Result                                        |
| -------------------------------------------------------------- | --------------------------------------------- |
| Full API Jest Suite (`35` suites)                              | **PASS** (`35/35` suites, `259/259` tests)    |
| PostgreSQL RLS Suite (against restored Step 15 backup)         | **PASS** (`5/5` suites, `25/25` tests)        |
| API TypeScript Check (`pnpm --filter @autonex/api typecheck`)  | **PASS** (`0` errors)                         |
| Web TypeScript Check (`pnpm --filter @autonex/web typecheck`)  | **PASS** (`0` errors)                         |
| Clean API Production Build (`nest build`, dev servers stopped) | **PASS** (`0` errors)                         |
| Clean Web Production Build (`next build`, dev servers stopped) | **PASS** (`0` errors, `26/26` pages compiled) |

---

## 16. Remaining Production Risks

1. **`F-17` (Post-V1):** Browser `localStorage` token storage and non-nonced CSP remain accepted V1 risks (mitigated by zero `dangerouslySetInnerHTML`/`eval` sinks and live session revocation); migrate to `HttpOnly` cookie-only auth + nonce CSP post-V1.
2. **Single-Instance Pilot Scope:** Until managed TLS Redis is provisioned and `DEPLOYMENT_TOPOLOGY=multi-instance` is enabled, run strictly 1 API replica (`API_INSTANCE_COUNT=1`).
3. **Self-Serve SaaS Billing:** Remains on Admin-assisted invoicing until Razorpay merchant KYC is approved.

---

## 17. Manual Cloud / Account Configuration Still Required

1. Provision managed PostgreSQL (`pgcrypto` enabled, separate `autonex_app` `NOSUPERUSER NOBYPASSRLS` and `autonex_admin` roles) and run `pnpm db:deploy`.
2. Provision managed TLS Redis (`rediss://...`) if scaling beyond 1 API instance (`DEPLOYMENT_TOPOLOGY=multi-instance`).
3. Provision S3 / Cloudflare R2 bucket and inject `S3_STORAGE_DRIVER=s3` credentials + `CDN_BASE_URL`.
4. Generate and inject high-entropy production secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`, `SUPER_ADMIN_SETUP_TOKEN`) and explicit `CORS_ORIGIN`.
5. Inject live Razorpay POS keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_MOCK_MODE=false`) and complete Razorpay merchant KYC for recurring SaaS subscriptions.
6. Point load-balancer/container readiness probes to `GET /api/v1/health/ready` and liveness probes to `GET /api/v1/health`.

---

## 18. Final Production-Readiness Verdict

**Verdict: `READY WITH CONDITIONS`**

All code-level financial concurrency, split-bill rounding, Razorpay refund reconciliation, Redis TLS/topology boundary, offline `TRANSFER_TABLE` idempotency, database readiness probe, backup restore + RLS parity, and clean production build requirements are complete and verified by passing tests (`35/35` API Jest suites, `5/5` RLS suites on restored backup, `0` typecheck/build errors). Go-live is conditioned strictly on completing the external cloud infrastructure, secret provisioning, and Razorpay KYC steps listed in Section 17.
