import { test, expect, Page } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { goToLeadsPage, openLeadDetails, verifyLeadExists } from '../utils/lead-helpers';

/**
 * Tesseract downloads its reader from a public site. These tests are about what comes after it, so a worker that
 * always "reads" the given text takes its place.
 */
async function readImagesAs(page: Page, text: string) {
  await page.context().route(/\/tesseract\.js@[^/]+\/dist\/worker\.min\.js$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: `self.onmessage = ({ data: { workerId, jobId, action } }) =>
        self.postMessage({ workerId, jobId, action, status: 'resolve', data: action === 'recognize' ? { text: ${JSON.stringify(text)} } : {} });`,
    })
  );
}

async function captureScreenshot(page: Page) {
  await login(page);
  await goToLeadsPage(page);
  await page.getByRole('button', { name: 'Nouveau lead' }).click();
  await page.getByRole('tab', { name: 'Screenshot' }).click();
  await page.locator('input[type="file"]').setInputFiles('public/icon-192.png');
  await expect(page.getByRole('group', { name: 'Prochaine étape' })).toBeVisible();
}

test.describe('Capture a lead from a screenshot', () => {
  const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

  test('the lead and its next step are reviewed, corrected, then saved together', async ({ page }) => {
    const suffix = unique();
    await readImagesAs(page, `ada+${suffix}@example.com\n(514) 555-1212`);
    await captureScreenshot(page);

    await expect(page.getByLabel('Email')).toHaveValue(`ada+${suffix}@example.com`);
    await expect(page.getByLabel('Texte brut extrait')).toHaveValue(/555-1212/);
    await page.getByLabel('Prénom').fill('Ada');
    await page.getByLabel('Nom', { exact: true }).fill(`Lovelace${suffix}`);
    await expect(page.getByLabel('Titre')).toHaveValue(`Relancer Ada Lovelace${suffix}`);
    await page.getByLabel('Type', { exact: true }).selectOption('Meeting');
    await page.getByRole('button', { name: 'Confirmer et enregistrer' }).click();

    await expect(page.getByText('Le lead et sa prochaine étape sont enregistrés')).toBeVisible();
    await verifyLeadExists(page, `Ada Lovelace${suffix}`);
    await openLeadDetails(page, `Ada Lovelace${suffix}`);
    await page.getByRole('tab', { name: 'Tâches' }).or(page.getByRole('button', { name: 'Tâches', exact: true })).first().click();
    await expect(page.getByText(`Relancer Ada Lovelace${suffix}`)).toHaveCount(1);
  });

  test('a capture without a name or a company cannot be saved, and closing it saves nothing', async ({ page }) => {
    const saves: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/api\/(leads|tasks)/i.test(request.url())) saves.push(request.url());
    });
    await readImagesAs(page, '(514) 555-1212');
    await captureScreenshot(page);

    for (const field of ['Prénom', 'Nom', 'Société']) await page.getByLabel(field, { exact: true }).fill('');
    await expect(page.getByRole('alert').filter({ hasText: 'Entrez un nom ou une entreprise' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmer et enregistrer' })).toBeDisabled();

    await page.getByLabel('Société').fill('Acme');
    await expect(page.getByRole('button', { name: 'Confirmer et enregistrer' })).toBeEnabled();
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Créer des leads' })).toBeHidden();
    expect(saves).toEqual([]);
  });
});
