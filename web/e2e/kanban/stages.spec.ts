import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { createLead, openLeadDetails } from '../utils/lead-helpers';

test('deleting a stage shows its leads, asks twice, and moves them to "Non assigné"', async ({ page }, testInfo) => {
  const stage = `Démo ${testInfo.project.name} ${Date.now()}`;
  await login(page);
  const lead = await createLead(page);

  await page.goto('/settings/stages');
  await page.getByPlaceholder('Nouvelle étape').fill(stage);
  await page.getByRole('button', { name: 'Ajouter' }).click();
  const remove = page.getByRole('button', { name: `Supprimer l'étape ${stage}` });
  await expect(remove).toBeVisible();

  // The lead goes in the new stage
  await openLeadDetails(page, lead.name);
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT' && response.ok());
  // The steps are side by side, or a list when there is no room for them
  const step = page.getByRole('group', { name: 'Étapes' }).getByRole('button', { name: stage });
  const list = page.getByLabel('Étape du lead');
  await expect(step.or(list).filter({ visible: true }).first()).toBeVisible();
  if (await list.isVisible()) {
    await list.selectOption({ label: stage });
  } else {
    await step.click();
  }
  await saved;

  const dialog = page.getByRole('dialog');
  await page.goto('/settings/stages');
  await remove.click();
  await expect(dialog.getByText(/déplacera 1 lead vers "Non assigné"/)).toBeVisible();
  await expect(dialog.getByText(lead.name, { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Continuer' }).click();
  await expect(dialog.getByText(/Dernière confirmation/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(remove).toBeVisible();

  await remove.click();
  await dialog.getByRole('button', { name: 'Continuer' }).click();
  await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(dialog).toBeHidden();
  await expect(remove).toHaveCount(0);

  await page.goto('/kanban');
  const column = page.locator('[data-testid="kanban-column"]', { has: page.getByRole('heading', { name: 'Non assigné' }) });
  await expect(column.getByText(lead.name).first()).toBeVisible();
});
