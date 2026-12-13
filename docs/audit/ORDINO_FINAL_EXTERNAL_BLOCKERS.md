# ORDINO — Final External Blockers & Required Human Actions

- **Date:** 2026-12-13
- **Application Readiness:** **100% CODE-READY** (zero code, test, build, or database blockers remain)
- **Live Staging Execution Status:** **`BLOCKED (External Infrastructure & Credentials Required)`**

---

## 1. Required Accounts, Infrastructure & Credentials

No staging or production credentials exist in this local workspace. Do **not** reuse any local development passwords or secrets.

| #   | External Prerequisite                               | Required Account / Service                                                                                                                                    | Environment Variables to Populate (No Values Shown)                                                                                                  | Status                                                     |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | **Ubuntu 24.04 LTS VPS**                            | DigitalOcean / Hetzner / AWS Lightsail / Vultr (min 2 vCPU, 4 GB RAM, 40 GB SSD, static IPv4)                                                                 | SSH access + Docker installed                                                                                                                        | **BLOCKED (Human Action)**                                 |
| 2   | **Domain & DNS**                                    | Cloudflare DNS / Registrar (`app.<domain>`, `api.<domain>`, `cdn.<domain>`)                                                                                   | `ORDINO_WEB_DOMAIN`, `ORDINO_API_DOMAIN`, `APP_URL`, `MENU_APP_URL`, `CORS_ORIGIN`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `COOKIE_DOMAIN` | **BLOCKED (Human Action)**                                 |
| 3   | **Managed TLS PostgreSQL 16/18**                    | Neon / Supabase / RDS / DigitalOcean Managed PG (TLS `sslmode=require`, daily snapshots + PITR, separate `autonex_app` `NOBYPASSRLS` & `autonex_admin` roles) | `DATABASE_URL`, `DATABASE_ADMIN_URL`, `DATABASE_MIGRATION_URL`                                                                                       | **BLOCKED (Human Action)**                                 |
| 4   | **Cloudflare R2 or S3 Storage**                     | Cloudflare R2 (recommended, zero egress) or AWS S3 + public CDN rule for `menus/*` & `platform/*` and private block for `private/*`                           | `S3_STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL`                          | **BLOCKED (Human Action)**                                 |
| 5   | **Fresh Cryptographic Secrets**                     | Generated on VPS via `openssl rand -hex 32` (3 distinct secrets)                                                                                              | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`                                                                                       | **BLOCKED (Human Action)**                                 |
| 6   | **AutoNex Super Admin Credentials**                 | Fresh production-only email, phone, strong password, and one-time setup token                                                                                 | `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PHONE`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_SETUP_TOKEN`                                                          | **BLOCKED (Human Action)**                                 |
| 7   | **Managed TLS Redis** _(Multi-Instance Scale Only)_ | Upstash / Redis Cloud / DigitalOcean Managed Redis (`rediss://...`)                                                                                           | `DEPLOYMENT_TOPOLOGY=multi-instance`, `API_INSTANCE_COUNT`, `REDIS_ENABLED=true`, `SKIP_REDIS_CONNECT=false`, `REDIS_URL`                            | **OPTIONAL FOR PILOT** _(Mandatory before >1 API replica)_ |
| 8   | **Razorpay Credentials**                            | _Removed completely_                                                                                                                                          | _None — Direct Counter UPI QR & AutoNex Static UPI QR architecture_                                                                                  | **NOT REQUIRED**                                           |

---

## 2. Credentials Requiring Mandatory Rotation Before Launch

The following local development credentials were visible during local debugging/screenshots and **must never be carried into staging or production**:

- Local Super Admin password -> generate a brand-new unique password for staging and another for production.
- Local PostgreSQL role passwords -> generate fresh distinct passwords for `autonex_app` and `autonex_admin`.
- Local `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`, `SUPER_ADMIN_SETUP_TOKEN` -> generate fresh 64-char hex values (`openssl rand -hex 32`).
- Local demo restaurant owner password -> do not seed dev owner accounts in production.

---

## 3. Blocked Tests (Pending Staging Provisioning)

| Test                                                    | Reason Blocked                          | Verification Plan Once Unblocked                                                                                                                    |
| ------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Live Staging Deployment & HTTPS/WSS**                 | No staging VPS / domain provisioned     | Deploy via `docker/docker-compose.prod.yml`, verify Caddy TLS certs, `/api/v1/health/ready` (`200`), and Socket.IO `wss://` sync                    |
| **Live Cloudflare R2 / S3 Upload & Private Proof Gate** | No R2/S3 bucket credentials provisioned | Upload menu photo & AutoNex UPI QR -> confirm public CDN `200`; upload owner UTR screenshot -> confirm direct CDN `403` and authenticated API `200` |
| **Live Managed PostgreSQL `autonex_app` RLS Check**     | No managed PG instance provisioned      | Run `prisma migrate deploy` as `autonex_admin`, verify `autonex_app` has `rolsuper=f, rolbypassrls=f`, confirm cross-tenant isolation               |

---

## 4. Exact Remaining Human Actions (In Order)

1. **Review & Commit Code:** Inspect `git status` and commit the verified V1 release candidate to your private Git repository.
2. **Provision Staging Accounts:** Create Ubuntu VPS, Managed TLS PostgreSQL (`autonex_app` + `autonex_admin`), Cloudflare R2 bucket + CDN rule, and DNS records (`staging.ordino.<domain>`, `api-staging.ordino.<domain>`).
3. **Populate `.env.staging` on VPS:** Copy `.env.production.example` -> `.env.staging` (`chmod 600`), fill freshly generated secrets.
4. **Deploy Staging & Execute Smoke Tests:** Follow Sections 5 & 7 of `docs/audit/ORDINO_FINAL_DEPLOYMENT_RUNBOOK.md`.
5. **Final Go-Live Approval:** After all 7 staging smoke tests pass, provision separate production DB/R2/secrets and deploy production with explicit human sign-off.
