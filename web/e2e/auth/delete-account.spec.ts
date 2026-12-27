import { test, expect, Page } from '@playwright/test';
import { login } from '../utils/auth-helpers';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
const password = 'TestPassword123!';

async function registerOrganization(page: Page) {
  const domain = `leaving-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `ada@${domain}.test`;
  const answer = await page.request.post(`${API}/api/auth/register`, {
    data: { firstName: 'Ada', lastName: 'Lovelace', email, password, confirmPassword: password, organizationName: domain, organizationDomain: domain },
  });
  expect(answer.ok()).toBeTruthy();
  await page.context().clearCookies();
  return { domain, email };
}

async function cannotSignIn(page: Page, email: string, domain: string) {
  const answer = await page.request.post(`${API}/api/auth/login`, { data: { email, password, organizationDomain: domain } });
  expect(answer.status()).toBe(401);
}

test('the last person of an organization deletes their account and the organization', async ({ page }) => {
  const { domain, email } = await registerOrganization(page);
  await login(page, email, password, domain);
  await page.goto('/profile');

  await page.getByRole('button', { name: 'Options du compte' }).click();
  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await page.getByLabel(/Votre mot de passe/).fill('Wrong123!');
  await page.getByRole('button', { name: 'Supprimer définitivement mon compte' }).click();
  await expect(page.getByText("Ce mot de passe n'est pas le bon.")).toBeVisible();

  await page.getByLabel(/Votre mot de passe/).fill(password);
  await page.getByRole('button', { name: 'Supprimer définitivement mon compte' }).click();
  await expect(page.getByText(/dernière personne de l'organisation/)).toBeVisible();
  await page.getByLabel(/Votre mot de passe/).fill(password);
  await page.getByRole('button', { name: "Supprimer définitivement l'organisation" }).click();
  await expect(page.getByText("L'organisation et tous ses comptes sont supprimés.")).toBeVisible();
  await page.getByRole('button', { name: 'Fermer' }).last().click();
  await page.waitForURL(/\/login/);

  await cannotSignIn(page, email, domain);
});

test('an administrator deletes the organization from its settings', async ({ page }) => {
  const { domain, email } = await registerOrganization(page);
  await login(page, email, password, domain);
  await page.goto('/settings/organization');

  await page.getByRole('button', { name: "Options de l'organisation" }).click();
  await page.getByRole('button', { name: "Supprimer l'organisation" }).click();
  await page.getByLabel(/Votre mot de passe/).fill(password);
  await page.getByRole('button', { name: "Supprimer définitivement l'organisation" }).click();
  await expect(page.getByText("L'organisation et tous ses comptes sont supprimés.")).toBeVisible();

  await cannotSignIn(page, email, domain);
});
