import { test, expect, Page } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { goToLeadsPage, openLeadDetails, verifyLeadExists } from '../utils/lead-helpers';

// Without the viewport, a phone browser lays the page out for a computer and shrinks its text
const PHONE_STYLE =
  '<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font:17px/1.6 sans-serif;width:390px;margin:0;padding:16px}h1{font-size:28px;margin:12px 0}p{margin:10px 0}</style>';

/** A picture of the given screen, as a phone takes it. The app then really reads it. */
async function screenshotOf(page: Page, html: string): Promise<Buffer> {
  const context = await page.context().browser()!.newContext({ viewport: { width: 390, height: 640 }, deviceScaleFactor: 3 });
  const phone = await context.newPage();
  await phone.setContent(PHONE_STYLE + html);
  const image = await phone.screenshot();
  await context.close();
  return image;
}

async function captureScreenshot(page: Page, image: Buffer) {
  await login(page);
  await goToLeadsPage(page);
  await page.getByRole('button', { name: 'Nouveau lead' }).click();
  await page.getByRole('tab', { name: 'Photo' }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: 'screenshot.png', mimeType: 'image/png', buffer: image });
  await expect(page.getByRole('group', { name: 'Prochaine étape' })).toBeVisible({ timeout: 30000 });
}

test.describe('Capture a lead from a screenshot', () => {
  test.slow(); // Each test loads the reader, about 8 MB, on top of the login

  const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

  test('the lead and its next step are reviewed, corrected, then saved together', async ({ page }) => {
    const suffix = unique();
    await captureScreenshot(
      page,
      await screenshotOf(page, '<h1>Ada Martin</h1><p>message appeler vidéo courriel</p><p>mobile</p><p>+33 6 12 34 56 78</p><p>courriel</p><p>ada.martin@example.com</p>')
    );

    await expect(page.getByLabel('Prénom')).toHaveValue('Ada');
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Martin');
    await expect(page.getByLabel('Courriel')).toHaveValue('ada.martin@example.com');
    await expect(page.getByLabel('Téléphone')).toHaveValue('+33612345678');
    // The whole text, also what is in no field. The reader sees the spaces of the number in some fonts only.
    await expect(page.getByLabel('Texte brut extrait')).toHaveValue(/message appeler vidéo courriel\s[\s\S]*\+33 ?6 ?12 ?34 ?56 ?78/);
    await page.getByLabel('Courriel').fill(`ada+${suffix}@example.com`);
    await page.getByLabel('Nom', { exact: true }).fill(`Lovelace${suffix}`);
    await expect(page.getByLabel('Titre')).toHaveValue(`Relancer Ada Lovelace${suffix}`);
    await page.getByLabel('Type', { exact: true }).selectOption('Meeting');
    await page.getByRole('button', { name: 'Confirmer et enregistrer' }).click();

    await expect(page.getByText('Le lead et sa prochaine étape sont enregistrés')).toBeVisible();
    await verifyLeadExists(page, `Ada Lovelace${suffix}`);
    await openLeadDetails(page, `Ada Lovelace${suffix}`);
    await page.getByRole('tab', { name: 'Tâches' }).or(page.getByRole('button', { name: 'Tâches', exact: true })).first().click();
    await expect(page.getByText(`Relancer Ada Lovelace${suffix}`)).toHaveCount(1);
    await page.getByRole('tab', { name: 'Pièces jointes' }).or(page.getByRole('button', { name: 'Pièces jointes', exact: true })).first().click();
    await expect(page.getByText('screenshot.png')).toHaveCount(1);
  });

  test('a capture without a name or a company cannot be saved, and closing it saves nothing', async ({ page }) => {
    const saves: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/api\/(leads|tasks)/i.test(request.url())) saves.push(request.url());
    });
    await captureScreenshot(page, await screenshotOf(page, '<p>mobile</p><p>(514) 555-1212</p>'));

    await expect(page.getByLabel('Téléphone')).toHaveValue('+15145551212');
    await expect(page.getByRole('alert').filter({ hasText: 'Entrez un nom ou une entreprise' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmer et enregistrer' })).toBeDisabled();

    await page.getByLabel('Entreprise').fill('Acme');
    await expect(page.getByRole('button', { name: 'Confirmer et enregistrer' })).toBeEnabled();
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Créer des leads' })).toBeHidden();
    expect(saves).toEqual([]);
  });

  test('an image that cannot be read stays next to the fields, and the lead is filled by hand', async ({ page }) => {
    const suffix = unique();
    await page.context().route('**/ocr/fra.traineddata.gz', (route) => route.abort());
    await captureScreenshot(page, await screenshotOf(page, '<h1>Ada Martin</h1>'));

    await expect(page.getByText("L'image n'a pas pu être lue")).toBeVisible();
    await expect(page.getByRole('img', { name: 'Preview' })).toBeVisible();
    await page.getByLabel("Garder l'image avec le lead").uncheck();
    await expect(page.getByRole('button', { name: 'Confirmer et enregistrer' })).toBeDisabled();
    await page.getByLabel('Entreprise').fill(`Acme ${suffix}`);
    await page.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
    await expect(page.getByText('Le lead et sa prochaine étape sont enregistrés')).toBeVisible();
    await verifyLeadExists(page, `Acme ${suffix}`);
    await openLeadDetails(page, `Acme ${suffix}`);
    await page.getByRole('tab', { name: 'Pièces jointes' }).or(page.getByRole('button', { name: 'Pièces jointes', exact: true })).first().click();
    await expect(page.getByText('Aucune pièce jointe')).toBeVisible();
  });

  test('a Maps card in English fills the business, its website and its phone, with files from the app only', async ({ page }) => {
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && !['localhost', '127.0.0.1'].includes(new URL(request.url()).hostname)) elsewhere.push(request.url());
    });
    await captureScreenshot(
      page,
      await screenshotOf(page, '<h1>Joe Beef</h1><p>4.5 ★★★★☆ (1,987)</p><p>Directions Start Call Save</p><p>2491 Notre-Dame St W, Montreal</p><p>joebeef.ca</p><p>+1 514-935-6504</p>')
    );

    await expect(page.getByLabel('Entreprise')).toHaveValue('Joe Beef');
    await expect(page.getByLabel('Prénom')).toHaveValue('');
    await expect(page.getByLabel('Site web')).toHaveValue('https://joebeef.ca');
    await expect(page.getByLabel('Téléphone')).toHaveValue('+15149356504');
    expect(elsewhere).toEqual([]);
  });
});
