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

  test('verifies Sync Status Badge appears in dashboard shell header', async ({ page }) => {
    await page.goto('/dashboard/pos');
    // Verify sync badge is present and shows status
    const badge = page
      .getByTitle(/terminal connected|terminal offline/i)
      .or(page.getByText(/online|offline|syncing/i));
    await expect(badge.first()).toBeVisible();
  });
});
