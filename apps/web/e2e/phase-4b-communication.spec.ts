import { test, expect } from '@playwright/test';

test.describe('Phase 4B: Customer Communication & WhatsApp Engine', () => {
  test('Communication Settings screen renders gateway providers and tabs', async ({ page }) => {
    await page.goto('/dashboard/settings/communication');

    // Title and badge
    await expect(page.locator('h1')).toContainText('Customer Communication & WhatsApp Engine');
    await expect(page.getByText('SANDBOX MODE')).toBeVisible();

    // Verify tabs
    await expect(page.getByRole('button', { name: /Provider Settings/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Interactive Simulator/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Delivery Logs/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Approved Templates/i })).toBeVisible();

    // Verify provider options
    await expect(page.getByText('WATI WhatsApp BSP')).toBeVisible();
    await expect(page.getByText('Twilio Cloud API')).toBeVisible();
    await expect(page.getByText('MSG91 Indian DLT SMS')).toBeVisible();
    await expect(page.getByText('Meta WhatsApp Cloud')).toBeVisible();

    // Verify automation triggers
    await expect(page.getByText('Auto-Send WhatsApp Bill')).toBeVisible();
    await expect(page.getByText('Auto-Send Food Ready Alert')).toBeVisible();
    await expect(page.getByText('Auto-Send Feedback Survey')).toBeVisible();
  });

  test('Interactive Message Simulator renders phone preview and dispatches synthetic message', async ({
    page,
  }) => {
    await page.goto('/dashboard/settings/communication');

    // Switch to simulator tab
    await page.getByRole('button', { name: /Interactive Simulator/i }).click();

    await expect(page.getByText('Interactive Message Dispatcher')).toBeVisible();
    await expect(page.getByRole('button', { name: 'WhatsApp Business' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Transactional SMS' })).toBeVisible();

    // Verify live mobile preview
    await expect(page.getByText('ORDINO Bistro')).toBeVisible();
    await expect(page.getByText('Official Business Account')).toBeVisible();

    // Click dispatch button
    const sendButton = page.getByRole('button', { name: /Dispatch Test Message/i });
    await expect(sendButton).toBeVisible();
    await sendButton.click();

    // Switch to delivery logs tab and verify new log entry
    await page.getByRole('button', { name: /Delivery Logs/i }).click();
    await expect(page.getByText('Live Communication Dispatch History')).toBeVisible();
  });
});
