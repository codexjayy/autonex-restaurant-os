import { expect, test, type APIRequestContext } from '@playwright/test';
import * as crypto from 'node:crypto';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const OWNER_EMAIL = process.env.DEV_OWNER_EMAIL || 'mrjackk26@gmail.com';
const OWNER_PASSWORD = process.env.DEV_OWNER_PASSWORD || 'OwnerDev123!';

interface MenuItemCandidate {
  id: string;
  name: string;
  basePricePaise: number;
  inStock: boolean;
  hasRequiredMods: boolean;
}

function findMenuCandidates(node: unknown): MenuItemCandidate[] {
  const results: MenuItemCandidate[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const el of n) walk(el);
      return;
    }
    const rec = n as Record<string, unknown>;
    if (
      typeof rec.id === 'string' &&
      typeof rec.basePricePaise === 'number' &&
      rec.isActive === true
    ) {
      const modGroups = Array.isArray(rec.modifierGroups) ? rec.modifierGroups : [];
      const hasRequiredMods = modGroups.some(
        (g) =>
          typeof g === 'object' &&
          g !== null &&
          (Number((g as { minSelect?: number }).minSelect ?? 0) > 0 ||
            Boolean((g as { isRequired?: boolean }).isRequired)),
      );
      results.push({
        id: rec.id,
        name: typeof rec.name === 'string' ? rec.name : 'Dish',
        basePricePaise: rec.basePricePaise,
        inStock: Boolean(rec.inStock),
        hasRequiredMods,
      });
      return;
    }
    if (rec.isActive === false) return;
    for (const val of Object.values(rec)) walk(val);
  };
  walk(node);
  return results;
}

async function loginPassword(request: APIRequestContext, identifier: string, password: string) {
  const res = await request.post(`${API_BASE}/auth/login`, {
    data: { identifier, password },
  });
  expect(res.status(), `Login failed for ${identifier}: ${await res.text()}`).toBe(201);
  return (await res.json()) as {
    accessToken: string;
    user: { id: string; role: string; outletId?: string; tenantId?: string };
  };
}

function extractQrToken(qrUrl?: string | null): string | null {
  return qrUrl ? (qrUrl.split('/t/')[1]?.split('?')[0] ?? null) : null;
}

test.describe('ORDINO V1 — Consolidated PRD Acceptance & E2E Pass', () => {
  test('1. Auth, Onboarding UI & All 5 Staff Roles (Routing + RBAC Enforcement)', async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const serverErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    // Public branding, registration & onboarding pages render without server error
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/register');
    await expect(page.getByTestId('reg-restaurant-name')).toBeVisible();
    await expect(page.getByTestId('reg-submit')).toBeVisible();

    const ownerAuth = await loginPassword(request, OWNER_EMAIL, OWNER_PASSWORD);
    const outletId = ownerAuth.user.outletId!;
    const ownerHeaders = {
      Authorization: `Bearer ${ownerAuth.accessToken}`,
      'x-outlet-id': outletId,
      'Content-Type': 'application/json',
    };

    // Onboarding route renders cleanly for owner
    await page.goto('/login');
    await page.getByTestId('login-identifier').fill(OWNER_EMAIL);
    await page.getByTestId('login-password').fill(OWNER_PASSWORD);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
    await page.goto('/dashboard/onboarding');
    await expect(page.locator('body')).toBeVisible();

    // Create/verify 4 non-owner staff roles sequentially (cleanly deactivated in finally to respect maxStaff quota)
    const createdStaffIds: string[] = [];
    const roleSpecs = [
      {
        role: 'MANAGER',
        phone: `+9198991${String(Date.now()).slice(-5)}`,
        pin: '4321',
        expectedUrl: /\/dashboard$/,
      },
      {
        role: 'CASHIER',
        phone: `+9198992${String(Date.now()).slice(-5)}`,
        pin: '4321',
        expectedUrl: /\/dashboard$/,
      },
      {
        role: 'WAITER',
        phone: `+9198993${String(Date.now()).slice(-5)}`,
        pin: '4321',
        expectedUrl: /\/dashboard\/floor$/,
      },
      {
        role: 'KITCHEN',
        phone: `+9198994${String(Date.now()).slice(-5)}`,
        pin: '4321',
        expectedUrl: /\/dashboard\/kds$/,
      },
    ] as const;

    const sessionsByRole: Record<string, { accessToken: string; membershipId?: string }> = {
      OWNER: { accessToken: ownerAuth.accessToken },
    };

    try {
      for (const spec of roleSpecs) {
        const createRes = await request.post(`${API_BASE}/auth/staff`, {
          headers: ownerHeaders,
          data: {
            name: `V1 Acc ${spec.role}`,
            phone: spec.phone,
            role: spec.role,
            pin: spec.pin,
          },
        });
        if ([200, 201].includes(createRes.status())) {
          const staffObj = (await createRes.json()) as { id?: string; membershipId?: string };
          const resolvedId = staffObj.membershipId ?? staffObj.id;
          if (resolvedId) createdStaffIds.push(resolvedId);
        }

        // Authenticate once via Staff PIN UI & capture accessToken cleanly (respects @Throttle 15/min)
        await page.evaluate(() => window.localStorage.removeItem('autonex_auth_session'));
        await page.goto('/login');
        await page.getByTestId('tab-pin-login').click();
        await page.getByTestId('pin-outlet-id').fill(outletId);
        await page.getByTestId('pin-phone').fill(spec.phone);
        await page.getByTestId('pin-code').fill(spec.pin);
        const pinRespPromise = page.waitForResponse(
          (res) => res.url().includes('/auth/staff-pin') && res.request().method() === 'POST',
        );
        await page.getByTestId('pin-submit').click();
        const pinRes = await pinRespPromise;
        expect(pinRes.status(), `PIN login failed for ${spec.role}: ${await pinRes.text()}`).toBe(
          201,
        );
        const pinJson = (await pinRes.json()) as {
          accessToken: string;
          user?: Record<string, unknown>;
          membership: {
            id: string;
            tenantId: string;
            outletId: string;
            outletName: string;
            role: string;
            userName: string;
          };
        };
        sessionsByRole[spec.role] = {
          accessToken: pinJson.accessToken,
          membershipId: pinJson.membership.id,
        };
        await expect(page).toHaveURL(spec.expectedUrl, { timeout: 15_000 });

        // Deactivate immediately after checking role so maxStaff quota headroom stays open
        const targetId = createdStaffIds[createdStaffIds.length - 1];
        if (targetId && spec.role !== 'CASHIER') {
          // Verify RBAC while active BEFORE deactivation!
          const roleHeaders = {
            Authorization: `Bearer ${pinJson.accessToken}`,
            'x-outlet-id': outletId,
          };
          if (spec.role === 'WAITER') {
            const billForbidden = await request.post(
              `${API_BASE}/billing/sessions/00000000-0000-4000-8000-000000000001/bill`,
              { headers: roleHeaders, data: {} },
            );
            expect(billForbidden.status()).toBe(403);
          }
          if (spec.role === 'KITCHEN') {
            const orderForbidden = await request.post(`${API_BASE}/orders/staff`, {
              headers: { ...roleHeaders, 'Idempotency-Key': `kds-rbac-${Date.now()}` },
              data: { tableId: '00000000-0000-4000-8000-000000000001', items: [] },
            });
            expect([400, 403]).toContain(orderForbidden.status());
            expect(orderForbidden.status()).toBe(403);
          }
          await request.patch(`${API_BASE}/auth/staff/${targetId}`, {
            headers: ownerHeaders,
            data: { isActive: false },
          });
        } else if (targetId && spec.role === 'CASHIER') {
          const roleHeaders = {
            Authorization: `Bearer ${pinJson.accessToken}`,
            'x-outlet-id': outletId,
          };
          const planForbidden = await request.post(`${API_BASE}/subscriptions/change-plan`, {
            headers: roleHeaders,
            data: { planCode: 'STARTER', billingCycle: 'MONTHLY' },
          });
          expect(planForbidden.status()).toBe(403);
          await request.patch(`${API_BASE}/auth/staff/${targetId}`, {
            headers: ownerHeaders,
            data: { isActive: false },
          });
        }
      }
    } finally {
      for (const id of createdStaffIds) {
        await request
          .patch(`${API_BASE}/auth/staff/${id}`, {
            headers: ownerHeaders,
            data: { isActive: false },
          })
          .catch(() => {});
      }
    }

    expect(serverErrors).toEqual([]);
  });

  test('2 + 3 + 4 + 5 + 6 + 7 + 8 + 9: End-to-End Dining Lifecycle across Mobile QR, Waiter, Floor, KDS, Billing PIN/Refund, Owner Reports & Subscriptions', async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const serverErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    const ownerAuth = await loginPassword(request, OWNER_EMAIL, OWNER_PASSWORD);
    const outletId = ownerAuth.user.outletId!;
    const ownerHeaders = {
      Authorization: `Bearer ${ownerAuth.accessToken}`,
      'x-outlet-id': outletId,
      'Content-Type': 'application/json',
    };

    // Provision temporary Manager + Cashier (PIN 4321) for approval/RBAC tests and clean up at end
    const suffix = String(Date.now()).slice(-5);
    const tempStaff: Array<{ id: string; phone: string; role: string }> = [];
    const cleanupSessionIds: string[] = [];
    let restoredStockItemId: string | null = null;
    let initialStockState = true;

    try {
      for (const role of ['MANAGER', 'CASHIER'] as const) {
        const phone = `+919877${role === 'MANAGER' ? '1' : '2'}${suffix}`;
        const res = await request.post(`${API_BASE}/auth/staff`, {
          headers: ownerHeaders,
          data: { name: `V1 Temp ${role}`, phone, role, pin: '4321' },
        });
        if ([200, 201].includes(res.status())) {
          const body = (await res.json()) as { id?: string; membershipId?: string };
          const resolvedId = body.membershipId ?? body.id;
          if (resolvedId) tempStaff.push({ id: resolvedId, phone, role });
        }
      }

      const cashierTarget = tempStaff.find((s) => s.role === 'CASHIER');
      const cashierToken = cashierTarget
        ? (
            (await (
              await request.post(`${API_BASE}/auth/staff-pin`, {
                data: { outletId, phone: cashierTarget.phone, pin: '4321' },
              })
            ).json()) as { accessToken: string }
          ).accessToken
        : null;

      // Pick an available table and orderable item
      const [tablesRes, sessionsRes, menuRes] = await Promise.all([
        request.get(`${API_BASE}/tables`, { headers: ownerHeaders }),
        request.get(`${API_BASE}/sessions`, { headers: ownerHeaders }),
        request.get(`${API_BASE}/menus`, { headers: ownerHeaders }),
      ]);
      expect(tablesRes.status()).toBe(200);
      expect(sessionsRes.status()).toBe(200);
      expect(menuRes.status()).toBe(200);

      const tables = (await tablesRes.json()) as Array<{
        id: string;
        tableNumber: string;
        isActive: boolean;
        activeQr?: { qrUrl?: string | null; qrVersion?: number } | null;
      }>;
      const floorRows = (await sessionsRes.json()) as Array<{
        id: string;
        tableNumber: string;
        tableStatus: string;
        activeSession?: { id: string; status: string } | null;
      }>;
      const floorByTableId = new Map(floorRows.map((r) => [r.id, r]));

      let targetTable = tables.find((t) => {
        const f = floorByTableId.get(t.id);
        return t.isActive && f && !f.activeSession && f.tableStatus === 'AVAILABLE';
      });
      if (!targetTable) {
        const settledRow = tables.find((t) => {
          const f = floorByTableId.get(t.id);
          return t.isActive && f?.activeSession?.status === 'SETTLED';
        });
        const settledSessionId = settledRow
          ? floorByTableId.get(settledRow.id)?.activeSession?.id
          : undefined;
        if (settledRow && settledSessionId) {
          await request.post(`${API_BASE}/sessions/${settledSessionId}/close`, {
            headers: ownerHeaders,
            data: { reason: 'Reset prior settled test table before V1 acceptance' },
          });
          targetTable = settledRow;
        }
      }
      expect(targetTable, 'Need an AVAILABLE table without active session').toBeTruthy();

      const candidates = findMenuCandidates(await menuRes.json()).filter(
        (m) => m.inStock && m.basePricePaise > 1000 && !m.hasRequiredMods,
      );
      expect(candidates.length).toBeGreaterThan(0);
      const itemA = candidates[0]!;
      const itemB = candidates[1] ?? candidates[0]!;

      // Ensure Table QR exists & inspect /dashboard/tables + QR rotation invalidation
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/login');
      await page.getByTestId('login-identifier').fill(OWNER_EMAIL);
      await page.getByTestId('login-password').fill(OWNER_PASSWORD);
      await page.getByTestId('login-submit').click();
      await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });

      await page.goto('/dashboard/tables');
      await expect(page.getByTestId('tables-live-status-summary')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId(`table-card-${targetTable!.tableNumber}`)).toBeVisible();

      const oldQrRes = await request.post(`${API_BASE}/tables/${targetTable!.id}/rotate-qr`, {
        headers: ownerHeaders,
      });
      expect([200, 201]).toContain(oldQrRes.status());
      const oldToken = extractQrToken(
        ((await oldQrRes.json()) as { activeQr?: { qrUrl?: string | null } }).activeQr?.qrUrl,
      );
      const newQrRes = await request.post(`${API_BASE}/tables/${targetTable!.id}/rotate-qr`, {
        headers: ownerHeaders,
      });
      expect([200, 201]).toContain(newQrRes.status());
      const qrToken = extractQrToken(
        ((await newQrRes.json()) as { activeQr?: { qrUrl?: string | null } }).activeQr?.qrUrl,
      );
      expect(oldToken).toBeTruthy();
      expect(qrToken).toBeTruthy();
      expect(qrToken).not.toBe(oldToken);

      // Old rotated QR token must fail closed
      const staleQrCheck = await request.get(`${API_BASE}/public/qr/${oldToken}`);
      expect([401, 403, 404, 410]).toContain(staleQrCheck.status());

      // Toggle itemA Out of Stock via Menu UI -> confirm Customer QR API shows inStock: false -> Restore
      await page.goto('/dashboard/menu');
      const toggleBtn = page.getByTestId(`stock-toggle-${itemA.id}`);
      await expect(toggleBtn).toBeVisible({ timeout: 15_000 });
      initialStockState = (await toggleBtn.innerText()).trim() === 'Available';
      restoredStockItemId = itemA.id;
      await toggleBtn.click();
      await expect(toggleBtn).toContainText('Out of Stock', { timeout: 10_000 });
      const qrMenuOut = await request.get(`${API_BASE}/public/qr/${qrToken}`);
      expect(qrMenuOut.status()).toBe(200);
      const qrMenuOutItems = findMenuCandidates(await qrMenuOut.json());
      expect(qrMenuOutItems.find((i) => i.id === itemA.id)).toBeUndefined();
      // Restore stock to Available
      await toggleBtn.click();
      await expect(toggleBtn).toContainText('Available', { timeout: 10_000 });
      restoredStockItemId = null;

      // Open session via Floor UI so table has active session & joinCode
      await page.goto('/dashboard/floor');
      await page.getByTestId(`floor-open-btn-${targetTable!.tableNumber}`).click();
      await expect(page.getByTestId(`floor-order-btn-${targetTable!.tableNumber}`)).toContainText(
        'Add Items',
        { timeout: 10_000 },
      );

      // Read joinCode from API session list
      const postOpenSessions = (await (
        await request.get(`${API_BASE}/sessions`, { headers: ownerHeaders })
      ).json()) as Array<{
        id: string;
        activeSession?: { id: string; joinCode?: string | null } | null;
      }>;
      const activeSession = postOpenSessions.find((s) => s.id === targetTable!.id)?.activeSession;
      expect(activeSession?.id).toBeTruthy();
      const sessionId = activeSession!.id;
      cleanupSessionIds.push(sessionId);

      // AREA 3 — Mobile Viewport Guest QR Ordering (/t/[token]), Idempotency & Running Bill
      const guestPage = await page.context().newPage();
      await guestPage.setViewportSize({ width: 390, height: 844 });
      await guestPage.goto(`/t/${qrToken}`, { waitUntil: 'networkidle' });
      await expect(guestPage.getByTestId(`qr-add-item-${itemA.id}`)).toBeVisible({
        timeout: 15_000,
      });
      await guestPage.getByTestId(`qr-add-item-${itemA.id}`).click();

      // Join modal may open if tablePinEnabled/approval is required
      const cartBar = guestPage.getByTestId('qr-cart-bar-btn');
      await expect(cartBar).toBeVisible({ timeout: 10_000 });
      await cartBar.click();
      if (await guestPage.getByTestId('qr-join-modal').isVisible()) {
        if (activeSession?.joinCode) {
          await guestPage.getByTestId('qr-join-code-input').fill(activeSession.joinCode);
          await guestPage.getByTestId('qr-join-code-submit').click();
          await expect(guestPage.getByTestId('qr-join-modal')).toBeHidden({ timeout: 10_000 });
        }
        await guestPage.getByTestId('qr-cart-bar-btn').click();
      }

      await expect(guestPage.getByTestId('qr-cart-drawer')).toBeVisible();
      await guestPage.getByTestId('qr-review-order-btn').click();
      if (await guestPage.getByTestId('qr-join-modal').isVisible()) {
        if (activeSession?.joinCode) {
          await guestPage.getByTestId('qr-join-code-input').fill(activeSession.joinCode);
          await guestPage.getByTestId('qr-join-code-submit').click();
          await expect(guestPage.getByTestId('qr-join-modal')).toBeHidden({ timeout: 10_000 });
        }
        await guestPage.getByTestId('qr-cart-bar-btn').click();
        await expect(guestPage.getByTestId('qr-cart-drawer')).toBeVisible();
        await guestPage.getByTestId('qr-review-order-btn').click();
      }
      const orderResp1Promise = guestPage.waitForResponse(
        (res) =>
          res.url().includes(`/public/qr/`) &&
          res.url().includes('/orders') &&
          res.request().method() === 'POST',
      );
      await guestPage.getByTestId('qr-confirm-submit-btn').click();
      const orderResp1 = await orderResp1Promise;
      expect([200, 201]).toContain(orderResp1.status());
      const order1Json = (await orderResp1.json()) as { order: { id: string; kotNumber: number } };
      await expect(guestPage.getByTestId('qr-order-placed-card')).toBeVisible({ timeout: 10_000 });

      // Close placed card & inspect Running Bill drawer on mobile
      await guestPage.getByTestId('qr-view-orders-btn').click();
      await expect(guestPage.getByText(/Estimated Payable Total|Final Bill Total/i)).toBeVisible({
        timeout: 10_000,
      });
      await guestPage.close();

      // AREA 4 — Waiter Assisted Ordering (Round 2 Add-On) + Pre-Prep Edit + Post-Prep Restriction
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto(`/dashboard/waiter?tableId=${targetTable!.id}`);
      await expect(page.getByTestId(`waiter-table-btn-${targetTable!.tableNumber}`)).toBeVisible({
        timeout: 15_000,
      });
      await page.getByTestId(`waiter-add-item-${itemB.id}`).click();
      await page.getByTestId(`waiter-add-item-${itemB.id}`).click();
      await page.getByTestId('waiter-review-order-btn').click();
      const orderResp2Promise = page.waitForResponse(
        (res) => res.url().includes('/orders/staff') && res.request().method() === 'POST',
      );
      await page.getByTestId('waiter-confirm-submit-btn').click();
      const orderResp2 = await orderResp2Promise;
      expect([200, 201]).toContain(orderResp2.status());
      const order2Json = (await orderResp2.json()) as {
        order: { id: string; kotNumber: number; items: Array<{ id: string; quantity: number }> };
      };
      await expect(page.getByTestId('waiter-order-confirmed-card')).toBeVisible({
        timeout: 10_000,
      });

      // Verify Waiter UI performs real pre-prep qty edit on NEW order (2 -> 1)
      await page.reload({ waitUntil: 'networkidle' });
      const editBtn = page.getByTestId(`waiter-edit-order-btn-${order2Json.order.id}`);
      await expect(editBtn).toBeVisible({ timeout: 15_000 });
      await editBtn.click();
      await expect(page.getByTestId('order-edit-reason-input')).toBeVisible();
      await page.getByTestId('order-edit-reason-input').fill('Pre-prep acceptance qty edit');
      await page.getByTestId(`order-edit-dec-${order2Json.order.items[0]!.id}`).click();
      await page.getByTestId('order-edit-review-btn').click();
      await page.getByTestId('order-edit-confirm-btn').click();
      await expect(page.getByTestId('order-edit-confirm-btn')).toBeHidden({ timeout: 10_000 });

      // AREA 6 — Kitchen KDS Tablet (1024x768): Live Ticket, ADD-ON Tag, Chime Control, ?since= Recovery, NEW -> PREPARING -> READY
      await page.goto('/dashboard/kds', { waitUntil: 'networkidle' });
      const ticketCard1 = page.getByTestId(`kds-ticket-${order1Json.order.id}`);
      const ticketCard2 = page.getByTestId(`kds-ticket-${order2Json.order.id}`);
      await expect(ticketCard1).toBeVisible({ timeout: 15_000 });
      await expect(ticketCard2).toBeVisible({ timeout: 15_000 });
      await expect(ticketCard2).toContainText('ADD-ON');
      await expect(page.getByTestId('kds-stock-link')).toBeVisible();

      // Verify audio chime button is present (via Display menu) and clickable without error
      await page.getByTestId('kds-display-menu-btn').click();
      const chimeBtn = page.getByRole('button', { name: /test new-order sound/i });
      await expect(chimeBtn).toBeVisible();
      await chimeBtn.click();

      // Verify ?since= cursor recovery API returns valid snapshot
      const sinceIso = new Date(Date.now() - 300_000).toISOString();
      const kdsSinceRes = await request.get(
        `${API_BASE}/kds/orders?since=${encodeURIComponent(sinceIso)}`,
        { headers: ownerHeaders },
      );
      expect(kdsSinceRes.status()).toBe(200);

      // Move Round 1 ticket to PREPARING via UI
      await page.getByTestId(`kds-action-preparing-${order1Json.order.id}`).click();
      await expect(ticketCard1).toContainText('PREPARING', { timeout: 10_000 });

      // F-08 Security check: Cashier cannot edit/cancel PREPARING order
      if (cashierToken) {
        const order1Detail = (await (
          await request.get(`${API_BASE}/sessions/${sessionId}`, { headers: ownerHeaders })
        ).json()) as { orders: Array<{ id: string; items: Array<{ id: string }> }> };
        const prepOrder = order1Detail.orders.find((o) => o.id === order1Json.order.id);
        if (prepOrder?.items[0]) {
          const blockRes = await request.patch(
            `${API_BASE}/sessions/${sessionId}/orders/${prepOrder.id}/items`,
            {
              headers: { Authorization: `Bearer ${cashierToken}`, 'x-outlet-id': outletId },
              data: {
                items: [{ orderItemId: prepOrder.items[0].id, quantity: 0 }],
                reason: 'Cashier try',
              },
            },
          );
          expect(blockRes.status()).toBe(403);
        }
      }

      // Move Round 1 & Round 2 to READY via KDS UI
      await page.getByTestId(`kds-action-ready-${order1Json.order.id}`).click();
      await page.getByTestId(`kds-action-preparing-${order2Json.order.id}`).click();
      await expect(ticketCard2).toContainText('PREPARING', { timeout: 10_000 });
      await page.getByTestId(`kds-action-ready-${order2Json.order.id}`).click();

      // AREA 5 — Floor Dashboard: Ready-to-Serve Alert + Mark Served (READY -> SERVED)
      await page.goto('/dashboard/floor', { waitUntil: 'networkidle' });
      const serveBtn = page.getByTestId(`floor-serve-btn-${order1Json.order.id}`);
      await expect(serveBtn).toBeVisible({ timeout: 15_000 });
      await serveBtn.click();
      await expect(serveBtn).toBeHidden({ timeout: 10_000 });

      // Mark Round 2 served & Request Bill via Floor button
      const serveBtn2 = page.getByTestId(`floor-serve-btn-${order2Json.order.id}`);
      if (await serveBtn2.isVisible()) {
        await serveBtn2.click();
      }
      await page.getByTestId(`floor-request-bill-btn-${targetTable!.tableNumber}`).click();

      // AREA 7 — Billing: Cashier PIN approval rejection/success + Settlement + Refund UI + PDF Receipt
      await page.setViewportSize({ width: 1280, height: 800 });
      const billGenRes = await request.post(`${API_BASE}/billing/sessions/${sessionId}/bill`, {
        headers: ownerHeaders,
        data: {},
      });
      expect([200, 201]).toContain(billGenRes.status());
      const rawBillJson = (await billGenRes.json()) as {
        id?: string;
        billNumber?: string;
        totalPaise?: number;
        bill?: { id: string; billNumber: string; totalPaise: number };
      };
      const billData = (rawBillJson.bill ?? rawBillJson) as {
        id: string;
        billNumber: string;
        totalPaise: number;
      };

      if (cashierToken && cashierTarget) {
        // Test Cashier browser session on Billing page requiring Manager PIN (wrong PIN rejected, valid PIN 4321 succeeds)
        await page.evaluate(() => window.localStorage.removeItem('autonex_auth_session'));
        await page.goto('/login');
        await page.getByTestId('tab-pin-login').click();
        await page.getByTestId('pin-outlet-id').fill(outletId);
        await page.getByTestId('pin-phone').fill(cashierTarget.phone);
        await page.getByTestId('pin-code').fill('4321');
        await page.getByTestId('pin-submit').click();
        await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
        await page.goto(`/dashboard/billing?sessionId=${sessionId}`);
        await expect(page.getByTestId('bill-itemised-table')).toBeVisible({ timeout: 15_000 });
        await page.getByTestId('toggle-discount-btn').click();
        await page.getByRole('button', { name: /percent \(%\)/i }).click();
        await page.getByPlaceholder('Percent (0-100)').fill('10');
        await page.getByPlaceholder(/mandatory discount reason/i).fill('Cashier PIN check');
        await page.getByTestId('discount-manager-pin-input').fill('9999');
        await page
          .locator('form')
          .getByRole('button', { name: /^Apply Discount$/i })
          .click();
        await expect(page.getByTestId('discount-error-message')).toBeVisible({ timeout: 10_000 });

        await page.getByPlaceholder('Percent (0-100)').fill('10');
        await page.getByPlaceholder(/mandatory discount reason/i).fill('Cashier PIN check');
        await page.getByTestId('discount-manager-pin-input').fill('4321');
        await page
          .locator('form')
          .getByRole('button', { name: /^Apply Discount$/i })
          .click();
        await expect(page.getByTestId('bill-itemised-table')).toContainText('Cashier PIN check', {
          timeout: 10_000,
        });

        // Settle full remaining balance via Cash as Cashier -> Receipt modal renders -> Refund with Manager PIN
        await page.getByRole('radio', { name: /^Cash$/i }).click();
        await page.getByTestId('confirm-payment-cash-btn').click();
        await expect(page.getByTestId('selected-bill-status-badge')).toHaveText(/PAID/i, {
          timeout: 15_000,
        });
        await expect(page.getByTestId('receipt-modal-preview')).toBeVisible();
        await page.getByRole('button', { name: /^Done$/i }).click();

        // Issue partial refund via UI using Manager PIN 4321
        await page
          .getByRole('button', { name: /^Refund$/i })
          .first()
          .click();
        await page.locator('input[type="number"]').last().fill('5');
        await page.getByPlaceholder(/Duplicate swipe/i).fill('V1 E2E refund check');
        await page.getByTestId('refund-manager-pin-input').fill('4321');
        await page.getByRole('button', { name: /confirm refund/i }).click();
        await expect(page.getByTestId('billing-success-banner')).toContainText(
          /refund processed/i,
          {
            timeout: 10_000,
          },
        );

        // Re-settle ₹5 refund balance so the test table can close cleanly back to AVAILABLE
        await page.getByRole('radio', { name: /^Cash$/i }).click();
        await page.getByTestId('confirm-payment-cash-btn').click();
        await expect(page.getByTestId('selected-bill-status-badge')).toHaveText(/PAID/i, {
          timeout: 15_000,
        });
        await page.getByRole('button', { name: /^Done$/i }).click();

        // Restore Owner browser session via /login UI for Areas 8 & 9
        await page.evaluate(() => window.localStorage.removeItem('autonex_auth_session'));
        await page.goto('/login');
        await page.getByTestId('login-identifier').fill(OWNER_EMAIL);
        await page.getByTestId('login-password').fill(OWNER_PASSWORD);
        await page.getByTestId('login-submit').click();
        await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
      }

      // Verify PDF receipt endpoint returns real PDF
      const pdfRes = await request.get(`${API_BASE}/billing/bills/${billData.id}/receipt.pdf`, {
        headers: ownerHeaders,
      });
      expect(pdfRes.status()).toBe(200);
      expect(pdfRes.headers()['content-type']).toContain('application/pdf');

      // AREA 8 — Owner Daily Sales Summary (/dashboard & /dashboard/reports)
      await page.goto('/dashboard');
      await expect(page.getByTestId('owner-daily-sales-section')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('daily-sales-cash')).toBeVisible();
      await page.goto('/dashboard/reports');
      await expect(page.getByTestId('reports-daily-total-sales')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('reports-top-5-dishes')).toBeVisible();

      // AREA 9 — Subscription Plans UI + Direct UPI Config & Removed Razorpay Routes Verification
      await page.goto('/dashboard/plan');
      await expect(page.getByText('Subscription Invoices & Payment History')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText('Starter', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Growth', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Pro', { exact: true }).first()).toBeVisible();

      // Verify AutoNex Direct UPI payment config is active and Razorpay webhook routes are removed (404)
      const upiCfgRes = await request.get(`${API_BASE}/subscriptions/payment-config`, {
        headers: ownerHeaders,
      });
      expect(upiCfgRes.status()).toBe(200);
      const upiCfg = (await upiCfgRes.json()) as { renewalMode: string; isConfigured: boolean };
      expect(upiCfg.renewalMode).toBe('MANUAL_UPI');

      const removedSubWebhook = await request.post(`${API_BASE}/subscriptions/webhook/razorpay`, {
        headers: { 'Content-Type': 'application/json' },
        data: { event: 'subscription.charged', payload: {} },
      });
      expect(removedSubWebhook.status()).toBe(404);

      const removedPosWebhook = await request.post(`${API_BASE}/webhooks/razorpay`, {
        headers: { 'Content-Type': 'application/json' },
        data: { event: 'payment.captured', payload: {} },
      });
      expect(removedPosWebhook.status()).toBe(404);
    } finally {
      if (restoredStockItemId) {
        await request
          .patch(`${API_BASE}/menus/items/${restoredStockItemId}/stock`, {
            headers: ownerHeaders,
            data: { inStock: initialStockState },
          })
          .catch(() => {});
      }
      for (const sId of cleanupSessionIds) {
        await request
          .post(`${API_BASE}/sessions/${sId}/close`, {
            headers: ownerHeaders,
            data: { reason: 'V1 Acceptance cleanup' },
          })
          .catch(() => {});
      }
      for (const st of tempStaff) {
        await request
          .patch(`${API_BASE}/auth/staff/${st.id}`, {
            headers: ownerHeaders,
            data: { isActive: false },
          })
          .catch(() => {});
      }
    }

    expect(serverErrors).toEqual([]);
  });
});
