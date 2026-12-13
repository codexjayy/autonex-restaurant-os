# ORDINO — Final Pre-Deployment Readiness & Staging Validation Report

- **Date:** 2026-12-13
- **Application:** Ordino Restaurant OS (AutoNex Technologies) — Frozen V1 Scope
- **Environment Audited:** Local Development Workspace (`d:\AutoNex Restaurant OS`), PostgreSQL 18 (`autonex`), Temporary Scratch Databases (`autonex_scratch_predeploy_fresh`, `autonex_scratch_predeploy_restore` — dropped after verification)
- **Strict Constraints Respected:** Zero production deployments, zero production data modifications, zero `git commit`/`git push` actions, zero `.env` secrets exposed, zero security/RLS weakening.

---

## 1. Overall Readiness Verdict

### **VERDICT: `READY FOR PRODUCTION WITH CONDITIONS`**

_(Staging note: **READY FOR STAGING** as soon as staging environment variables and managed PostgreSQL are provisioned — zero application-code blockers remain.)_

**Summary Justification:**

- **Application Code, Database, Security, Financial Controls, Real-Time Sync, SaaS Static UPI Subscriptions, Performance, and Production Builds:** **100% PASS** with fresh, independently verified evidence across `36/36` API Jest suites (`269/269` tests), `5/5` live PostgreSQL RLS integration suites (`25/25` tests), `4/4` Web unit test files (`28/28` tests), `6/6` full Playwright E2E acceptance tests, `35/35` fresh-database Prisma migrations, `100%` `pg_dump` / `pg_restore` parity, and clean `nest build` + `next build` (`0` errors).
- **Why `WITH CONDITIONS` (External Infrastructure & Merchant Prerequisites Only):**
  1. Production secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`, `SUPER_ADMIN_SETUP_TOKEN`, strong `SUPER_ADMIN_PASSWORD`, explicit `CORS_ORIGIN`, `NODE_ENV=production`) must be provisioned in the cloud secret manager — current local `.env` contains development-only placeholders.
  2. Managed PostgreSQL (`autonex_app` non-superuser `NOBYPASSRLS` + `autonex_admin` migration/admin role) with `?sslmode=require` must be provisioned.
  3. Cloud S3 / Cloudflare R2 credentials (`S3_STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL`) must be provisioned for durable container-safe media & UPI proof uploads (S3 implementation is code-complete and unit-tested, but live cloud bucket upload requires real credentials).
  4. Managed TLS Redis (`rediss://...`) is required before scaling to `DEPLOYMENT_TOPOLOGY=multi-instance` / `API_INSTANCE_COUNT > 1` (single-instance pilot mode is explicitly supported and verified with PostgreSQL Outbox fallback).
  5. Live Razorpay POS credentials (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_MOCK_MODE=false`) are required for live restaurant payment-gateway orders/refunds; SaaS subscription billing runs on the verified AutoNex Static UPI QR + Super Admin UTR verification & Admin-assisted invoicing workflow until Razorpay merchant KYC is approved.

---

## 2. Audit Reports Reviewed

All prior readiness, hardening, security, performance, subscription, and cleanup reports were read and cross-checked against the live codebase:

1. `docs/audit/ORDINO_STEP_15_PRODUCTION_READINESS_REPORT.md` — Initial production readiness baseline & blocker register.
2. `docs/audit/ORDINO_STEP_16A_BLOCKER_CLOSURE_REPORT.md` — Discount/payment concurrency locking, refund reconciliation durability, Redis topology guardrails, and backup/restore verification.
3. `docs/audit/ORDINO_FINAL_PRODUCTION_HARDENING_REPORT.md` — Consolidated production hardening verification.
4. `docs/audit/ORDINO_FINAL_REMAINING_SECURITY_AND_STABILITY_REPORT.md` — Medium/low security findings closure & accepted-risk register (`F-17`).
5. `docs/audit/ORDINO_V1_FINAL_ACCEPTANCE_REPORT.md` — End-to-end V1 PRD acceptance baseline.
6. `docs/audit/ORDINO_PLAN_SUPPORT_UPI_SUBSCRIPTION_IMPLEMENTATION_REPORT.md` — SaaS `/dashboard/plan` static UPI QR, UTR proof submission, Super Admin verification, invoice PDF receipts, and revenue telemetry.
7. `docs/audit/ORDINO_FULL_PERFORMANCE_OPTIMIZATION_REPORT.md` — Full-stack frontend/backend/DB/Socket.IO performance audit & measurable improvements.
8. `docs/audit/ORDINO_SUPER_ADMIN_RESTAURANT_CLEANUP_REPORT.md` — Non-destructive archival of 82 test tenants, preservation of sole primary demo restaurant (`Decent`), `SUPER_ADMIN`-only restore endpoint, and archived-tenant JWT enforcement.

---

## 3. Completed Work Verified & Pre-Deployment Code Fixes Applied

### Verified Already Complete (No Rework Required)

- **Step 15/16A Financial Concurrency & Refund Durability:** Verified `applyAuditedDiscount` locks bill rows inside a transaction, `PaymentsService` persists `PENDING_COMPLETION` / reconciles gateway refunds idempotently, and `SplitBillService` settles parent bills and closes sessions cleanly when all split shares are paid.
- **Super Admin Isolation & Cleanup:** Verified strict separation of `/super-admin/*`, `SUPER_ADMIN` RBAC enforcement, `JwtAuthGuard` blocking tokens for archived/suspended tenants, and preservation of primary demo restaurant `Decent` (`69af7e31-7e90-46c7-b8a9-78c97e0ebddf`).
- **SaaS UPI Subscription Workflow:** Verified `PlatformSettings` seeded with AutoNex UPI (`mrjackk26@oksbi` / `Jackk`), `uq_subscription_payment_submission_active_utr` partial unique index, owner proof submission, Super Admin approval/rejection, and atomic invoice + subscription activation.
- **XSS / Code-Injection Sink Audit:** Verified zero `dangerouslySetInnerHTML` and zero `eval(` usages across `apps/api/src` and `apps/web/src`.

### Safe Pre-Deployment Code Fixes Applied in This Pass (7 Modified Files)

1. **`apps/api/src/modules/subscriptions/subscription-upi.service.ts`:**
   - Added full `@aws-sdk/client-s3` (`PutObjectCommand` / `GetObjectCommand`) support when `S3_STORAGE_DRIVER=s3` so official AutoNex UPI QR (`platform/...` served via `CDN_BASE_URL`) and private payment-proof screenshots (`private/subscription-proofs/...` streamed privately through authenticated endpoints) persist across ephemeral cloud containers, while retaining local disk fallback when `S3_STORAGE_DRIVER=local`.
   - Removed 3 unused `@autonex/shared` imports flagged by ESLint.
2. **`apps/api/src/modules/subscriptions/subscription-upi.service.spec.ts`:**
   - Added unit test verifying `CDN_BASE_URL` QR URL resolution and S3 `GetObjectCommand` screenshot retrieval when `S3_STORAGE_DRIVER=s3`; exported `tenantContext` from `createMocks()`.
3. **`apps/web/src/app/dashboard/floor/page.tsx`:**
   - Added `hasSocketConnectedOnceRef` to eliminate duplicate initial `GET /sessions` + `GET /kds/orders` fetches on first `kds:connected` event while preserving full state resync on socket reconnects.
4. **`apps/web/src/app/dashboard/plan/page.tsx` & `apps/web/src/components/super-admin/upi-verification-panel.tsx`:**
   - Removed 3 unused `eslint-disable-next-line @next/next/no-img-element` warnings.
5. **`apps/web/e2e/billing-live.spec.ts` & `apps/web/e2e/v1-acceptance.spec.ts`:**
   - Updated 3 stale UI selectors from prior UX redesigns (`locator('form').getByRole('button', { name: /^Apply Discount$/i })`, KDS display menu `Test New-Order Sound`, and `'Subscription Invoices & Payment History'`).

---

## 4. Remaining Bugs, Observations & Accepted Risks

| ID         | Category         | Severity             | Description                                                                                                         | Status / Mitigation                                                                                                                                                                               |
| ---------- | ---------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **EXT-01** | Secrets / Env    | Blocker (Infra)      | Local `.env` uses `dev_only_*` secrets and `RAZORPAY_MOCK_MODE=true`.                                               | Enforced fail-closed by `validateEnv()` when `NODE_ENV=production`. Must inject real secrets before deploy.                                                                                       |
| **EXT-02** | Object Storage   | Condition (Infra)    | Live cloud S3/R2 upload not executed without real bucket credentials.                                               | `MediaService` and `SubscriptionUpiService` both implement `PutObjectCommand`/`GetObjectCommand` and pass unit tests. Smoke-test on staging after bucket provisioning.                            |
| **EXT-03** | Redis            | Condition (Scale)    | Local dev runs without Redis (`REDIS_ENABLED=false`).                                                               | Single-instance pilot is fully supported. `validateEnv()` hard-blocks `DEPLOYMENT_TOPOLOGY=multi-instance` or `API_INSTANCE_COUNT > 1` without `REDIS_URL`.                                       |
| **EXT-04** | Razorpay KYC     | Condition (Business) | Razorpay automated recurring SaaS subscriptions await merchant KYC.                                                 | Covered by verified Static UPI QR + Super Admin UTR verification & Admin-assisted invoicing (`razorpaySubscriptionsEnabled=false`).                                                               |
| **OBS-01** | Web Vitals (CLS) | Low (Non-blocking)   | Initial client-side hydration skeleton transitions produce CLS `0.28–0.71` on several dashboard routes in dev mode. | Non-functional; post-launch polish can add fixed-height skeletons (`min-h-[...]`) on dashboard widgets.                                                                                           |
| **F-17**   | Auth Storage     | Accepted V1 Risk     | Access/refresh tokens stored in `localStorage` with JSON refresh payload and without nonced CSP.                    | Accepted for V1 pilot; mitigated by zero `dangerouslySetInnerHTML`/`eval(` sinks, short-lived JWTs, live DB session revocation, and Helmet headers. Scheduled for V1.1 HttpOnly cookie migration. |

---

## 5. Security Verification

### Production Environment Guardrails (`validateEnv()` Executed Live)

Verified via `npx tsx` against `apps/api/src/common/config/env.validation.ts`:

- `PASS` Valid multi-instance production config (`NODE_ENV=production`, `DEPLOYMENT_TOPOLOGY=multi-instance`, `API_INSTANCE_COUNT=2`, TLS DB/Redis, distinct 64-char secrets, live Razorpay keys, S3 keys).
- `PASS` Valid single-instance production config (`DEPLOYMENT_TOPOLOGY=single-instance`, `API_INSTANCE_COUNT=1`, `REDIS_ENABLED=false`).
- `PASS` Blocked `RAZORPAY_MOCK_MODE=true` in production.
- `PASS` Blocked `dev_only_*` JWT placeholder in production.
- `PASS` Blocked identical `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` in production.
- `PASS` Blocked missing Razorpay credentials in production.
- `PASS` Blocked `multi-instance` production without `REDIS_URL`.
- `PASS` Blocked `S3_STORAGE_DRIVER=s3` without `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`.

### RBAC, Session Revocation & Multi-Tenant RLS Verification

- **API Security Test Suites:** `test/step12a-critical-security.spec.ts`, `test/step12b-high-security.spec.ts`, `test/step12c-security-hardening.spec.ts`, `test/phase2-security.spec.ts`, `test/phase3-security.spec.ts`, `test/phase4-kds-security.spec.ts`, `test/phase5-sessions-security.spec.ts`, `test/tenant-isolation.spec.ts`, `test/auth.service.spec.ts`, `test/admin-phase7.spec.ts` — **all PASS**.
- **PostgreSQL Live RLS Integration (`5/5` suites, `25/25` tests PASS):**
  - `test/rls-integration.rls-spec.ts`
  - `test/step10-guest-audit-fk.rls-spec.ts`
  - `test/split-bill-constraint.rls-spec.ts`
  - `test/step12a-critical-security.rls-spec.ts`
  - `test/step12b-high-security.rls-spec.ts`
- **Database Enforcement:** `48` RLS policies active and `47` tenant-scoped tables enforcing `FORCE ROW LEVEL SECURITY` on both live and fresh-migrated databases.

---

## 6. Financial & Subscription Verification

- **Billing, Split Bills, Discounts, Refunds & Concurrency:**
  - `test/billing.service.spec.ts`, `test/payments.service.spec.ts`, `test/split-billing.spec.ts`, `test/step16a-blocker-closure.spec.ts`, `test/manager-approval-waste.spec.ts` — **all PASS**.
  - Verified `uq_active_bill_per_session` partial unique index allows 1 active parent bill + N active split child bills per session (`parent_bill_id IS NULL AND status <> 'VOID'`).
  - Verified Cashier Manager-PIN approval flow (invalid PIN rejected, valid PIN `4321` accepted, PIN never persisted) in both unit tests and live Playwright E2E.
- **SaaS Subscription & Static UPI Verification:**
  - `src/modules/subscriptions/subscription-upi.service.spec.ts`, `test/subscriptions.service.spec.ts`, `test/subscription-payment-provider.spec.ts` — **all PASS**.
  - Verified duplicate active UTR rejection (`uq_subscription_payment_submission_active_utr`), S3/CDN QR & private proof storage, Super Admin verification, atomic subscription activation, and invoice PDF receipt generation.

---

## 7. Database & Migration Reproducibility Verification

- **`prisma validate`:** Valid.
- **`prisma migrate status`:** `35/35` migrations applied and up to date on `autonex`.
- **Fresh Scratch Database Verification (`autonex_scratch_predeploy_fresh`, dropped after check):**
  - Ran `prisma migrate deploy` against a brand-new empty PostgreSQL database.
  - All **`35/35` migrations applied cleanly** with exit code `0`.
  - Schema parity confirmed against live database:
    - Tables: `54` (`fresh`) vs `54` (`live`)
    - Enums: `47` (`fresh`) vs `47` (`live`)
    - RLS Policies: `48` (`fresh`) vs `48` (`live`)
    - `FORCE ROW LEVEL SECURITY` Tables: `47` (`fresh`) vs `47` (`live`)
    - Key Partial Unique Indexes: `uq_active_bill_per_session` ✅, `uq_subscription_payment_submission_active_utr` ✅

---

## 8. Backup & Restore Evidence

- **Backup Tool:** `scripts/backup-db.cjs` (PostgreSQL custom-format `pg_dump -Fc`)
- **Backup File:** `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\predeploy_backups\ordino_autonex_20261213150154.dump`
- **File Size:** `1,103,546` bytes (`1077.68 KB`)
- **SHA-256:** `2069C0A71F3E807603419E3992624E9FC48BFA9B6020E996CAF5E48D1D30DD4E`
- **Restore Target:** Isolated scratch database `autonex_scratch_predeploy_restore` (dropped after verification; `autonex` never overwritten)
- **Restore Command:** `pg_restore --no-owner --no-privileges --exit-on-error` -> **Exit Code `0`**
- **Full 3-Way Parity (`live` vs `fresh` vs `restored`):**
  - Tables: `54 / 54 / 54`
  - Enums: `47 / 47 / 47`
  - RLS Policies: `48 / 48 / 48`
  - `FORCE RLS` Tables: `47 / 47 / 47`
  - `_prisma_migrations`: `35 / 35 / 35`
  - **Row-Count Parity across all 53 user tables:** **0 mismatches** (`100%` exact match).

---

## 9. Performance Before/After Measurements & Web Vitals

### Prior Optimization Gains (from `ORDINO_FULL_PERFORMANCE_OPTIMIZATION_REPORT.md`)

- Next.js `optimizePackageImports` enabled, duplicate polling eliminated, memoized floor/KDS/billing selectors, and SQL aggregation indexes applied.
- **Additional fix in this pass:** Eliminated duplicate initial `GET /sessions` + `GET /kds/orders` on `/dashboard/floor` mount (`hasSocketConnectedOnceRef`).

### Current Headless Chrome Measurements (Dev Mode Baseline, 2026-12-13)

_(Note: Dev mode includes unminified Next.js HMR overhead; production `next build` bundles are substantially smaller — see Section 11.)_

| Route                | Load (ms) | LCP (ms) |    CLS | DOM Nodes | JS Heap (MB) | API Calls | Duplicate Calls    |
| -------------------- | --------: | -------: | -----: | --------: | -----------: | --------: | ------------------ |
| `/login`             |     1,208 |    1,512 | 0.0000 |         — |            — |         — | `[]`               |
| Login → `/dashboard` |       456 |        — |      — |         — |            — |         — | `[]`               |
| `/dashboard`         |     1,045 |      300 | 0.4403 |       534 |           56 |        10 | `[]`               |
| `/dashboard/floor`   |     4,062 |    3,072 | 0.0325 |       619 |           76 |         — | Fixed in this pass |
| `/dashboard/waiter`  |     2,198 |    2,724 | 0.5604 |       781 |           84 |         7 | `[]`               |
| `/dashboard/kds`     |     3,132 |    2,360 | 0.2861 |       511 |          115 |         5 | `[]`               |
| `/dashboard/billing` |     2,371 |    2,816 | 0.7148 |       580 |           98 |         6 | `[]`               |
| `/dashboard/menu`    |     2,218 |    1,456 | 0.3753 |     2,339 |          115 |         6 | `[]`               |
| `/dashboard/reports` |     2,844 |    2,152 | 0.4305 |       468 |          143 |         7 | `[]`               |
| `/dashboard/plan`    |     3,974 |    4,752 | 0.0045 |     1,424 |          120 |         7 | `[]`               |

---

## 10. Full Automated Test & E2E Results

| Suite                                           | Command                                          | Result   | Details                                                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **API Typecheck**                               | `pnpm --filter @autonex/api typecheck`           | **PASS** | `0` TypeScript errors                                                                                                                    |
| **Web Typecheck**                               | `pnpm --filter @autonex/web typecheck`           | **PASS** | `0` TypeScript errors                                                                                                                    |
| **API ESLint**                                  | `pnpm --filter @autonex/api lint`                | **PASS** | `0` errors (`178` pre-existing `no-explicit-any` warnings)                                                                               |
| **Web ESLint**                                  | `pnpm --filter @autonex/web lint`                | **PASS** | `0` errors (`12` pre-existing `no-explicit-any` warnings)                                                                                |
| **API Unit & Integration (Jest)**               | `pnpm --filter @autonex/api test -- --runInBand` | **PASS** | **`36/36` suites, `269/269` tests** (`91.5s`)                                                                                            |
| **PostgreSQL RLS Integration**                  | `pnpm --filter @autonex/api test:rls`            | **PASS** | **`5/5` suites, `25/25` tests** (`8.0s`)                                                                                                 |
| **Web Unit Tests**                              | `npx tsx --test` (4 files)                       | **PASS** | **`28/28` tests** (`billing-approval`, `billing-helpers`, `daily-sales-helpers`, `role-routing`)                                         |
| **Playwright E2E — Live Billing**               | `e2e/billing-live.spec.ts`                       | **PASS** | `1/1` (`11.6s`) — real bills, discounts, split-bill, UPI+Cash, audit trail, outlet isolation                                             |
| **Playwright E2E — Step 10 V1 Features**        | `e2e/step10-v1-features.spec.ts`                 | **PASS** | `3/3` (`16.3s`) — role routing, Daily Sales Report, stock toggle + KDS shortcut, Guest QR request-bill                                   |
| **Playwright E2E — V1 Consolidated Acceptance** | `e2e/v1-acceptance.spec.ts`                      | **PASS** | `2/2` (`58.9s`) — 5 staff roles RBAC + full dining lifecycle (Mobile QR, Waiter, Floor, KDS, Billing PIN/Refund, Reports, Subscriptions) |

---

## 11. Clean Production Build Results

Executed with all dev servers stopped (`0` listeners on `:3000`/`:4000`):

- **`pnpm --filter @autonex/api build` (`nest build`):** **PASS (`0` errors)**
- **`pnpm --filter @autonex/web build` (`next build`, Next.js 15.5.29):** **PASS (`0` errors, compiled in `9.8s`, `26/26` static pages generated)**
  - **Shared First Load JS:** `103 kB` (`chunks/248` `46.6 kB` + `chunks/9fbbdfdf` `54.2 kB` + `2.04 kB` other)
  - **Middleware:** `34.2 kB`
  - **Key Route First Load JS:**
    - `/` `127 kB` | `/login` `176 kB` | `/t/[token]` `152 kB` (dynamic)
    - `/dashboard` `178 kB` | `/dashboard/menu` `178 kB` | `/dashboard/plan` `180 kB` | `/dashboard/reports` `180 kB`
    - `/dashboard/waiter` `185 kB` | `/dashboard/tables` `187 kB` | `/dashboard/billing` `188 kB` | `/dashboard/floor` `196 kB` | `/dashboard/kds` `197 kB`
    - `/super-admin/dashboard` `178 kB` | `/super-admin/login` `176 kB`

---

## 12. Infrastructure Requirements

| Component            | Single-Instance Pilot (Supported)                                                                                                                                      | Multi-Instance Production (Recommended at Scale)                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Compute (API)**    | 1× NestJS container (`docker/Dockerfile.api`, 1–2 vCPU, 1–2 GB RAM)                                                                                                    | ≥2× NestJS containers behind L7 load balancer with WebSocket sticky sessions                                                          |
| **Compute (Web)**    | 1× Next.js container (`docker/Dockerfile.web`, 1 vCPU, 1 GB RAM)                                                                                                       | ≥2× Next.js containers or managed edge hosting                                                                                        |
| **PostgreSQL**       | Managed PostgreSQL 16/18 with TLS (`?sslmode=require`), automated daily snapshots + PITR, separate `autonex_app` (`NOSUPERUSER NOBYPASSRLS`) and `autonex_admin` roles | Same + PgBouncer transaction/session pooling                                                                                          |
| **Redis**            | Optional (`DEPLOYMENT_TOPOLOGY=single-instance`, `API_INSTANCE_COUNT=1`, `REDIS_ENABLED=false`, `SKIP_REDIS_CONNECT=true`)                                             | **Mandatory** Managed TLS Redis (`rediss://...`) for shared rate limiting, lockout coordination, BullMQ queues, and Socket.IO adapter |
| **Object Storage**   | **Mandatory in containers:** S3 / Cloudflare R2 (`S3_STORAGE_DRIVER=s3`) + public CDN for menu photos & UPI QR; private bucket prefix `private/subscription-proofs/`   | Same                                                                                                                                  |
| **TLS & Networking** | HTTPS termination (TLS 1.2+), WebSocket upgrade (`Upgrade`/`Connection`) enabled for `/socket.io/*`                                                                    | Same                                                                                                                                  |

---

## 13. Missing Credentials / External Blockers (Zero Secrets Exposed)

Before deploying to staging or production, provision the following external values in your cloud secret manager:

1. **Core Secrets:** `JWT_ACCESS_SECRET` (≥32 chars, cryptographically random), `JWT_REFRESH_SECRET` (distinct, ≥32 chars), `QR_SIGNING_SECRET` (distinct, ≥32 chars), `SUPER_ADMIN_SETUP_TOKEN` (≥32 chars), strong `SUPER_ADMIN_PASSWORD`.
2. **Database URLs:** `DATABASE_URL` (`autonex_app`, `NOBYPASSRLS`, `?sslmode=require`), `DATABASE_ADMIN_URL` (`autonex_admin`, `?sslmode=require`), `DATABASE_MIGRATION_URL` (`autonex_admin`, `?sslmode=require`).
3. **Domains & CORS:** `CORS_ORIGIN` (exact HTTPS origin(s), e.g., `https://app.ordino.in`), `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `APP_BASE_URL`.
4. **Object Storage (S3/R2):** `S3_STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL`.
5. **Razorpay POS (Live):** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_MOCK_MODE=false`.
6. **Redis (for Multi-Instance):** `REDIS_URL` (`rediss://...`), `REDIS_ENABLED=true`, `SKIP_REDIS_CONNECT=false`.

---

## 14. Staging Deployment Status

- **Status:** **NOT DEPLOYED** (no staging cloud host, managed PostgreSQL, or S3 credentials are configured in this local workspace).
- **Local Staging Simulation Verified:** Fresh database migration (`35/35`), full `pg_dump`/`pg_restore` parity, production `validateEnv()` guardrails, clean production builds (`nest build` + `next build`), and full E2E acceptance (`6/6`) are all verified and passing locally.

---

## 15. Staging & Production Deployment Runbook

### Step 1 — Provision Database Roles & Extensions

1. Provision managed PostgreSQL 16+ with TLS enabled.
2. Create two roles:
   - `autonex_admin` (schema owner / migration runner)
   - `autonex_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`) with `SELECT, INSERT, UPDATE, DELETE` on `public` tables and `USAGE` on sequences.
3. Ensure `pgcrypto` / `uuid-ossp` extensions are available if required by your managed provider.

### Step 2 — Pre-Deployment Backup (For Upgrades Only)

```bash
DATABASE_ADMIN_URL="<admin_url>" node scripts/backup-db.cjs --out /backups
```

Verify non-empty `.dump` file and record its SHA-256 checksum before touching the schema.

### Step 3 — Run Migrations & Verify RLS Parity

```bash
DATABASE_URL="<DATABASE_MIGRATION_URL>" pnpm --filter @autonex/database exec prisma migrate deploy
```

Confirm `35/35` migrations applied, `48` RLS policies active, and `47` tables with `FORCE ROW LEVEL SECURITY`.

### Step 4 — Provision Object Storage (S3 / R2) & Redis

1. Create bucket (e.g., `ordino-prod-media`), allow public CDN read only for `menus/*` and `platform/*`, and keep `private/*` strictly private (served only via authenticated API endpoints).
2. For multi-instance deployments, provision managed TLS Redis (`rediss://...`) and set `DEPLOYMENT_TOPOLOGY=multi-instance`, `API_INSTANCE_COUNT=<N>`, `REDIS_ENABLED=true`, `SKIP_REDIS_CONNECT=false`.

### Step 5 — Configure Environment & Build Immutable Container Images

1. Inject all Section 13 variables via secret manager with `NODE_ENV=production` and `RAZORPAY_MOCK_MODE=false`.
2. Build and push tagged images from `docker/Dockerfile.api` and `docker/Dockerfile.web` (tag with Git SHA, never rely solely on `:latest`).

### Step 6 — Configure HTTPS, CORS, WebSockets & Webhooks

1. Configure reverse proxy / load balancer for HTTPS (`https://app.<domain>` -> Web `:3000`, `https://api.<domain>` -> API `:4000`).
2. Enable WebSocket upgrade headers (`Upgrade`, `Connection`) and sticky sessions on `/socket.io/*`.
3. Register Razorpay webhook URL `https://api.<domain>/api/v1/payments/webhooks/razorpay` with `RAZORPAY_WEBHOOK_SECRET`.

### Step 7 — Start Services & Verify Health Probes

1. Start API container(s); verify startup passes `validateEnv()` with zero errors.
2. Probe liveness and readiness:
   - `GET https://api.<domain>/api/v1/health` -> HTTP `200` (`status: "ok"`)
   - `GET https://api.<domain>/api/v1/health/ready` -> HTTP `200` (`database: "up"`, `redis: "up"` or `"disabled"`)
3. Start Web container(s); verify `GET https://app.<domain>/login` -> HTTP `200`.

### Step 8 — Bootstrap Super Admin & Configure Platform UPI QR

1. Bootstrap the initial AutoNex Super Admin account via the secured setup flow (using `SUPER_ADMIN_SETUP_TOKEN`), then immediately rotate/unset the setup token.
2. Sign in at `/super-admin/login`, upload the official AutoNex UPI QR image, and confirm `upiId`, `upiMerchantName`, and `supportEmail` in Platform Settings.

### Step 9 — Post-Deployment Smoke Test Checklist

1. Super Admin login -> verify `/super-admin/dashboard` loads and restaurant list renders.
2. Restaurant Owner login -> verify `/dashboard`, `/dashboard/menu`, `/dashboard/tables`, `/dashboard/floor`, `/dashboard/kds`, `/dashboard/billing`, `/dashboard/reports`, `/dashboard/plan`.
3. Guest QR scan (`/t/[token]`) -> submit order -> confirm live ticket arrives on `/dashboard/kds` and `/dashboard/floor` over Socket.IO.
4. Billing -> record Cash/UPI payment -> verify receipt, Daily Sales Report update, and session closure.
5. Plan & Support -> verify official AutoNex UPI QR loads from CDN -> submit test UTR proof -> verify Super Admin can view private proof screenshot and approve/reject cleanly.

---

## 16. Rollback Procedure

Prisma migrations are **forward-only**. Follow this exact rollback sequence if a deployment fails health checks or smoke tests:

1. **Application-Only Rollback (No Breaking Schema Change):**
   - Point load balancer / orchestrator back to the previous immutable container tags (`api:<prev-sha>`, `web:<prev-sha>`).
   - Verify `GET /api/v1/health` and `GET /api/v1/health/ready` return HTTP `200`.
2. **Full Rollback (When a Migration Must Be Reverted):**
   - Put the platform into maintenance mode / scale API replicas to `0` to halt writes.
   - Restore the pre-deployment `pg_dump` artifact verified in Step 2 into a fresh database (or cleanly reset target DB) using `scripts/restore-db.cjs`:
     ```bash
     DATABASE_ADMIN_URL="<admin_url>" node scripts/restore-db.cjs --file /backups/<predeploy>.dump
     ```
   - Redeploy previous container tags (`api:<prev-sha>`, `web:<prev-sha>`).
   - Re-run health probes and verify row counts + active tenant sessions before lifting maintenance mode.
3. **Never** run `prisma migrate reset` or destructive manual `DROP TABLE` commands against production.
