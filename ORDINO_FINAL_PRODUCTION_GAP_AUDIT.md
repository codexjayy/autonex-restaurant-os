# ORDINO — FINAL PRODUCTION GAP AUDIT REPORT

**Product:** ORDINO  
**Brand Lockup:** ORDINO — Powered by AutoNex Technologies  
**Tagline:** Every Order. Every Operation. One Platform.  
**Mission:** Making Small Cities Digital.  
**Product Category:** QR-First Restaurant Operating Platform.  
**Audit Date:** November 19, 2026  
**Auditor:** Principal SaaS Architect & QA Lead  
**Audit Basis:** Codebase inspection, live database queries, and reproducible test execution against checkpoints `7914c9c` (Phase 6), `61c1d85` (Phase 7), and `c5105b0` (Phase 8).

---

## 1. Executive Summary

This audit assesses the true, reproducible state of the ORDINO platform prior to production deployment for its initial 5–10 restaurant pilots in India. 

While automated test suites (189 unit/integration tests across 21 suites, 52 backup recovery checks, 27 production readiness checks, and 23 pilot simulation checks) achieve **100% pass rates**, genuine engineering rigor requires distinguishing **automated software simulations** from **live production infrastructure and physical hardware validation**.

This document details verified achievements, identified gaps, environmental blockers, security considerations, and the sequential execution path across Gates A through F.

---

## 2. Verified Completed Items (Independently Reproducible)

| Capability | Evidence / Artifact | Status |
|---|---|---|
| **Full Monorepo Build** | `turbo run build` across 9 packages produces clean NestJS dist and Next.js 15.2 production bundles (29 routes). | **VERIFIED (100%)** |
| **Monorepo Test Suites** | 21 test suites, 189 tests in `@autonex/api`, `@autonex/auth`, `@autonex/shared` pass cleanly in 25.9s. | **VERIFIED (100%)** |
| **Integer Paise Math Engine** | Exact zero-drift math for 5% GST (2.5% CGST + 2.5% SGST), round-offs, item discounts, and split payments. | **VERIFIED (100%)** |
| **PostgreSQL RLS & Tenant Isolation** | 41 Row-Level Security policies active. Cross-tenant and cross-outlet queries strictly isolated. | **VERIFIED (100%)** |
| **Automated Custom Dumps** | `scripts/backup-db.cjs` (`pnpm db:backup`) creates valid compressed archives (`-F c`) with SHA-256 manifests. | **VERIFIED (100%)** |
| **Sandbox Database Recovery** | `scripts/verify-phase6-backup-recovery.cjs` restores into `ordino_restore_test` with 100% table and financial parity in 1.65s. | **VERIFIED (100%)** |
| **QR-First Customer Self-Ordering** | Customer scans table QR token, browses digital menu with dietary badges, places order directly to Kitchen KDS. | **VERIFIED (100%)** |
| **Zero Waiter Gatekeeping** | Customer QR orders transition directly to KDS without requiring floor waiter approval. | **VERIFIED (100%)** |
| **Kitchen KDS Realtime Lifecycle** | Orders transition: `RECEIVED` -> `PREPARING` -> `READY FOR PICKUP`. | **VERIFIED (100%)** |
| **Consolidated Table Sessions** | Multiple ordering rounds and add-ons consolidate into single tax invoice with split settlement (Cash + UPI). | **VERIFIED (100%)** |
| **Shift Management & Cash Drawer** | Float opening, cash collection, closing actuals count, variance calculation, and Z-Report archiving. | **VERIFIED (100%)** |
| **Security Headers & Secrets Guard** | Helmet middleware, Next.js security headers, and production rejection of `dev_only_*` secret keys. | **VERIFIED (100%)** |

---

## 3. Failed, Unverified, or Exaggerated Items (The "Gaps")

### Gap 1: WAL Archiving and Point-In-Time Recovery (PITR)
- **Reported Claim in Phase 6:** "Recovery Point Objective (RPO) < 1 hour via automated scheduled dumps + WAL archiving."
- **Audit Finding:** A live SQL query against `pg_settings` reveals:
  ```
  archive_mode    = off
  archive_command = (disabled)
  archive_timeout = 0
  wal_level       = replica
  ```
- **Reality:** Continuous WAL archiving is **not enabled** on the PostgreSQL database. Therefore, point-in-time recovery to any minute is currently impossible. The actual RPO is determined solely by the frequency of snapshot dumps (e.g. daily = 24 hours, or hourly = 1 hour).
- **Required Fix:** Provide explicit configuration instructions for `postgresql.conf` for true PITR in production, and set the realistic RPO claim for snapshot backups to the scheduled interval.

### Gap 2: Physical Hardware Peripherals
- **Reported Claim in Phase 5 / Phase 8:** Desktop/mobile browser testing passed, but physical restaurant hardware was not attached.
- **Audit Finding:** Thermal receipt printers (ESC/POS 80mm/58mm), physical barcode/QR laser scanners, electronic cash drawer kick solenoids (RJ11), and physical mobile touch handsets have **never been physically attached or validated**.
- **Reality:** While browser print preview and software emulation work, physical hardware compatibility must remain strictly marked **NOT TESTED / HARDWARE NOT ATTACHED**.

### Gap 3: Docker Runtime Execution on Windows Host
- **Reported Claim in Phase 7:** Multi-stage Dockerfiles and `docker-compose.yml` verified.
- **Audit Finding:** Executing `docker --version` returns `CommandNotFoundException` (Docker is not installed on the local Windows dev machine).
- **Reality:** Docker manifests are statically valid and syntactically clean, but actual live container orchestration, multi-container networking, and container health check restarts have not been executed in this runtime environment.

### Gap 4: Redis Standalone Server Availability
- **Audit Finding:** The local dev environment runs with Redis disconnected (`SKIP_REDIS_CONNECT=false`, but no Redis daemon running on `localhost:6379`).
- **Reality:** While `OnboardingJobsService` and `QueueModule` handle this gracefully without crashing, live asynchronous queue processing via BullMQ is unverified under live Redis workloads in this environment.

### Gap 5: Razorpay Payment Gateway Credentials
- **Audit Finding:** No Razorpay API keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) exist.
- **Reality:** Payment gateway integration runs in mock mode. Live transactions must remain disabled until official test/live credentials are provided.

---

## 4. Environment Blockers

1. **Docker Daemon Not Installed:** Docker Engine / Docker Desktop is not present on the Windows host (`d:\AutoNex Restaurant OS`). Runtime container builds must be tested on a Docker-enabled CI/CD runner or staging Linux host.
2. **Redis Service Inactive:** No local Redis server process is running on `127.0.0.1:6379`. Fallback mode is active.
3. **External Payment Gateway Credentials:** Razorpay merchant account setup and API keys are pending client acquisition.

---

## 5. Security & Financial Integrity Risks

1. **Environment Variables in Production:** Production deployments must ensure that `.env` is never committed (protected by `.gitignore`) and that all secret keys are generated with `openssl rand -hex 32`.
2. **Reverse Proxy SSL/TLS Termination:** In production, Nginx or Cloudflare must handle SSL/TLS termination, pass `X-Forwarded-For`, and restrict direct external access to port 4000 (API) and 5432 (PostgreSQL).
3. **CORS Whitelist:** `CORS_ORIGIN` must be explicitly set to the production FQDN (e.g., `https://ordino.in`) and never set to wildcard `*`.
4. **Idempotency on Critical Endpoints:** High-frequency payment and order creation endpoints require `idempotency-key` headers to prevent double charges and duplicate KOT generation.

---

## 6. Recommended Execution Order (Gates A through F)

```mermaid
flowchart TD
    A["Gate A: Backup & Disaster Recovery<br>(Validate Dump, Parity & True RPO/WAL Architecture)"] --> B["Gate B: Deployment & Infrastructure<br>(Static Manifest Audit, Production Build, Runbooks)"]
    B --> C["Gate C: Security & Financial Integrity<br>(Integer Math, RLS Isolation, Auth & RBAC Audit)"]
    C --> D["Gate D: Real-World Pilot & Hardware<br>(End-to-End Simulation vs Physical Hardware Reality)"]
    D --> E["Gate E: Operational Go-Live Readiness<br>(Domain, HTTPS, Backup Schedules, SOPs & Runbooks)"]
    E --> F["Gate F: Razorpay Gateway<br>(STRICTLY LAST: Keep Mocked Until Keys Supplied)"]
    F --> G["Final Production Readiness Report<br>(ORDINO_FINAL_PRODUCTION_READINESS_REPORT.md)"]
```

1. **Gate A — Backup and Disaster Recovery:**
   - Execute live backup and restore test.
   - Clarify true RPO (snapshot-based vs WAL-based PITR).
   - Document WAL archiving setup runbook for production database administrators.
2. **Gate B — Deployment and Infrastructure:**
   - Validate Dockerfiles, Compose manifests, and static workspace dependencies.
   - Verify production build artifacts and health endpoints.
   - Document containerized and bare-metal deployment and rollback procedures.
3. **Gate C — Security and Financial Integrity:**
   - Run financial math verification suite (integer paise, zero float).
   - Audit PostgreSQL RLS across tenants and outlets.
   - Verify input sanitization, rate limiting, and secret leakage prevention.
4. **Gate D — Real-World Pilot and Hardware:**
   - Run full-day restaurant simulation across all floor roles.
   - Maintain strict hardware boundary: mark physical devices as **NOT TESTED / HARDWARE NOT ATTACHED**.
5. **Gate E — Operational Go-Live Readiness:**
   - Document production domain, HTTPS/SSL, backup automation, monitoring, and legal/statutory requirements in India (FSSAI, GSTIN).
6. **Gate F — Razorpay Payment Gateway (STRICTLY LAST):**
   - Confirm Mock Mode remains active. Do not invent credentials or activate live mode.
7. **Final Release Gate:**
   - Create comprehensive `ORDINO_FINAL_PRODUCTION_READINESS_REPORT.md` with release recommendation.

---

*ORDINO — Powered by AutoNex Technologies*  
*Every Order. Every Operation. One Platform.*
