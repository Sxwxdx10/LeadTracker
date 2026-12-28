import { readFile } from 'fs/promises';
import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { createLead } from '../utils/lead-helpers';

test('the statistics count a new lead, and lead to it', async ({ page }) => {
  await login(page);
  const lead = await createLead(page);
  await page.goto('/analytics');

  const firstStage = page.getByRole('link', { name: /^Voir les leads : / }).first();
  await expect(page.getByTestId('funnel-bar').first()).toBeVisible();
  await expect(page.getByText(/NaN/)).toHaveCount(0);

  await firstStage.click();
  await expect(page).toHaveURL(/\/leads\?.*stages=/);
  await expect(page.getByText(lead.name).first()).toBeVisible();
});

test('every tab shows its figures, and the choices stay in the address', async ({ page }) => {
  await login(page);
  await createLead(page);
  await page.goto('/analytics');

  for (const [tab, view] of [['Sources', 'sources'], ['Équipe', 'users'], ['Tendances', 'trends']] as const) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page).toHaveURL(new RegExp(`view=${view}`));
    await expect(page.getByRole('group', { name: tab }).getByRole('row').nth(1)).toBeVisible();
    await expect(page.locator('.recharts-bar-rectangle path').first()).toBeVisible();
  }

  await page.getByLabel('Période').selectOption('custom');
  await page.getByLabel('Du', { exact: true }).fill('2020-01-01');
  await page.getByLabel('Au', { exact: true }).fill('2020-01-31');
  await expect(page.getByText('Rien sur cette période')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Du 1er janvier 2020 au 31 janvier 2020')).toBeVisible();
  await page.getByRole('button', { name: 'Voir les 12 derniers mois' }).click();
  await expect(page.getByLabel('Période')).toHaveValue('1y');
  await expect(page.getByRole('group', { name: 'Tendances' })).toBeVisible();
});

test('the three files are real ones', async ({ page }) => {
  await login(page);
  await createLead(page);
  await page.goto('/analytics');

  for (const [format, extension, start] of [['PDF', 'pdf', '%PDF-'], ['Excel', 'xlsx', 'PK'], ['CSV', 'csv', '\uFEFFStatistiques']] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: `Télécharger en ${format}` }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(new RegExp(`^relansly-statistiques-.*\\.${extension}$`));
    expect((await readFile((await download.path())!)).toString('utf8').startsWith(start)).toBe(true);
  }
});
