import { Page, expect } from '@playwright/test';
import { testLeads, testUsers } from '../fixtures/test-data';

const API_URL = process.env.NEXT_PUBLIC_API_URL || process.env.E2E_API_URL || 'http://localhost:5000';

/**
 * Helper functions for lead management in E2E tests
 */

export interface CreatedLead {
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
}


/**
 * Navigate to leads page
 */
export async function goToLeadsPage(page: Page) {
  await page.goto('/leads');
  await page.locator('[data-testid="user-menu"]').waitFor({ state: 'visible', timeout: 15000 });
  await page.getByRole('button', { name: 'Nouveau lead' }).waitFor({ state: 'visible', timeout: 15000 });
}

/**
 * Create a new lead
 */
export async function createLead(
  page: Page,
  leadData: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    company?: string;
    position?: string;
    source?: string;
  } = testLeads.valid
): Promise<CreatedLead> {
  await goToLeadsPage(page);

  await page.click('button:has-text("Nouveau lead"), button:has-text("New Lead"), button:has-text("Create"), button:has-text("Add Lead")');

  const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const lastName = `${leadData.lastName}${uniqueSuffix}`;
  const leadTitle = `${leadData.firstName} ${lastName}`;
  const uniqueEmail = leadData.email.replace('@', `+${uniqueSuffix}@`);
  await expect(page.getByRole('heading', { name: 'Créer des leads' })).toBeVisible();
  // The tests that use this lead start without any task
  await page.getByRole('checkbox', { name: 'Me rappeler de relancer ce lead le' }).uncheck();
  await page.getByRole('button', { name: 'Plus de détails' }).click();
  await page.fill('#title, input[name="title"]', leadTitle);

  await page.fill('#firstName, input[name="firstName"]', leadData.firstName);
  await page.fill('#lastName, input[name="lastName"]', lastName);
  await page.fill('#email, input[name="email"]', uniqueEmail);

  if (leadData.phone) {
    await page.fill('#phoneNumber, input[name="phone"]', leadData.phone);
  }

  if (leadData.company) {
    await page.fill('#company, input[name="company"]', leadData.company);
  }

  if (leadData.position) {
    await page.fill('#jobTitle, input[name="position"]', leadData.position);
  }

  if (leadData.source) {
    const sourceSelect = page.locator('select[name="source"]');
    if (await sourceSelect.count()) {
      await sourceSelect.selectOption(leadData.source);
    } else {
      await page.fill('#source', leadData.source);
    }
  }

  await page.click('button[type="submit"]:has-text("Créer le lead"), button[type="submit"]:has-text("Create"), button[type="submit"]:has-text("Save")');
  await expect(page.getByRole('heading', { name: 'Créer des leads' })).toBeHidden({ timeout: 10000 });
  await expect(page.getByText(leadTitle).first()).toBeVisible({ timeout: 10000 });

  const created: CreatedLead = {
    firstName: leadData.firstName,
    lastName,
    name: leadTitle,
    email: uniqueEmail,
  };
  if (leadData.phone) {
    created.phone = leadData.phone;
  }
  if (leadData.company) {
    created.company = leadData.company;
  }
  return created;
}

/**
 * Search for a lead
 */
export async function searchLead(page: Page, searchTerm: string) {
  await goToLeadsPage(page);
  
  // Find and fill search input
  const searchInput = page.locator('input[type="search"], input[placeholder*="Search"], input[placeholder*="Rechercher"], input[name="search"]').first();
  await searchInput.fill(searchTerm);
  
  // Wait for results
  await page.waitForTimeout(500);
}

/**
 * Open lead details
 */
export async function openLeadDetails(page: Page, leadName: string) {
  await goToLeadsPage(page);
  await page.getByRole('button', { name: 'Basculer vers la vue Tableau' }).click();
  const row = page.locator('tr', { hasText: leadName }).first();
  await expect(row).toBeVisible({ timeout: 10000 });
  await row.getByRole('button', { name: 'Voir' }).click();
  await page.waitForURL(/\/leads\/[\w-]+/, { timeout: 10000 });
}

/**
 * Edit lead
 */
export async function editLead(page: Page, leadName: string, updates: Partial<typeof testLeads.valid>) {
  await openLeadDetails(page, leadName);
  
  // Click edit button
  await page.click('button:has-text("Modifier"), button:has-text("Edit")');
  
  // Update fields
  if (updates.firstName) {
    await page.fill('input[name="firstName"]', updates.firstName);
  }
  if (updates.lastName) {
    await page.fill('input[name="lastName"]', updates.lastName);
  }
  if (updates.email) {
    await page.fill('input[name="email"]', updates.email);
  }
  if (updates.phone) {
    await page.fill('#phoneNumber, input[name="phoneNumber"], input[name="phone"]', updates.phone);
  }
  if (updates.company) {
    await page.fill('#company, input[name="company"]', updates.company);
  }

  await page.click('button[type="submit"]:has-text("Sauvegarder les modifications"), button[type="submit"]:has-text("Save"), button[type="submit"]:has-text("Update")');
  
  // Wait for success
  await page.waitForTimeout(1000);
}

/**
 * Delete lead
 */
export async function deleteLead(page: Page, leadName: string) {
  await openLeadDetails(page, leadName);
  
  // Click delete button, then confirm
  await page.click('button:has-text("Supprimer"), button:has-text("Delete")');
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  
  // Wait for redirect to leads list
  await page.waitForURL('/leads');
}

/**
 * Filter leads
 */
export async function filterLeads(page: Page, filterOptions: {
  status?: string;
  stage?: string;
  source?: string;
  assignedTo?: string;
}) {
  await goToLeadsPage(page);
  
  // Open filters
  await page.click('button:has-text("Filtres"), button:has-text("Filter"), button:has-text("Filters")');
  
  if (filterOptions.status) {
    await page.selectOption('select[name="status"]', filterOptions.status);
  }
  
  if (filterOptions.stage) {
    await page.selectOption('select[name="stage"]', filterOptions.stage);
  }
  
  if (filterOptions.source) {
    await page.selectOption('select[name="source"]', filterOptions.source);
  }
  
  // Apply filters
  await page.click('button:has-text("Apply")');
  
  await page.waitForTimeout(500);
}

/**
 * Verify lead exists in list
 */
export async function verifyLeadExists(page: Page, leadName: string) {
  await goToLeadsPage(page);
  await expect(page.getByText(leadName).first()).toBeVisible();
}

/**
 * Verify lead does not exist in list
 */
export async function verifyLeadNotExists(page: Page, leadName: string) {
  await goToLeadsPage(page);
  await expect(page.getByRole('heading', { name: leadName })).toHaveCount(0);
}

/**
 * Pagination is hidden until the list has more than one page. A fresh CI
 * database starts with too few leads, so seed through the API first.
 */
export async function ensureLeadsExceedPageSize(page: Page, pageSize = 25) {
  const loginResponse = await page.request.post(`${API_URL}/api/auth/login`, {
    data: {
      email: testUsers.user.email,
      password: testUsers.user.password,
      organizationDomain: testUsers.user.organizationDomain,
    },
  });
  expect(loginResponse.ok()).toBeTruthy();
  const { accessToken } = await loginResponse.json();
  const headers = { Authorization: `Bearer ${accessToken}` };

  const listResponse = await page.request.get(`${API_URL}/api/leads?page=1&pageSize=1`, { headers });
  expect(listResponse.ok()).toBeTruthy();
  const list = await listResponse.json();
  const needed = pageSize + 1 - Number(list.totalCount);
  if (needed <= 0) {
    return;
  }

  const stagesResponse = await page.request.get(`${API_URL}/api/stages`, { headers });
  expect(stagesResponse.ok()).toBeTruthy();
  const stages = await stagesResponse.json();
  const stage = stages.find((item: { isActive: boolean; id: string }) => item.isActive) ?? stages[0];
  expect(stage?.id).toBeTruthy();

  for (let index = 0; index < needed; index++) {
    const suffix = `${Date.now()}${index}${Math.floor(Math.random() * 1000)}`;
    const createResponse = await page.request.post(`${API_URL}/api/leads`, {
      headers,
      data: {
        title: `Pagination Lead ${suffix}`,
        firstName: 'Page',
        lastName: `Lead${suffix}`,
        email: `pagination+${suffix}@example.com`,
        stageId: stage.id,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
  }
}

/**
 * Get leads count
 */
export async function getLeadsCount(page: Page): Promise<number> {
  await goToLeadsPage(page);
  
  // Look for pagination info or count indicator
  const countText = await page.locator('[data-testid="leads-count"], .pagination-info').textContent();
  
  if (countText) {
    const match = countText.match(/\d+/);
    return match ? parseInt(match[0]) : 0;
  }
  
  // Fallback: count table rows
  const rows = await page.locator('tbody tr, [data-testid="lead-row"]').count();
  return rows;
}

