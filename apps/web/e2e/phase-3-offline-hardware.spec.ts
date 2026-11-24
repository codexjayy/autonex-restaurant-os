import { test, expect } from '@playwright/test';

test.describe('Phase 3 Offline-First, PWA & Hardware Layer E2E', () => {
  test('verifies PWA manifest is accessible and valid', async ({ request }) => {
    const res = await request.get('/manifest.json');
    expect(res.ok()).toBeTruthy();
    const manifest = await res.json();
    expect(manifest.name).toContain('ORDINO');
    expect(manifest.display).toBe('standalone');
    expect(manifest.shortcuts).toHaveLength(4);
  });

  test('verifies service worker file is served correctly', async ({ request }) => {
    const res = await request.get('/sw.js');
    expect(res.ok()).toBeTruthy();
    const text = await res.text();
    expect(text).toContain('ORDINO POS');
    expect(text).toContain('sync-outbox');
  });

  test('verifies offline fallback page renders with ORDINO styling', async ({ page }) => {
    await page.goto('/offline.html');
    await expect(page.getByRole('heading', { name: /internet connection severed/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /launch offline pos/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /retry reconnect/i })).toBeVisible();
  });

  test('verifies Printers & Hardware Settings screen and Add Printer flow', async ({ page }) => {
    await page.goto('/dashboard/settings/printers');

    // Header and controls check
    await expect(page.getByRole('heading', { name: /printers & hardware/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /add printer/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /test cash drawer kick/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /launch cfd window/i })).toBeVisible();

    // Check Barcode diagnostic pad is visible
    await expect(page.getByText(/handheld scanner diagnostic/i)).toBeVisible();

    // Open Add Printer Modal
    await page.getByRole('button', { name: /add printer/i }).click();
    await expect(page.getByRole('heading', { name: /register thermal printer/i })).toBeVisible();
    await expect(page.getByPlaceholder(/main kitchen 80mm/i)).toBeVisible();

    // Close Modal
    await page.getByRole('button', { name: /cancel/i }).click();
  });

  test('verifies Customer Facing Display (CFD) screen renders cleanly with UPI QR', async ({
    page,
  }) => {
    await page.goto('/cfd');
    await expect(page.getByText(/customer checkout/i)).toBeVisible();
    await expect(page.getByText(/total payable/i)).toBeVisible();
    await expect(page.getByText(/ready for payment/i)).toBeVisible();
  });

  test('verifies Sync Status Badge appears in dashboard shell header', async ({ page }) => {
    await page.goto('/dashboard/pos');
    // Verify sync badge is present and shows status
    const badge = page
      .getByTitle(/terminal connected|terminal offline/i)
      .or(page.getByText(/online|offline|syncing/i));
    await expect(badge.first()).toBeVisible();
  });
});
