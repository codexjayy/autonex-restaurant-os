#!/usr/bin/env node
/**
 * ORDINO — Platform-Independent Automated Database Backup Utility
 * Brand: ORDINO — Powered by AutoNex Technologies
 * Tagline: Every Order. Every Operation. One Platform.
 *
 * Usage:
 *   node scripts/backup-db.cjs [backup_dir] [retention_days]
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const crypto = require('crypto');

const BACKUP_DIR = process.argv[2] || 'backups';
const RETENTION_DAYS = parseInt(process.argv[3] || '14', 10);

console.log('==================================================');
console.log(' ORDINO — Automated Database Backup Utility       ');
console.log(' Brand: ORDINO — Powered by AutoNex Technologies  ');
console.log('==================================================\n');

// Read .env file for database connection
const projectRoot = path.resolve(__dirname, '..');
const envFile = fs.existsSync(path.join(projectRoot, '.env'))
  ? path.join(projectRoot, '.env')
  : path.join(projectRoot, '.env.example');

let dbUrl =
  process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;

if (!dbUrl && fs.existsSync(envFile)) {
  const envContent = fs.readFileSync(envFile, 'utf8');
  const m1 = envContent.match(/^DATABASE_MIGRATION_URL=(.+)$/m);
  const m2 = envContent.match(/^DATABASE_ADMIN_URL=(.+)$/m);
  const m3 = envContent.match(/^DATABASE_URL=(.+)$/m);
  dbUrl = (m1 && m1[1].trim()) || (m2 && m2[1].trim()) || (m3 && m3[1].trim());
}

if (!dbUrl) {
  console.error('Error: Could not locate database URL in environment or .env.');
  process.exit(1);
}

// Parse PostgreSQL URL: postgresql://[user[:pass]@]host[:port]/dbname
const parsed = new URL(dbUrl);
const dbUser = decodeURIComponent(parsed.username || 'postgres');
const dbPass = decodeURIComponent(parsed.password || '');
const dbHost = parsed.hostname || 'localhost';
const dbPort = parsed.port || '5432';
const dbName = parsed.pathname.replace(/^\//, '') || 'autonex';

const targetDir = path.resolve(projectRoot, BACKUP_DIR);
if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
}

const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const backupFileName = `ordino_${dbName}_${timestamp}.dump`;
const backupFilePath = path.join(targetDir, backupFileName);

console.log(`Target Database : ${dbName} on ${dbHost}:${dbPort} (User: ${dbUser})`);
console.log(`Backup File     : ${backupFilePath}`);

// Locate pg_dump executable
function findPgDump() {
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\15\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\14\\bin\\pg_dump.exe',
      'C:\\Program Files (x86)\\PostgreSQL\\18\\bin\\pg_dump.exe',
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }

  const check = spawnSync('pg_dump', ['--version'], { shell: false });
  if (check.status === 0) return 'pg_dump';
  return null;
}

const pgDumpBin = findPgDump();
if (!pgDumpBin) {
  console.error(
    'Error: pg_dump executable not found on system PATH or default installation locations.',
  );
  process.exit(1);
}

console.log(`Executing pg_dump (${pgDumpBin}) in custom compressed archive format (-F c)...`);
const startTime = Date.now();

const args = [
  '-h',
  dbHost,
  '-p',
  dbPort,
  '-U',
  dbUser,
  '-F',
  'c',
  '-b',
  '-v',
  '-f',
  backupFilePath,
  dbName,
];

const result = spawnSync(pgDumpBin, args, {
  env: { ...process.env, PGPASSWORD: dbPass },
  stdio: ['ignore', 'inherit', 'inherit'],
});

if (result.status !== 0) {
  console.error(`\nBackup failed with exit code ${result.status}`);
  process.exit(1);
}

const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
const stats = fs.statSync(backupFilePath);
const sizeKb = (stats.size / 1024).toFixed(2);

// Compute SHA-256 Checksum
const fileBuffer = fs.readFileSync(backupFilePath);
const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex').toUpperCase();

// Write metadata manifest
const manifest = {
  product: 'ORDINO',
  brand: 'ORDINO — Powered by AutoNex Technologies',
  version: '1.0.0',
  backupFileName,
  database: dbName,
  host: dbHost,
  port: dbPort,
  createdAt: new Date().toISOString(),
  durationSeconds: parseFloat(durationSec),
  sizeBytes: stats.size,
  sizeKb: parseFloat(sizeKb),
  sha256,
  format: 'custom-compressed (-F c)',
};
fs.writeFileSync(path.join(targetDir, `${backupFileName}.json`), JSON.stringify(manifest, null, 2));

console.log('\n✓ BACKUP COMPLETED SUCCESSFULLY!');
console.log(`  File Size : ${sizeKb} KB`);
console.log(`  Duration  : ${durationSec}s`);
console.log(`  SHA-256   : ${sha256}`);
console.log(`  Manifest  : ${backupFileName}.json`);

// Pruning old backups
console.log(`\nPruning backups older than ${RETENTION_DAYS} days...`);
const cutoffMs = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
const files = fs.readdirSync(targetDir);
for (const file of files) {
  if (file.endsWith('.dump') || file.endsWith('.json') || file.endsWith('.sql')) {
    const filePath = path.join(targetDir, file);
    const fStat = fs.statSync(filePath);
    if (fStat.mtimeMs < cutoffMs) {
      console.log(`  Removing stale backup: ${file}`);
      fs.unlinkSync(filePath);
    }
  }
}

console.log('✓ Backup procedure complete.');
