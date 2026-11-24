import { test, expect } from '@playwright/test';

test.describe('Phase 5: Offline POS & Progressive Web App (PWA)', () => {
  test('verifies PWA manifest metadata, display mode, and POS shortcuts', async ({ request }) => {
    const res = await request.get('/manifest.json');
    expect(res.ok()).toBeTruthy();
    const manifest = await res.json();

    expect(manifest.name).toContain('ORDINO');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/dashboard/pos');
    expect(manifest.theme_color).toBe('#ea580c');
    expect(manifest.background_color).toBe('#09090b');
    expect(manifest.shortcuts).toHaveLength(4);

    const shortcutNames = manifest.shortcuts.map((s: { name: string }) => s.name);
    expect(shortcutNames).toContain('POS Terminal');
    expect(shortcutNames).toContain('Waiter Mobile Terminal');
    expect(shortcutNames).toContain('Kitchen Display System');
    expect(shortcutNames).toContain('Billing & Settlement');
  });

  test('verifies webmanifest alias serves valid JSON', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.ok()).toBeTruthy();
    const manifest = await res.json();
    expect(manifest.short_name).toBe('ORDINO POS');
  });

  test('verifies Service Worker script is served and contains caching strategies and sync hooks', async ({
    request,
  }) => {
    const res = await request.get('/sw.js');
    expect(res.ok()).toBeTruthy();
    const text = await res.text();

    expect(text).toContain('ordino-v2.0-pwa');
    expect(text).toContain('sync-outbox');
    expect(text).toContain('/dashboard/pos');
    expect(text).toContain('/dashboard/kds');
    expect(text).toContain('/dashboard/billing');
    expect(text).toContain('/dashboard/reservations');
    expect(text).toContain('/offline.html');
  });

  test('verifies offline fallback page renders with ORDINO styling and CTA buttons', async ({
    page,
  }) => {
    await page.goto('/offline.html');

    await expect(page.getByText('OFFLINE-FIRST RESILIENCE')).toBeVisible();
    await expect(page.getByRole('heading', { name: /internet connection severed/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /launch offline pos terminal/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /retry reconnect/i })).toBeVisible();
    await expect(page.getByText(/powered by autonex technologies/i)).toBeVisible();
  });

  test('verifies SyncStatusBadge is mounted on dashboard', async ({ page }) => {
    await page.goto('/dashboard/pos');

    // Header sync status badge should be visible
    const badge = page.getByRole('button', { name: /sync/i }).or(page.getByText(/online/i));
    await expect(badge.first()).toBeVisible();
  });

  test('verifies OfflineBanner appears when browser goes offline', async ({ page }) => {
    await page.goto('/dashboard/pos');

    // Trigger offline event in the window
    await page.evaluate(() => {
      window.dispatchEvent(new Event('offline'));
    });

    // Offline banner should now be visible
    await expect(page.getByText(/offline mode/i)).toBeVisible();
    await expect(
      page.getByText(/network disconnected. counter pos, kots, and table operations/i),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /retry connection/i })).toBeVisible();

    // Trigger online event to verify connection restoration
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });

    // Success recovery banner appears
    await expect(page.getByText(/connection restored/i)).toBeVisible();
  });
});
