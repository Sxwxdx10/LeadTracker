import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { createLead } from '../utils/lead-helpers';

test('the funnel draws a bar for the stages that have leads', async ({ page }) => {
  await login(page);
  await createLead(page);
  await page.goto('/analytics');

  await expect(page.getByRole('heading', { name: 'Funnel de conversion détaillé' })).toBeVisible();
  await expect(page.locator('.recharts-bar-rectangle path').first()).toBeVisible();
  await expect(page.getByText(/NaN/)).toHaveCount(0);
});
