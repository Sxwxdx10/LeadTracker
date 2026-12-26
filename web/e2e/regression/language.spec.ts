import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';

test('the interface is in French until English is chosen, and the choice is kept', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Gérez vos leads');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

  await page.getByRole('button', { name: 'Choisir la langue' }).click();
  await page.getByRole('menuitem', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Manage your leads');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create a new account' })).toBeVisible();

  await login(page);
  const navigation = page.getByRole('navigation').first();
  await expect(navigation.getByRole('link', { name: 'My day' })).toBeVisible();

  await page.goto('/my-day');
  await expect(page.getByRole('heading', { level: 1, name: 'My day' })).toBeVisible();

  await page.getByTestId('user-menu').getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('button', { name: 'Passer au français' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ma Journée' })).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Tâches' })).toBeVisible();
});
