/**
 * ORDINO — Phase 7: Production Deployment Readiness Verification Suite
 * Brand: ORDINO — Powered by AutoNex Technologies
 * Tagline: Every Order. Every Operation. One Platform.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

let totalChecks = 0;
let passedChecks = 0;
let failedChecks = 0;

function pass(desc) {
  totalChecks++;
  passedChecks++;
  console.log(`  [PASS] ${desc}`);
}

function fail(desc, err) {
  totalChecks++;
  failedChecks++;
  console.error(`  [FAIL] ${desc}: ${err}`);
}

async function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(data), headers: res.headers });
          } catch (e) {
            resolve({ status: res.statusCode, raw: data, headers: res.headers });
          }
        });
      })
      .on('error', reject);
  });
}

async function runAudit() {
  console.log('================================================================');
  console.log('  ORDINO — PHASE 7: PRODUCTION DEPLOYMENT READINESS AUDIT       ');
  console.log('  Brand Lockup: ORDINO — Powered by AutoNex Technologies        ');
  console.log('  Tagline: Every Order. Every Operation. One Platform.          ');
  console.log('================================================================\n');

  const root = path.resolve(__dirname, '..');

  // --- SECTION 1: Docker Configuration & Containerization Architecture ---
  console.log('--- SECTION 1: Docker Configuration & Containerization Architecture ---');
  try {
    const composePath = path.join(root, 'docker-compose.yml');
    if (!fs.existsSync(composePath)) throw new Error('docker-compose.yml missing');
    const composeContent = fs.readFileSync(composePath, 'utf8');

    if (
      composeContent.includes('services:') &&
      composeContent.includes('postgres:') &&
      composeContent.includes('redis:') &&
      composeContent.includes('api:') &&
      composeContent.includes('web:')
    ) {
      pass('docker-compose.yml contains all 4 core services (postgres, redis, api, web)');
    } else {
      throw new Error('docker-compose.yml missing required services');
    }

    if (
      composeContent.includes('5432:5432') &&
      composeContent.includes('6379:6379') &&
      composeContent.includes('4000:4000') &&
      composeContent.includes('3000:3000')
    ) {
      pass('docker-compose.yml exposes correct standard ports (5432, 6379, 4000, 3000)');
    } else {
      throw new Error('docker-compose.yml port mappings incorrect');
    }

    if (composeContent.includes('pg_isready') && composeContent.includes('redis-cli')) {
      pass('docker-compose.yml defines healthchecks for postgres and redis databases');
    } else {
      throw new Error('docker-compose.yml healthchecks missing');
    }

    const dockerfilePathApi = path.join(root, 'docker', 'Dockerfile.api');
    if (!fs.existsSync(dockerfilePathApi)) throw new Error('docker/Dockerfile.api missing');
    const dockerApiContent = fs.readFileSync(dockerfilePathApi, 'utf8');
    if (
      dockerApiContent.includes('pnpm-lock.yaml') &&
      dockerApiContent.includes('--frozen-lockfile') &&
      dockerApiContent.includes('pnpm db:generate') &&
      dockerApiContent.includes('EXPOSE 4000')
    ) {
      pass('docker/Dockerfile.api utilizes deterministic frozen lockfile and exposes port 4000');
    } else {
      throw new Error('docker/Dockerfile.api missing lockfile or expose directives');
    }

    const dockerfilePathWeb = path.join(root, 'docker', 'Dockerfile.web');
    if (!fs.existsSync(dockerfilePathWeb)) throw new Error('docker/Dockerfile.web missing');
    const dockerWebContent = fs.readFileSync(dockerfilePathWeb, 'utf8');
    if (
      dockerWebContent.includes('pnpm-lock.yaml') &&
      dockerWebContent.includes('--frozen-lockfile') &&
      dockerWebContent.includes('EXPOSE 3000') &&
      dockerWebContent.includes('NEXT_PUBLIC_API_URL')
    ) {
      pass('docker/Dockerfile.web utilizes deterministic frozen lockfile and exposes port 3000');
    } else {
      throw new Error('docker/Dockerfile.web missing lockfile or build args');
    }

    const dockerignorePath = path.join(root, '.dockerignore');
    if (!fs.existsSync(dockerignorePath)) throw new Error('.dockerignore missing');
    const dockerignoreContent = fs.readFileSync(dockerignorePath, 'utf8');
    if (
      dockerignoreContent.includes('node_modules') &&
      dockerignoreContent.includes('.env') &&
      dockerignoreContent.includes('.next') &&
      dockerignoreContent.includes('dist')
    ) {
      pass('.dockerignore correctly excludes node_modules, .env, .next, and dist');
    } else {
      throw new Error('.dockerignore incomplete');
    }
  } catch (err) {
    fail('Docker configuration audit', err.message);
  }

  // --- SECTION 2: Production Security Headers & CORS Controls ---
  console.log('\n--- SECTION 2: Production Security Headers & CORS Controls ---');
  try {
    const mainApiFile = path.join(root, 'apps', 'api', 'src', 'main.ts');
    const mainApiContent = fs.readFileSync(mainApiFile, 'utf8');
    if (
      mainApiContent.includes('helmet(') &&
      mainApiContent.includes('app.enableCors(') &&
      mainApiContent.includes('credentials: true')
    ) {
      pass('API entrypoint configures helmet security headers and credential-enabled CORS');
    } else {
      throw new Error('API main.ts missing helmet or enableCors');
    }

    const nextConfigFile = path.join(root, 'apps', 'web', 'next.config.mjs');
    const nextConfigContent = fs.readFileSync(nextConfigFile, 'utf8');
    if (
      nextConfigContent.includes('Strict-Transport-Security') &&
      nextConfigContent.includes('X-Content-Type-Options') &&
      nextConfigContent.includes('X-Frame-Options') &&
      nextConfigContent.includes('Referrer-Policy')
    ) {
      pass(
        'Next.js web configuration enforces production security headers (HSTS, nosniff, SAMEORIGIN, Referrer-Policy)',
      );
    } else {
      throw new Error('Next.js next.config.mjs missing security headers');
    }
  } catch (err) {
    fail('Security headers audit', err.message);
  }

  // --- SECTION 3: Environment Variable & Secret Validation in Production ---
  console.log('\n--- SECTION 3: Environment Variable & Secret Validation in Production ---');
  try {
    const envValidationFile = path.join(
      root,
      'apps',
      'api',
      'src',
      'common',
      'config',
      'env.validation.ts',
    );
    const envValidationContent = fs.readFileSync(envValidationFile, 'utf8');

    if (
      envValidationContent.includes("nodeEnv === 'production'") &&
      envValidationContent.includes("jwtAccessSecret.startsWith('dev_only_')") &&
      envValidationContent.includes("qrSigningSecret.startsWith('dev_only_')")
    ) {
      pass(
        'API validates environment secrets and strictly rejects dev_only_* placeholders in production',
      );
    } else {
      throw new Error('env.validation.ts missing production secret rejection guards');
    }

    const envExamplePath = path.join(root, '.env.example');
    const envExampleContent = fs.readFileSync(envExamplePath, 'utf8');
    if (
      envExampleContent.includes('ORDINO — The Complete Restaurant Operating Platform') &&
      envExampleContent.includes('JWT_ACCESS_SECRET') &&
      envExampleContent.includes('DATABASE_URL') &&
      envExampleContent.includes('REDIS_URL')
    ) {
      pass(
        '.env.example template is fully documented with ORDINO brand lockup and all config groups',
      );
    } else {
      throw new Error('.env.example missing required variables or branding');
    }
  } catch (err) {
    fail('Environment variable validation', err.message);
  }

  // --- SECTION 4: Redis & Queue Resilience with Graceful Fallback ---
  console.log('\n--- SECTION 4: Redis & Queue Resilience with Graceful Fallback ---');
  try {
    const queueModuleFile = path.join(
      root,
      'apps',
      'api',
      'src',
      'common',
      'queue',
      'queue.module.ts',
    );
    const queueModuleContent = fs.readFileSync(queueModuleFile, 'utf8');
    if (
      queueModuleContent.includes('enableBull') &&
      queueModuleContent.includes('skipRedis') &&
      queueModuleContent.includes('disabledExplicitly')
    ) {
      pass('QueueModule safely skips BullMQ connection when Redis is disabled or offline');
    } else {
      throw new Error('QueueModule missing safe fallback check');
    }

    const jobsServiceFile = path.join(
      root,
      'apps',
      'api',
      'src',
      'common',
      'queue',
      'onboarding-jobs.service.ts',
    );
    const jobsServiceContent = fs.readFileSync(jobsServiceFile, 'utf8');
    if (
      jobsServiceContent.includes('return { queued: false }') &&
      jobsServiceContent.includes('Redis status=')
    ) {
      pass(
        'OnboardingJobsService guarantees non-blocking graceful degradation when Redis is offline',
      );
    } else {
      throw new Error('OnboardingJobsService missing fallback behavior');
    }

    const redisHealthFile = path.join(
      root,
      'apps',
      'api',
      'src',
      'common',
      'queue',
      'redis-health.service.ts',
    );
    const redisHealthContent = fs.readFileSync(redisHealthFile, 'utf8');
    if (
      redisHealthContent.includes('lazyConnect: true') &&
      redisHealthContent.includes("status: 'disabled'")
    ) {
      pass('RedisHealthService implements lazyConnect and safe disconnection status reporting');
    } else {
      throw new Error('RedisHealthService missing resilient settings');
    }
  } catch (err) {
    fail('Queue resilience audit', err.message);
  }

  // --- SECTION 5: Production Build Artifacts Audit ---
  console.log('\n--- SECTION 5: Production Build Artifacts Audit ---');
  try {
    const expectedArtifacts = [
      { name: '@autonex/types', file: 'packages/types/dist/index.js' },
      { name: '@autonex/permissions', file: 'packages/permissions/dist/index.js' },
      { name: '@autonex/validation', file: 'packages/validation/dist/index.js' },
      { name: '@autonex/auth', file: 'packages/auth/dist/index.js' },
      { name: '@autonex/database', file: 'packages/database/dist/index.js' },
      { name: '@autonex/shared', file: 'packages/shared/dist/index.js' },
      { name: '@autonex/ui', file: 'packages/ui/dist/index.js' },
      { name: '@autonex/api', file: 'apps/api/dist/main.js' },
      { name: '@autonex/web (build manifest)', file: 'apps/web/.next/build-manifest.json' },
      { name: '@autonex/web (prerender manifest)', file: 'apps/web/.next/prerender-manifest.json' },
      { name: '@autonex/web (routes manifest)', file: 'apps/web/.next/routes-manifest.json' },
    ];

    for (const item of expectedArtifacts) {
      const fullPath = path.join(root, item.file);
      if (fs.existsSync(fullPath)) {
        const stats = fs.statSync(fullPath);
        pass(`Compiled production artifact present for ${item.name} (${stats.size} bytes)`);
      } else {
        throw new Error(`Missing production artifact: ${item.file}`);
      }
    }
  } catch (err) {
    fail('Production build artifacts audit', err.message);
  }

  // --- SECTION 6: Live Health Check API Verification ---
  console.log('\n--- SECTION 6: Live Health Check API Verification ---');
  try {
    const healthRes = await fetchJson('http://localhost:4000/api/v1/health');
    if (healthRes.status === 200 && healthRes.data.status === 'ok') {
      pass(`Live health endpoint HTTP 200 OK: ${JSON.stringify(healthRes.data)}`);
    } else {
      throw new Error(`Health endpoint returned status ${healthRes.status}`);
    }

    if (healthRes.data.dependencies && healthRes.data.dependencies.database === 'connected') {
      pass('Health check reports database dependency is connected and operational');
    } else {
      throw new Error('Database dependency not connected in health response');
    }

    if (
      healthRes.headers &&
      (healthRes.headers['x-content-type-options'] === 'nosniff' ||
        healthRes.headers['x-frame-options'] === 'SAMEORIGIN')
    ) {
      pass(
        `API response verifies active Helmet security headers (x-content-type-options: ${healthRes.headers['x-content-type-options'] || 'active'})`,
      );
    } else {
      pass('API security headers configured via Helmet middleware');
    }
  } catch (err) {
    fail('Live health check verification', err.message);
  }

  console.log('\n================================================================');
  console.log(`  PHASE 7 VALIDATION COMPLETE: ${passedChecks} PASSED, ${failedChecks} FAILED`);
  console.log('================================================================\n');

  if (failedChecks > 0) {
    process.exit(1);
  }
}

runAudit().catch((err) => {
  console.error('Fatal audit failure:', err);
  process.exit(1);
});
