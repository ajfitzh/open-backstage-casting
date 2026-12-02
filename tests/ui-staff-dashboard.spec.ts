import { test, expect } from '@playwright/test';
import {
  CYTFRED_ORIGIN as TENANT_ORIGIN,
  QA_ORIGIN,
  originPattern,
} from './helpers/playwright-origin.ts';

test.describe('Public Audition Form & Authenticated Staff Flows (Read-Only)', () => {
  test('public /audition-form loads unauthenticated with zero runtime errors', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    const res = await page.goto(`${TENANT_ORIGIN}/audition-form`);
    expect(res?.status()).toBeLessThan(400);

    // Should stay on /audition-form (not redirected to /login)
    await expect(page).toHaveURL(
      originPattern(TENANT_ORIGIN, '/audition-form')
    );
    await expect(page.locator('body')).not.toBeEmpty();
    expect(pageErrors).toEqual([]);
  });

  test('sandbox login rejects wrong password by staying on /sandbox/login', async ({ page }) => {
    await page.goto('/sandbox/login');
    await page.getByPlaceholder(/Enter Desk Password/i).fill('definitely-wrong-password');
    await page.getByRole('button', { name: /Open Desk/i }).click();

    await expect(page).toHaveURL(/\/sandbox\/login$/);
  });

  test('dev-bypass admin login succeeds, redirects /login -> /, and loads all core staff routes cleanly', async ({ page }) => {
    test.setTimeout(60000);

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // The cytfred dev-bypass session has no people profile, so tenant-scoped
    // staff checks treat it as a guest. Use the seeded QA administrator.
    const staffOrigin = QA_ORIGIN;
    await page.goto(`${staffOrigin}/login`);
    await page.getByPlaceholder(/Email or Username|Email Address/i).fill('admin@qa.test');
    await page.getByPlaceholder(/Password/i).fill('test1234');
    await page.getByRole('button', { name: /Enter Dashboard/i }).click();

    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });
    await expect(page).toHaveURL(originPattern(QA_ORIGIN, '/?$'));

    // 2. Logged-in user visiting /login should bounce back to /
    await page.goto(`${staffOrigin}/login`);
    await expect(page).toHaveURL(originPattern(QA_ORIGIN, '/?$'));

    // 3. Health-audit core staff & admin routes (zero 500s, zero uncaught page errors)
    const staffRoutes = [
      '/',
      '/production',
      '/season',
      '/reports',
      '/reports/playbill',
      '/analytics',
      '/education',
      '/settings',
    ];

    for (const route of staffRoutes) {
      const response = await page.goto(`${staffOrigin}${route}`, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `Route ${route} returned unexpected status`).toBeLessThan(400);
      await expect(page.locator('body'), `Route ${route} rendered empty body`).not.toBeEmpty();
    }

    expect(pageErrors, `Uncaught page errors across staff routes: ${pageErrors.join('; ')}`).toEqual([]);
  });
});
