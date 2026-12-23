import { Page, expect } from '@playwright/test';
import { testUsers } from '../fixtures/test-data';

function organizationDomainFor(email: string, explicitDomain?: string) {
  if (explicitDomain) {
    return explicitDomain;
  }
  if (email === testUsers.admin.email) {
    return testUsers.admin.organizationDomain;
  }
  if (email === testUsers.user.email) {
    return testUsers.user.organizationDomain;
  }
  return testUsers.user.organizationDomain;
}

/**
 * Login with credentials
 */
export async function login(
  page: Page,
  email: string = testUsers.user.email,
  password: string = testUsers.user.password,
  organizationDomain?: string
) {
  await page.goto('/login');
  const emailInput = page.locator('input[name="email"]');
  const userMenu = page.locator('[data-testid="user-menu"]');
  await Promise.race([
    emailInput.waitFor({ state: 'visible', timeout: 10000 }),
    userMenu.waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  if (await userMenu.isVisible()) {
    return;
  }
  await emailInput.waitFor({ state: 'visible', timeout: 10000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.fill('input[name="organizationDomain"]', organizationDomainFor(email, organizationDomain));
  await page.click('button[type="submit"]');

  await page.waitForURL(/\/(leads|kanban|dashboard)/, { timeout: 10000 });
  await page.locator('[data-testid="user-menu"]').waitFor({ state: 'visible', timeout: 10000 });
}

/**
 * Login as admin
 */
export async function loginAsAdmin(page: Page) {
  await login(page, testUsers.admin.email, testUsers.admin.password, testUsers.admin.organizationDomain);
}

/**
 * Register a new user
 */
export async function register(page: Page, userData = testUsers.newUser) {
  await page.goto('/register');

  await page.fill('input[name="firstName"]', userData.firstName);
  await page.fill('input[name="lastName"]', userData.lastName);
  await page.fill('input[name="email"]', userData.email);
  await page.fill('input[name="password"]', userData.password);
  await page.fill('input[name="confirmPassword"]', userData.password);
  await page.fill('input[name="organizationName"]', userData.organizationName);
  await page.fill('input[name="organizationDomain"]', userData.organizationDomain);

  await page.click('button[type="submit"]');

  await page.waitForURL(/\/(leads|kanban|dashboard)/, { timeout: 10000 });
}

/**
 * Logout
 */
export async function logout(page: Page) {
  await page.click('[data-testid="user-menu"] button, [data-testid="user-menu"]');
  await page.click('button:has-text("Se déconnecter"), button:has-text("Logout"), button:has-text("Déconnexion")');
  await page.waitForURL('/login', { timeout: 5000 });
}

/**
 * Check if user is authenticated
 */
export async function isAuthenticated(page: Page): Promise<boolean> {
  try {
    await page.locator('[data-testid="user-menu"]').waitFor({ state: 'visible', timeout: 10000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Setup authenticated session with storage state
 */
export async function setupAuthenticatedSession(page: Page) {
  await login(page);
  await page.waitForTimeout(1000);
  return await page.context().storageState();
}

/**
 * Verify user is on login page
 */
export async function expectLoginPage(page: Page) {
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('input[name="email"]')).toBeVisible();
  await expect(page.locator('input[name="password"]')).toBeVisible();
}

/**
 * Verify user is authenticated and on a protected page
 */
export async function expectAuthenticatedPage(page: Page) {
  await expect(page).not.toHaveURL(/\/(login|register)/);
  const isAuth = await isAuthenticated(page);
  expect(isAuth).toBe(true);
}
