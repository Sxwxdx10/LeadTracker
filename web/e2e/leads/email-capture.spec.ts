import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { goToLeadsPage, openLeadDetails } from '../utils/lead-helpers';

test('a pasted email becomes a reviewed lead with its message and next step', async ({ page }) => {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  await login(page);
  await goToLeadsPage(page);
  await page.getByRole('button', { name: 'Nouveau lead' }).click();
  await page.getByRole('tab', { name: 'Courriel' }).click();
  await page.getByLabel('Collez le courriel du lead').fill(
    `---------- Message transféré ---------\nDe : Ada Lovelace <ada+${suffix}@example.com>\nDate: mar. 5 janv. 2027 à 09:12\nObjet: Demande ${suffix}\nÀ : Mia Roy\n\nBonjour,\n\nIl nous faut 12 machines.\n\nCordialement,\nAda Lovelace\nMoteurs ${suffix} inc.\n514 555-1212`
  );
  await page.getByRole('button', { name: 'Lire le courriel' }).click();

  await expect(page.getByLabel('Prénom')).toHaveValue('Ada');
  await expect(page.getByLabel('Entreprise')).toHaveValue(`Moteurs ${suffix} inc.`);
  await expect(page.getByLabel('Téléphone')).toHaveValue('+15145551212');
  await page.getByLabel('Nom', { exact: true }).fill(`Lovelace${suffix}`);
  await page.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
  await expect(page.getByText('Le lead et sa prochaine étape sont enregistrés')).toBeVisible();

  await openLeadDetails(page, `Ada Lovelace${suffix}`);
  await expect(page.getByText(/Il nous faut 12 machines\./)).toBeVisible();
  await expect(page.getByText(new RegExp(`Objet : Demande ${suffix}`))).toBeVisible();
  await page.getByRole('tab', { name: 'Tâches' }).or(page.getByRole('button', { name: 'Tâches', exact: true })).first().click();
  await expect(page.getByText(`Relancer Ada Lovelace${suffix}`)).toHaveCount(1);
});
