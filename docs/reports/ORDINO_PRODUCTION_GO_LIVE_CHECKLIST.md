# ORDINO — Production Go-Live Checklist

**Product:** ORDINO  
**Brand Lockup:** ORDINO — Powered by AutoNex Technologies  
**Mission:** Making Small Cities Digital  
**Tagline:** Every Order. Every Operation. One Platform.  
**Version:** 1.0.0 Production Readiness  

---

## Pre-Deployment Verification Status

- [x] Application Core Architecture & Monorepo Build (**PASSED**)
- [x] Multi-Tenant PostgreSQL Row-Level Security (**PASSED**)
- [x] QR Customer Self-Ordering Direct to Kitchen KDS (**PASSED**)
- [x] Consolidated Billing & Integer Paise Math (**PASSED**)
- [x] Cash Drawer Reconciliation & Immutable Z-Reports (**PASSED**)
- [x] Automated Database Backup & Isolated Restore Test (**PASSED**)
- [x] Responsive UI & Official Brand Asset Integration (**PASSED**)
- [ ] Razorpay Payment Gateway Live Mode (**INTENTIONALLY PENDING CLIENT GATEWAY SETUP**)

---

## Phase 1: Production Infrastructure & Server Provisioning

- [ ] **Host Provisioning:**
  - Provision Linux Cloud Server (Ubuntu 22.04 LTS / 24.04 LTS).
  - Recommended minimum spec: 4 vCPU, 8 GB RAM, 80 GB NVMe SSD.
- [ ] **Container Engine:**
  - Install Docker Engine 24.0+ and Docker Compose v2.
  - Configure `systemctl enable docker`.
- [ ] **Firewall & Security Groups (UFW):**
  - Allow Port 80 (HTTP / ACME Challenge).
  - Allow Port 443 (HTTPS).
  - Allow Port 22 (SSH with key-based authentication only; disable root password login).
  - Restrict Port 5432 (PostgreSQL) and Port 6379 (Redis) to internal Docker bridge network (`127.0.0.1` / container network only).

---

## Phase 2: Domain Names, DNS & TLS Certificates

- [ ] **DNS Records Setup:**
  - `ordino.in` / `app.ordino.in` → A record pointing to server public IP.
  - `api.ordino.in` → A record pointing to server public IP.
- [ ] **Reverse Proxy (Nginx / Caddy):**
  - Configure Nginx reverse proxy routing `app.ordino.in` to port 3000 (Next.js) and `api.ordino.in` to port 4000 (NestJS API).
  - Enable WebSocket proxying (`Upgrade $http_upgrade`, `Connection "upgrade"`) for KDS live streams and socket.io connections.
- [ ] **SSL/TLS Certificates:**
  - Issue Let's Encrypt certificates using Certbot.
  - Enable automatic renewal cron / systemd timer.
  - Enforce HTTP to HTTPS automatic redirection.
  - Configure HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`).

---

## Phase 3: Production Environment Variables & Secrets

Replace all development placeholder values in production `.env`:

```ini
# --- Environment ---
NODE_ENV=production
API_PORT=4000
CORS_ORIGIN=https://app.ordino.in
NEXT_PUBLIC_API_URL=https://api.ordino.in/api/v1

# --- Cryptographic Secrets (Generate with `openssl rand -hex 32`) ---
JWT_ACCESS_SECRET=<64-char-random-hex-string>
JWT_REFRESH_SECRET=<64-char-random-hex-string>
QR_SIGNING_SECRET=<64-char-random-hex-string>
SUPER_ADMIN_SETUP_TOKEN=<64-char-random-hex-string>

# --- Multi-Role PostgreSQL Database Connections ---
DATABASE_MIGRATION_URL=postgresql://postgres:<secure_pass>@postgres:5432/ordino_prod?schema=public
DATABASE_URL=postgresql://autonex_app:<secure_pass>@postgres:5432/ordino_prod?schema=public
DATABASE_ADMIN_URL=postgresql://autonex_admin:<secure_pass>@postgres:5432/ordino_prod?schema=public

# --- Redis & BullMQ Queue ---
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=<secure_redis_pass>
```

- [ ] Verify that no `dev_only_*` secret strings remain in the production configuration.
- [ ] Ensure `.env` file permissions are restricted: `chmod 600 .env`.

---

## Phase 4: Database Setup & Migration Deployment

- [ ] **Production Database Provisioning:**
  - Create database `ordino_prod`.
  - Create restricted role `autonex_app` with `NOSUPERUSER NOBYPASSRLS`.
  - Create audited administrative role `autonex_admin`.
- [ ] **Run Migrations:**
  - Execute `pnpm db:deploy` (`prisma migrate deploy`).
  - Verify all 59 tables and 41 RLS policies are applied.
- [ ] **Initial Bootstrap:**
  - Initialize initial Super Admin account via `POST /api/v1/auth/super-admin/setup` using `SUPER_ADMIN_SETUP_TOKEN`.
  - Immediately rotate Super Admin initial password.

---

## Phase 5: Automated Backup & Disaster Recovery Schedule

- [ ] **Backup Script Configuration:**
  - Install `scripts/backup-db.sh` into server cron:
    ```bash
    0 3 * * * /opt/ordino/scripts/backup-db.sh >> /var/log/ordino-backup.log 2>&1
    ```
- [ ] **Offsite Cloud Archiving:**
  - Configure automated sync to AWS S3, Cloudflare R2, or Backblaze B2 bucket with server-side encryption.
- [ ] **Retention Policy:**
  - Keep 7 daily backups, 4 weekly backups, and 12 monthly archives.
- [ ] **Periodic Restore Drill:**
  - Schedule automated quarterly restoration drills into an isolated sandbox database to verify RTO < 5 minutes.

---

## Phase 6: Razorpay Payment Gateway Activation (Pending Task)

When the restaurant/merchant provides Razorpay KYC details:

- [ ] Obtain Razorpay **Key ID** and **Key Secret** from Razorpay Dashboard (API Keys section).
- [ ] Test in Razorpay Sandbox (Test Mode) using test cards and UPI handles.
- [ ] Configure Webhook URL: `https://api.ordino.in/api/v1/payments/razorpay/webhook`.
- [ ] Set `RAZORPAY_WEBHOOK_SECRET` in `.env` and verify HMAC signature verification.
- [ ] Test automated refunds and settlement status polling.
- [ ] Switch to **Live Mode** after merchant account approval.

---

## Phase 7: Restaurant Hardware & On-Premises Pilot Setup

- [ ] **Table QR Standees:**
  - Download official Table QR PDFs from `/dashboard/tables` (80mm acrylic standees or table tents).
  - Print laminated standees with ORDINO brand lockup (*"Scan to Order • Powered by AutoNex Technologies"*).
- [ ] **Kitchen Display Screen (KDS):**
  - Install standard tablet (Android/iPad) or touch monitor in the kitchen.
  - Open `https://app.ordino.in/dashboard/kds` in kiosk/full-screen mode.
  - Test audio chime for incoming orders.
- [ ] **Billing Counter / Cash Drawer:**
  - Test thermal receipt printer (ESC/POS 80mm) via browser print dialog.
  - Verify opening cash drawer float entry at the start of shift.
- [ ] **Staff Training (30-Minute Briefing):**
  - Floor Waiters: PIN login, self-assigned tables, add-on orders.
  - Kitchen Staff: Accept order (`PREPARING`), mark done (`READY`).
  - Cashier: Consolidated billing, Cash + UPI split payment, drawer close & Z-Report.

---

## Phase 8: Final Go-Live Sign-Off

| Milestone | Sign-Off Role | Status | Date |
|---|---|:---:|:---:|
| Core Platform Quality Audit | Lead Engineer | **APPROVED** | 2026-11-19 |
| Security & Tenant RLS Isolation | Security Officer | **APPROVED** | 2026-11-19 |
| Database Disaster Recovery Parity | Database Admin | **APPROVED** | 2026-11-19 |
| Pilot Restaurant Onboarding | Operations Lead | Pending Client Date | - |
| Razorpay Gateway Live Activation | Commercial / Finance | Pending Gateway KYC | - |

