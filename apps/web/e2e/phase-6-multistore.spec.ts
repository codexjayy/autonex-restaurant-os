import { test, expect } from '@playwright/test';

test.describe('Phase 6: Multi-Store, Central Kitchen & Franchise Management', () => {
  test('verifies Multi-Store Hub page loads with KPIs and navigation tabs', async ({ page }) => {
    await page.goto('/dashboard/multistore');

    // Heading verification
    await expect(
      page.getByRole('heading', { name: /multi-store, central kitchen & franchise hub/i }),
    ).toBeVisible();

    // Verify main action buttons
    await expect(page.getByRole('button', { name: /new replenishment indent/i })).toBeVisible();

    // Verify Tab triggers
    await expect(page.getByRole('tab', { name: /multi-store overview/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /central kitchen & indents/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /franchise & royalties/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /catalog overrides/i })).toBeVisible();
  });

  test('verifies Central Kitchen & Indents tab interactions and batch modal', async ({ page }) => {
    await page.goto('/dashboard/multistore');

    // Switch to Central Kitchen tab
    await page.getByRole('tab', { name: /central kitchen & indents/i }).click();

    await expect(page.getByRole('heading', { name: /store replenishment indents/i })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /commissary production batches/i }),
    ).toBeVisible();

    // Open Initiate Batch Modal
    await page.getByRole('button', { name: /initiate production batch/i }).click();
    await expect(
      page.getByRole('heading', { name: /initiate commissary production batch/i }),
    ).toBeVisible();

    // Close Modal
    await page.getByRole('button', { name: /cancel/i }).click();
    await expect(
      page.getByRole('heading', { name: /initiate commissary production batch/i }),
    ).not.toBeVisible();
  });

  test('verifies Franchise & Royalties tab and Settlement Modal', async ({ page }) => {
    await page.goto('/dashboard/multistore');

    // Switch to Franchise & Royalties tab
    await page.getByRole('tab', { name: /franchise & royalties/i }).click();

    await expect(
      page.getByRole('heading', { name: /franchise royalty & fee settlements/i }),
    ).toBeVisible();

    // Open Generate Settlement Modal
    await page.getByRole('button', { name: /generate settlement/i }).click();
    await expect(
      page.getByRole('heading', { name: /generate franchise settlement/i }),
    ).toBeVisible();

    // Close Modal
    await page.getByRole('button', { name: /cancel/i }).click();
    await expect(
      page.getByRole('heading', { name: /generate franchise settlement/i }),
    ).not.toBeVisible();
  });

  test('verifies Catalog Overrides tab and batch publishing controls', async ({ page }) => {
    await page.goto('/dashboard/multistore');

    // Switch to Catalog Overrides tab
    await page.getByRole('tab', { name: /catalog overrides/i }).click();

    await expect(
      page.getByRole('heading', { name: /central menu publishing & price overrides/i }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /publish to all stores/i })).toBeVisible();
  });
});
