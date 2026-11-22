import { expect, test } from '@playwright/test';

test.describe('ORDINO Dashboard Lucide Runtime Verification', () => {
  test('authenticates owner and renders dashboard with all Lucide icons and zero chunk errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    // 1. Visit Login
    await page.goto('/login');
    await expect(page.getByTestId('login-identifier')).toBeVisible();

    // 2. Log in as Owner
    await page.getByTestId('login-identifier').fill('mrjackk26@gmail.com');
    await page.getByTestId('login-password').fill('OwnerDev123!');
    await page.getByTestId('login-submit').click();

    // 3. Verify Dashboard navigation
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.locator('aside, nav').first()).toBeVisible();

    // 4. Verify Lucide icons render in sidebar and header
    const sidebar = page.locator('aside, nav').first();
    const lucideIcons = sidebar.locator('svg');
    const iconCount = await lucideIcons.count();
    expect(iconCount).toBeGreaterThan(5);

    // 5. Verify no ENOENT or chunk error in page content
    const bodyContent = await page.content();
    expect(bodyContent).not.toContain('ENOENT');
    expect(bodyContent).not.toContain('vendor-chunks/lucide-react');

    // 6. Navigate to /dashboard/floor
    await page.goto('/dashboard/floor');
    await expect(page).toHaveURL(/\/dashboard\/floor/);
    const floorContent = await page.content();
    expect(floorContent).not.toContain('ENOENT');
    const floorIcons = await page.locator('svg').count();
    expect(floorIcons).toBeGreaterThan(0);

    // 7. Navigate to /dashboard/menu
    await page.goto('/dashboard/menu');
    await expect(page).toHaveURL(/\/dashboard\/menu/);
    const menuContent = await page.content();
    expect(menuContent).not.toContain('ENOENT');
    const menuIcons = await page.locator('svg').count();
    expect(menuIcons).toBeGreaterThan(0);

    // 8. Navigate to /dashboard/billing
    await page.goto('/dashboard/billing');
    await expect(page).toHaveURL(/\/dashboard\/billing/);
    expect(await page.content()).not.toContain('ENOENT');
    expect(await page.locator('svg').count()).toBeGreaterThan(0);

    // 9. Navigate to /dashboard/kds
    await page.goto('/dashboard/kds');
    await expect(page).toHaveURL(/\/dashboard\/kds/);
    expect(await page.content()).not.toContain('ENOENT');

    // 10. Navigate to /dashboard/inventory
    await page.goto('/dashboard/inventory');
    await expect(page).toHaveURL(/\/dashboard\/inventory/);
    expect(await page.content()).not.toContain('ENOENT');
    expect(await page.locator('svg').count()).toBeGreaterThan(0);

    // 11. Navigate to /dashboard/reports
    await page.goto('/dashboard/reports');
    await expect(page).toHaveURL(/\/dashboard\/reports/);
    expect(await page.content()).not.toContain('ENOENT');
    expect(await page.locator('svg').count()).toBeGreaterThan(0);

    // 12. Navigate to /dashboard/tables
    await page.goto('/dashboard/tables');
    await expect(page).toHaveURL(/\/dashboard\/tables/);
    expect(await page.content()).not.toContain('ENOENT');
    expect(await page.locator('svg').count()).toBeGreaterThan(0);

    // 13. Confirm zero critical console errors
    const criticalErrors = consoleErrors.filter(
      (e) => e.includes('ENOENT') || e.includes('lucide-react') || e.includes('vendor-chunks'),
    );
    expect(criticalErrors).toHaveLength(0);
  });
});
