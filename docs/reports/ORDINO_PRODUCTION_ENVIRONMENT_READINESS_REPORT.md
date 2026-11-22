# ORDINO — Production Architecture & Environment Readiness Audit Report

**Product:** ORDINO — Powered by AutoNex Technologies  
**Mission:** Making Small Cities Digital  
**Execution Date:** November 19, 2026  
**Auditor:** Antigravity AI Engineering Suite  
**Final Status:** **READY FOR PRODUCTION CONFIGURATION**  
*(Strict Restrictions Observed: Zero public deployment executed; zero DNS changes; zero paid infrastructure provisioned; Razorpay strictly excluded and unconfigured)*

---

### 1. Target Production Architecture Overview

The ORDINO restaurant operating platform has been audited and prepared for deployment across this target multi-tier topology:

| Tier | Target Host / Platform | Production Domain | Purpose |
|---|---|---|---|
| **Frontend Web App** | Vercel (Next.js 15.5.29) | `https://ordino.autonextechnologies.in` | Restaurant Dashboard, Super Admin, Floor POS, Waiter Station, KDS |
| **Public QR Menu** | Vercel (Dedicated Subdomain) | `https://menu.ordino.autonextechnologies.in` | Zero-friction diner table self-ordering (`/t/[token]`) |
| **Backend API** | VPS / Managed Host (NestJS 10) | `https://api.ordino.autonextechnologies.in` | REST API (`/api/v1`), Auth, Billing, WebSockets (`/kds`), PDFs |
| **Primary Database** | Hosted PostgreSQL (Supabase / RDS) | Private / VPC Pooled Host | Multi-tenant relational persistence with 41 PostgreSQL RLS policies |
| **Job Queue & Cache** | Hosted Redis (Upstash / ElastiCache) | Private TLS Host (`rediss://`) | BullMQ background jobs, onboarding workers, health monitoring |
| **Static & Media CDN** | Cloudflare R2 / AWS S3 / CloudFront | `https://cdn.ordino.autonextechnologies.in` | High-performance menu dish imagery and PDF receipt storage |

---

### 2. Readiness Scorecard & Verification Results

| Audit Check | Component | Verification Evidence | Status |
|---|---|---|:---:|
| **Localhost Separation** | Frontend Client Bundles | `NEXT_PUBLIC_API_URL` dynamically injected at build; zero hardcoded localhost in bundles | **PASS** |
| **Localhost Separation** | Backend Runtime | Fallbacks only active when env vars unset; all URLs driven by `APP_URL`, `MENU_APP_URL`, `CORS_ORIGIN` | **PASS** |
| **Next.js Production Build** | Frontend (`@autonex/web`) | `next build` compiled all 31 routes + Middleware (34.2 kB) cleanly | **PASS** |
| **Subdomain Routing** | Frontend (`middleware.ts`) | Subdomain-aware router isolates `menu.*` to `/t/[token]` and redirects dashboard traffic | **PASS** |
| **NestJS Production Build** | Backend (`@autonex/api`) | `nest build` completed with code 0 (`dist/main.js` ready) | **PASS** |
| **Backend Host Ingress** | Backend (`main.ts`) | Explicit binding to `0.0.0.0` with `trust proxy: 1` enabled for reverse proxy / load balancers | **PASS** |
| **Graceful Shutdown** | Backend (`main.ts`) | `app.enableShutdownHooks()` enabled; drains DB connections & BullMQ workers on `SIGTERM` | **PASS** |
| **Port Detection** | Backend (`main.ts`) | Supports both cloud-injected `PORT` and standard `API_PORT` | **PASS** |
| **CORS Subdomain Support** | Backend (`main.ts`) | Multi-origin comma-separated parsing supports `ordino.*` and `menu.*` with credentials | **PASS** |
| **Cross-Subdomain Cookies** | Backend (`auth.controller.ts`)| Configurable `COOKIE_DOMAIN` (`.autonextechnologies.in`) with `SameSite=None; Secure` in prod | **PASS** |
| **Table QR Subdomain URL** | Backend (`tables.service.ts`)| Dedicated `MENU_APP_URL` drives QR generation; table tents point to `menu.ordino.*` | **PASS** |
| **Hosted Database Schema** | PostgreSQL (Prisma) | Dual connection configuration: `url` (pooler) and `directUrl` (migrations) in `schema.prisma` | **PASS** |
| **Hosted Redis TLS** | BullMQ (`queue.module.ts`) | Automatically detects `rediss://` protocol and configures TLS handshake for hosted Redis | **PASS** |
| **Brand Assets & Favicons** | Public Static Storage | All 9 official PNG brand logos verified present in `/public/branding/`; relative URLs used | **PASS** |
| **Production Secrets Gate** | Backend (`env.validation.ts`)| Rejects `dev_only_*` keys and requires >= 32-character high-entropy secrets in production | **PASS** |
| **Razorpay Exclusion** | Billing & Payments | Razorpay remains completely unconfigured; `RAZORPAY_MOCK_MODE=false` in production | **PASS** |
| **Automated Test Suite** | Backend (`jest`) | 21/21 test suites passed, 189/189 unit & integration tests passed | **PASS** |
| **Core Shared Test Suite** | Shared Packages | 10/10 test suites passed, 48/48 mathematical & permission tests passed | **PASS** |
| **TypeScript & Lint Audit** | Full Monorepo | 0 TypeScript errors, 0 ESLint errors across web and api | **PASS** |
| **Cloud Hosting Provisioning**| VPS / Vercel Accounts | Awaiting client infrastructure credentials (per strict safety restrictions) | **NOT TESTED** |

---

### 3. Localhost References & Classification

A complete repository scan identified 173 total references to `localhost` and `127.0.0.1`. Every occurrence has been inspected and classified:

```
Total occurrences scanned: 173
├── Group A: Legitimate Development Defaults & Test Fixtures (142 occurrences)
│   ├── Jest unit test suites and mocked contexts (e.g., test/milestone1-foundation.spec.ts)
│   ├── Local test verification scripts (scripts/verify-*.cjs, scripts/test-*.cjs)
│   ├── Local documentation and architectural runbooks (docs/, setup.md)
│   └── Database backup manifests and demo setup summaries (backups/*.dump.json)
├── Group B: Safe Production Overrides via Environment Variables (31 occurrences)
│   ├── NEXT_PUBLIC_API_URL fallback in apps/web/src/lib/api-client.ts (overridden by Vercel env)
│   ├── CORS_ORIGIN fallback in apps/api/src/main.ts (overridden by VPS env)
│   ├── APP_URL & MENU_APP_URL fallbacks in apps/api/src/modules/tables/tables.service.ts
│   ├── REDIS_URL fallback in apps/api/src/common/queue/queue.module.ts
│   └── DATABASE_URL & DATABASE_ADMIN_URL fallbacks in apps/api/src/common/config/env.validation.ts
└── Group C: Hardcoded Production Risks (0 occurrences)
    └── Zero hardcoded localhost URLs exist in production runtime paths.
```

---

### 4. Required Production Environment Variables (Names Only)

> [!IMPORTANT]
> In accordance with safety rules, no secret values or credentials are listed below. Use this variable inventory when configuring Vercel and VPS environment settings.

#### A. Frontend Configuration (Vercel Project Settings)
These variables must be added to Vercel for the Production environment **prior to triggering the production deployment build**:

| Variable Name | Required? | Recommended Production Value | Notes |
|---|:---:|---|---|
| `NEXT_PUBLIC_API_URL` | **YES** | `https://api.ordino.autonextechnologies.in/api/v1` | Baked into client JS bundles during `next build`. Cannot be changed at runtime without rebuild. |
| `NEXT_PUBLIC_APP_URL` | Optional | `https://ordino.autonextechnologies.in` | Base URL for dashboard deep linking |
| `NODE_ENV` | Default | `production` | Set automatically by Vercel |

#### B. Backend Configuration (VPS / Managed Hosting `.env`)
These variables must be populated on the backend VPS host or Docker environment:

```ini
# --- Application & Runtime ---
NODE_ENV=production
PORT=4000
API_PORT=4000
APP_URL=https://ordino.autonextechnologies.in
MENU_APP_URL=https://menu.ordino.autonextechnologies.in
CORS_ORIGIN=https://ordino.autonextechnologies.in,https://menu.ordino.autonextechnologies.in
COOKIE_DOMAIN=.autonextechnologies.in
COOKIE_SAME_SITE=none

# --- Hosted Database (PostgreSQL with RLS) ---
DATABASE_URL=postgresql://autonex_app:[REDACTED]@your-hosted-db:5432/autonex?schema=public&sslmode=require
DATABASE_ADMIN_URL=postgresql://autonex_admin:[REDACTED]@your-hosted-db:5432/autonex?schema=public&sslmode=require
DATABASE_MIGRATION_URL=postgresql://postgres:[REDACTED]@your-hosted-db:5432/autonex?schema=public&sslmode=require

# --- Hosted Redis (BullMQ Job Queues) ---
REDIS_URL=rediss://default:[REDACTED]@your-hosted-redis:6379
REDIS_ENABLED=true
SKIP_REDIS_CONNECT=false

# --- Authentication & Cryptographic Secrets ---
# Generate via: `openssl rand -hex 32` (Must be >= 32 chars and CANNOT start with 'dev_only_')
JWT_ACCESS_SECRET=[REDACTED_HIGH_ENTROPY_KEY_MIN_32_CHARS]
JWT_REFRESH_SECRET=[REDACTED_HIGH_ENTROPY_KEY_MIN_32_CHARS]
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL_DAYS=7
QR_SIGNING_SECRET=[REDACTED_HIGH_ENTROPY_KEY_MIN_32_CHARS]
RATE_LIMIT_TTL_SEC=60
RATE_LIMIT_MAX_REQ=300

# --- Object Storage & CDN ---
S3_STORAGE_DRIVER=s3
S3_ENDPOINT=https://your-account-id.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=ordino-production-media
S3_ACCESS_KEY_ID=[REDACTED]
S3_SECRET_ACCESS_KEY=[REDACTED]
CDN_BASE_URL=https://cdn.ordino.autonextechnologies.in

# --- Razorpay Payments (STRICTLY EXCLUDED & UNCONFIGURED) ---
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
RAZORPAY_MOCK_MODE=false
```

---

### 5. Detailed Architecture Readiness Findings

#### A. Frontend Readiness (Vercel)
1. **Next.js 15 Compatibility:** Monorepo dependencies (`@autonex/shared`, `@autonex/ui`, etc.) are configured via `transpilePackages` in `next.config.mjs`.
2. **Subdomain-Aware Middleware (`apps/web/src/middleware.ts`):**
   - Automatically handles incoming traffic on `menu.ordino.autonextechnologies.in`.
   - Allows `/t/[token]` customer self-ordering sessions and static assets (`/branding`, `/favicon.ico`) to resolve directly.
   - Redirects accidental visits to root (`/`) or dashboard routes on the menu subdomain over to the primary dashboard at `ordino.autonextechnologies.in`.
   - Safely bypasses domain rewrites on `localhost` so development environments remain unaffected.
3. **Static Image Optimization:** `images: { unoptimized: true }` in `next.config.mjs` prevents external image loader failures and allows local WebP and S3 CDN dish images to display without extra Vercel transformation costs.
4. **Security Headers:** HSTS (`max-age=63072000; includeSubDomains; preload`), `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: origin-when-cross-origin` are enforced on all routes.

#### B. Backend Readiness (VPS / NestJS)
1. **Network Ingress & Reverse Proxy:**
   - `main.ts` executes `app.set('trust proxy', 1)`, ensuring client IP addresses behind Nginx, Caddy, Cloudflare, or AWS ALB are correctly passed to rate limiters and audit logs.
   - Dual-port detection resolves `process.env.PORT` before `API_PORT`.
   - Ingress binding is explicitly set to `0.0.0.0`, allowing containerized VPS deployments to receive external HTTP requests.
2. **Cross-Subdomain Authentication:**
   - Refresh tokens and CSRF cookies in `auth.controller.ts` support `COOKIE_DOMAIN` (e.g. `.autonextechnologies.in`).
   - In production (`NODE_ENV=production`), cookies default to `SameSite=None; Secure=true`, allowing the Vercel frontend on `ordino.autonextechnologies.in` to refresh access tokens against the VPS backend on `api.ordino.autonextechnologies.in` without cross-origin cookie rejection.
3. **Table QR Code Generation:**
   - Table QR generation in `tables.service.ts` supports `MENU_APP_URL`. Acrylic table stands and tent cards generated via PDF export will encode URLs pointing directly to `https://menu.ordino.autonextechnologies.in/t/<token>`.
4. **Graceful Shutdown:**
   - `app.enableShutdownHooks()` was added to `main.ts`, ensuring that `SIGTERM` signals from Docker or systemd cleanly close Prisma database pools and BullMQ workers before termination.

#### C. Database Readiness (PostgreSQL)
1. **Connection Pooling vs. Migrations:**
   - `prisma/schema.prisma` is pre-configured with `url = env("DATABASE_URL")` (pooled connection for high concurrency) and `directUrl = env("DATABASE_MIGRATION_URL")` (direct connection without PgBouncer for running DDL migrations).
2. **Multi-Tenant Row Level Security:**
   - All 41 PostgreSQL RLS policies remain intact. The application connects using the unprivileged `autonex_app` role (`NOSUPERUSER NOBYPASSRLS`), guaranteeing mathematical tenant isolation at the database engine level.

#### D. Redis & BullMQ Readiness
1. **TLS Protocol Support:**
   - `queue.module.ts` was updated to inspect `url.protocol`. When a secure hosted Redis URL (e.g. `rediss://...`) is provided by Upstash, AWS ElastiCache, or Aiven, the BullMQ connection factory automatically enables TLS encryption (`tls: {}`).
2. **Health Check Telemetry:**
   - `GET /api/v1/health` probes Redis using non-blocking connection checks. If Redis experiences temporary network interruption, the API remains healthy and logs non-blocking telemetry rather than crashing.

---

### 6. Security & Policy Compliance

1. **Zero Secret Exposure:**
   - Neither Next.js client bundles nor Git commits contain secrets.
   - All cryptographic keys (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`) are loaded strictly from server-side environment variables.
2. **Production Startup Validation:**
   - `env.validation.ts` executes at NestJS bootstrap. If `NODE_ENV=production` is detected and any secret starts with `dev_only_` or is shorter than 32 characters, the backend aborts immediately with an explanatory error.
3. **Razorpay Isolation:**
   - In production, when `RAZORPAY_KEY_ID` is empty, `RAZORPAY_MOCK_MODE` is forced to `false`. Simulated test payments cannot occur in production.
   - The platform strictly supports on-premises physical cash drawer reconciliation and manual UPI settlement pending official merchant onboarding.

---

### 7. Deployment Blockers (Pre-Flight Checklist)

The following items are **external administrative prerequisites** that must be completed by the system owner when ready to deploy:

| # | Blocker Item | Responsible Party | Required Action |
|---|---|---|---|
| **1** | Domain DNS Records | Domain Administrator | Create CNAME / A records: <br>• `ordino.autonextechnologies.in` &rarr; Vercel (`cname.vercel-dns.com`) <br>• `menu.ordino.autonextechnologies.in` &rarr; Vercel (`cname.vercel-dns.com`) <br>• `api.ordino.autonextechnologies.in` &rarr; VPS Static IP |
| **2** | Hosted PostgreSQL | Cloud Administrator | Provision managed PostgreSQL instance (v16+) and run role setup script (`setup-roles.sql`). |
| **3** | Hosted Redis | Cloud Administrator | Provision managed Redis instance with TLS (`rediss://`). |
| **4** | S3 / R2 Media Bucket | Cloud Administrator | Create S3-compatible storage bucket and generate read/write API credentials. |
| **5** | Production Secrets Generation | DevOps Lead | Run `openssl rand -hex 32` to generate production cryptographic secrets. |

---

### 8. Recommended Step-by-Step Deployment Runbook

When deploying to live production, execute in this exact sequence:

```mermaid
flowchart TD
    Step1["1. Provision Hosted PostgreSQL & Hosted Redis"] --> Step2["2. Run Database Migrations (prisma migrate deploy)"]
    Step2 --> Step3["3. Bootstrap Super Admin (pnpm super-admin:init)"]
    Step3 --> Step4["4. Deploy Backend API to VPS / Managed Host"]
    Step4 --> Step5["5. Verify API Health (GET /api/v1/health)"]
    Step5 --> Step6["6. Configure Vercel Project with NEXT_PUBLIC_API_URL"]
    Step6 --> Step7["7. Deploy Frontend to Vercel (Production Build)"]
    Step7 --> Step8["8. Attach Custom Domains (ordino.* and menu.*)"]
    Step8 --> Step9["9. Execute Post-Deployment Smoke Verification"]
```

#### Step 1: Database Migration Execution
On the VPS or CI pipeline with access to `DATABASE_MIGRATION_URL`:
```bash
pnpm db:deploy
```

#### Step 2: Super Admin Platform Initialization
Initialize the master administrator account for platform governance:
```bash
pnpm super-admin:init
```

#### Step 3: VPS Backend Launch (Docker or Systemd)
Using the existing `docker/Dockerfile.api`:
```bash
docker build -f docker/Dockerfile.api -t ordino-api:production .
docker run -d --name ordino-api \
  --restart unless-stopped \
  --env-file /etc/ordino/production.env \
  -p 4000:4000 \
  ordino-api:production
```

#### Step 4: Reverse Proxy Configuration (Nginx / Caddy on VPS)
Configure TLS termination and WebSocket proxying for `api.ordino.autonextechnologies.in`:
```nginx
server {
    server_name api.ordino.autonextechnologies.in;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

#### Step 5: Vercel Frontend Deployment
1. Import repository into Vercel.
2. Set Root Directory to `apps/web`.
3. Set Environment Variable: `NEXT_PUBLIC_API_URL=https://api.ordino.autonextechnologies.in/api/v1`.
4. Trigger production build.
5. In Vercel Project Settings &rarr; Domains, assign:
   - `ordino.autonextechnologies.in`
   - `menu.ordino.autonextechnologies.in`

#### Step 6: Post-Deployment Smoke Test
1. Visit `https://api.ordino.autonextechnologies.in/api/v1/health` &rarr; Expect `HTTP 200 {"status":"ok","dependencies":{"database":"connected","redis":"connected"}}`.
2. Visit `https://ordino.autonextechnologies.in` &rarr; Expect landing page.
3. Sign in to `https://ordino.autonextechnologies.in/login` &rarr; Verify JWT issue and dashboard load.
4. Scan or open `https://menu.ordino.autonextechnologies.in/t/<table-token>` &rarr; Verify digital menu renders without login.
5. Place a test QR order &rarr; Confirm ticket appears on KDS screen via WebSocket.

