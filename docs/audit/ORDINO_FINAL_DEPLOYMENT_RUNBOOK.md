# ORDINO — Final Deployment Runbook (Ubuntu VPS + Docker + Managed TLS PostgreSQL + Cloudflare R2)

- **Version:** Ordino V1 Release Candidate (Direct UPI Payment Architecture — Zero Razorpay)
- **Date:** 2026-12-13
- **Target Topology:** Single-Instance Ubuntu 24.04 LTS VPS (Docker Compose + Caddy Automatic HTTPS) → External Managed TLS PostgreSQL 16/18 + Cloudflare R2 (or S3-Compatible) Storage.
- **Scale Path:** Redis is optional for single-instance pilot (`DEPLOYMENT_TOPOLOGY=single-instance`, `API_INSTANCE_COUNT=1`). Managed TLS Redis (`rediss://...`) is **mandatory** before scaling to `DEPLOYMENT_TOPOLOGY=multi-instance` (`API_INSTANCE_COUNT > 1`), enforced fail-closed by `validateEnv()`.

---

## 1. Hosting Architecture Overview

```
Internet (HTTPS :443 / HTTP :80 redirect)
   │
   ▼
┌──────────────────────────────────────────────────────────┐
│  Ubuntu VPS (Docker Compose: docker/docker-compose.prod.yml)
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │ Caddy 2 (TLS Auto-Renew + HSTS + WebSocket Proxy)  │  │
│  └───┬───────────────────────────────────────────┬────┘  │
│      │ app.<domain>                              │ api.<domain>
│      ▼                                           ▼       │
│  ┌──────────────────────┐         ┌───────────────────┐  │
│  │ ordino_web (Next.js) │         │ ordino_api (Nest) │  │
│  │ internal :3000       │         │ internal :4000    │  │
│  └──────────────────────┘         └────┬─────────┬────┘  │
└────────────────────────────────────────┼─────────┼───────┘
                                         │ TLS     │ HTTPS (S3 API)
                                         ▼         ▼
                    ┌─────────────────────────┐  ┌──────────────────────────┐
                    │ Managed TLS PostgreSQL  │  │ Cloudflare R2 / S3       │
                    │ - autonex_app (RLS)     │  │ - menus/* (public CDN)   │
                    │ - autonex_admin (mig)   │  │ - platform/* (public)    │
                    └─────────────────────────┘  │ - private/* (API-gated)  │
                                                 └──────────────────────────┘
```

**Included Production Infrastructure Files in Repository:**

- `docker/Dockerfile.api` — Deterministic multi-workspace NestJS build (`pnpm --frozen-lockfile`, `prisma generate`, `nest build`).
- `docker/Dockerfile.web` — Deterministic Next.js production build with `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` build args.
- `docker/docker-compose.prod.yml` — Production Compose (`api`, `web`, `caddy`) with `restart: unless-stopped`, JSON log rotation (`20m × 5`), internal-only app ports, and fail-closed `/api/v1/health/ready` healthcheck.
- `docker/Caddyfile` — Automatic Let's Encrypt HTTPS, HSTS, security headers, and native WebSocket upgrade for `/socket.io/*`.
- `.env.production.example` — Complete placeholder-only environment template (zero secret values).

---

## 2. Credential Rotation & Security Rules

### Credentials Exposed in Prior Local Dev Screenshots / Logs (MANDATORY ROTATION)

The following **local development** credentials appeared in earlier dev screenshots or dev test runs and **MUST NEVER be reused** in staging or production:

1. Local Super Admin password (previously shown on localhost login screenshot) — **rotate to a brand-new unique strong password** stored only in a password manager / cloud secret manager.
2. Local Demo Restaurant Owner password — **do not create dev owner accounts in production**; real restaurants register with their own credentials.
3. Local PostgreSQL passwords (`DATABASE_URL`, `DATABASE_ADMIN_URL`, `DATABASE_MIGRATION_URL`) — **generate fresh distinct passwords** per role in managed PostgreSQL.
4. Local `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET` — **generate 3 distinct 64-char hex secrets** via `openssl rand -hex 32`.
5. Local `SUPER_ADMIN_SETUP_TOKEN` — **generate a fresh one-time token** via `openssl rand -hex 32`, use once to bootstrap Super Admin, then immediately unset/rotate it.

### Environment Variable Names (Zero Values Printed)

- **Runtime:** `NODE_ENV`, `API_PORT`, `DEPLOYMENT_TOPOLOGY`, `API_INSTANCE_COUNT`
- **Domains & CORS:** `ORDINO_WEB_DOMAIN`, `ORDINO_API_DOMAIN`, `APP_URL`, `MENU_APP_URL`, `CORS_ORIGIN`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `COOKIE_DOMAIN`, `COOKIE_SAME_SITE`
- **PostgreSQL:** `DATABASE_URL`, `DATABASE_ADMIN_URL`, `DATABASE_MIGRATION_URL`
- **Secrets:** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL_DAYS`
- **Super Admin:** `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PHONE`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_SETUP_TOKEN`
- **Storage (S3/R2):** `S3_STORAGE_DRIVER`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL`, `LOCAL_UPLOAD_DIR`
- **Redis (Multi-Instance Only):** `REDIS_ENABLED`, `SKIP_REDIS_CONNECT`, `REDIS_URL`
- **Rate Limit:** `RATE_LIMIT_TTL_SEC`, `RATE_LIMIT_MAX_REQ`

_(`.gitignore` explicitly ignores `.env`, `.env.local`, `.env.*.local`, `.env.staging`, and `.env.production`.)_

---

## 3. Managed PostgreSQL Setup (Restricted App vs. Admin Roles)

Provision a managed PostgreSQL 16+ instance with **TLS enforced (`sslmode=require`)**, automated daily snapshots, and Point-in-Time Recovery (PITR).

Run as the provider's master superuser once during initial DB creation:

```sql
-- 1. Create database
CREATE DATABASE autonex;

-- 2. Create elevated migration/admin role
CREATE ROLE autonex_admin WITH LOGIN PASSWORD '<STRONG_ADMIN_PASSWORD>' CREATEDB;
GRANT ALL PRIVILEGES ON DATABASE autonex TO autonex_admin;

-- 3. Create restricted runtime application role (MUST BE NOBYPASSRLS)
CREATE ROLE autonex_app WITH LOGIN PASSWORD '<STRONG_APP_PASSWORD>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- 4. Connect to autonex database and grant schema privileges
\c autonex
GRANT ALL ON SCHEMA public TO autonex_admin;
GRANT USAGE ON SCHEMA public TO autonex_app;
ALTER DEFAULT PRIVILEGES FOR ROLE autonex_admin IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO autonex_app;
ALTER DEFAULT PRIVILEGES FOR ROLE autonex_admin IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO autonex_app;
```

**Verify Role Safety Before First Boot:**

```sql
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('autonex_app', 'autonex_admin');
-- autonex_app MUST show: rolsuper = f, rolbypassrls = f
```

---

## 4. Cloudflare R2 / S3 Storage Setup

1. Create bucket (e.g. `ordino-prod-media` or `ordino-staging-media`) in Cloudflare R2 (or AWS S3).
2. Create an API token scoped **only** to that bucket with Object Read & Write permissions (`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`).
3. Configure custom CDN domain (e.g. `https://cdn.ordino.example.com`) with a Cloudflare Transform/WAF rule that:
   - **Allows public GET** ONLY for `/menus/*` and `/platform/*` (menu item photos + AutoNex public UPI QR).
   - **Blocks ALL public access (`403`)** for `/private/*` (owner UPI payment proof screenshots in `private/subscription-proofs/*` are streamed exclusively through authenticated API endpoints with RBAC checks).
4. Set `S3_STORAGE_DRIVER=s3` in `.env.production`.

---

## 5. Ubuntu VPS Preparation & Deployment Commands

### Step 1 — Server Hardening & Docker Installation (Ubuntu 24.04 LTS)

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl gnupg ufw postgresql-client
# Install Docker Engine + Compose plugin (official Docker repo)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER

# Firewall: allow ONLY SSH, HTTP (for ACME challenge), and HTTPS
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
```

### Step 2 — DNS Records

Point both DNS `A` (and optional `AAAA`) records to your Ubuntu VPS public IP:

- `app.<domain>` → `<VPS_PUBLIC_IP>`
- `api.<domain>` → `<VPS_PUBLIC_IP>`

### Step 3 — Clone Release & Configure Secrets

```bash
git clone <YOUR_PRIVATE_REPO_URL> /opt/ordino
cd /opt/ordino
git checkout <APPROVED_RELEASE_TAG_OR_SHA>

cp .env.production.example .env.production
chmod 600 .env.production
# Edit .env.production and populate all <REPLACE_...> placeholders
nano .env.production
```

### Step 4 — Pre-Deployment Backup (Mandatory for All Upgrades)

```bash
mkdir -p /var/backups/ordino
set -a && source .env.production && set +a
node scripts/backup-db.cjs --out /var/backups/ordino
sha256sum /var/backups/ordino/*.dump | tail -n 1
```

### Step 5 — Run Prisma Migrations & Verify RLS Parity

_(Prisma migrations in `prisma/migrations/` include all `48` RLS policies and `47` `FORCE ROW LEVEL SECURITY` statements — `migrate deploy` applies schema + RLS atomically in order.)_

```bash
set -a && source .env.production && set +a
DATABASE_URL="$DATABASE_MIGRATION_URL" npx prisma migrate deploy --schema=prisma/schema.prisma

# Re-grant table/sequence privileges to autonex_app for any newly created tables
psql "$DATABASE_MIGRATION_URL" -c "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO autonex_app; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO autonex_app;"

# Verify RLS parity (expected: 48 policies, 47 FORCE RLS tables)
psql "$DATABASE_ADMIN_URL" -c "SELECT count(*) AS policies FROM pg_policies WHERE schemaname = 'public';"
psql "$DATABASE_ADMIN_URL" -c "SELECT count(*) AS force_rls_tables FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity;"
```

### Step 6 — Build Immutable Tagged Images & Start Stack

```bash
export ORDINO_IMAGE_TAG=$(git rev-parse --short HEAD)
docker compose -f docker/docker-compose.prod.yml --env-file .env.production up -d --build
```

### Step 7 — Verify Health & Readiness Probes

```bash
# Container health status (all 3 should show Up / healthy)
docker compose -f docker/docker-compose.prod.yml ps

# Live HTTPS probes
curl -fsS https://api.<domain>/api/v1/health
curl -fsS https://api.<domain>/api/v1/health/ready
curl -I -fsS https://app.<domain>/login
```

_Note: `/api/v1/health/ready` fails closed with HTTP `503` if PostgreSQL is unreachable (verified in unit tests and Docker healthcheck)._

### Step 8 — One-Time Super Admin Bootstrap & Official AutoNex UPI QR Setup

1. Open `https://app.<domain>/super-admin/login` and complete one-time Super Admin initialization using `SUPER_ADMIN_SETUP_TOKEN`.
2. Immediately remove/unset `SUPER_ADMIN_SETUP_TOKEN` from `.env.production` and restart `ordino_api`:
   ```bash
   docker compose -f docker/docker-compose.prod.yml --env-file .env.production up -d api
   ```
3. Sign in at `/super-admin/login`, navigate to **UPI Payment Verification → Platform Payment Config**, upload the official AutoNex UPI QR image (`mrjackk26@oksbi` / `Jackk`), and confirm it loads from `CDN_BASE_URL/platform/...`.

---

## 6. Automated Backup Scheduling & Monitoring

### Daily Automated Encrypted Backup Cron (Ubuntu Host)

Add to root crontab (`sudo crontab -e`) for daily 03:30 IST (`22:00 UTC`) backups with 14-day local retention + off-site R2 copy:

```cron
0 22 * * * bash -c 'set -a && source /opt/ordino/.env.production && set +a && node /opt/ordino/scripts/backup-db.cjs --out /var/backups/ordino && find /var/backups/ordino -name "*.dump" -mtime +14 -delete' >> /var/log/ordino-backup.log 2>&1
```

### Monitoring & Logging

- **Container Logs:** Structured JSON logs rotated automatically (`20 MB × 5 files` per container). Inspect live via:
  ```bash
  docker compose -f docker/docker-compose.prod.yml logs -f --tail=100 api web caddy
  ```
- **External Uptime Alerts:** Configure UptimeRobot / Better Stack / Pingdom to monitor:
  - `https://api.<domain>/api/v1/health/ready` (alert on any non-200 / HTTP 503)
  - `https://app.<domain>/login` (alert on any non-200)

---

## 7. Staging Smoke Test Checklist (Execute Immediately After Staging Deploy)

**Current Status:** **`BLOCKED`** — No staging VPS, managed PostgreSQL, or R2 credentials are provisioned yet (see `docs/audit/ORDINO_FINAL_EXTERNAL_BLOCKERS.md`).

Once staging is live, execute and record results for:

1. Super Admin login (`/super-admin/login`) -> configure AutoNex UPI QR -> verify QR loads via `CDN_BASE_URL` and `GET /private/*` returns `403` publicly.
2. Restaurant registration + onboarding (`/register` -> `/dashboard/onboarding`).
3. Menu item photo upload -> confirm S3/R2 CDN delivery.
4. Guest QR scan (`/t/[token]`) -> place order -> verify live WebSocket delivery to `/dashboard/kds` and `/dashboard/floor` over `wss://`.
5. Counter billing (`/dashboard/billing`) -> record Cash, Counter UPI QR, and Card payments -> test partial payment, split bill, Manager PIN refund, and PDF receipt.
6. SaaS Plan & Support (`/dashboard/plan`) -> submit UTR + proof screenshot -> verify status remains `SUBMITTED` -> approve as Super Admin -> confirm invoice becomes `PAID`, subscription activates once, and duplicate UTR is rejected.
7. Cross-tenant isolation check & WebSocket reconnect resync check.

---

## 8. Rollback Procedure

Prisma migrations are **forward-only**. Never run `prisma migrate reset` in staging or production.

### Case A — Application-Only Rollback (No Breaking Schema Change)

```bash
cd /opt/ordino
export ORDINO_IMAGE_TAG=<PREVIOUS_KNOWN_GOOD_SHA>
docker compose -f docker/docker-compose.prod.yml --env-file .env.production up -d --no-build api web
curl -fsS https://api.<domain>/api/v1/health/ready
```

### Case B — Full Rollback (Reverting a Schema Migration)

```bash
cd /opt/ordino
# 1. Halt writes immediately
docker compose -f docker/docker-compose.prod.yml stop api

# 2. Restore verified pre-deploy dump into target DB
set -a && source .env.production && set +a
node scripts/restore-db.cjs --file /var/backups/ordino/<PREDEPLOY_BACKUP>.dump

# 3. Redeploy previous container images & verify readiness
export ORDINO_IMAGE_TAG=<PREVIOUS_KNOWN_GOOD_SHA>
docker compose -f docker/docker-compose.prod.yml --env-file .env.production up -d --no-build api web
curl -fsS https://api.<domain>/api/v1/health/ready
```
