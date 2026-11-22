# PostgreSQL Continuous Archiving & Point-In-Time Recovery (PITR) Runbook

**Product:** ORDINO — Powered by AutoNex Technologies  
**Target:** Production PostgreSQL 16 / 17 / 18 Environments

---

## 1. Overview & RPO / RTO Specifications

For mission-critical restaurant operations, database resilience requires two tiers of disaster recovery:

1. **Tier 1: Scheduled Logical / Custom Backups (Automated)**
   - Tool: `pnpm db:backup` (`scripts/backup-db.cjs`)
   - Format: PostgreSQL Custom Archive (`-F c`) with SHA-256 manifest.
   - Recovery Time Objective (RTO): **< 3 seconds** (Measured: 1.70s for 15MB dataset).
   - Recovery Point Objective (RPO): Equal to scheduled dump interval (e.g., **1 hour** if scheduled hourly, **24 hours** if daily).

2. **Tier 2: Continuous Write-Ahead Log (WAL) Archiving & PITR (Production Cloud / Bare-Metal)**
   - Enables restoration to an **exact second** prior to an incident (e.g., accidental table truncation).
   - Target RPO: **< 15 minutes** (governed by `archive_timeout`).

> [!WARNING]
> By default, standard PostgreSQL installations have `archive_mode = off`. Point-in-Time Recovery requires enabling continuous WAL archiving as detailed below.

---

## 2. Enabling Continuous WAL Archiving in Production

### Step 2.1: Locate `postgresql.conf`

- **Linux (Ubuntu/Debian):** `/etc/postgresql/<version>/main/postgresql.conf`
- **Windows:** `C:\Program Files\PostgreSQL\<version>\data\postgresql.conf`
- **Docker:** Mounted via volume into `/var/lib/postgresql/data/` or passed via command flags.

### Step 2.2: Configure WAL Archiving Parameters

Add or update the following directives in `postgresql.conf`:

```conf
# -------------------------------------------------------------
# ORDINO Production WAL Archiving & PITR Configuration
# -------------------------------------------------------------
wal_level = replica                  # Enables WAL data required for archiving and standby
archive_mode = on                     # Activates WAL archiving
archive_command = 'test ! -f /var/lib/postgresql/wal_archive/%f && cp %p /var/lib/postgresql/wal_archive/%f'
archive_timeout = 900                 # Force WAL switch every 15 minutes (ensures max 15-min RPO)
max_wal_senders = 10
```

_(On Windows, replace the command with: `copy "%p" "C:\\ordino_wal_archive\\%f"`)_

### Step 2.3: Restart PostgreSQL Service

- **Linux:** `sudo systemctl restart postgresql`
- **Windows:** `Restart-Service postgresql-x64-18`
- **Docker:** `docker compose restart postgres`

### Step 2.4: Verify Archiving Status

Execute via `psql` or administrative connection:

```sql
SELECT name, setting FROM pg_settings WHERE name IN ('archive_mode', 'wal_level', 'archive_command', 'archive_timeout');
```

Verify that `archive_mode` returns `on` and files are appearing in the archive directory.

---

## 3. Offsite Archiving via Cloud Object Storage (S3 / GCS)

For production deployments on AWS, GCP, or DigitalOcean, use tools such as **pgBackRest** or **wal-g** to stream WAL segments directly to encrypted object storage:

```bash
# Example using wal-g with AWS S3
wal-g backup-push /var/lib/postgresql/data
# In postgresql.conf:
archive_command = 'wal-g wal-push %p'
```

---

## 4. Point-In-Time Recovery (PITR) Procedure

To restore the database to an exact historical timestamp:

### Step 1: Stop PostgreSQL Service

```bash
sudo systemctl stop postgresql
```

### Step 2: Backup the Current Data Directory

```bash
mv /var/lib/postgresql/data /var/lib/postgresql/data_damaged_backup
```

### Step 3: Restore Base Backup

Restore the most recent base backup directory or uncompress the backup snapshot.

### Step 4: Create `recovery.signal`

Create an empty signal file in the data directory:

```bash
touch /var/lib/postgresql/data/recovery.signal
```

### Step 5: Configure Recovery Target in `postgresql.conf`

```conf
restore_command = 'cp /var/lib/postgresql/wal_archive/%f "%p"'
recovery_target_time = '2026-11-19 14:30:00'   # Exact target timestamp
recovery_target_action = 'promote'             # Promote to read-write once recovered
```

### Step 6: Start PostgreSQL and Verify

```bash
sudo systemctl start postgresql
```

Monitor logs (`/var/log/postgresql/`) as PostgreSQL replays WAL segments up to the exact requested second. Once complete, PostgreSQL removes `recovery.signal` and transitions to normal operation.

---

## 5. RPO / RTO Truth Matrix

| Scenario                               | Setup                                         | RTO             | RPO              |
| -------------------------------------- | --------------------------------------------- | --------------- | ---------------- |
| **Automated Custom Archive (`.dump`)** | `pnpm db:backup` daily at 02:00 AM            | **< 3 seconds** | **24 hours**     |
| **Hourly Automated Snapshots**         | Task Scheduler / Cron every 1 hour            | **< 3 seconds** | **1 hour**       |
| **Continuous WAL Archiving + PITR**    | `archive_mode = on` + `archive_timeout = 900` | **< 5 minutes** | **< 15 minutes** |

---

_ORDINO — Powered by AutoNex Technologies_  
_Every Order. Every Operation. One Platform._
