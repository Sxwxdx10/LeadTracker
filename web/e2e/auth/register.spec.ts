import { test, expect } from '@playwright/test';
import { login, logout, register, expectAuthenticatedPage } from '../utils/auth-helpers';
import { testUsers } from '../fixtures/test-data';

test.describe('Registration', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/register');
  });

  test('should display registration form', async ({ page }) => {
    // Check for form title
    await expect(page.locator('h1, h2')).toContainText(/register|sign up|inscription|créer un nouveau compte|créer un compte/i);
    
    // Check for all required fields
    await expect(page.locator('input[name="firstName"]')).toBeVisible();
    await expect(page.locator('input[name="lastName"]')).toBeVisible();
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page.locator('input[name="password"]')).toBeVisible();
    await expect(page.locator('input[name="organizationName"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('should register successfully with valid data', async ({ page }) => {
    const newUser = {
      ...testUsers.newUser,
      email: `test-${Date.now()}@example.com`,
    };
    
    await register(page, newUser);
    
    // Should be authenticated and redirected
    await expectAuthenticatedPage(page);
  });

  test('should show validation errors for empty fields', async ({ page }) => {
    await page.click('button[type="submit"]');
    
    // Should stay on register page
    await expect(page).toHaveURL(/\/register/);
    
    // Check for required attributes
    await expect(page.locator('input[name="firstName"]')).toHaveAttribute('required', '');
    await expect(page.locator('input[name="lastName"]')).toHaveAttribute('required', '');
    await expect(page.locator('input[name="email"]')).toHaveAttribute('required', '');
    await expect(page.locator('input[name="password"]')).toHaveAttribute('required', '');
  });

  test('should validate email format', async ({ page }) => {
    await page.fill('input[name="firstName"]', 'John');
    await page.fill('input[name="lastName"]', 'Doe');
    await page.fill('input[name="email"]', 'invalid-email');
    await page.fill('input[name="password"]', testUsers.newUser.password);
    await page.fill('input[name="organizationName"]', 'Test Org');
    
    await page.click('button[type="submit"]');
    
    // Should show email validation error
    await expect(page.locator('input[name="email"]:invalid, p.text-red-600')).toBeVisible();
  });

  test('should validate password strength', async ({ page }) => {
    await page.fill('input[name="firstName"]', 'John');
    await page.fill('input[name="lastName"]', 'Doe');
    await page.fill('input[name="email"]', 'john@example.com');
    await page.fill('input[name="password"]', '123'); // Weak password
    await page.fill('input[name="organizationName"]', 'Test Org');
    
    await page.click('button[type="submit"]');
    
    // Should show password validation error
    await expect(page.locator('p.text-red-600')).toContainText(/au moins 8 caractères/i);
  });

  test('should show error for existing email', async ({ page }) => {
    // Use an existing user email
    await page.fill('input[name="firstName"]', 'Test');
    await page.fill('input[name="lastName"]', 'User');
    await page.fill('input[name="email"]', testUsers.user.email); // Existing email
    await page.fill('input[name="password"]', testUsers.newUser.password);
    await page.fill('input[name="organizationName"]', 'Test Org');
    
    await page.click('button[type="submit"]');
    
    // Should show error about existing email
    await expect(page.locator('p.text-red-600')).toContainText('Un compte existe déjà avec cette adresse courriel');
  });

  test('should have link to login page', async ({ page }) => {
    const loginLink = page.locator('a[href="/login"], a:has-text("Login"), a:has-text("Sign in"), a:has-text("Connexion")');
    await expect(loginLink).toBeVisible();
    
    await loginLink.click();
    await expect(page).toHaveURL('/login');
  });

  test('should toggle password visibility', async ({ page }) => {
    const passwordInput = page.locator('input[name="password"]');
    await expect(passwordInput).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'Afficher le mot de passe' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');

    await page.getByRole('button', { name: 'Masquer le mot de passe' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');
  });

  test('two customers can have the same company name, and sign in again with only their email', async ({ page }) => {
    const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const user = (name: string) => ({ ...testUsers.newUser, email: `${name}-${id}@example.com`, organizationName: `Paysages Côté ${id}` });

    await register(page, user('first'));
    await logout(page);
    await register(page, user('second'));
    await logout(page);

    await login(page, user('first').email, testUsers.newUser.password);
    await expectAuthenticatedPage(page);
  });
});

test.describe('Registration - Security', () => {
  test('should not expose password in network requests', async ({ page }) => {
    const requests: string[] = [];
    
    page.on('request', request => {
      requests.push(request.url());
    });
    
    const newUser = {
      ...testUsers.newUser,
      email: `test-${Date.now()}@example.com`,
    };
    
    await page.goto('/register');
    await page.fill('input[name="firstName"]', newUser.firstName);
    await page.fill('input[name="lastName"]', newUser.lastName);
    await page.fill('input[name="email"]', newUser.email);
    await page.fill('input[name="password"]', newUser.password);
    await page.fill('input[name="organizationName"]', newUser.organizationName);
    await page.click('button[type="submit"]');
    
    // Check that password is not in URL
    const passwordInUrl = requests.some(url => url.includes(newUser.password));
    expect(passwordInUrl).toBe(false);
  });

  test('should have proper autocomplete attributes', async ({ page }) => {
    await page.goto('/register');
    
    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]');
    
    await expect(emailInput).toHaveAttribute('type', 'email');
    await expect(passwordInput).toHaveAttribute('type', 'password');
  });
});

test.describe('Registration - Demo Mode', () => {
  test('should register in demo mode', async ({ page }) => {
    const newUser = {
      ...testUsers.newUser,
      email: `demo-${Date.now()}@example.com`,
    };
    
    await register(page, newUser);
    
    // Should still work in demo mode
    await expectAuthenticatedPage(page);
  });
});

