import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { createLead, goToLeadsPage, openLeadDetails } from '../utils/lead-helpers';

test('a search suggestion leads to the lead, whatever the capitals', async ({ page }) => {
  await login(page);
  const lead = await createLead(page);
  await createLead(page);
  await goToLeadsPage(page);
  await page.getByRole('button', { name: 'Basculer vers la vue Tableau' }).click();

  await page.getByRole('combobox', { name: 'Rechercher des leads' }).fill(lead.lastName.toUpperCase());
  await page.getByRole('option', { name: lead.name }).click();

  await expect(page.getByRole('combobox', { name: 'Rechercher des leads' })).toHaveValue(lead.name);
  await expect(page.locator('tbody tr', { hasText: lead.name })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(1);
});

test('activities, comments and attachments are kept on the lead page', async ({ page }) => {
  await login(page);
  const lead = await createLead(page);
  await openLeadDetails(page, lead.name);

  await page.getByRole('tab', { name: 'Activités' }).click();
  await page.getByLabel("Titre de l'activité").fill('Appeler pour la soumission');
  await page.getByRole('button', { name: "Ajouter l'activité" }).click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByLabel('Résultat').fill('Veut une démo');
  await page.getByLabel('Durée en minutes').fill('15');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Terminée')).toBeVisible();

  await page.getByRole('tab', { name: 'Commentaires' }).click();
  await page.getByLabel('Ajouter un commentaire ou une note...').fill('Premier contact');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByRole('button', { name: 'Répondre' }).click();
  await page.getByLabel('Votre réponse').fill('Bonne nouvelle');
  await page.getByText('Répondre', { exact: true }).click();
  await expect(page.getByRole('list', { name: 'Réponses' })).toContainText('Bonne nouvelle');

  await page.getByRole('tab', { name: 'Pièces jointes' }).click();
  await page.getByLabel('Ajouter des pièces jointes').setInputFiles({ name: 'soumission été.txt', mimeType: 'text/plain', buffer: Buffer.from('Prix : 100 $') });
  await expect(page.getByText('soumission été.txt')).toBeVisible();

  await page.reload();
  await page.getByRole('tab', { name: 'Activités' }).click();
  await expect(page.getByText('Résultat : Veut une démo')).toBeVisible();
  await expect(page.getByText('15 min')).toBeVisible();
  await page.getByRole('tab', { name: 'Commentaires' }).click();
  await expect(page.getByRole('list', { name: 'Réponses' })).toContainText('Bonne nouvelle');
  await page.getByRole('tab', { name: 'Pièces jointes' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger soumission été.txt' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('soumission été.txt');
  const content = await (await download.createReadStream()).toArray();
  expect(Buffer.concat(content).toString()).toBe('Prix : 100 $');
});
