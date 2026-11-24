import { test, expect } from '@playwright/test';

test.describe('Phase 4C: Table Reservations, Guest CRM & Waitlist Management', () => {
  test('Reservations dashboard renders booking metrics, tabs, and filters', async ({ page }) => {
    await page.goto('/dashboard/reservations');

    // Title and status
    await expect(page.locator('h1')).toContainText('Reservations & Waitlist');
    await expect(page.getByText('Floor Active')).toBeVisible();

    // Verify tabs
    await expect(page.getByRole('button', { name: /Table Bookings/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Live Waitlist Queue/i })).toBeVisible();

    // Verify metrics
    await expect(page.getByText("Today's Bookings")).toBeVisible();
    await expect(page.getByText('Confirmed Covers')).toBeVisible();
    await expect(page.getByText('Pending Confirmation')).toBeVisible();
    await expect(page.getByText('Available Tables')).toBeVisible();

    // Verify initial bookings exist
    await expect(page.getByText('Arjun Mehta')).toBeVisible();
    await expect(page.getByText('RSV-D7K2')).toBeVisible();
    await expect(page.getByText('Neha Sharma')).toBeVisible();
  });

  test('Live Waitlist Queue tab renders walk-in parties and queue positions', async ({ page }) => {
    await page.goto('/dashboard/reservations');

    // Switch to waitlist tab
    await page.getByRole('button', { name: /Live Waitlist Queue/i }).click();

    // Verify waitlist metrics
    await expect(page.getByText('Parties in Queue')).toBeVisible();
    await expect(page.getByText('Total Waiting Covers')).toBeVisible();
    await expect(page.getByText('Est. Wait For Next Walk-In')).toBeVisible();

    // Verify queue entries
    await expect(page.getByText('Kunal Sen')).toBeVisible();
    await expect(page.getByText('#1')).toBeVisible();
    await expect(page.getByText('Priya Verma')).toBeVisible();
    await expect(page.getByText('#2')).toBeVisible();

    // Verify actions
    await expect(page.getByRole('button', { name: /Notify Ready/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Seat Party/i }).first()).toBeVisible();
  });

  test('Opens New Reservation modal with guest and table fields', async ({ page }) => {
    await page.goto('/dashboard/reservations');

    await page.getByRole('button', { name: /\+ New Reservation/i }).click();

    await expect(page.getByText('New Table Reservation')).toBeVisible();
    await expect(page.getByPlaceholder('e.g. Vikram Sharma')).toBeVisible();
    await expect(page.getByPlaceholder('10-digit mobile')).toBeVisible();
    await expect(page.getByRole('button', { name: /Confirm Booking/i })).toBeVisible();

    // Close modal
    await page.getByRole('button', { name: /Cancel/i }).click();
    await expect(page.getByText('New Table Reservation')).not.toBeVisible();
  });

  test('Opens Add Walk-in to Waitlist modal', async ({ page }) => {
    await page.goto('/dashboard/reservations');

    await page.getByRole('button', { name: /\+ Waitlist/i }).click();

    await expect(page.getByText('Add Walk-in Party to Waitlist')).toBeVisible();
    await expect(page.getByPlaceholder('e.g. Kunal Sen')).toBeVisible();
    await expect(page.getByRole('button', { name: /Add to Queue/i })).toBeVisible();

    // Close modal
    await page.getByRole('button', { name: /Cancel/i }).click();
    await expect(page.getByText('Add Walk-in Party to Waitlist')).not.toBeVisible();
  });
});
