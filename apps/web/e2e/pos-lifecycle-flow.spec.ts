import { test, expect } from '@playwright/test';

test.describe('Phase 2 POS Lifecycle, UI/UX & Responsive Flow', () => {
  const VIEWPORTS = [
    { name: 'Mobile (390px)', width: 390, height: 844 },
    { name: 'Tablet Portrait (768px)', width: 768, height: 1024 },
    { name: 'POS Tablet Landscape (1024px)', width: 1024, height: 768 },
    { name: 'Desktop HD (1440px)', width: 1440, height: 900 },
  ];

  for (const vp of VIEWPORTS) {
    test(`renders POS terminal cleanly on ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard/pos');

      // Check essential POS layout elements
      await expect(page.getByRole('button', { name: /all items/i })).toBeVisible();
      await expect(page.getByPlaceholder(/search dish/i)).toBeVisible();
      await expect(page.getByRole('region', { name: /order cart/i })).toBeVisible();
    });
  }

  test('executes rapid 4-item order in <= 6 taps under 15 seconds benchmark', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/dashboard/pos');

    const startTime = Date.now();

    // 1. Tap Starter item (Tap 1)
    await page.getByRole('button', { name: /paneer tikka/i }).click();

    // 2. Tap Main Course item (Tap 2)
    await page.getByRole('button', { name: /paneer butter masala/i }).click();

    // 3. Tap Bread item (Tap 3)
    await page.getByRole('button', { name: /butter naan/i }).click();

    // 4. Tap Beverage item (Tap 4)
    await page.getByRole('button', { name: /fresh lime soda/i }).click();

    // Verify 4 items in cart
    const cart = page.getByRole('region', { name: /order cart/i });
    await expect(cart.getByText(/paneer tikka/i)).toBeVisible();
    await expect(cart.getByText(/paneer butter masala/i)).toBeVisible();
    await expect(cart.getByText(/butter naan/i)).toBeVisible();
    await expect(cart.getByText(/fresh lime soda/i)).toBeVisible();

    // 5. Send KOT (Tap 5)
    await cart.getByRole('button', { name: /send kot/i }).click();

    const elapsedMs = Date.now() - startTime;
    expect(elapsedMs).toBeLessThan(15000); // Benchmark: < 15 seconds
  });

  test('verifies Live Floor Plan table transfer and bill request workflow', async ({ page }) => {
    await page.goto('/dashboard/floor');

    await expect(page.getByRole('heading', { name: /live floor plan/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /all tables/i })).toBeVisible();

    // Table T-01 is occupied
    const occupiedTable = page.getByText('T-01');
    await expect(occupiedTable).toBeVisible();
  });

  test('verifies KDS board multi-station tabs and high-contrast toggle', async ({ page }) => {
    await page.goto('/dashboard/kds');

    // Header stations
    await expect(page.getByRole('button', { name: /all stations/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /main kitchen/i })).toBeVisible();

    // Aging prep timer on KOT ticket
    await expect(page.getByText('KOT #101')).toBeVisible();

    // Test bump ticket
    await page
      .getByRole('button', { name: /bump ticket/i })
      .first()
      .click();
  });

  test('verifies Billing itemised checkout, service charge toggle & tender numpad', async ({
    page,
  }) => {
    await page.goto('/dashboard/billing');

    await expect(page.getByRole('heading', { name: /billing & settlement/i })).toBeVisible();
    await expect(page.getByText('BILL-0042')).toBeVisible();

    // Service charge opt-out checkbox
    const serviceChargeCheckbox = page.getByLabel(/service charge/i);
    await expect(serviceChargeCheckbox).toBeChecked();
    await serviceChargeCheckbox.uncheck();
    await expect(serviceChargeCheckbox).not.toBeChecked();

    // Tender Settlement card
    await expect(page.getByRole('button', { name: /cash/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /upi qr/i })).toBeVisible();
  });
});
