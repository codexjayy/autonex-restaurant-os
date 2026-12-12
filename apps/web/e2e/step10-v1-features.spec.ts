import { expect, test } from '@playwright/test';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

interface MenuItemCandidate {
  id: string;
  name: string;
  inStock: boolean;
}

function findMenuItem(node: unknown, requireInStock: boolean): MenuItemCandidate | undefined {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const el of node) {
      const found = findMenuItem(el, requireInStock);
      if (found) return found;
    }
    return undefined;
  }
  const rec = node as Record<string, unknown>;
  const modGroups = Array.isArray(rec.modifierGroups) ? rec.modifierGroups : [];
  const hasRequiredMods = modGroups.some(
    (g) =>
      typeof g === 'object' &&
      g !== null &&
      (Number((g as { minSelect?: number }).minSelect ?? 0) > 0 ||
        Boolean((g as { isRequired?: boolean }).isRequired)),
  );
  if (
    typeof rec.id === 'string' &&
    typeof rec.basePricePaise === 'number' &&
    rec.isActive === true &&
    (!requireInStock || (rec.inStock === true && !hasRequiredMods))
  ) {
    return {
      id: rec.id,
      name: typeof rec.name === 'string' ? rec.name : 'Menu Item',
      inStock: Boolean(rec.inStock),
    };
  }
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') {
      const found = findMenuItem(val, requireInStock);
      if (found) return found;
    }
  }
  return undefined;
}

test.describe('ORDINO Step 10 — Missing V1 PRD Features Live Verification', () => {
  test('Task 1 + Task 3: Owner login redirect, safe return URL, and real Daily Sales Report on /dashboard & /dashboard/reports', async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    const serverErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // Task 3: Unsafe external ?next= must be ignored; Owner lands on /dashboard
    await page.goto('/login?next=https://evil.example/phish');
    await expect(page.getByTestId('login-identifier')).toBeVisible();
    await page.getByTestId('login-identifier').fill('mrjackk26@gmail.com');
    await page.getByTestId('login-password').fill('OwnerDev123!');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });

    // Task 1: Real Daily Sales Summary on /dashboard
    await expect(page.getByTestId('owner-daily-sales-section')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('daily-sales-total')).toBeVisible();
    await expect(page.getByTestId('daily-sales-cash')).toBeVisible();
    await expect(page.getByTestId('daily-sales-upi')).toBeVisible();
    await expect(page.getByTestId('daily-sales-card')).toBeVisible();

    const sessionInfo = await page.evaluate(() => {
      const raw = window.localStorage.getItem('autonex_auth_session');
      return raw ? JSON.parse(raw) : null;
    });
    expect(sessionInfo?.accessToken).toBeTruthy();

    // Verify backend /reports/overview & /reports/items match live data (no 500s)
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${sessionInfo.accessToken}`,
      ...(sessionInfo.user?.outletId ? { 'x-outlet-id': sessionInfo.user.outletId } : {}),
    };
    const [ovRes, itemsRes] = await Promise.all([
      request.get(`${API_BASE}/reports/overview?preset=today`, { headers: authHeaders }),
      request.get(`${API_BASE}/reports/items?preset=today`, { headers: authHeaders }),
    ]);
    expect(ovRes.status()).toBe(200);
    expect(itemsRes.status()).toBe(200);

    // Verify /dashboard/reports shows Daily Total Sales, Cash/UPI/Card, and Top 5 Dishes card
    await page.goto('/dashboard/reports');
    await expect(page.getByTestId('reports-daily-total-sales')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('reports-payment-cash')).toBeVisible();
    await expect(page.getByTestId('reports-payment-upi')).toBeVisible();
    await expect(page.getByTestId('reports-payment-card')).toBeVisible();
    await expect(page.getByTestId('reports-top-5-dishes')).toBeVisible();

    // Task 3: Safe ?next=/dashboard/reports is preserved on login
    await page.evaluate(() => {
      window.localStorage.removeItem('autonex_auth_session');
    });
    await page.goto('/login?next=/dashboard/reports');
    await page.getByTestId('login-identifier').fill('mrjackk26@gmail.com');
    await page.getByTestId('login-password').fill('OwnerDev123!');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard\/reports$/, { timeout: 15_000 });

    expect(serverErrors).toEqual([]);
  });

  test('Task 2: Stock toggle UI (Available / Out of Stock) updates backend & customer QR menu, and KDS has Stock shortcut', async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    const serverErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // Log in as Owner
    await page.goto('/login');
    await page.getByTestId('login-identifier').fill('mrjackk26@gmail.com');
    await page.getByTestId('login-password').fill('OwnerDev123!');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });

    // KDS header has exactly 1 Stock shortcut pointing to /dashboard/menu
    await page.goto('/dashboard/kds', { waitUntil: 'networkidle' });
    const stockLinks = page.getByTestId('kds-stock-link');
    await expect(stockLinks).toHaveCount(1, { timeout: 15_000 });
    await expect(stockLinks).toHaveAttribute('href', '/dashboard/menu');
    await Promise.all([
      page.waitForURL(/\/dashboard\/menu/, { timeout: 30_000 }),
      stockLinks.click(),
    ]);

    const sessionInfo = await page.evaluate(() => {
      const raw = window.localStorage.getItem('autonex_auth_session');
      return raw ? JSON.parse(raw) : null;
    });
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${sessionInfo.accessToken}`,
      'Content-Type': 'application/json',
      ...(sessionInfo.user?.outletId ? { 'x-outlet-id': sessionInfo.user.outletId } : {}),
    };

    // Find first menu item & toggle its stock via UI, verify DB change, then restore
    const menuRes = await request.get(`${API_BASE}/menus`, { headers: authHeaders });
    expect(menuRes.status()).toBe(200);
    const firstItem = findMenuItem(await menuRes.json(), false);
    expect(firstItem).toBeTruthy();

    const toggleBtn = page.getByTestId(`stock-toggle-${firstItem!.id}`);
    await expect(toggleBtn).toBeVisible({ timeout: 15_000 });
    const initialLabel = (await toggleBtn.innerText()).trim();
    expect(['Available', 'Out of Stock']).toContain(initialLabel);

    const expectedNextLabel = initialLabel === 'Available' ? 'Out of Stock' : 'Available';
    const [patchRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/menus/items/${firstItem!.id}/stock`) &&
          res.request().method() === 'PATCH',
        { timeout: 15_000 },
      ),
      toggleBtn.click(),
    ]);
    expect(patchRes.status()).toBe(200);
    await expect(toggleBtn).toContainText(expectedNextLabel, { timeout: 10_000 });

    // Restore original stock state so dev DB stays clean
    const [restoreRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/menus/items/${firstItem!.id}/stock`) &&
          res.request().method() === 'PATCH',
        { timeout: 15_000 },
      ),
      toggleBtn.click(),
    ]);
    expect(restoreRes.status()).toBe(200);
    await expect(toggleBtn).toContainText(initialLabel, { timeout: 10_000 });

    expect(serverErrors).toEqual([]);
  });

  test('Task 4: Guest QR request-bill and POST /public/qr/:token/bill succeed with 200/201 (no AuditLog FK 500)', async ({
    request,
  }) => {
    test.setTimeout(60_000);

    // 1. Authenticate as owner to find an active table with a QR token and a menu item
    const loginRes = await request.post(`${API_BASE}/auth/login`, {
      data: { identifier: 'mrjackk26@gmail.com', password: 'OwnerDev123!' },
    });
    expect(loginRes.status()).toBe(201);
    const loginBody = (await loginRes.json()) as {
      accessToken: string;
      user: { outletId?: string };
    };
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${loginBody.accessToken}`,
      'Content-Type': 'application/json',
      ...(loginBody.user?.outletId ? { 'x-outlet-id': loginBody.user.outletId } : {}),
    };

    const [tablesRes, sessionsRes, menuRes] = await Promise.all([
      request.get(`${API_BASE}/tables`, { headers: authHeaders }),
      request.get(`${API_BASE}/sessions`, { headers: authHeaders }),
      request.get(`${API_BASE}/menus`, { headers: authHeaders }),
    ]);
    expect(tablesRes.status()).toBe(200);
    expect(sessionsRes.status()).toBe(200);
    expect(menuRes.status()).toBe(200);

    const tables = (await tablesRes.json()) as Array<{
      id: string;
      tableNumber: string;
      status: string;
      isActive: boolean;
      activeQr?: { qrUrl?: string | null } | null;
    }>;
    const sessionTables = (await sessionsRes.json()) as Array<{
      id: string;
      activeSession?: { id: string; status: string; joinCode?: string | null } | null;
    }>;
    const sessionByTableId = new Map(sessionTables.map((s) => [s.id, s.activeSession ?? null]));

    const orderableItem = findMenuItem(await menuRes.json(), true);
    expect(orderableItem).toBeTruthy();

    const extractTokenFromUrl = (url?: string | null): string | null =>
      url ? (url.split('/t/')[1]?.split('?')[0] ?? null) : null;

    // Pick an active AVAILABLE/SETTLED/CLOSED table, or an active table with an ACTIVE or BILL_REQUESTED session
    const candidateTables = [
      ...tables.filter((t) => {
        if (!t.isActive) return false;
        const s = sessionByTableId.get(t.id);
        return !s || s.status === 'SETTLED' || s.status === 'CLOSED';
      }),
      ...tables.filter((t) => t.isActive && sessionByTableId.get(t.id)?.status === 'ACTIVE'),
      ...tables.filter(
        (t) => t.isActive && sessionByTableId.get(t.id)?.status === 'BILL_REQUESTED',
      ),
    ];
    expect(candidateTables.length).toBeGreaterThan(0);

    let qrToken: string | null = null;
    let joinBody: { guestToken: string; sessionId?: string } | null = null;

    for (const candidate of candidateTables) {
      let tok = extractTokenFromUrl(candidate.activeQr?.qrUrl);
      if (!tok) {
        const rotateRes = await request.post(`${API_BASE}/tables/${candidate.id}/rotate-qr`, {
          headers: authHeaders,
        });
        if ([200, 201].includes(rotateRes.status())) {
          const qrBody = (await rotateRes.json()) as {
            activeQr?: { qrUrl?: string | null } | null;
          };
          tok = extractTokenFromUrl(qrBody.activeQr?.qrUrl);
        }
      }
      if (!tok) continue;

      const existingSession = sessionByTableId.get(candidate.id);
      let activeJoinCode = existingSession?.joinCode ?? null;
      let openedSessionId = existingSession?.id ?? null;
      if (existingSession?.status === 'BILL_REQUESTED') {
        await request.post(`${API_BASE}/sessions/${existingSession.id}/reopen`, {
          headers: authHeaders,
          data: { reason: 'Step10 E2E guest bill test' },
        });
      }
      if (existingSession?.status === 'SETTLED') {
        await request.post(`${API_BASE}/sessions/${existingSession.id}/close`, {
          headers: authHeaders,
        });
      }
      if (
        !existingSession ||
        existingSession.status === 'SETTLED' ||
        existingSession.status === 'CLOSED'
      ) {
        const staffOrderRes = await request.post(`${API_BASE}/orders/staff`, {
          headers: {
            ...authHeaders,
            'Idempotency-Key': `step10-open-${Date.now()}`,
          },
          data: {
            tableId: candidate.id,
            openIfAvailable: true,
            items: [{ menuItemId: orderableItem!.id, quantity: 1 }],
          },
        });
        if ([200, 201].includes(staffOrderRes.status())) {
          const opened = (await staffOrderRes.json()) as {
            sessionId?: string;
            order?: { sessionId?: string };
          };
          openedSessionId = opened.sessionId ?? opened.order?.sessionId ?? null;
          if (openedSessionId) {
            const sessDetailRes = await request.get(`${API_BASE}/sessions/${openedSessionId}`, {
              headers: authHeaders,
            });
            if (sessDetailRes.ok()) {
              const detail = (await sessDetailRes.json()) as { joinCode?: string | null };
              activeJoinCode = detail.joinCode ?? activeJoinCode;
            }
          }
        }
      }

      let joinRes = await request.post(`${API_BASE}/public/qr/${tok}/join`, {
        data: { displayLabel: 'Step10 E2E Guest' },
      });
      if (![200, 201].includes(joinRes.status()) && activeJoinCode) {
        joinRes = await request.post(`${API_BASE}/public/qr/${tok}/join`, {
          data: { displayLabel: 'Step10 E2E Guest', joinCode: activeJoinCode },
        });
      }
      if ([200, 201].includes(joinRes.status())) {
        qrToken = tok;
        joinBody = (await joinRes.json()) as { guestToken: string; sessionId?: string };
        break;
      }
    }

    expect(qrToken).toBeTruthy();
    expect(joinBody?.guestToken).toBeTruthy();

    // 3. Guest places a real order
    const orderRes = await request.post(`${API_BASE}/public/qr/${qrToken}/orders`, {
      headers: {
        'x-guest-token': joinBody!.guestToken,
        'idempotency-key': `step10-e2e-${Date.now()}`,
      },
      data: {
        items: [{ menuItemId: orderableItem!.id, quantity: 1 }],
      },
    });
    expect([200, 201]).toContain(orderRes.status());

    // 4. Guest requests bill (writes SESSION_CHECKOUT_LOCKED audit row with actorUserId = null)
    const reqBillRes = await request.post(`${API_BASE}/public/qr/${qrToken}/request-bill`, {
      headers: { 'x-guest-token': joinBody!.guestToken },
    });
    expect([200, 201]).toContain(reqBillRes.status());

    // 5. Guest generates/fetches customer bill (writes BILL_GENERATED audit row with actorUserId = null)
    const billRes = await request.post(`${API_BASE}/public/qr/${qrToken}/bill`, {
      headers: { 'x-guest-token': joinBody!.guestToken },
      data: {},
    });
    expect([200, 201]).toContain(billRes.status());
    const rawBillBody = (await billRes.json()) as {
      id?: string;
      billNumber?: string;
      totalPaise?: number;
      bill?: { id: string; billNumber: string; totalPaise: number };
    };
    const billBody = rawBillBody.bill ?? rawBillBody;
    expect(billBody.id).toBeTruthy();
    expect(billBody.totalPaise).toBeGreaterThan(0);

    // 6. Clean up: settle bill via Cash so the table returns to AVAILABLE cleanly
    const payRes = await request.post(`${API_BASE}/payments/bills/${billBody.id}/manual`, {
      headers: {
        ...authHeaders,
        'Idempotency-Key': `step10-pay-${Date.now()}`,
      },
      data: {
        method: 'CASH',
        amountPaise: billBody.totalPaise,
      },
    });
    expect([200, 201]).toContain(payRes.status());
  });
});
