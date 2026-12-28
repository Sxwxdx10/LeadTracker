import { test, expect } from '@playwright/test';
import { testUsers } from '../fixtures/test-data';
import { login, register } from '../utils/auth-helpers';
import { goToLeadsPage, openLeadDetails, verifyLeadExists } from '../utils/lead-helpers';

test.describe('Import a list of leads', () => {
  test('a French Excel file shows its amounts and errors, then creates its valid leads', async ({ page }) => {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const csv = [
      "Prénom;Nom;Nom de l'entreprise;Courriel;Montant",
      `Zoé;Bélanger${suffix};Épicerie Noël;zoe+${suffix}@example.com;1 234,56 $`,
      `Luc;Roy${suffix};Garage Roy;luc+${suffix}@example.com;à discuter`,
    ].join('\r\n');

    await login(page);
    await goToLeadsPage(page);
    await page.getByRole('button', { name: 'Nouveau lead' }).click();
    await page.getByRole('tab', { name: 'Excel ou CSV' }).click();
    // Excel saves a plain CSV in Windows-1252, which is the same as Latin-1 for these letters.
    await page.locator('input[type="file"]').setInputFiles({ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });

    const valid = page.getByRole('row', { name: new RegExp(`Bélanger${suffix}`) });
    await expect(valid).toContainText('Épicerie Noël');
    await expect(valid).toContainText(/1\s234,56/);
    await expect(page.getByRole('row', { name: new RegExp(`Roy${suffix}`) })).toContainText("Montant : « à discuter » n'est pas un montant");
    await expect(page.getByRole('row', { name: new RegExp(`Roy${suffix}`) }).getByRole('cell').first()).toHaveText('3');

    await page.getByRole('button', { name: 'Importer 1 lead' }).click();
    await expect(page.getByText('1 lead créé, 0 prochaine étape créée, ligne 3 en erreur')).toBeVisible();
    await verifyLeadExists(page, `Zoé Bélanger${suffix}`);
  });

  test('a wrong column is corrected, duplicates are shown, and the leads get the next step chosen', async ({ page }) => {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    // "Contact" is not a name the importer knows, and "Relance" holds a date it can't guess.
    const csv = [
      'Compte;Contact;Courriel;Date de relance',
      `Café ${suffix};Noémie;noemie+${suffix}@example.com;04/03/2030`,
      `Quincaillerie ${suffix};Paul;paul+${suffix}@example.com;`,
      `Encore ${suffix};Noémie;NOEMIE+${suffix}@example.com;`,
    ].join('\n');

    await login(page);
    await goToLeadsPage(page);
    await page.getByRole('button', { name: 'Nouveau lead' }).click();
    await page.getByRole('tab', { name: 'Excel ou CSV' }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });

    // Without the company, every row lacks a name.
    await page.getByLabel('Compte', { exact: true }).selectOption({ label: 'Société' });
    await page.getByLabel('Contact', { exact: true }).selectOption({ label: 'Notes' });
    await expect(page.getByRole('row', { name: new RegExp(`Encore ${suffix}`) })).toContainText("même lead qu'à la ligne 2");
    const cafe = page.getByRole('row', { name: new RegExp(`Café ${suffix}`) });
    await expect(cafe).toContainText('4 mars 2030');
    await expect(cafe).toContainText('Noémie');
    await page.getByLabel('Ordre des dates').selectOption({ label: 'Mois / jour / année' });
    await expect(cafe).toContainText('3 avr. 2030');

    await page.getByLabel('Donner aussi une prochaine étape aux leads sans date').check();
    await page.getByLabel('Type', { exact: true }).selectOption({ label: 'Appel téléphonique' });
    await page.getByLabel(/Date d'échéance/).fill('2030-05-06');
    await page.getByRole('button', { name: 'Importer 2 leads' }).click();
    await expect(page.getByText('2 leads créés, 2 prochaines étapes créées, 1 doublon ignoré')).toBeVisible();

    for (const [name, day] of [[`Café ${suffix}`, '3 avr. 2030, 23 h 59'], [`Quincaillerie ${suffix}`, '6 mai 2030, 23 h 59']] as const) {
      await openLeadDetails(page, name);
      await page.getByRole('tab', { name: 'Tâches' }).or(page.getByRole('button', { name: 'Tâches', exact: true })).first().click();
      await expect(page.getByText(`Relancer ${name}`)).toBeVisible();
      await expect(page.getByText(day)).toBeVisible();
      await goToLeadsPage(page);
    }
  });

  test('a new account is invited to add its leads, and pastes rows without titles', async ({ page }) => {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    await register(page, { ...testUsers.newUser, email: `first-leads-${suffix}@example.com` });

    await expect(page.getByRole('heading', { name: 'Ajoutez vos premiers leads' })).toBeVisible();
    await page.getByRole('button', { name: /Importer une liste/ }).click();
    await page.getByLabel('Ou collez votre liste').fill(`Zoé Tremblay\t514 555-1234\nLuc Roy\t(438) 555-9876\nzoé tremblay\t+1 514 555 1234`);
    await page.getByRole('button', { name: 'Lire la liste' }).click();

    await expect(page.getByRole('row', { name: /Luc Roy/ })).toContainText('+14385559876');
    await expect(page.getByRole('row', { name: /zoé tremblay/ })).toContainText("même lead qu'à la ligne 1");
    await page.getByRole('button', { name: 'Importer 2 leads' }).click();
    await expect(page.getByText(/2 leads créés/)).toBeVisible(); // Leaving the page earlier can cancel the import
    await verifyLeadExists(page, 'Zoé Tremblay');
    await expect(page.getByRole('heading', { name: 'Ajoutez vos premiers leads' })).toBeHidden();
  });
});
