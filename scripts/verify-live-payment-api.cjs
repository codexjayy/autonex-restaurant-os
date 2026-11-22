const http = require('http');

const API_BASE = 'http://localhost:4000/api/v1';

async function request(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path.slice(1) : path;
  const url = new URL(normalizedPath, API_BASE.endsWith('/') ? API_BASE : `${API_BASE}/`);
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const parsed = data ? JSON.parse(data) : {};
            resolve({ status: res.statusCode, headers: res.headers, body: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, headers: res.headers, body: data });
          }
        });
      },
    );
    req.on('error', reject);
    if (options.body) {
      req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

async function testLiveApi() {
  console.log('--- TESTING LIVE ORDINO BILLING & PAYMENT API ---');

  // 1. Login as owner
  console.log('1. Logging in as owner...');
  const loginRes = await request('/auth/login', {
    method: 'POST',
    body: {
      identifier: 'mrjackk26@gmail.com',
      password: 'OwnerDev123!',
    },
  });

  if (loginRes.status !== 200 && loginRes.status !== 201) {
    throw new Error(
      `Login failed with status ${loginRes.status}: ${JSON.stringify(loginRes.body)}`,
    );
  }

  const token = loginRes.body.accessToken || loginRes.body.token;
  console.log('Logged in successfully. Token acquired.');

  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'X-Outlet-Id': '299e8892-02c1-4a32-97cb-5caeb46e3b2e',
  };

  // 2. Check cash drawer status
  console.log('2. Checking current cash drawer status...');
  const drawerRes = await request('/drawer/current', { headers: authHeaders });
  console.log(`Drawer status code: ${drawerRes.status}`);

  if (!drawerRes.body.active || !drawerRes.body.session) {
    throw new Error('Expected active cash drawer session!');
  }
  const session = drawerRes.body.session;
  console.log(
    `Opening float: ₹${session.openingFloatPaise / 100}, Cash Sales: ₹${(session.cashSalesPaise || 0) / 100}, Movements: ${session.movementsCount || 0}`,
  );

  // 3. Check billing list
  console.log('3. Checking bills list...');
  const billsRes = await request('/billing/bills?limit=10', { headers: authHeaders });
  console.log(`Bills status code: ${billsRes.status}`);
  const bills = billsRes.body.data || billsRes.body.bills || billsRes.body;
  console.log(`Fetched ${Array.isArray(bills) ? bills.length : 'unknown'} bills.`);
  if (Array.isArray(bills)) {
    for (const b of bills) {
      console.log(
        `  Bill ${b.billNumber}: status=${b.status}, total=₹${b.totalPaise / 100}, paid=₹${b.paidPaise / 100}, attempts=${b.paymentAttempts?.length || 0}`,
      );
    }
  }

  // 4. Check reports overview
  console.log('4. Checking reports overview...');
  const overviewRes = await request('/reports/overview', { headers: authHeaders });
  console.log(`Overview status code: ${overviewRes.status}`);
  console.log('Overview metrics gross sales:', overviewRes.body.grossSalesPaise);

  // 5. Check Table T01 Customer QR Endpoint
  console.log('5. Checking Table T01 Public Customer QR Endpoint...');
  const t01QrToken = 'cNXiSJzcgSCyZ2zYGPICTwfC9JhDsMA_KZZhKB32RzY';
  const qrRes = await request(`/public/qr/${t01QrToken}`);
  console.log(`QR Endpoint status: ${qrRes.status}`);
  console.log(
    `Table: ${qrRes.body.table?.tableNumber || qrRes.body.tableNumber}, Outlet: ${qrRes.body.outlet?.name || qrRes.body.outletName}`,
  );
  console.log(
    `Menu categories count: ${qrRes.body.menu?.categories?.length || qrRes.body.categories?.length || 0}`,
  );

  console.log('\n--- LIVE API VERIFICATION SUCCESSFUL ---');
}

testLiveApi().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});
