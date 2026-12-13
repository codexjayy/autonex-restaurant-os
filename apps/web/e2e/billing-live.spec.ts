import { expect, test } from '@playwright/test';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

test.describe('ORDINO Step 5 — Live Billing UI & Payment Integration', () => {
  test('renders real bills, applies discount, handles split endpoint, settles via UPI + Cash, displays audit trail, and isolates outlets without mocks', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('pageerror', (err) => {
      if (!err.message.includes('SyncStatusBadge')) {
        pageErrors.push(err.message);
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Log in as seeded restaurant Owner via real UI
    test.setTimeout(60_000);
    await page.goto('/login');
    await expect(page.getByTestId('login-identifier')).toBeVisible();
    await page.getByTestId('login-identifier').fill('mrjackk26@gmail.com');
    await page.getByTestId('login-password').fill('OwnerDev123!');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });

    const sessionInfo = await page.evaluate(() => {
      const raw = window.localStorage.getItem('autonex_auth_session');
      return raw ? JSON.parse(raw) : null;
    });
    expect(sessionInfo?.accessToken).toBeTruthy();
    const token: string = sessionInfo.accessToken;
    const outletId: string | undefined = sessionInfo.user?.outletId ?? sessionInfo.outlet?.id;

    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(outletId ? { 'x-outlet-id': outletId } : {}),
    };

    // 2. Navigate directly to /dashboard/billing and assert zero mock data
    await page.goto('/dashboard/billing');
    await expect(page.getByRole('heading', { name: /billing & settlement/i })).toBeVisible();
    const initialBody = await page.locator('body').innerText();
    expect(initialBody).not.toContain('BILL-0042');
    expect(initialBody).not.toContain('Vikram Mehta');
    expect(initialBody).not.toContain('07AAAAA0000A1Z5');

    // 3. Find an available table and active menu item without mandatory modifiers
    const [tablesRes, menuRes] = await Promise.all([
      request.get(`${API_BASE}/sessions`, { headers: authHeaders }),
      request.get(`${API_BASE}/menus`, { headers: authHeaders }),
    ]);
    expect(tablesRes.ok()).toBeTruthy();
    expect(menuRes.ok()).toBeTruthy();
    const tables = (await tablesRes.json()) as Array<{
      id: string;
      tableNumber: string;
      tableStatus: string;
      activeSession?: { id: string } | null;
    }>;

    const rawMenu = (await menuRes.json()) as unknown;
    let itemId: string | undefined;
    let itemName = 'Test Item';
    const findItem = (node: unknown): void => {
      if (itemId || !node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const el of node) findItem(el);
        return;
      }
      const rec = node as Record<string, unknown>;
      const modGroups = Array.isArray(rec.modifierGroups) ? rec.modifierGroups : [];
      const hasRequiredMods = modGroups.some(
        (g) =>
          typeof g === 'object' &&
          g !== null &&
          Number((g as { minSelect?: number }).minSelect ?? 0) > 0,
      );
      if (
        typeof rec.id === 'string' &&
        typeof rec.basePricePaise === 'number' &&
        rec.basePricePaise > 1000 &&
        rec.inStock === true &&
        rec.isActive === true &&
        !hasRequiredMods
      ) {
        itemId = rec.id;
        itemName = typeof rec.name === 'string' ? rec.name : 'Menu Item';
        return;
      }
      if (rec.isActive === false) return;
      for (const val of Object.values(rec)) findItem(val);
    };
    findItem(rawMenu);

    const availableTable = tables.find((t) => !t.activeSession && t.tableStatus === 'AVAILABLE');
    test.skip(!availableTable || !itemId, 'Need 1 available table and 1 priced menu item in DB');

    // 4. Create real dine-in order for that table via staff endpoint
    const orderRes = await request.post(`${API_BASE}/orders/staff`, {
      headers: {
        ...authHeaders,
        'Idempotency-Key': `e2e-bill-${Date.now()}`,
      },
      data: {
        tableId: availableTable!.id,
        openIfAvailable: true,
        items: [{ menuItemId: itemId, quantity: 2 }],
      },
    });
    const orderText = await orderRes.text();
    expect(
      orderRes.ok(),
      `POST /orders/staff failed (${orderRes.status()}): ${orderText}`,
    ).toBeTruthy();
    const orderJson = JSON.parse(orderText) as {
      sessionId?: string;
      order?: { sessionId?: string };
    };
    const sessionId = orderJson.sessionId ?? orderJson.order?.sessionId;
    expect(sessionId).toBeTruthy();

    // 5. Open /dashboard/billing?sessionId=<id> — auto-generates/loads real bill
    await page.goto(`/dashboard/billing?sessionId=${sessionId}`);
    const billPanel = page.getByTestId('bill-itemised-table');
    await expect(billPanel).toBeVisible({ timeout: 15000 });
    await expect(billPanel).toContainText(itemName);
    await expect(page.getByTestId('selected-bill-status-badge')).toHaveText(/OPEN/i);

    // 6. Apply real audited discount via UI
    await page.getByTestId('toggle-discount-btn').click();
    await page.getByPlaceholder('Amount in ₹').fill('10');
    await page.getByPlaceholder(/mandatory discount reason/i).fill('E2E Courtesy Discount');
    await page
      .locator('form')
      .getByRole('button', { name: /^Apply Discount$/i })
      .click();
    await expect(billPanel).toContainText('E2E Courtesy Discount', { timeout: 10000 });

    // Read parent bill snapshot before splitting so we can assert exact child totals
    const parentBillRes = await request.get(`${API_BASE}/billing/sessions/${sessionId}/bill`, {
      headers: authHeaders,
    });
    expect(parentBillRes.ok()).toBeTruthy();
    const parentBill = (await parentBillRes.json()) as {
      id: string;
      billNumber: string;
      totalPaise: number;
    };
    expect(parentBill.totalPaise).toBeGreaterThan(2000);

    // 7. Split Bill UI must succeed (HTTP 200/201 — never 409) and create 2 child bills matching parent total
    await page.getByTestId('open-split-bill-btn').click();
    const splitResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/split/equal') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /create 2 equal sub-bills/i }).click();
    const splitResponse = await splitResponsePromise;
    expect([200, 201]).toContain(splitResponse.status());

    const splitJson = (await splitResponse.json()) as {
      parentBillId: string;
      splitType: string;
      childBills: Array<{ id: string; billNumber: string; totalPaise: number; status: string }>;
    };
    expect(splitJson.parentBillId).toBe(parentBill.id);
    expect(splitJson.childBills).toHaveLength(2);
    const childSumPaise = splitJson.childBills.reduce((sum, c) => sum + c.totalPaise, 0);
    expect(childSumPaise).toBe(parentBill.totalPaise);
    expect(splitJson.childBills[0]!.totalPaise).toBeGreaterThan(0);
    expect(splitJson.childBills[1]!.totalPaise).toBeGreaterThan(0);

    // UI displays generated split sub-bills banner and auto-selects Share #1
    await expect(page.getByText(/generated split sub-bills \(2\)/i)).toBeVisible({
      timeout: 10000,
    });
    await expect(
      page.getByRole('button', {
        name: new RegExp(`Share #1.*${splitJson.childBills[0]!.billNumber}`),
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: new RegExp(`Share #2.*${splitJson.childBills[1]!.billNumber}`),
      }),
    ).toBeVisible();
    await expect(billPanel).toContainText(splitJson.childBills[0]!.billNumber);
    await expect(page.getByTestId('selected-bill-status-badge')).toHaveText(/OPEN/i);

    // 8. Payment validation error handling on Share #1: excessive partial payment blocked
    await page.getByLabel(/partial \/ split tender/i).check();
    await page.getByTestId('partial-payment-amount-input').fill('999999');
    await page.getByRole('radio', { name: /^UPI$/i }).click();
    await page.getByTestId('confirm-payment-upi_manual-btn').click();
    await expect(page.getByTestId('payment-error-banner')).toContainText(/exceeds remaining due/i);

    // 9. Record partial UPI payment (₹10) on Share #1 with real UTR reference
    await page.getByTestId('partial-payment-amount-input').fill('10');
    await page.getByTestId('payment-receipt-ref-input').fill('UTR-LIVE-STEP5-01');
    await page.getByTestId('confirm-payment-upi_manual-btn').click();
    await expect(page.getByTestId('selected-bill-status-badge')).toHaveText(/PARTIALLY PAID/i, {
      timeout: 10000,
    });
    await expect(page.getByText('UTR-LIVE-STEP5-01')).toBeVisible();

    // 10. Settle remaining Share #1 balance via Cash (no active cash drawer required)
    await page.getByLabel(/partial \/ split tender/i).uncheck();
    await page.getByRole('radio', { name: /^Cash$/i }).click();
    await page.getByTestId('confirm-payment-cash-btn').click();

    await expect(page.getByTestId('selected-bill-status-badge')).toHaveText(/PAID/i, {
      timeout: 15000,
    });
    await expect(page.getByTestId('bill-fully-settled-banner')).toBeVisible();
    await expect(page.getByTestId('receipt-modal-preview')).toBeVisible();

    const receiptText = await page.getByTestId('receipt-modal-preview').innerText();
    expect(receiptText).not.toContain('BILL-0042');
    expect(receiptText).not.toContain('07AAAAA0000A1Z5');
    expect(receiptText).toContain(splitJson.childBills[0]!.billNumber);
    expect(receiptText).toMatch(/Cash \+ UPI|UPI \+ Cash/);

    await page.getByRole('button', { name: /^Done$/i }).click();

    // 10b. Switch to Share #2 and settle via Card
    await page
      .getByRole('button', { name: new RegExp(`Share #2.*${splitJson.childBills[1]!.billNumber}`) })
      .click();
    await expect(billPanel).toContainText(splitJson.childBills[1]!.billNumber, { timeout: 10000 });
    await page.getByRole('radio', { name: /^Card$/i }).click();
    await page.getByTestId('payment-receipt-ref-input').fill('RRN-STEP5A-02');
    await page.getByTestId('confirm-payment-card-btn').click();
    await expect(page.getByTestId('selected-bill-status-badge')).toHaveText(/PAID/i, {
      timeout: 15000,
    });
    await page.getByRole('button', { name: /^Done$/i }).click();

    // 11. Select parent bill and verify Audit Trail records BILL_SPLIT_EQUAL, BILL_DISCOUNT_APPLIED, BILL_GENERATED
    await page.getByTestId(`bill-row-${parentBill.billNumber}`).click();
    await expect(billPanel).toContainText(parentBill.billNumber, { timeout: 10000 });
    await page.getByRole('button', { name: /audit trail/i }).click();
    await expect(page.getByText('BILL_SPLIT_EQUAL')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('BILL_DISCOUNT_APPLIED')).toBeVisible();
    await expect(page.getByText('BILL_GENERATED')).toBeVisible();

    // 12. Verify outlet switch reloads bills & prevents stale outlet data
    const outletSelect = page.getByLabel(/active outlet selector/i);
    const optionCount = await outletSelect.locator('option').count();
    if (optionCount > 1) {
      const secondVal = await outletSelect.locator('option').nth(1).getAttribute('value');
      if (secondVal) {
        await outletSelect.selectOption(secondVal);
        await expect(page.getByText(/no bill selected|no bills match/i).first()).toBeVisible({
          timeout: 10000,
        });
        // Switch back to Main Branch
        const firstVal = await outletSelect.locator('option').nth(0).getAttribute('value');
        if (firstVal) await outletSelect.selectOption(firstVal);
      }
    }

    // Close session cleanup
    await request
      .post(`${API_BASE}/sessions/${sessionId}/close`, {
        headers: authHeaders,
        data: { reason: 'E2E cleanup' },
      })
      .catch(() => {});

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
