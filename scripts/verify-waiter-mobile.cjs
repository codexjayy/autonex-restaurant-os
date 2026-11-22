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

function postJson(url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const data = JSON.stringify(body);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw) });
          } catch (e) {
            resolve({ status: res.statusCode, headers: res.headers, raw });
          }
        });
      },
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function patchJson(url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const data = JSON.stringify(body);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw) });
          } catch (e) {
            resolve({ status: res.statusCode, headers: res.headers, raw });
          }
        });
      },
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function getJson(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers: { Accept: 'application/json', ...headers },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw) });
          } catch (e) {
            resolve({ status: res.statusCode, headers: res.headers, raw });
          }
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  console.log('=== STARTING AUTONEX WAITER & STAFF MOBILE EXPERIENCE VERIFICATION ===\n');

  // 1. Get Owner credentials from .env to set up a test waiter
  const envText = fs.readFileSync('.env', 'utf8');
  const ownerEmail = envText.match(/^DEV_OWNER_EMAIL=(.+)$/m)[1].trim();
  const ownerPassword = envText.match(/^DEV_OWNER_PASSWORD=(.+)$/m)[1].trim();

  const ownerLoginRes = await postJson('http://localhost:4000/api/v1/auth/login', {
    identifier: ownerEmail,
    password: ownerPassword,
  });
  if (!ownerLoginRes.data?.accessToken) {
    throw new Error('Owner login failed: ' + JSON.stringify(ownerLoginRes.data));
  }
  const ownerToken = ownerLoginRes.data.accessToken;
  const outletId =
    ownerLoginRes.data.membership?.outletId || ownerLoginRes.data.memberships?.[0]?.outletId;
  const tenantId =
    ownerLoginRes.data.membership?.tenantId || ownerLoginRes.data.memberships?.[0]?.tenantId;
  console.log(`[PASS] Owner authenticated successfully for Outlet: ${outletId}`);

  // 2. Ensure test waiter user & membership exists in DB
  let waiterUser = await prisma.user.findFirst({
    where: { email: 'waiter.sunil@autonex.local' },
  });
  if (!waiterUser) {
    waiterUser = await prisma.user.create({
      data: {
        name: 'Sunil Waiter',
        email: 'waiter.sunil@autonex.local',
        phone: '+919876500001',
        passwordHash: '$2b$10$abcdefghijklmnopqrstuv', // placeholder hash
        isActive: true,
      },
    });
  }

  let waiterMembership = await prisma.membership.findFirst({
    where: { userId: waiterUser.id, outletId },
  });
  if (!waiterMembership) {
    waiterMembership = await prisma.membership.create({
      data: {
        tenantId,
        outletId,
        userId: waiterUser.id,
        role: 'WAITER',
        staffPinHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', // hash of empty or pin
        isActive: true,
      },
    });
  } else if (waiterMembership.role !== 'WAITER') {
    await prisma.membership.update({
      where: { id: waiterMembership.id },
      data: { role: 'WAITER', isActive: true },
    });
  }

  // Generate Waiter access token using native Node crypto HMAC-SHA256
  const jwtSecret = envText.match(/^JWT_ACCESS_SECRET=(.+)$/m)[1].trim();
  function signJwt(payload, secret) {
    const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(
      JSON.stringify({
        ...payload,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    const s = crypto
      .createHmac('sha256', secret)
      .update(h + '.' + p)
      .digest('base64url');
    return `${h}.${p}.${s}`;
  }

  const waiterToken = signJwt(
    {
      sub: waiterUser.id,
      email: waiterUser.email,
      phone: waiterUser.phone,
      tenantId,
      outletId,
      membershipId: waiterMembership.id,
      role: 'WAITER',
      isSuperAdmin: false,
      tenantStatus: 'ACTIVE',
    },
    jwtSecret,
  );
  console.log(`[PASS] Created authorized Waiter session for Sunil Waiter (${waiterMembership.id})`);

  // 3. Test RBAC security restriction: Waiter cannot access owner drawer Z-reports
  console.log('\n--- 3. Testing RBAC Security Restrictions ---');
  const zReportRes = await getJson('http://localhost:4000/api/v1/drawer/z-reports', {
    Authorization: `Bearer ${waiterToken}`,
  });
  console.log(`  - Waiter access to /drawer/z-reports: HTTP ${zReportRes.status}`);
  if (zReportRes.status !== 403) {
    throw new Error(
      `Expected HTTP 403 Forbidden for waiter on financial report, got ${zReportRes.status}`,
    );
  }
  console.log(
    '[PASS] Waiter strictly blocked from financial cash drawer reports (HTTP 403 Forbidden).',
  );

  // 4. Test Table List & Assigned Waiter Visibility
  console.log('\n--- 4. Testing Table Management & Assigned Waiter Field ---');
  const table = await prisma.restaurantTable.findFirst({
    where: { tableNumber: 'T1', outletId },
  });
  if (!table) throw new Error('Table T1 not found');

  const tablesListRes = await getJson('http://localhost:4000/api/v1/tables', {
    Authorization: `Bearer ${waiterToken}`,
  });
  if (tablesListRes.status !== 200 || !Array.isArray(tablesListRes.data)) {
    throw new Error('Failed to list tables: ' + JSON.stringify(tablesListRes.data));
  }
  const t1Data = tablesListRes.data.find((t) => t.id === table.id);
  if (!t1Data || !('assignedWaiter' in t1Data)) {
    throw new Error('Table record missing assignedWaiter field');
  }
  console.log(
    `[PASS] Tables listed with assignedWaiter property present: Table T1 (${t1Data.capacity} seats).`,
  );

  // 5. Test Waiter Table Claim (Assigning to self)
  console.log('\n--- 5. Testing Waiter Table Self-Assignment & Claim ---');
  const claimRes = await patchJson(
    `http://localhost:4000/api/v1/tables/${table.id}/assign-waiter`,
    { waiterMembershipId: waiterMembership.id },
    { Authorization: `Bearer ${waiterToken}` },
  );
  if (claimRes.status !== 200 || claimRes.data?.assignedWaiter?.id !== waiterMembership.id) {
    throw new Error('Failed to claim table: ' + JSON.stringify(claimRes.data));
  }
  console.log(
    `[PASS] Waiter successfully claimed Table T1 (Assigned: "${claimRes.data.assignedWaiter.name}").`,
  );

  // 6. Test Waiter Forbidden Assignment (Attempting to assign someone else)
  console.log('\n--- 6. Testing Unauthorized Waiter Assignment Prevention ---');
  const illegalAssignRes = await patchJson(
    `http://localhost:4000/api/v1/tables/${table.id}/assign-waiter`,
    { waiterMembershipId: 'some-other-waiter-id' },
    { Authorization: `Bearer ${waiterToken}` },
  );
  console.log(`  - Illegal assignment attempt: HTTP ${illegalAssignRes.status}`);
  if (illegalAssignRes.status !== 403) {
    throw new Error(
      `Expected HTTP 403 for unauthorized delegation, got ${illegalAssignRes.status}`,
    );
  }
  console.log(
    '[PASS] Waiter strictly prevented from assigning tables to other members (HTTP 403 Forbidden).',
  );

  // 7. Test Floor Sessions API returns assignedWaiter
  console.log('\n--- 7. Testing Floor Sessions API Integration ---');
  const sessionsRes = await getJson('http://localhost:4000/api/v1/sessions', {
    Authorization: `Bearer ${waiterToken}`,
  });
  const sessionT1 = sessionsRes.data?.find((t) => t.id === table.id);
  if (!sessionT1 || sessionT1.assignedWaiter?.id !== waiterMembership.id) {
    throw new Error('Floor session table missing assignedWaiter details');
  }
  console.log(
    `[PASS] /sessions API returned Table T1 with assignedWaiter: "${sessionT1.assignedWaiter.name}".`,
  );

  // 8. Test Mobile Order Creation by Waiter
  console.log('\n--- 8. Testing Mobile Order Placement by Waiter ---');
  // Find an active menu item
  const menuItem = await prisma.menuItem.findFirst({
    where: { outletId, isActive: true, inStock: true },
  });
  if (!menuItem) throw new Error('No active menu item found for testing');

  // Ensure table T1 has any old sessions closed
  await prisma.diningSession.updateMany({
    where: { tableId: table.id, status: { not: 'CLOSED' } },
    data: { status: 'CLOSED', closedAt: new Date() },
  });

  const orderRes = await postJson(
    'http://localhost:4000/api/v1/orders/staff',
    {
      tableId: table.id,
      openIfAvailable: true,
      notes: 'Mobile Order Test - Less spicy',
      items: [{ menuItemId: menuItem.id, quantity: 2, selectedOptionIds: [] }],
    },
    {
      Authorization: `Bearer ${waiterToken}`,
      'Idempotency-Key': `test-waiter-order-${Date.now()}`,
    },
  );

  if (orderRes.status !== 201) {
    throw new Error('Failed to place waiter mobile order: ' + JSON.stringify(orderRes.data));
  }
  const orderId = orderRes.data.order.id;
  const kotNumber = orderRes.data.order.kotNumber;
  console.log(
    `[PASS] Mobile dine-in order submitted: KOT #${kotNumber} (Order ${orderId}) for Table T1.`,
  );

  // Verify dining session is now ACTIVE
  const activeSession = await prisma.diningSession.findFirst({
    where: { tableId: table.id, status: 'ACTIVE' },
  });
  if (!activeSession) throw new Error('Expected active dining session on table');
  console.log(`[PASS] Dining session opened automatically (Session: ${activeSession.id}).`);

  // 9. Test Add-on Round Order by Waiter
  console.log('\n--- 9. Testing Add-on Round Order Submission ---');
  const addonRes = await postJson(
    'http://localhost:4000/api/v1/orders/staff',
    {
      tableId: table.id,
      openIfAvailable: false,
      notes: 'Add-on round test',
      items: [{ menuItemId: menuItem.id, quantity: 1, selectedOptionIds: [] }],
    },
    {
      Authorization: `Bearer ${waiterToken}`,
      'Idempotency-Key': `test-addon-order-${Date.now()}`,
    },
  );
  if (addonRes.status !== 201 || addonRes.data.order.isAddOn !== true) {
    throw new Error('Failed to place add-on order: ' + JSON.stringify(addonRes.data));
  }
  console.log(
    `[PASS] Add-on order placed: Round #${addonRes.data.order.roundNumber}, KOT #${addonRes.data.order.kotNumber}.`,
  );

  // 10. Test Service Request Handling (Call Waiter / Water)
  console.log('\n--- 10. Testing Customer Call Waiter / Service Request Handling ---');
  // Create a service request directly
  const sReq = await prisma.serviceRequest.create({
    data: {
      tenantId,
      outletId,
      tableId: table.id,
      sessionId: activeSession.id,
      type: 'WATER',
      status: 'NEW',
      customMessage: 'Need 2 glasses of cold water please.',
    },
  });
  console.log(`  - Created test service request: ID ${sReq.id} (WATER) for Table T1`);

  // Waiter accepts the request
  const acceptRes = await postJson(
    `http://localhost:4000/api/v1/service-requests/${sReq.id}/accept`,
    {},
    { Authorization: `Bearer ${waiterToken}` },
  );
  if (acceptRes.status !== 201 && acceptRes.status !== 200) {
    throw new Error('Failed to accept service request: ' + JSON.stringify(acceptRes.data));
  }
  console.log('[PASS] Waiter accepted service request (Assigned to self).');

  // Waiter completes the request
  const completeRes = await patchJson(
    `http://localhost:4000/api/v1/service-requests/${sReq.id}/status`,
    { status: 'COMPLETED' },
    { Authorization: `Bearer ${waiterToken}` },
  );
  if (completeRes.status !== 200) {
    throw new Error('Failed to complete service request: ' + JSON.stringify(completeRes.data));
  }
  console.log('[PASS] Waiter completed service request (Status: COMPLETED).');

  // 11. Test Kitchen Coordination & Serving Acknowledgement
  console.log('\n--- 11. Testing Kitchen Coordination & Serving Confirmation ---');
  // Transition order to PREPARING then READY using ownerToken (chef role)
  await patchJson(
    `http://localhost:4000/api/v1/kds/orders/${orderId}/status`,
    { status: 'PREPARING' },
    { Authorization: `Bearer ${ownerToken}` },
  );
  await patchJson(
    `http://localhost:4000/api/v1/kds/orders/${orderId}/status`,
    { status: 'READY' },
    { Authorization: `Bearer ${ownerToken}` },
  );

  // Waiter inspects ready orders
  const readyList = await getJson('http://localhost:4000/api/v1/kds/orders', {
    Authorization: `Bearer ${waiterToken}`,
  });
  const tickets = readyList.data?.orders || readyList.data?.tickets || [];
  const foundReady = tickets.find((t) => t.id === orderId && t.kitchenStatus === 'READY');
  if (!foundReady)
    throw new Error('Order not found in READY KDS list: ' + JSON.stringify(readyList.data));
  console.log(
    `[PASS] Waiter inspected READY orders: KOT #${foundReady.kotNumber} ready for delivery.`,
  );

  // Waiter marks the ticket SERVED
  const servedRes = await patchJson(
    `http://localhost:4000/api/v1/kds/orders/${orderId}/status`,
    { status: 'SERVED' },
    { Authorization: `Bearer ${waiterToken}` },
  );
  if (servedRes.status !== 200) {
    throw new Error('Failed to mark order served: ' + JSON.stringify(servedRes.data));
  }
  console.log('[PASS] Waiter confirmed serving order to table (Status: SERVED).');

  // Waiter tries unauthorized transition on another order (e.g. from NEW to READY directly)
  const addonOrderId = addonRes.data.order.id;
  const illegalKdsRes = await patchJson(
    `http://localhost:4000/api/v1/kds/orders/${addonOrderId}/status`,
    { status: 'READY' },
    { Authorization: `Bearer ${waiterToken}` },
  );
  console.log(`  - Waiter unauthorized KDS transition attempt: HTTP ${illegalKdsRes.status}`);
  if (illegalKdsRes.status !== 403) {
    throw new Error(
      `Expected HTTP 403 for unauthorized chef transition by waiter, got ${illegalKdsRes.status}`,
    );
  }
  console.log(
    '[PASS] Waiter strictly prevented from advancing unauthorized kitchen statuses (HTTP 403 Forbidden).',
  );

  // 12. Waiter releases Table T1
  console.log('\n--- 12. Testing Waiter Table Release ---');
  const releaseRes = await patchJson(
    `http://localhost:4000/api/v1/tables/${table.id}/assign-waiter`,
    { waiterMembershipId: null },
    { Authorization: `Bearer ${waiterToken}` },
  );
  if (releaseRes.status !== 200 || releaseRes.data?.assignedWaiter !== null) {
    throw new Error('Failed to release table: ' + JSON.stringify(releaseRes.data));
  }
  console.log('[PASS] Table T1 successfully unassigned.');

  // Clean up test session
  await prisma.diningSession.updateMany({
    where: { tableId: table.id, status: { not: 'CLOSED' } },
    data: { status: 'CLOSED', closedAt: new Date() },
  });
  await prisma.restaurantTable.update({
    where: { id: table.id },
    data: { status: 'AVAILABLE', assignedWaiterId: null },
  });

  console.log('\n================================================================');
  console.log('✅ ALL WAITER & STAFF MOBILE EXPERIENCE CHECKS PASSED 100%');
  console.log('================================================================');
}

main()
  .catch((err) => {
    console.error('\n[FAIL] Verification error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
