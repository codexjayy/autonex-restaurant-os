# ORDINO — Production Deployment & Rollback Runbook

**Product:** ORDINO — Powered by AutoNex Technologies  
**Brand Lockup:** ORDINO — Powered by AutoNex Technologies  
**Tagline:** Every Order. Every Operation. One Platform.

---

## 1. Overview & Architecture

ORDINO is engineered for deployment either as a containerized stack (Docker Compose / Kubernetes / ECS) or on bare-metal Linux servers (Ubuntu 22.04 / 24.04 LTS with Node 20+, PM2, and Nginx).

### Core Components:

1. **Frontend:** Next.js 15.2 (SSR & Static, port 3000)
2. **Backend API:** NestJS (Node 20, port 4000)
3. **Database:** PostgreSQL 16+ with Row-Level Security (RLS) enabled (port 5432)
4. **Cache & Queues:** Redis 7+ / BullMQ (port 6379, with automated graceful fallback)
5. **Reverse Proxy:** Nginx or Caddy with SSL/TLS termination

---

## 2. Docker Compose Deployment Procedure

### Prerequisites

- Linux host with Docker Engine 24+ and Docker Compose v2+.
- Production domain configured in DNS (A/CNAME records pointing to host IP).
- Port 80, 443 open in host firewall.

### Step-by-Step Deployment

1. **Clone & Checkout Release Tag:**

   ```bash
   git clone <REPO_URL> /opt/ordino
   cd /opt/ordino
   git checkout tags/v1.0.0 -b release-v1.0.0
   ```

2. **Configure Production Environment (`.env`):**

   ```bash
   cp .env.example .env
   # Edit .env:
   # 1. Set NODE_ENV=production
   # 2. Set CORS_ORIGIN=https://app.ordino.in
   # 3. Set APP_URL=https://app.ordino.in
   # 4. Generate high-entropy secrets:
   #    openssl rand -hex 32  # For JWT_ACCESS_SECRET
   #    openssl rand -hex 32  # For JWT_REFRESH_SECRET
   #    openssl rand -hex 32  # For QR_SIGNING_SECRET
   # 5. Set strong production database passwords
   ```

3. **Build & Start Services:**

   ```bash
   docker compose build --pull
   docker compose up -d
   ```

4. **Apply Database Migrations:**

   ```bash
   docker compose exec api pnpm db:deploy
   ```

5. **Verify Service Health:**
   ```bash
   curl -f http://localhost:4000/api/v1/health
   # Expected response: {"status":"ok","service":"autonex-api",...}
   ```

---

## 3. Bare-Metal Linux Deployment (PM2 + Nginx)

### Step-by-Step

1. **Install Runtime Dependencies:**

   ```bash
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt-get install -y nodejs postgresql redis-server nginx
   npm install -g pnpm@12.9.1 pm2
   ```

2. **Build Production Assets:**

   ```bash
   cd /opt/ordino
   pnpm install --frozen-lockfile
   pnpm db:generate
   pnpm db:deploy
   pnpm build
   ```

3. **Start Applications with PM2:**

   ```bash
   # Start API
   pm2 start apps/api/dist/main.js --name "ordino-api" -i max --time
   # Start Web
   pm2 start "pnpm --filter @autonex/web start" --name "ordino-web" --time
   pm2 save
   pm2 startup
   ```

4. **Nginx Reverse Proxy Configuration (`/etc/nginx/sites-available/ordino`):**
   ```nginx
   # API Proxy
   location /api/ {
       proxy_pass http://127.0.0.1:4000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection 'upgrade';
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }

   # Web Frontend Proxy
   location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection 'upgrade';
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```
   Enable SSL with Certbot: `sudo certbot --nginx -d app.ordino.in`

---

## 4. Rollback Runbook

If a critical defect or outage occurs post-deployment:

### 4.1 Application Rollback (Docker)

1. **Revert to Previous Git Tag / Image:**
   ```bash
   cd /opt/ordino
   git checkout tags/v0.9.9
   docker compose build
   docker compose up -d --no-deps api web
   ```
2. **Verify Health Endpoint:**
   ```bash
   curl -f http://localhost:4000/api/v1/health
   ```

### 4.2 Application Rollback (PM2 Bare-Metal)

1. **Switch Working Tree to Known Stable Release:**
   ```bash
   cd /opt/ordino
   git checkout tags/v0.9.9
   pnpm build
   pm2 reload all
   ```

### 4.3 Database Migration Rollback Strategy

1. **Rule of Expand & Contract:**
   - Never drop columns or rename active database fields in a single release.
   - Add new nullable columns first (Expand), deploy new application version, migrate data, then drop old columns in a subsequent release (Contract).
2. **If Migration Corrupted Data:**
   - Stop application traffic immediately (`pm2 stop all` or `docker compose stop api web`).
   - Identify latest verified pre-migration backup (`backups/ordino_<timestamp>.dump`).
   - Execute restore:
     ```bash
     node scripts/restore-db.cjs backups/ordino_autonex_<timestamp>.dump autonex
     ```
   - Restart services and audit row parity.

---

## 5. Monitoring, Logging & Health Checks

1. **Liveness & Readiness Health Endpoint:**
   - URL: `GET /api/v1/health`
   - Monitored by: Docker Compose healthcheck, AWS ALB target groups, or UptimeRobot.
   - Reports database connection status and Redis status.
2. **Application Log Monitoring:**
   - Structured JSON logs output to standard output (`stdout`).
   - Monitored via `docker compose logs -f api` or `pm2 logs ordino-api`.
3. **Automated Error Alerting:**
   - Configure Sentry or CloudWatch log metric filters on `level: "error"` and `level: "fatal"`.

---

_ORDINO — Powered by AutoNex Technologies_  
_Every Order. Every Operation. One Platform._
