import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';

test('an AI assistant connects with the key it was given, until the access is removed', async ({ page, request }, testInfo) => {
  const name = `Assistant ${testInfo.project.name} ${Date.now()}`;
  await login(page);
  await page.getByTestId('user-menu').getByRole('button', { name: 'Menu utilisateur' }).click();
  await page.getByRole('button', { name: 'Assistants IA' }).click();
  await expect(page.getByRole('heading', { name: 'Assistants IA' })).toBeVisible();

  await page.getByLabel("Nom de l'assistant").fill(name);
  await page.getByRole('button', { name: 'Créer une clé' }).click();
  await expect(page.getByRole('heading', { name: `Connecter ${name}` })).toBeVisible();

  // Exactly what the screen tells the user to paste
  const command = await page.getByText(/^claude mcp add/).innerText();
  const [, address, key] = /relansly (\S+\/mcp) --header "Authorization: Bearer (rly_\w+)"$/.exec(command)!;
  const listTools = () => request.post(address!, {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
  });
  const answer = await listTools();
  expect(answer.status()).toBe(200);
  expect(await answer.text()).toContain('add_lead');

  await page.reload();
  await expect(page.getByText(key!)).toHaveCount(0);
  await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Dernière utilisation');

  await page.getByRole('button', { name: `Retirer l'accès de ${name}` }).click();
  await page.getByRole('button', { name: "Retirer l'accès", exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
  expect((await listTools()).status()).toBe(401);
});
