import { test, expect, Page } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { createLead, openLeadDetails, verifyLeadExists, verifyLeadNotExists, CreatedLead } from '../utils/lead-helpers';

// In Toronto a task due today, without a time, is already due tomorrow in UTC.
test.use({ timezoneId: 'America/Toronto' });

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());

const todayInFrench = () =>
  new Intl.DateTimeFormat('fr-CA', { timeZone: 'America/Toronto', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date());

async function addTaskDueToday(page: Page, title: string) {
  await page.getByRole('tab', { name: 'Tâches' }).or(page.getByRole('button', { name: 'Tâches', exact: true })).first().click();
  await page.getByRole('button', { name: 'Nouvelle tâche' }).click();
  await page.fill('#title', title);
  await page.fill('#dueDate', today());
  await page.locator('form button[type="submit"]').click();
  // The form previews the title too: once it is closed, the task is saved.
  await expect(page.locator('#title')).toBeHidden({ timeout: 10000 });
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 10000 });
}

test.describe('Tasks of a lead', () => {
  let lead: CreatedLead;
  let title: string;

  test.beforeEach(async ({ page }) => {
    await login(page);
    lead = await createLead(page);
    title = `Rappeler ${lead.lastName}`;
    await openLeadDetails(page, lead.name);
    await addTaskDueToday(page, title);
  });

  test('a task due today is in today\'s list, and editing it keeps its day and its lead', async ({ page }) => {
    await page.goto('/my-day');
    const todaySection = page.locator('div', { has: page.getByRole('heading', { name: /^Aujourd'hui \(/ }) }).last();
    await expect(todaySection.getByText(title)).toBeVisible();

    page.on('request', (r) => { if (/\/api\//.test(r.url())) console.log('REQ', Date.now() % 1e6, r.method(), r.url().slice(21, 90)); });
    page.on('console', (m) => { if (m.text().startsWith('EV')) console.log(m.text()); });
    await page.addInitScript(() => {
      const say = (...a: unknown[]) => console.log('EV ' + (Date.now() % 1e6) + ' ' + a.join(' '));
      for (const type of ['mousedown', 'mouseup', 'click', 'keydown'])
        document.addEventListener(type, (e) => { const m = e as MouseEvent; const el = e.target as HTMLElement; say(type, m.clientX, m.clientY, 'y=' + scrollY, el.tagName, el.getAttribute('title'), String(el.className?.toString?.()).slice(0, 60)); }, true);
      new MutationObserver((list) => { for (const x of list) { for (const n of Array.from(x.addedNodes)) if (n instanceof HTMLElement) say('added', n.tagName, n.getAttribute('role'), n.className.toString().slice(0, 50), 'h=' + n.offsetHeight); for (const n of Array.from(x.removedNodes)) if (n instanceof HTMLElement) say('removed', n.tagName, n.className.toString().slice(0, 50)); } }).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/tasks');
    const card = page.locator('div.border-l-4', { hasText: title });
    await expect(card).toContainText(todayInFrench());
    await card.getByTitle('Modifier').click();
    await expect(page.getByRole('dialog').locator('#dueDate')).toHaveValue(today());
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(card).toContainText(todayInFrench());
    await expect(card).toContainText(lead.name);
  });

  test('deleting the lead shows its tasks and asks twice', async ({ page }) => {
    const dialog = page.getByRole('dialog');
    const openDialog = () => page.getByRole('button', { name: 'Supprimer', exact: true }).first().click();

    await openDialog();
    await expect(dialog.getByText(/supprimera aussi 1 tâche/)).toBeVisible();
    await expect(dialog.getByText(title)).toBeVisible();
    await dialog.getByRole('button', { name: 'Continuer' }).click();
    await expect(dialog.getByText(/Dernière confirmation/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    await verifyLeadExists(page, lead.name);

    await openLeadDetails(page, lead.name);
    await openDialog();
    await dialog.getByRole('button', { name: 'Continuer' }).click();
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await page.waitForURL('/leads');
    await verifyLeadNotExists(page, lead.name);
    await page.goto('/tasks');
    await expect(page.getByRole('button', { name: /Nouvelle tâche/ }).first()).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);
  });
});
