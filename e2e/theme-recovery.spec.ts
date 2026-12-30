import { expect, test } from '@playwright/test';
import jwt from 'jsonwebtoken';

test('theme preference persists across public and workspace pages', async ({ page }) => {
  await page.addInitScript(token => {
    sessionStorage.setItem('testforge_jwt', token);
    if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light');
  }, jwt.sign({ sub: 'theme-user', projects: '*' }, 'e2e-only-jwt-secret-not-for-production', { expiresIn: '5m' }));
  await page.goto('/projects');
  await page.getByRole('button', { name: 'User preferences' }).click();
  const theme = page.getByRole('combobox', { name: 'Color theme' });
  await theme.selectOption('dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.goto('/privacy');
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('password recovery screens reject missing reset tokens', async ({ page }) => {
  await page.goto('/forgot-password');
  await expect(page.getByRole('heading', { name: 'Recover your account' })).toBeVisible();
  await page.goto('/reset-password');
  await expect(page.getByRole('button', { name: 'Update password' })).toBeDisabled();
});

