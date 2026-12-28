import { test, expect, Page } from '@playwright/test';
import { login } from '../utils/auth-helpers';

/** The links between the pages. On a phone, they can be behind the menu button. */
async function openNavigation(page: Page) {
  const menuButton = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menuButton.isVisible()) {
    await menuButton.click();
  }
  return page.getByRole('navigation').first();
}

test('the interface is in French until English is chosen, and the choice is kept', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chaque prospect, une prochaine action.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('img', { name: 'Relansly : chaque prospect, une prochaine action' })).toHaveAttribute('src', '/badge-fr.svg');

  await page.getByRole('button', { name: 'Choisir la langue' }).click();
  await page.getByRole('menuitem', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every lead, a next action.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  const badge = page.getByRole('img', { name: 'Relansly: every lead, a next step' });
  await expect(badge).toHaveAttribute('src', '/badge-en.svg');
  await badge.scrollIntoViewIfNeeded();
  await expect.poll(() => badge.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create a new account' })).toBeVisible();

  await login(page);
  let navigation = await openNavigation(page);
  await expect(navigation.getByRole('link', { name: 'My day' })).toBeVisible();

  await page.goto('/my-day');
  await expect(page.getByRole('heading', { level: 1, name: 'My day' })).toBeVisible();

  await page.getByTestId('user-menu').getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('button', { name: 'Passer au français' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ma Journée' })).toBeVisible();
  navigation = await openNavigation(page);
  await expect(navigation.getByRole('link', { name: 'Tâches' })).toBeVisible();
});
