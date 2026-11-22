#!/usr/bin/env node
/**
 * ORDINO — Platform-Independent Automated Database Restore Utility
 * Brand: ORDINO — Powered by AutoNex Technologies
 * Tagline: Every Order. Every Operation. One Platform.
 *
 * Usage:
 *   node scripts/restore-db.cjs [backup_file] [target_db] [--force]
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const readline = require('readline');

const args = process.argv.slice(2);
let backupFileArg = args.find(
  (a) => !a.startsWith('--') && (a.endsWith('.dump') || a.endsWith('.sql')),
);
let targetDbArg = args.find(
  (a) => !a.startsWith('--') && !a.endsWith('.dump') && !a.endsWith('.sql'),
);
const isForce = args.includes('--force');

console.log('==================================================');
console.log(' ORDINO — Automated Database Restore Utility      ');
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

const parsed = new URL(dbUrl);
const dbUser = decodeURIComponent(parsed.username || 'postgres');
const dbPass = decodeURIComponent(parsed.password || '');
const dbHost = parsed.hostname || 'localhost';
const dbPort = parsed.port || '5432';
const targetDb = targetDbArg || parsed.pathname.replace(/^\//, '') || 'autonex';

// Find backup file if not specified
if (!backupFileArg) {
  const backupsDir = path.join(projectRoot, 'backups');
  if (fs.existsSync(backupsDir)) {
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.endsWith('.dump') || f.endsWith('.sql'))
      .map((f) => ({ name: f, time: fs.statSync(path.join(backupsDir, f)).mtimeMs }))
      .sort((a, b) => b.time - a.time);
    if (files.length > 0) {
      backupFileArg = path.join(backupsDir, files[0].name);
      console.log(`Auto-selected latest backup: ${files[0].name}`);
    }
  }
}

if (!backupFileArg || !fs.existsSync(backupFileArg)) {
  console.error(`Error: Backup file not found: ${backupFileArg}`);
  process.exit(1);
}

const stats = fs.statSync(backupFileArg);
const sizeKb = (stats.size / 1024).toFixed(2);
console.log(`Target Database : ${targetDb} on ${dbHost}:${dbPort} (User: ${dbUser})`);
console.log(`Source Backup   : ${backupFileArg} (${sizeKb} KB)`);

// Locate pg_restore executable
function findPgRestore() {
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\15\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\14\\bin\\pg_restore.exe',
      'C:\\Program Files (x86)\\PostgreSQL\\18\\bin\\pg_restore.exe',
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }

  const check = spawnSync('pg_restore', ['--version'], { shell: false });
  if (check.status === 0) return 'pg_restore';
  return null;
}

const pgRestoreBin = findPgRestore();
if (!pgRestoreBin) {
  console.error(
    'Error: pg_restore executable not found on system PATH or default installation locations.',
  );
  process.exit(1);
}

async function executeRestore() {
  console.log(`\nExecuting pg_restore into database "${targetDb}"...`);
  const startTime = Date.now();

  const restoreArgs = [
    '-h',
    dbHost,
    '-p',
    dbPort,
    '-U',
    dbUser,
    '-d',
    targetDb,
    '--clean',
    '--if-exists',
    '--no-owner',
    '-v',
    backupFileArg,
  ];

  const result = spawnSync(pgRestoreBin, restoreArgs, {
    env: { ...process.env, PGPASSWORD: dbPass },
    stdio: ['ignore', 'inherit', 'inherit'],
  });

  // Note: pg_restore returns 0 on perfect restore, or 1 if non-critical warnings (like table didn't exist to drop) occur
  if (result.status !== 0 && result.status !== 1) {
    console.error(`\nRestore failed with exit code ${result.status}`);
    process.exit(1);
  }

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log('\n✓ DATABASE RESTORE COMPLETED SUCCESSFULLY!');
  console.log(`  Target Database : ${targetDb}`);
  console.log(`  Duration        : ${durationSec}s`);
}

if (isForce) {
  executeRestore();
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question(
    `\nWARNING: Restoring will overwrite data in target database "${targetDb}".\nType "CONFIRM_RESTORE" to proceed: `,
    (answer) => {
      rl.close();
      if (answer.trim() === 'CONFIRM_RESTORE') {
        executeRestore();
      } else {
        console.log('Restore aborted by user.');
      }
    },
  );
}
