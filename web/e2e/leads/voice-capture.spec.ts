import { test, expect, type Page } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { goToLeadsPage, openLeadDetails } from '../utils/lead-helpers';

/** The transcription service is paid and outside: only its answer is replaced. The rest of the API is the real one. */
const answerWith = (page: Page, text: string) =>
  page.route('**/api/leads/capture/transcript', (route) =>
    route.request().method() === 'OPTIONS' ? route.fallback() : route.fulfill({
      json: { text },
      headers: { 'Access-Control-Allow-Origin': new URL(page.url()).origin, 'Access-Control-Allow-Credentials': 'true' },
    }));

async function openVoiceNote(page: Page) {
  await login(page);
  await goToLeadsPage(page);
  await page.getByRole('button', { name: 'Nouveau lead' }).click();
  await page.getByRole('tab', { name: 'Note vocale' }).click();
}

/** One second of silence */
function wav(): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + 16000, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(8000, 24); header.writeUInt32LE(16000, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(16000, 40);
  return Buffer.concat([header, Buffer.alloc(16000)]);
}

test('a voice note becomes a reviewed lead with its text, its next step and its recording', async ({ page }) => {
  const name = `Lovelace${String.fromCharCode(...Array.from({ length: 8 }, () => 97 + Math.floor(Math.random() * 26)))}`;
  await openVoiceNote(page);
  await answerWith(page, `J'ai parlé avec Ada ${name} de Moteurs Tremblay. La rappeler demain à 14 h.`);
  await page.locator('input[type=file]').setInputFiles({ name: 'visite.wav', mimeType: 'audio/wav', buffer: wav() });

  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue(name);
  await expect(page.getByLabel('Titre')).toHaveValue('La rappeler demain à 14 h');
  await page.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
  await expect(page.getByText('Le lead et sa prochaine étape sont enregistrés')).toBeVisible();

  await openLeadDetails(page, `Ada ${name}`);
  await expect(page.getByText(/La rappeler demain à 14 h\./).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Pièces jointes' }).or(page.getByRole('button', { name: 'Pièces jointes', exact: true })).first().click();
  await expect(page.getByText('visite.wav')).toBeVisible();
});

test('a recording that can not become text stays there, and the lead is typed by hand', async ({ page }) => {
  await page.addInitScript(() => {
    // A sound instead of the microphone, recorded by the real recorder of the browser
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      const sound = context.createOscillator();
      sound.connect(destination);
      sound.start();
      void context.resume(); // Never ends on a machine without speakers, but a sound is not needed
      return destination.stream;
    };
  });
  await openVoiceNote(page);
  // No key for the service in the tests: the API itself says that it can't answer
  await page.getByRole('button', { name: 'Enregistrer une note' }).click();
  if (await page.evaluate(() => 'MediaRecorder' in window)) {
    await expect(page.getByRole('timer')).toHaveText('0:01');
    await page.getByRole('button', { name: 'Arrêter et lire la note' }).click();
  } else {
    // The WebKit of Playwright on Linux: Safari itself has a recorder
    await expect(page.getByText('Aucun microphone n\'est disponible ici. Choisissez un fichier audio.')).toBeVisible();
    await page.locator('input[type=file]').setInputFiles({ name: 'note.wav', mimeType: 'audio/wav', buffer: wav() });
  }

  await expect(page.getByText(/La note n'a pas pu devenir du texte/)).toBeVisible();
  await expect.poll(() => page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.readyState)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Remplir à la main' }).click();
  await page.getByLabel('Prénom').fill('Ada');
  await page.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
  await expect(page.getByText('Le lead et sa prochaine étape sont enregistrés')).toBeVisible();
});
