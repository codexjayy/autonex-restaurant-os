import { test, expect } from '@playwright/test';

test.describe('Phase 4A: Channels, Growth & Online Ordering Portal', () => {
  test('Channels Settings screen renders aggregators, sandbox simulator, and payout calculator', async ({
    page,
  }) => {
    await page.goto('/dashboard/settings/channels');

    // Title and badge
    await expect(page.locator('h1')).toContainText('Sales Channels & Aggregators');
    await expect(page.getByText('Phase 4A')).toBeVisible();

    // Verify channel cards
    await expect(page.getByRole('heading', { name: 'Direct Online' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Zomato' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Swiggy' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ONDC Network' })).toBeVisible();

    // Verify Sandbox Simulator
    await expect(page.getByText('Sandbox Webhook Simulator')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Dispatch Simulated Order to KDS/i }),
    ).toBeVisible();

    // Verify Indian Aggregator Payout Calculator
    await expect(page.getByText('Indian Aggregator Payout Calculator')).toBeVisible();
    await expect(page.getByText('1% TCS under GST')).toBeVisible();
    await expect(page.getByText('18% GST on Aggregator Commission')).toBeVisible();
    await expect(page.getByText('Net Restaurant Payout:')).toBeVisible();
  });

  test('Customer Direct Online Storefront (/order) renders menu and checkout flow', async ({
    page,
  }) => {
    await page.goto('/order');

    // Storefront header & Delivery/Pickup switch
    await expect(page.getByText('ORDINO Dining')).toBeVisible();
    await expect(page.getByText('Online Store')).toBeVisible();
    await expect(page.getByRole('button', { name: /Delivery/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Pickup/i })).toBeVisible();

    // Category navigation
    await expect(page.getByRole('button', { name: 'Starters' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Main Course' })).toBeVisible();

    // Verify add to cart adds item and shows bottom floating bar
    const addButtons = page.getByRole('button', { name: /^ADD/i });
    if ((await addButtons.count()) > 0) {
      await addButtons.first().click();

      // Bottom bar visible
      await expect(page.getByRole('button', { name: /View Cart & Checkout/i })).toBeVisible();

      // Click to open checkout modal
      await page.getByRole('button', { name: /View Cart & Checkout/i }).click();
      await expect(page.getByText('Order Checkout')).toBeVisible();
      await expect(page.getByPlaceholder('Enter your name')).toBeVisible();
      await expect(page.getByPlaceholder('10 digit phone number')).toBeVisible();
    }
  });
});
