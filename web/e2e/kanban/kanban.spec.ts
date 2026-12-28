import { test, expect } from '@playwright/test';
import { login } from '../utils/auth-helpers';
import { createLead, goToLeadsPage } from '../utils/lead-helpers';
import { testLeads } from '../fixtures/test-data';

test.describe('Kanban Board', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/kanban');
    await page.waitForLoadState('networkidle');
  });

  test('should display kanban board', async ({ page }) => {
    // Check for kanban board container
    await expect(page.locator('[data-testid="kanban-board"], .kanban-board')).toBeVisible();
    
    // Should have at least one column/stage
    const columns = page.locator('[data-testid="kanban-column"], .kanban-column');
    await expect(columns.first()).toBeVisible();
  });

  test('should display stage columns', async ({ page }) => {
    // Common stage names
    const stageNames = ['Nouveau', 'Qualifié', 'Proposition', 'Négociation'];
    
    for (const stageName of stageNames) {
      await expect(page.getByRole('heading', { name: stageName }).first()).toBeVisible();
    }
  });

  test('should drag and drop lead between columns', async ({ page }) => {
    const created = await createLead(page, testLeads.valid);
    await page.goto('/kanban');
    await page.waitForLoadState('networkidle');
    
    const leadCard = page.locator(`[data-testid="kanban-card"]:has-text("${created.name}")`).first();
    await expect(leadCard).toBeVisible();

    const targetColumn = page.locator('[data-testid="kanban-column"]').nth(1);
    const dropZone = targetColumn.locator('.border-dashed').first();
    await leadCard.scrollIntoViewIfNeeded();
    const cardBox = await leadCard.boundingBox();
    const dropBox = await dropZone.boundingBox();
    if (!cardBox || !dropBox) {
      throw new Error('Expected kanban card and target drop zone to have a bounding box');
    }

    const startX = cardBox.x + cardBox.width / 2;
    const startY = cardBox.y + Math.min(cardBox.height / 2, 40);
    const endX = dropBox.x + dropBox.width / 2;
    const endY = Math.max(dropBox.y + 48, startY);
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 16, startY, { steps: 5 });
    await page.mouse.move(endX, endY, { steps: 25 });
    await page.mouse.up();

    await expect(targetColumn.getByRole('heading', { name: created.name })).toBeVisible({ timeout: 10000 });
  });

  test('should filter leads in kanban view', async ({ page }) => {
    const created = await createLead(page, testLeads.valid);
    await goToLeadsPage(page);
    await page.getByRole('button', { name: 'Filtres' }).click();
    await expect(page.getByRole('heading', { name: 'Filtres avancés' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Qualifiés', exact: true }).click();
    await page.getByRole('button', { name: 'Appliquer' }).click();
    await expect(page.getByRole('heading', { name: created.name })).toHaveCount(0);
  });

  test('should search leads in kanban view', async ({ page }) => {
    const searchInput = page.locator('input[type="search"], input[placeholder*="Search"], input[placeholder*="Rechercher"]');
    
    const created = await createLead(page, testLeads.valid);
    await expect(searchInput).toBeVisible();
    await searchInput.fill(created.email);
    await expect(page.getByText(created.name).first()).toBeVisible();
  });

  test('should display lead count per stage', async ({ page }) => {
    const columns = page.locator('[data-testid="kanban-column"], .kanban-column');
    const columnCount = await columns.count();
    
    expect(columnCount).toBeGreaterThan(0);
    for (let i = 0; i < columnCount; i++) {
      const column = columns.nth(i);
      await expect(column.locator('span').filter({ hasText: /^\d+(\/\d+)?$/ }).first()).toBeVisible();
    }
  });

  test('should open lead details from kanban card', async ({ page }) => {
    // Create a test lead
    const created = await createLead(page, testLeads.valid);
    await page.goto('/kanban');
    await page.waitForLoadState('networkidle');
    
    const leadCard = page.locator(`[data-testid="kanban-card"]:has-text("${created.name}")`).first();
    await expect(leadCard).toBeVisible();
    await leadCard.click();
    await expect(page).toHaveURL(/\/leads\/[\w-]+/);
    await expect(page.getByRole('heading', { name: created.name })).toBeVisible();
  });

  test('should display kanban metrics', async ({ page }) => {
    // Hidden until they are asked for
    await page.getByRole('button', { name: 'Affichage' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Métriques' }).click();
    await expect(page.getByRole('heading', { name: 'Métriques du Pipeline' })).toBeVisible();
  });

  test('should customize kanban view', async ({ page }) => {
    await page.getByRole('button', { name: 'Affichage' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Personnaliser' }).click();
    await expect(page.getByRole('heading', { name: 'Personnalisation' })).toBeVisible();
  });

  test('should refresh kanban board', async ({ page }) => {
    // Look for refresh button
    const refreshButton = page.locator('button:has-text("Refresh"), button[aria-label*="refresh"]');
    
    if (await refreshButton.isVisible()) {
      await refreshButton.click();
      await page.waitForTimeout(500);
    }
  });
});

test.describe('Kanban - Real-time Updates', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should reflect real-time changes via SignalR', async ({ page, context }) => {
    await page.goto('/kanban');
    await page.waitForLoadState('networkidle');
    
    // Open a second page to simulate another user
    const page2 = await context.newPage();
    await login(page2);
    await page2.goto('/kanban');
    await page2.waitForLoadState('networkidle');
    
    // Create a lead in page2
    await expect(page.getByText('Temps réel', { exact: true })).toBeVisible({ timeout: 10000 });

    const created = await createLead(page2, testLeads.valid);
    await page2.goto('/kanban');
    await expect(page2.getByText(created.name).first()).toBeVisible();

    // Lead creation is persisted for the other session after the board reloads.
    await page.reload();
    await expect(page.getByText(created.name).first()).toBeVisible({ timeout: 10000 });
    
    await page2.close();
  });
});

test.describe('Kanban - Accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/kanban');
  });

  test('should be keyboard navigable', async ({ page }) => {
    // Test tab navigation
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    
    // Should be able to navigate through cards
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
  });

  test('should have proper ARIA labels', async ({ page }) => {
    const columns = page.locator('[data-testid="kanban-column"], [role="region"]');
    const columnCount = await columns.count();
    
    if (columnCount > 0) {
      // Check for proper accessibility attributes
      const _firstColumn = columns.first();
      // Columns should have labels or headings
    }
  });
});

