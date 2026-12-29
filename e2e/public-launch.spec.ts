import { expect, test } from '@playwright/test';

test('public launch pages, links and metadata', async ({ page, request }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveTitle(/Qualyntra/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /API tests/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /og-preview.png$/);
  for (const href of ['/favicon.png', '/og-preview.png', '/robots.txt']) {
    expect((await request.get(href)).ok()).toBeTruthy();
  }
  const broken = await page.locator('a[href^="#"]').evaluateAll(links =>
    links.map(link => link.getAttribute('href')!).filter(href => href.length > 1 && !document.getElementById(href.slice(1))));
  expect(broken).toEqual([]);
  const timings = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return { domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd), loadMs: Math.round(entry.loadEventEnd) };
  });
  await testInfo.attach('local-page-load.json', { body: JSON.stringify(timings), contentType: 'application/json' });
  await page.getByRole('link', { name: 'Privacy Policy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();
  await expect(page).toHaveTitle('Privacy Policy | Qualyntra');
  await page.getByRole('link', { name: 'Terms & Conditions' }).click();
  await expect(page.getByRole('heading', { name: 'Terms & Conditions' })).toBeVisible();
  await page.goto('/missing-launch-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to home' }).click();
  await expect(page).toHaveTitle(/Qualyntra/);
  expect(errors).toEqual([]);
});

test('public navigation and registration work on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Toggle menu' }).click();
  await expect(page.getByRole('navigation').first()).toBeVisible();
  await page.getByRole('navigation').first().getByText('Features').click();
  await expect(page.locator('#features')).toBeVisible();
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
  await page.getByRole('button', { name: 'Toggle menu' }).click();
  await page.getByRole('button', { name: 'Start free' }).first().click();
  await expect(page.getByRole('link', { name: 'Privacy Policy' }).first()).toBeVisible();
});
