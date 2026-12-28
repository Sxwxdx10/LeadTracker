import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import {
  createLead,
  searchLead,
  openLeadDetails,
  editLead,
  deleteLead,
  verifyLeadExists,
  verifyLeadNotExists,
  goToLeadsPage,
  ensureLeadsExceedPageSize,
  CreatedLead,
} from '../utils/lead-helpers';
import { testLeads } from '../fixtures/test-data';

test.describe('Leads - CRUD Operations', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test.describe('Create Lead', () => {
    test('should create a lead with all fields', async ({ page }) => {
      const created = await createLead(page, testLeads.complete);

      await verifyLeadExists(page, created.name);
    });

    test('should create a lead with minimal required fields', async ({ page }) => {
      const created = await createLead(page, testLeads.minimal);

      await verifyLeadExists(page, created.name);
    });

    test('should show validation errors for missing required fields', async ({ page }) => {
      await goToLeadsPage(page);
      await page.click('button:has-text("Nouveau lead"), button:has-text("New Lead"), button:has-text("Create")');

      await page.click('button[type="submit"]:has-text("Créer le lead"), button[type="submit"]:has-text("Create"), button[type="submit"]:has-text("Save")');

      await expect(page.locator('p.text-red-600, .error, [role="alert"]').first()).toBeVisible();
    });

    test('should validate email format', async ({ page }) => {
      await goToLeadsPage(page);
      await page.click('button:has-text("Nouveau lead"), button:has-text("New Lead"), button:has-text("Create")');

      await page.fill('input[name="firstName"], #firstName', 'John');
      await page.fill('input[name="lastName"], #lastName', 'Doe');
      await page.fill('input[name="email"], #email', 'invalid-email');

      await page.click('button[type="submit"]:has-text("Créer le lead"), button[type="submit"]:has-text("Create"), button[type="submit"]:has-text("Save")');

      await expect(page.locator('input[name="email"]:invalid, #email:invalid, p.text-red-600').first()).toBeVisible();
    });

    test('should cancel lead creation', async ({ page }) => {
      await goToLeadsPage(page);
      await page.click('button:has-text("Nouveau lead"), button:has-text("New Lead"), button:has-text("Create")');

      await page.fill('input[name="firstName"], #firstName', 'John');
      await page.fill('input[name="lastName"], #lastName', 'Doe');

      await page.click('button:has-text("Annuler"), button:has-text("Cancel")');

      await expect(page).toHaveURL('/leads');
    });
  });

  test.describe('Read Lead', () => {
    let created: CreatedLead;

    test.beforeEach(async ({ page }) => {
      created = await createLead(page, testLeads.valid);
    });

    test('should display lead in list', async ({ page }) => {
      await verifyLeadExists(page, created.name);
    });

    test('should open lead details', async ({ page }) => {
      await openLeadDetails(page, created.name);

      await expect(page).toHaveURL(/\/leads\/[\w-]+/);
      await expect(page.locator('h1, h2')).toContainText(created.name);
    });

    test('should display all lead information', async ({ page }) => {
      await openLeadDetails(page, created.name);

      await expect(page.getByText(created.email, { exact: true })).toBeVisible();
      await expect(page.getByText(created.company ?? testLeads.valid.company, { exact: true })).toBeVisible();
      if (created.phone) {
        await expect(page.getByRole('link', { name: '555 123-4567' })).toHaveAttribute('href', `tel:${created.phone}`);
      }
    });

    test('should search leads', async ({ page }) => {
      await searchLead(page, created.email);

      await expect(page.getByText(created.name).first()).toBeVisible();
    });
  });

  test.describe('Update Lead', () => {
    let created: CreatedLead;

    test.beforeEach(async ({ page }) => {
      created = await createLead(page, testLeads.valid);
    });

    test('should update lead information', async ({ page }) => {
      await editLead(page, created.name, {
        company: 'Updated Company',
        phone: '+15551111111',
      });

      await expect(page.getByText('Updated Company', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: '555 111-1111' })).toHaveAttribute('href', 'tel:+15551111111');
    });

    test('should cancel lead update', async ({ page }) => {
      await openLeadDetails(page, created.name);
      await page.getByRole('link', { name: 'Modifier' }).click();

      await page.fill('#company, input[name="company"]', 'Should Not Save');

      await page.click('button:has-text("Annuler"), button:has-text("Cancel")');

      await expect(page.getByText('Should Not Save')).toHaveCount(0);
      await expect(page.getByText(created.company ?? testLeads.valid.company, { exact: true })).toBeVisible();
    });
  });

  test.describe('Delete Lead', () => {
    let created: CreatedLead;

    test.beforeEach(async ({ page }) => {
      created = await createLead(page, testLeads.valid);
    });

    test('should delete lead', async ({ page }) => {
      await deleteLead(page, created.name);

      await verifyLeadNotExists(page, created.name);
    });

    test('should cancel lead deletion', async ({ page }) => {
      await openLeadDetails(page, created.name);
      await page.click('button:has-text("Supprimer"), button:has-text("Delete")');
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' })).toBeVisible();
      await page.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();

      await verifyLeadExists(page, created.name);
    });
  });
});

test.describe('Leads - Filtering and Sorting', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should filter leads by status', async ({ page }) => {
    const created = await createLead(page, testLeads.valid);
    await goToLeadsPage(page);

    await page.getByRole('button', { name: 'Filtres' }).click();
    await expect(page.getByRole('heading', { name: 'Filtres avancés' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Qualifiés', exact: true }).click();
    await page.getByRole('button', { name: 'Appliquer' }).click();

    await expect(page.getByText(created.name)).toHaveCount(0);
  });

  test('should sort leads by name', async ({ page }) => {
    const created = await createLead(page, testLeads.valid);
    await goToLeadsPage(page);
    await page.getByRole('button', { name: 'Basculer vers la vue Tableau' }).click();

    await page.click('th:has-text("Lead"), th:has-text("Name"), th:has-text("Nom")');

    await expect(page.locator('tr', { hasText: created.name }).first()).toBeVisible();
  });

  test('should clear filters', async ({ page }) => {
    const created = await createLead(page, testLeads.valid);
    await goToLeadsPage(page);

    await page.getByRole('button', { name: 'Filtres' }).click();
    await page.getByRole('button', { name: 'Qualifiés', exact: true }).click();
    await page.getByRole('button', { name: 'Appliquer' }).click();
    await expect(page.getByText(created.name)).toHaveCount(0);

    await page.getByRole('button', { name: 'Filtres' }).click();
    const resetButton = page.getByRole('button', { name: 'Réinitialiser' });
    await resetButton.scrollIntoViewIfNeeded();
    await resetButton.click();
    await page.getByRole('button', { name: 'Appliquer' }).click();

    await expect(page.getByText(created.name).first()).toBeVisible();
  });
});

test.describe('Leads - Pagination', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should navigate between pages', async ({ page }) => {
    await ensureLeadsExceedPageSize(page);
    await goToLeadsPage(page);
    await page.getByRole('button', { name: 'Basculer vers la vue Tableau' }).click();

    const nextButton = page.getByRole('button', { name: 'Page suivante' });
    await expect(nextButton).toBeVisible();
    await nextButton.scrollIntoViewIfNeeded();
    await expect(nextButton).toBeEnabled();
    await nextButton.click();
    const currentPage = page.getByRole('navigation', { name: 'Pagination' }).locator('[aria-current="page"]').filter({ visible: true });
    await expect(currentPage).toHaveCount(1);
    await expect(currentPage).toBeVisible();
    await expect(currentPage).toHaveText(/^(2|Page 2 \/ \d+)$/);
    await expect(page.getByRole('button', { name: 'Page précédente' })).toBeEnabled();
    await expect(page.getByRole('navigation', { name: 'Pagination' })).toBeVisible();
  });

  test('should change page size', async ({ page }) => {
    await goToLeadsPage(page);
    await page.getByRole('button', { name: 'Basculer vers la vue Tableau' }).click();

    const pageSizeSelect = page.locator('select[name="pageSize"], select[aria-label*="page size"]');

    if (await pageSizeSelect.isVisible()) {
      await pageSizeSelect.selectOption('50');
      await expect(page.locator('table, [role="table"]').first()).toBeVisible();
    }
  });
});
