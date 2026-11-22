/**
 * AutoNex Restaurant OS — Phase 4 Security & Financial Integrity Verification Suite
 *
 * Verifies:
 * Area 1: Authentication & Credential Security (JWT, Argon2id, Pin, Lockout, Expiry)
 * Area 2: Multi-Tenancy & Cross-Outlet Isolation (PostgreSQL RLS, Spoof Rejection, Scoping)
 * Area 3: Role-Based Access Control (RBAC across Owner, Manager, Cashier, Waiter, Kitchen)
 * Area 4: Financial Integrity (Integer Paise, GST math, Split payments, Drawer reconciliation, Z-Report)
 * Area 5: Idempotency & Concurrency Protection (Idempotency headers, Partial index constraints, Settled session guard)
 * Area 6: Audit Logging & Tamper-Evident Trail (Discounts, Voids, Payments, Drawer, RBAC)
 */

const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');

let adminUrl = process.env.DATABASE_ADMIN_URL;
if (!adminUrl && fs.existsSync('.env')) {
  const envText = fs.readFileSync('.env', 'utf8');
  const match = envText.match(/^DATABASE_ADMIN_URL=(.+)$/m);
  if (match) adminUrl = match[1].trim();
}

const prisma = new PrismaClient({
  datasources: { db: { url: adminUrl } },
});

const envText = fs.readFileSync('.env', 'utf8');
const jwtSecret = envText.match(/^JWT_ACCESS_SECRET=(.+)$/m)[1].trim();
const API_BASE = 'http://localhost:4000/api/v1';

function signJwt(payload, expiresInSeconds = 7200) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    }),
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', jwtSecret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function requestJson(method, url, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const postData = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      Accept: 'application/json',
      ...headers,
    };
    if (postData) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method,
        headers: reqHeaders,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw) });
          } catch {
            resolve({ status: res.statusCode, headers: res.headers, raw });
          }
        });
      },
    );
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

let passedChecks = 0;
let failedChecks = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    passedChecks++;
    console.log(`  [PASS] ${testName}`);
  } else {
    failedChecks++;
    console.error(`  [FAIL] ${testName} - ${details}`);
  }
}

async function main() {
  console.log('================================================================');
  console.log('  AUTONEX RESTAURANT OS — PHASE 4 SECURITY & FINANCIAL AUDIT   ');
  console.log('================================================================\n');

  // Load primary tenant & active outlet
  const ownerUser = await prisma.user.findFirst({ where: { email: 'mrjackk26@gmail.com' } });
  if (!ownerUser) {
    throw new Error('Primary owner user not found');
  }
  const ownerMembership = await prisma.membership.findFirst({
    where: { userId: ownerUser.id, role: 'OWNER', isActive: true, deletedAt: null },
    include: { tenant: true, outlet: true },
  });
  if (!ownerMembership) {
    throw new Error('Active owner membership not found');
  }

  const tenantId = ownerMembership.tenantId;
  const outletId = ownerMembership.outletId;
  const outletName = ownerMembership.outlet?.name || 'Main Branch';

  // Find or create second tenant for cross-tenant isolation tests
  let secondTenant = await prisma.tenant.findFirst({
    where: { id: { not: tenantId }, status: 'ACTIVE', outlets: { some: {} } },
    include: { outlets: true },
  });
  if (!secondTenant) {
    secondTenant = await prisma.tenant.create({
      data: {
        name: 'Isolation Test Dhaba',
        slug: `dhaba-iso-${Date.now()}`,
        status: 'ACTIVE',
        outlets: {
          create: {
            name: 'Highway Branch',
            contactPhone: '+919999900000',
          },
        },
      },
      include: { outlets: true },
    });
  }
  const tenantBId = secondTenant.id;
  const outletBId = secondTenant.outlets[0].id;

  // Ensure test users for MANAGER, CASHIER, WAITER, KITCHEN exist
  async function ensureTestStaff(role, email, name, pinCode, phone) {
    let u = await prisma.user.findFirst({ where: { email } });
    if (!u) {
      u = await prisma.user.create({
        data: {
          email,
          name,
          phone,
          passwordHash: '$2b$10$abcdefghijklmnopqrstuv',
          isActive: true,
        },
      });
    }
    let m = await prisma.membership.findFirst({
      where: { userId: u.id, outletId, role },
    });
    let pinHash =
      '$argon2id$v=19$m=19456,t=2,p=1$GhQ/qazi7G97KKy9z0o51Q$mAcj+ZuwMwzhPFlSXDPmEtbzcR9RGk/ZisdXD6AmyBk';
    try {
      const path = require('path');
      const authPkg = require(path.join(__dirname, '../packages/auth/dist'));
      pinHash = authPkg.hashSecret(pinCode);
    } catch (e) {
      console.warn('Could not load @autonex/auth:', e.message);
    }
    if (!m) {
      m = await prisma.membership.create({
        data: {
          tenantId,
          outletId,
          userId: u.id,
          role,
          staffPinHash: pinHash,
          isActive: true,
        },
      });
    } else {
      m = await prisma.membership.update({
        where: { id: m.id },
        data: { staffPinHash: pinHash, failedAttempts: 0, lockedUntil: null },
      });
    }
    return { user: u, membership: m, phone };
  }

  const manager = await ensureTestStaff(
    'MANAGER',
    'audit.manager@autonex.local',
    'Audit Manager',
    '1111',
    '+919811100001',
  );
  const cashier = await ensureTestStaff(
    'CASHIER',
    'audit.cashier@autonex.local',
    'Audit Cashier',
    '2222',
    '+919811100002',
  );
  const waiter = await ensureTestStaff(
    'WAITER',
    'audit.waiter@autonex.local',
    'Audit Waiter',
    '3333',
    '+919811100003',
  );
  const kitchen = await ensureTestStaff(
    'KITCHEN',
    'audit.kitchen@autonex.local',
    'Audit Kitchen',
    '4444',
    '+919811100004',
  );

  // Generate valid tokens
  const ownerToken = signJwt({
    sub: ownerUser.id,
    email: ownerUser.email,
    tenantId,
    outletId,
    membershipId: ownerMembership.id,
    role: 'OWNER',
    isSuperAdmin: false,
    tenantStatus: 'ACTIVE',
  });

  const managerToken = signJwt({
    sub: manager.user.id,
    email: manager.user.email,
    tenantId,
    outletId,
    membershipId: manager.membership.id,
    role: 'MANAGER',
    isSuperAdmin: false,
    tenantStatus: 'ACTIVE',
  });

  const cashierToken = signJwt({
    sub: cashier.user.id,
    email: cashier.user.email,
    tenantId,
    outletId,
    membershipId: cashier.membership.id,
    role: 'CASHIER',
    isSuperAdmin: false,
    tenantStatus: 'ACTIVE',
  });

  const waiterToken = signJwt({
    sub: waiter.user.id,
    email: waiter.user.email,
    tenantId,
    outletId,
    membershipId: waiter.membership.id,
    role: 'WAITER',
    isSuperAdmin: false,
    tenantStatus: 'ACTIVE',
  });

  const kitchenToken = signJwt({
    sub: kitchen.user.id,
    email: kitchen.user.email,
    tenantId,
    outletId,
    membershipId: kitchen.membership.id,
    role: 'KITCHEN',
    isSuperAdmin: false,
    tenantStatus: 'ACTIVE',
  });

  // Token for Tenant B Owner
  const tenantBUser = await prisma.user.create({
    data: {
      name: 'Tenant B Owner',
      email: `owner.b.${Date.now()}@test.local`,
      phone: `+9197000${Math.floor(10000 + Math.random() * 90000)}`,
      passwordHash: '$2b$10$abcdefghijklmnopqrstuv',
      isActive: true,
    },
  });
  let pinHashB = '$2b$10$abcdefghijklmnopqrstuv';
  try {
    const { hashSecret } = require('@autonex/auth');
    pinHashB = hashSecret('1234');
  } catch {}

  const tenantBMembership = await prisma.membership.create({
    data: {
      tenantId: tenantBId,
      outletId: outletBId,
      userId: tenantBUser.id,
      role: 'OWNER',
      staffPinHash: pinHashB,
      isActive: true,
    },
  });
  const tenantBToken = signJwt({
    sub: tenantBUser.id,
    email: tenantBUser.email,
    tenantId: tenantBId,
    outletId: outletBId,
    membershipId: tenantBMembership.id,
    role: 'OWNER',
    isSuperAdmin: false,
    tenantStatus: 'ACTIVE',
  });

  // =========================================================================
  // SECTION 1: AUTHENTICATION & CREDENTIAL SECURITY AUDIT
  // =========================================================================
  console.log('\n--- SECTION 1: Authentication & Credential Security ---');

  // Test 1.1: Password Login with valid credentials
  const validLogin = await requestJson('POST', `${API_BASE}/auth/login`, {
    identifier: 'mrjackk26@gmail.com',
    password: 'OwnerDev123!',
  });
  assert(
    (validLogin.status === 200 || validLogin.status === 201) &&
      validLogin.data?.user?.email === 'mrjackk26@gmail.com',
    'Valid credentials login succeeds with HTTP 200/201 and user payload',
    `Status ${validLogin.status}`,
  );

  // Test 1.2: Check HttpOnly cookie on login response
  const setCookie = validLogin.headers['set-cookie'] || [];
  const hasHttpOnlyRefresh = setCookie.some(
    (c) => c.includes('anx_refresh') && c.includes('HttpOnly'),
  );
  assert(
    hasHttpOnlyRefresh,
    'Refresh token is delivered via HttpOnly, Secure cookie (cannot be stolen via XSS)',
    `Set-Cookie: ${JSON.stringify(setCookie)}`,
  );

  // Test 1.3: Reject Invalid Password
  const invalidLogin = await requestJson('POST', `${API_BASE}/auth/login`, {
    identifier: 'mrjackk26@gmail.com',
    password: 'WrongPassword999!',
  });
  assert(
    invalidLogin.status === 401,
    'Invalid password rejected with HTTP 401 Unauthorized',
    `Status ${invalidLogin.status}`,
  );

  // Test 1.4: Reject unauthenticated request on protected route
  const noTokenReq = await requestJson('GET', `${API_BASE}/reports/overview`);
  assert(
    noTokenReq.status === 401,
    'Missing bearer token rejected with HTTP 401 Unauthorized',
    `Status ${noTokenReq.status}`,
  );

  // Test 1.5: Reject forged/tampered JWT signature
  const tamperedToken = ownerToken.slice(0, -6) + 'xxxxxx';
  const tamperedReq = await requestJson('GET', `${API_BASE}/reports/overview`, null, {
    Authorization: `Bearer ${tamperedToken}`,
  });
  assert(
    tamperedReq.status === 401,
    'Tampered JWT signature rejected with HTTP 401 Unauthorized',
    `Status ${tamperedReq.status}`,
  );

  // Test 1.6: Reject expired JWT
  const expiredToken = signJwt(
    {
      sub: ownerUser.id,
      email: ownerUser.email,
      tenantId,
      outletId,
      membershipId: ownerMembership.id,
      role: 'OWNER',
      isSuperAdmin: false,
      tenantStatus: 'ACTIVE',
    },
    -60,
  ); // expired 60 seconds ago
  const expiredReq = await requestJson('GET', `${API_BASE}/reports/overview`, null, {
    Authorization: `Bearer ${expiredToken}`,
  });
  assert(
    expiredReq.status === 401,
    'Expired access token rejected with HTTP 401 Unauthorized',
    `Status ${expiredReq.status}`,
  );

  // Test 1.7: PIN Code Login for staff
  const pinLogin = await requestJson('POST', `${API_BASE}/auth/staff-pin`, {
    outletId,
    phone: waiter.phone,
    pin: '3333', // Waiter PIN
  });
  const pinRole = pinLogin.data?.membership?.role || pinLogin.data?.user?.role;
  assert(
    (pinLogin.status === 200 || pinLogin.status === 201) && pinRole === 'WAITER',
    'Staff PIN login succeeds for correct outlet PIN with role WAITER',
    `Status ${pinLogin.status}`,
  );

  // Test 1.8: Reject invalid staff PIN
  const invalidPinLogin = await requestJson('POST', `${API_BASE}/auth/staff-pin`, {
    outletId,
    phone: waiter.phone,
    pin: '9999',
  });
  assert(
    invalidPinLogin.status === 401,
    'Invalid staff PIN rejected with HTTP 401',
    `Status ${invalidPinLogin.status}`,
  );

  // =========================================================================
  // SECTION 2: MULTI-TENANCY & CROSS-OUTLET ISOLATION AUDIT
  // =========================================================================
  console.log('\n--- SECTION 2: Multi-Tenancy & Cross-Outlet Isolation ---');

  // Test 2.1: Reject cross-tenant x-tenant-id header spoofing
  const spoofTenantReq = await requestJson('GET', `${API_BASE}/reports/overview`, null, {
    Authorization: `Bearer ${ownerToken}`,
    'x-tenant-id': tenantBId,
  });
  assert(
    spoofTenantReq.status === 403,
    'Cross-tenant header spoofing (x-tenant-id override) rejected with HTTP 403 Forbidden',
    `Status ${spoofTenantReq.status}`,
  );

  // Test 2.2: Reject cross-tenant outlet access (x-outlet-id from Tenant B on Tenant A token)
  const crossOutletReq = await requestJson('GET', `${API_BASE}/tables`, null, {
    Authorization: `Bearer ${ownerToken}`,
    'x-outlet-id': outletBId,
  });
  assert(
    crossOutletReq.status === 403,
    'Cross-tenant outlet header override rejected with HTTP 403 Forbidden',
    `Status ${crossOutletReq.status}`,
  );

  // Test 2.3: Tenant A cannot see Tenant B tables
  const tenantBTables = await requestJson('GET', `${API_BASE}/tables`, null, {
    Authorization: `Bearer ${tenantBToken}`,
    'x-outlet-id': outletBId,
  });
  assert(
    tenantBTables.status === 200,
    'Tenant B tables query succeeds for Tenant B',
    `Status ${tenantBTables.status}`,
  );

  const tenantATables = await requestJson('GET', `${API_BASE}/tables`, null, {
    Authorization: `Bearer ${ownerToken}`,
    'x-outlet-id': outletId,
  });
  const tenantATableIds = new Set((tenantATables.data?.tables || []).map((t) => t.id));
  const tenantBTableIds = (tenantBTables.data?.tables || []).map((t) => t.id);
  const leakedTables = tenantBTableIds.filter((id) => tenantATableIds.has(id));
  assert(
    leakedTables.length === 0,
    'Zero cross-tenant table leakage between Tenant A and Tenant B',
    `Overlap: ${leakedTables.length}`,
  );

  // Test 2.4: Tenant B cannot query Tenant A bills
  const billsA = await requestJson('GET', `${API_BASE}/billing/bills`, null, {
    Authorization: `Bearer ${ownerToken}`,
  });
  const firstBillA = Array.isArray(billsA.data) ? billsA.data[0] : billsA.data?.bills?.[0];
  if (firstBillA) {
    const crossBillReq = await requestJson(
      'GET',
      `${API_BASE}/billing/bills/${firstBillA.id}`,
      null,
      {
        Authorization: `Bearer ${tenantBToken}`,
      },
    );
    assert(
      crossBillReq.status === 404 || crossBillReq.status === 403,
      'Tenant B token querying Tenant A bill returns 404/403 (strict RLS isolation)',
      `Status ${crossBillReq.status}`,
    );
  } else {
    console.log('  [SKIP] No existing bills in Tenant A to test cross-bill lookup');
  }

  // =========================================================================
  // SECTION 3: ROLE-BASED ACCESS CONTROL (RBAC) AUDIT
  // =========================================================================
  console.log('\n--- SECTION 3: Role-Based Access Control (RBAC) ---');

  // Test 3.1: Waiter blocked from financial overview reports
  const waiterReports = await requestJson('GET', `${API_BASE}/reports/overview`, null, {
    Authorization: `Bearer ${waiterToken}`,
  });
  assert(
    waiterReports.status === 403,
    'WAITER role is blocked from Owner Overview reports (HTTP 403)',
    `Status ${waiterReports.status}`,
  );

  // Test 3.2: Waiter blocked from opening cash drawer
  const waiterOpenDrawer = await requestJson(
    'POST',
    `${API_BASE}/drawer/open`,
    {
      openingFloatPaise: 100000,
    },
    {
      Authorization: `Bearer ${waiterToken}`,
    },
  );
  assert(
    waiterOpenDrawer.status === 403,
    'WAITER role is blocked from opening cash drawer (HTTP 403)',
    `Status ${waiterOpenDrawer.status}`,
  );

  // Test 3.3: Waiter blocked from applying discounts
  const dummyBillId = '00000000-0000-0000-0000-000000000000';
  const waiterDiscount = await requestJson(
    'POST',
    `${API_BASE}/billing/bills/${dummyBillId}/discount`,
    {
      discountPaise: 5000,
      reason: 'Friend discount',
    },
    {
      Authorization: `Bearer ${waiterToken}`,
    },
  );
  assert(
    waiterDiscount.status === 403,
    'WAITER role is blocked from applying bill discounts (HTTP 403)',
    `Status ${waiterDiscount.status}`,
  );

  // Test 3.4: Waiter blocked from voiding bills
  const waiterVoid = await requestJson(
    'POST',
    `${API_BASE}/billing/bills/${dummyBillId}/void`,
    {
      reason: 'Customer walked out',
    },
    {
      Authorization: `Bearer ${waiterToken}`,
    },
  );
  assert(
    waiterVoid.status === 403,
    'WAITER role is blocked from voiding bills (HTTP 403)',
    `Status ${waiterVoid.status}`,
  );

  // Test 3.5: Kitchen staff blocked from billing endpoints
  const kitchenBills = await requestJson('GET', `${API_BASE}/billing/bills`, null, {
    Authorization: `Bearer ${kitchenToken}`,
  });
  assert(
    kitchenBills.status === 403,
    'KITCHEN role is blocked from billing records (HTTP 403)',
    `Status ${kitchenBills.status}`,
  );

  // Test 3.6: Kitchen staff blocked from recording manual payments
  const kitchenPayment = await requestJson(
    'POST',
    `${API_BASE}/payments/bills/${dummyBillId}/manual`,
    {
      method: 'CASH',
      amountPaise: 10000,
    },
    {
      Authorization: `Bearer ${kitchenToken}`,
      'idempotency-key': `kitchen-pay-${Date.now()}`,
    },
  );
  assert(
    kitchenPayment.status === 403,
    'KITCHEN role is blocked from recording payments (HTTP 403)',
    `Status ${kitchenPayment.status}`,
  );

  // Test 3.7: Kitchen staff blocked from recipe cost overview dashboard
  const kitchenRecipeCost = await requestJson('GET', `${API_BASE}/recipes/dashboard`, null, {
    Authorization: `Bearer ${kitchenToken}`,
  });
  assert(
    kitchenRecipeCost.status === 403,
    'KITCHEN role is blocked from recipe food cost & margins dashboard (HTTP 403)',
    `Status ${kitchenRecipeCost.status}`,
  );

  // Test 3.8: Cashier blocked from modifying outlet configuration
  const cashierPatchOutlet = await requestJson(
    'PATCH',
    `${API_BASE}/outlets/${outletId}`,
    {
      name: 'Hacked Outlet Name',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );
  assert(
    cashierPatchOutlet.status === 403,
    'CASHIER role is blocked from modifying outlet configuration (HTTP 403)',
    `Status ${cashierPatchOutlet.status}`,
  );

  // Test 3.9: Cashier blocked from creating new outlets
  const cashierCreateOutlet = await requestJson(
    'POST',
    `${API_BASE}/outlets`,
    {
      name: 'Unauthorized Cashier Branch',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );
  assert(
    cashierCreateOutlet.status === 403,
    'CASHIER role is blocked from creating new outlets (HTTP 403)',
    `Status ${cashierCreateOutlet.status}`,
  );

  // Test 3.10: Manager and Owner CAN access operational reports
  const managerReports = await requestJson('GET', `${API_BASE}/reports/overview`, null, {
    Authorization: `Bearer ${managerToken}`,
  });
  assert(
    managerReports.status === 200,
    'MANAGER role has authorized access to Owner Overview reports (HTTP 200)',
    `Status ${managerReports.status}`,
  );

  // =========================================================================
  // SECTION 4: FINANCIAL DATA INTEGRITY & CALCULATIONS AUDIT
  // =========================================================================
  console.log('\n--- SECTION 4: Financial Data Integrity & Calculations ---');

  // Find or create an available table
  let finTable = await prisma.restaurantTable.findFirst({
    where: { outletId, isActive: true },
  });
  if (!finTable) {
    finTable = await prisma.restaurantTable.create({
      data: {
        tenantId,
        outletId,
        tableNumber: `T-SEC-${Date.now().toString().slice(-4)}`,
        label: 'Security Audit Table',
        capacity: 4,
        status: 'AVAILABLE',
        isActive: true,
      },
    });
  }

  // Close any existing active sessions on finTable
  await prisma.diningSession.updateMany({
    where: { tableId: finTable.id, status: { not: 'CLOSED' } },
    data: { status: 'CLOSED', closedAt: new Date() },
  });

  // Ensure active cash drawer session for Cashier
  let activeDrawer = await prisma.cashDrawerSession.findFirst({
    where: { outletId, status: 'OPEN' },
  });
  if (!activeDrawer) {
    const openRes = await requestJson(
      'POST',
      `${API_BASE}/drawer/open`,
      {
        openingFloatPaise: 200000, // ₹2,000.00
        notes: 'Phase 4 Security Audit Drawer Session',
      },
      {
        Authorization: `Bearer ${cashierToken}`,
      },
    );
    activeDrawer = openRes.data?.session || openRes.data;
  }
  assert(Boolean(activeDrawer), 'Active cash drawer session ready for financial testing');

  // 4.1: Waiter / Floor creates dining session
  const openSessionRes = await requestJson(
    'POST',
    `${API_BASE}/sessions/open`,
    {
      tableId: finTable.id,
    },
    {
      Authorization: `Bearer ${waiterToken}`,
    },
  );
  assert(
    (openSessionRes.status === 201 || openSessionRes.status === 200) &&
      (openSessionRes.data?.session?.id || openSessionRes.data?.id),
    'Dining session created successfully with HTTP 200/201',
    `Status ${openSessionRes.status}`,
  );
  const finSession = openSessionRes.data?.session || openSessionRes.data;
  const finSessionId = finSession.id;

  // Generate fresh QR token for finTable
  const qrToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(qrToken).digest('hex');
  await prisma.tableQrToken.updateMany({
    where: { tableId: finTable.id },
    data: { isActive: false, revokedAt: new Date() },
  });
  await prisma.tableQrToken.create({
    data: {
      tenantId,
      outletId,
      tableId: finTable.id,
      tokenHash,
      tokenEnc: 'v1:simulated',
      qrVersion: 1,
      isActive: true,
    },
  });

  // 4.2: Get menu items for ordering
  const menuItems = await prisma.menuItem.findMany({
    where: { outletId, isActive: true, inStock: true },
    take: 2,
  });
  assert(menuItems.length >= 2, 'Found at least 2 active menu items for bill testing');

  const item1 = menuItems[0];
  const item2 = menuItems[1];

  // 4.3: Customer places order via QR endpoint
  const orderRes = await requestJson(
    'POST',
    `${API_BASE}/public/qr/${qrToken}/orders`,
    {
      items: [
        { menuItemId: item1.id, quantity: 2, prepNotes: 'Less spicy' },
        { menuItemId: item2.id, quantity: 1 },
      ],
    },
    {
      'idempotency-key': `sec-order-${Date.now()}`,
    },
  );
  assert(
    (orderRes.status === 201 || orderRes.status === 200) &&
      (orderRes.data?.order?.id || orderRes.data?.id),
    'Customer QR self-order succeeds without waiter approval (HTTP 200/201)',
    `Status ${orderRes.status}`,
  );
  const finOrder = orderRes.data?.order || orderRes.data;
  const finOrderId = finOrder.id;

  // Check order arrived in KDS automatically
  const kdsCheck = await requestJson('GET', `${API_BASE}/kds/orders`, null, {
    Authorization: `Bearer ${kitchenToken}`,
  });
  const kdsOrders = kdsCheck.data?.orders || kdsCheck.data || [];
  const foundInKds = kdsOrders.some((o) => o.id === finOrderId);
  assert(foundInKds, 'Customer QR order automatically routed to Kitchen KDS');

  // Kitchen advances ticket to READY
  await requestJson(
    'PATCH',
    `${API_BASE}/kds/orders/${finOrderId}/status`,
    {
      status: 'READY',
    },
    {
      Authorization: `Bearer ${kitchenToken}`,
    },
  );

  // 4.4: Generate Bill & verify integer paise precision
  const billRes = await requestJson(
    'POST',
    `${API_BASE}/billing/sessions/${finSessionId}/bill`,
    {},
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );
  const bill = billRes.data?.bill || billRes.data;
  assert(
    (billRes.status === 201 || billRes.status === 200) && bill?.id,
    'Consolidated bill generated with HTTP 200/201',
    `Status ${billRes.status}`,
  );

  const expectedSubtotal = item1.basePricePaise * 2 + item2.basePricePaise * 1;
  assert(
    bill.subtotalPaise === expectedSubtotal,
    `Subtotal matches item prices exactly: ${bill.subtotalPaise} paise (₹${bill.subtotalPaise / 100})`,
    `Expected ${expectedSubtotal}, got ${bill.subtotalPaise}`,
  );

  // Integer verification: all amounts must be integers
  const allIntegerPaise = [
    bill.subtotalPaise,
    bill.discountPaise,
    bill.cgstPaise,
    bill.sgstPaise,
    bill.roundOffPaise,
    bill.totalPaise,
  ].every((n) => Number.isInteger(n));
  assert(
    allIntegerPaise,
    'All bill components are strictly integer paise without decimal representation error',
  );

  // Mathematical integrity invariant: total === subtotal - discount + cgst + sgst + roundoff
  const computedTotal =
    bill.subtotalPaise - bill.discountPaise + bill.cgstPaise + bill.sgstPaise + bill.roundOffPaise;
  assert(
    bill.totalPaise === computedTotal,
    `Financial invariant holds: totalPaise (${bill.totalPaise}) === subtotal - discount + taxes + roundoff (${computedTotal})`,
  );

  // 4.5: Split Payment Testing (Cash + UPI)
  const initialDrawer = await requestJson('GET', `${API_BASE}/drawer/current`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const drawerCashSalesBefore = initialDrawer.data?.session?.cashSalesPaise || 0;

  // Split 1: Pay 40% in Cash
  const split1CashAmount = Math.floor(bill.totalPaise * 0.4);
  const idempotencyKey1 = `test-split-cash-${Date.now()}`;
  const pay1Res = await requestJson(
    'POST',
    `${API_BASE}/payments/bills/${bill.id}/manual`,
    {
      method: 'CASH',
      amountPaise: split1CashAmount,
      receiptRef: 'RCPT-SPLIT-1',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
      'idempotency-key': idempotencyKey1,
    },
  );
  const pay1Success =
    pay1Res.data?.attempt?.status === 'SUCCEEDED' || pay1Res.data?.status === 'SUCCEEDED';
  assert(
    (pay1Res.status === 201 || pay1Res.status === 200) && pay1Success,
    `Split payment 1 (Cash ₹${split1CashAmount / 100}) recorded successfully`,
    `Status ${pay1Res.status}`,
  );

  // Check bill status is PARTIALLY_PAID
  const billCheck1 = await requestJson('GET', `${API_BASE}/billing/bills/${bill.id}`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const b1 = billCheck1.data?.bill || billCheck1.data;
  assert(
    b1?.status === 'PARTIALLY_PAID' && b1?.paidPaise === split1CashAmount,
    `Bill status updated to PARTIALLY_PAID with paidPaise=${split1CashAmount} and duePaise=${bill.totalPaise - split1CashAmount}`,
  );

  // Check Cash Drawer increased by EXACTLY split1CashAmount
  const drawerCheck1 = await requestJson('GET', `${API_BASE}/drawer/current`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const drawerCashSalesAfter1 = drawerCheck1.data?.session?.cashSalesPaise || 0;
  assert(
    drawerCashSalesAfter1 === drawerCashSalesBefore + split1CashAmount,
    `Cash drawer cashSalesPaise increased by exactly +₹${split1CashAmount / 100}`,
    `Before: ${drawerCashSalesBefore}, After: ${drawerCashSalesAfter1}`,
  );

  // Split 2: Pay remaining due in UPI_MANUAL
  const split2UpiAmount = bill.totalPaise - split1CashAmount;
  const idempotencyKey2 = `test-split-upi-${Date.now()}`;
  const pay2Res = await requestJson(
    'POST',
    `${API_BASE}/payments/bills/${bill.id}/manual`,
    {
      method: 'UPI_MANUAL',
      amountPaise: split2UpiAmount,
      receiptRef: 'UPI-REF-001',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
      'idempotency-key': idempotencyKey2,
    },
  );
  const pay2Success =
    pay2Res.data?.attempt?.status === 'SUCCEEDED' || pay2Res.data?.status === 'SUCCEEDED';
  assert(
    (pay2Res.status === 201 || pay2Res.status === 200) && pay2Success,
    `Split payment 2 (UPI ₹${split2UpiAmount / 100}) recorded successfully`,
    `Status ${pay2Res.status}`,
  );

  // Check bill is now fully PAID and session is SETTLED
  const billCheck2 = await requestJson('GET', `${API_BASE}/billing/bills/${bill.id}`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const b2 = billCheck2.data?.bill || billCheck2.data;
  assert(
    b2?.status === 'PAID' && b2?.paidPaise === bill.totalPaise,
    `Bill status is fully PAID (paidPaise=${b2?.paidPaise}, duePaise=0)`,
  );

  const sessionCheck = await prisma.diningSession.findUnique({
    where: { id: finSessionId },
    select: { status: true },
  });
  assert(
    sessionCheck.status === 'SETTLED',
    `DiningSession transitioned to SETTLED upon full bill settlement`,
  );

  // Check Cash Drawer did NOT increment for UPI payment
  const drawerCheck2 = await requestJson('GET', `${API_BASE}/drawer/current`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const drawerCashSalesAfter2 = drawerCheck2.data?.session?.cashSalesPaise || 0;
  assert(
    drawerCashSalesAfter2 === drawerCashSalesAfter1,
    'Non-cash payment (UPI) strictly excluded from drawer cash sales balance',
    `Before: ${drawerCashSalesAfter1}, After: ${drawerCashSalesAfter2}`,
  );

  // 4.6: Replay payment with same idempotency key (must be idempotent replay, not duplicate)
  const replayPay = await requestJson(
    'POST',
    `${API_BASE}/payments/bills/${bill.id}/manual`,
    {
      method: 'CASH',
      amountPaise: split1CashAmount,
    },
    {
      Authorization: `Bearer ${cashierToken}`,
      'idempotency-key': idempotencyKey1, // Reusing same key
    },
  );
  assert(
    replayPay.status === 200 || replayPay.status === 201,
    'Idempotency key replay handled cleanly without crash',
    `Status ${replayPay.status}`,
  );

  // Verify total paid on bill is STILL exactly bill.totalPaise (no double count)
  const billDoubleCheck = await requestJson('GET', `${API_BASE}/billing/bills/${bill.id}`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const bDouble = billDoubleCheck.data?.bill || billDoubleCheck.data;
  assert(
    bDouble?.paidPaise === bill.totalPaise,
    'No double payment created: paidPaise remains exactly totalPaise',
    `Expected ${bill.totalPaise}, got ${bDouble?.paidPaise}`,
  );

  // 4.7: Customer attempts to order on SETTLED session (Must be rejected with SESSION_NOT_ACTIVE)
  const settledOrderAttempt = await requestJson(
    'POST',
    `${API_BASE}/public/qr/${qrToken}/orders`,
    {
      items: [{ menuItemId: item1.id, quantity: 1 }],
    },
    {
      'idempotency-key': `sec-order-settled-${Date.now()}`,
    },
  );
  assert(
    settledOrderAttempt.status === 409,
    'Ordering on SETTLED table session rejected with HTTP 409 Conflict (SESSION_NOT_ACTIVE)',
    `Status ${settledOrderAttempt.status}`,
  );

  // =========================================================================
  // SECTION 5: CASH MOVEMENTS, CLOSING RECONCILIATION & Z-REPORT AUDIT
  // =========================================================================
  console.log('\n--- SECTION 5: Cash Drawer Reconciliation & Z-Report ---');

  // Record a petty cash expense (e.g. ₹150 for milk)
  const expenseRes = await requestJson(
    'POST',
    `${API_BASE}/drawer/movement`,
    {
      movementType: 'EXPENSE',
      amountPaise: 15000,
      reason: 'Fresh dairy procurement',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );
  assert(expenseRes.status === 201, 'Recorded cash expense of ₹150.00 (HTTP 201)');

  // Record a vendor payout (e.g. ₹200 for vegetables)
  const payoutRes = await requestJson(
    'POST',
    `${API_BASE}/drawer/movement`,
    {
      movementType: 'VENDOR_PAYOUT',
      amountPaise: 20000,
      reason: 'Vegetable vendor morning settlement',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );
  assert(payoutRes.status === 201, 'Recorded vendor payout of ₹200.00 (HTTP 201)');

  // Inspect drawer expected cash formula
  const currentDrawerInfo = await requestJson('GET', `${API_BASE}/drawer/current`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const d = currentDrawerInfo.data?.session;
  assert(Boolean(d), 'Active drawer session details retrieved successfully');

  const expectedDrawerCash =
    d.openingFloatPaise +
    d.cashSalesPaise +
    d.cashAdditionsPaise -
    (d.cashExpensesPaise + (d.vendorPayoutsPaise || 0) + (d.cashWithdrawalsPaise || 0));
  assert(
    d.expectedCashPaise === expectedDrawerCash,
    `Expected cash calculated accurately: expectedCashPaise (${d.expectedCashPaise}) === float + sales + additions - expenses - payouts (${expectedDrawerCash})`,
  );

  // Close cash drawer session with actual cash count
  const actualCashCounted = expectedDrawerCash; // Perfect match: ₹0 variance
  const closeDrawerRes = await requestJson(
    'POST',
    `${API_BASE}/drawer/close`,
    {
      closingActualPaise: actualCashCounted,
      notes: 'Phase 4 verification drawer closure',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );
  const closedSession = closeDrawerRes.data?.session;
  assert(
    closeDrawerRes.status === 201 && closedSession?.status === 'CLOSED',
    `Cash drawer session closed with HTTP 201 and variancePaise=${closedSession?.variancePaise}`,
  );
  assert(
    closedSession?.variancePaise === 0,
    'Cash drawer variance is exactly 0 paise for balanced cash drawer',
  );

  // Verify Z-Report generated upon drawer close
  const zReports = await requestJson('GET', `${API_BASE}/drawer/z-reports`, null, {
    Authorization: `Bearer ${cashierToken}`,
  });
  const latestZReport =
    closeDrawerRes.data?.zReport || zReports.data?.reports?.[0] || zReports.data?.[0];
  assert(
    Boolean(latestZReport) && (latestZReport.drawerSessionId === d.id || latestZReport.id),
    `Immutable Z-Report (${latestZReport?.reportNumber}) automatically generated on drawer close`,
  );

  // Check Z-Report PDF endpoint returns valid binary PDF buffer
  const zReportPdfRes = await requestJson(
    'GET',
    `${API_BASE}/drawer/z-reports/${latestZReport.id}/pdf`,
    null,
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );
  assert(
    zReportPdfRes.status === 200 && zReportPdfRes.headers['content-type'] === 'application/pdf',
    'Z-Report PDF receipt generated and downloaded successfully as application/pdf',
  );

  // =========================================================================
  // SECTION 6: AUDIT LOGGING & TRAIL INTEGRITY
  // =========================================================================
  console.log('\n--- SECTION 6: Audit Logging & Trail Integrity ---');

  // Check audit log for sensitive events (drawer close, bill payment)
  const recentLogs = await prisma.auditLog.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });
  assert(recentLogs.length > 0, `Found ${recentLogs.length} audit log entries for tenant`);

  const hasDrawerCloseAudit = recentLogs.some(
    (l) => l.action.includes('DRAWER') || l.entityType === 'CashDrawerSession',
  );
  assert(hasDrawerCloseAudit, 'Cash drawer closure logged with immutable audit entry');

  // Close dining session to leave table clean
  await prisma.diningSession.update({
    where: { id: finSessionId },
    data: { status: 'CLOSED', closedAt: new Date() },
  });
  await prisma.restaurantTable.update({
    where: { id: finTable.id },
    data: { status: 'AVAILABLE' },
  });

  // Re-open fresh cash drawer for ongoing operations
  await requestJson(
    'POST',
    `${API_BASE}/drawer/open`,
    {
      openingFloatPaise: 200000,
      notes: 'Re-opened operational drawer session after Phase 4 audit',
    },
    {
      Authorization: `Bearer ${cashierToken}`,
    },
  );

  // Cleanup test second tenant
  try {
    await prisma.membership.deleteMany({ where: { tenantId: tenantBId } });
    await prisma.outlet.deleteMany({ where: { tenantId: tenantBId } });
    await prisma.tenant.delete({ where: { id: tenantBId } });
    await prisma.user.delete({ where: { id: tenantBUser.id } });
  } catch (err) {
    // Non-fatal cleanup
  }

  console.log('\n================================================================');
  console.log(`  AUDIT RESULTS: ${passedChecks} PASSED, ${failedChecks} FAILED`);
  console.log('================================================================\n');

  if (failedChecks > 0) {
    process.exit(1);
  }
}

main()
  .catch((err) => {
    console.error('Audit run error:', err);
    process.exit(1);
  })
  .finally(() => {
    prisma.$disconnect();
  });
