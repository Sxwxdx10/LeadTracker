import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('a stage typed while the page is still loading is added, and the page does not move', async ({ page }, testInfo) => {
  await login(page);
  // Slow scripts: the page is visible for a moment before it can answer
  await page.route('**/_next/static/chunks/**', async (route) => {
    await later(800);
    await route.continue();
  });

  await page.goto('/settings/stages', { waitUntil: 'commit' });
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toBeVisible();
  // Counted from the top of the page, because a click can scroll it on a phone
  const position = () => title.evaluate((element) => Math.round(element.getBoundingClientRect().top + window.scrollY));
  const before = await position();

  const stage = `Démo ${testInfo.project.name} ${Date.now()}`;
  await page.getByPlaceholder('Nouvelle étape').fill(stage);
  await page.getByRole('button', { name: 'Ajouter' }).click();
  const remove = page.getByRole('button', { name: `Supprimer l'étape ${stage}` });
  await expect(remove).toBeVisible();
  await expect(page.getByTestId('user-menu')).toBeVisible();
  expect(await position()).toBe(before);

  // Leave the organization as it was
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(remove).toBeHidden();
});
