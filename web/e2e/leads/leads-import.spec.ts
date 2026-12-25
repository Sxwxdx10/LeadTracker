import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { goToLeadsPage, verifyLeadExists } from '../utils/lead-helpers';

test.describe('Import leads from a CSV file', () => {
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
    await page.getByRole('tab', { name: 'CSV' }).or(page.getByRole('button', { name: 'CSV', exact: true })).first().click();
    // Excel saves a plain CSV in Windows-1252, which is the same as Latin-1 for these letters.
    await page.locator('input[type="file"]').setInputFiles({ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });

    const valid = page.getByRole('row', { name: new RegExp(`Bélanger${suffix}`) });
    await expect(valid).toContainText('Épicerie Noël');
    await expect(valid).toContainText(/1\s234,56/);
    await expect(page.getByRole('row', { name: new RegExp(`Roy${suffix}`) })).toContainText("Ligne 3, colonne 'Montant'");

    await page.getByRole('button', { name: 'Importer 1 lead' }).click();
    await expect(page.getByText('1 lead créé, ligne 3 en erreur')).toBeVisible();
    await verifyLeadExists(page, `Zoé Bélanger${suffix}`);
  });
});
